using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Nodes;
using Npgsql;
using NpgsqlTypes;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Queue;
using SponsorBot.Host.Features.Library;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Telegram;

namespace SponsorBot.Host.Features.Bots;

/// <summary>
/// Sends one bot's outbox. Exactly one worker runs this per bot (it holds the bot's "send" lease), so the bot's rate
/// limit is kept here, in memory, without any shared counter.
/// </summary>
public sealed class BotSender(NpgsqlDataSource dataSource, TelegramApi api, BotDirectory directory, BotHealth health,
    Signals signals, TimeProvider clock, ILogger<BotSender> logger)
{
    public const int MaxAttempts = 5;

    public async Task RunAsync(Guid botId, CancellationToken ct)
    {
        var limiter = new SendLimiter();
        await WarmUpAsync(botId, ct);
        while (!ct.IsCancellationRequested)
        {
            var bot = await directory.GetAsync(botId, ct);
            if (bot is null || bot.Status != BotStatus.Active) return;

            var batch = await NextAsync(botId, ct);
            if (batch.Count == 0)
            {
                await signals.WaitAsync(Signals.OutboxFor(botId), TimeSpan.FromSeconds(2), ct);
                continue;
            }

            foreach (var message in batch)
            {
                await limiter.WaitAsync(message.Method == "answerCallbackQuery" ? null : message.ChatId, ct);
                try
                {
                    var result = await api.CallRawAsync(bot.Token, message.Method, JsonNode.Parse(message.Payload), ct);
                    await MarkSentAsync(message.Id, result.GetRawText(), ct);
                    if (message.DeliveryId is { } deliveryId)
                        await RecordDeliveredAsync(botId, message.ChatId, deliveryId, result, ct);
                }
                catch (TelegramException e) when (e.IsTooManyRequests)
                {
                    logger.LogWarning("Bot {BotId}: Telegram asked to slow down for {Seconds}s", botId, e.RetryAfter);
                    await Task.Delay(TimeSpan.FromSeconds(Math.Clamp(e.RetryAfter ?? 5, 1, 300)), ct);
                    break;
                }
                catch (TelegramException e) when (e.IsUnauthorized)
                {
                    await health.MarkTokenInvalidAsync(botId, e.Description, ct);
                    return;
                }
                catch (TelegramException e) when (e.IsBlockedByUser)
                {
                    await FailAsync(message, e.Description, retryAt: null, ct);
                    await MarkBlockedAsync(botId, message.ChatId, ct);
                }
                catch (TelegramException e) when (e.ErrorCode == 400 &&
                    e.Description.Contains("message is not modified", StringComparison.OrdinalIgnoreCase))
                {
                    // An edit that changes nothing (a gate already showing the right buttons) is done, not failed.
                    await MarkSentAsync(message.Id, "true", ct);
                }
                catch (TelegramException e) when (e.IsTransient && message.Attempts + 1 < MaxAttempts)
                {
                    await FailAsync(message, e.Description, clock.GetUtcNow() + Backoff.After(message.Attempts + 1), ct);
                }
                catch (TelegramException e)
                {
                    logger.LogWarning("Bot {BotId}: {Method} to {ChatId} failed: {Error}", botId, message.Method,
                        message.ChatId, e.Description);
                    await FailAsync(message, e.Description, retryAt: null, ct);
                }
            }
        }
    }

    /// <summary>
    /// Opens the connection to Telegram before anyone is waiting on it, so the first reply doesn't pay for the TLS
    /// handshake (seconds on slow routes). A refused token is noticed here too, before anything is queued.
    /// </summary>
    private async Task WarmUpAsync(Guid botId, CancellationToken ct)
    {
        var bot = await directory.GetAsync(botId, ct);
        if (bot is null) return;
        try
        {
            await api.GetMeAsync(bot.Token, ct);
        }
        catch (TelegramException e) when (e.IsUnauthorized)
        {
            await health.MarkTokenInvalidAsync(botId, e.Description, ct);
        }
        catch (TelegramException)
        {
            // Unreachable for the moment: sending retries on its own.
        }
    }

    private sealed record Pending(long Id, long ChatId, string Method, string Payload, int Attempts, long? DeliveryId,
        short Priority);

    /// <summary>
    /// Broadcast messages in one batch at most: after these, the next batch starts with any reply that came in
    /// meanwhile (the queue is read by priority), so people using the bot never wait behind a broadcast for long.
    /// </summary>
    public const int BroadcastBatch = 10;

    /// <summary>
    /// Remembers the message ids a delivery produced, for its timed view. If the deletion time already passed (a long
    /// queue), they're deleted straight away.
    /// </summary>
    private async Task RecordDeliveredAsync(Guid botId, long chatId, long deliveryId, JsonElement result,
        CancellationToken ct)
    {
        long[] ids = result.ValueKind switch
        {
            JsonValueKind.Array => result.EnumerateArray().Select(m => m.GetProperty("message_id").GetInt64()).ToArray(),
            JsonValueKind.Object when result.TryGetProperty("message_id", out var id) => [id.GetInt64()],
            _ => [],
        };
        if (ids.Length == 0) return;

        await using var command = dataSource.CreateCommand(
            "UPDATE deliveries SET message_ids = message_ids || @ids WHERE id = @id RETURNING deleted_at IS NOT NULL");
        command.Parameters.AddWithValue("ids", ids);
        command.Parameters.AddWithValue("id", deliveryId);
        if (await command.ExecuteScalarAsync(ct) is true)
            await DeletionSweeper.QueueDeletionAsync(dataSource, botId, chatId, ids, clock.GetUtcNow(), ct);
    }

    private async Task<List<Pending>> NextAsync(Guid botId, CancellationToken ct)
    {
        await using var command = dataSource.CreateCommand("""
            SELECT id, chat_id, method, payload::text, attempts, delivery_id, priority FROM outbox
            WHERE bot_id = @bot AND status = 'Pending' AND not_before <= @now
            ORDER BY priority, id
            LIMIT 50
            """);
        command.Parameters.AddWithValue("bot", botId);
        command.Parameters.AddWithValue("now", clock.GetUtcNow());
        var list = new List<Pending>();
        await using var reader = await command.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
            list.Add(new Pending(reader.GetInt64(0), reader.GetInt64(1), reader.GetString(2), reader.GetString(3),
                reader.GetInt32(4), reader.IsDBNull(5) ? null : reader.GetInt64(5), reader.GetInt16(6)));
        var broadcasts = 0;
        return list.TakeWhile(m => m.Priority < OutboxPriority.Broadcast || ++broadcasts <= BroadcastBatch).ToList();
    }

    private async Task MarkSentAsync(long id, string result, CancellationToken ct)
    {
        await using var command = dataSource.CreateCommand(
            "UPDATE outbox SET status = 'Sent', sent_at = @now, result = @result, error = NULL, attempts = attempts + 1 WHERE id = @id");
        command.Parameters.AddWithValue("now", clock.GetUtcNow());
        command.Parameters.AddWithValue("result", NpgsqlDbType.Jsonb, result);
        command.Parameters.AddWithValue("id", id);
        await command.ExecuteNonQueryAsync(ct);
    }

    /// <summary>Records a failure: tried again at <paramref name="retryAt"/>, or failed for good when that is null.</summary>
    private async Task FailAsync(Pending message, string error, DateTimeOffset? retryAt, CancellationToken ct)
    {
        await using var command = dataSource.CreateCommand("""
            UPDATE outbox SET attempts = attempts + 1, error = @error,
                status = CASE WHEN @retry IS NULL THEN 'Failed' ELSE 'Pending' END,
                not_before = COALESCE(@retry, not_before)
            WHERE id = @id
            """);
        command.Parameters.AddWithValue("error", error.Length > 2000 ? error[..2000] : error);
        command.Parameters.Add(new NpgsqlParameter("retry", NpgsqlDbType.TimestampTz) { Value = (object?)retryAt ?? DBNull.Value });
        command.Parameters.AddWithValue("id", message.Id);
        await command.ExecuteNonQueryAsync(ct);
    }

    private async Task MarkBlockedAsync(Guid botId, long userId, CancellationToken ct)
    {
        // Noted once, with its statistics event in the same statement.
        await using var command = dataSource.CreateCommand("""
            WITH blocked AS (
                UPDATE bot_users SET blocked_at = @now
                WHERE bot_id = @bot AND user_id = @user AND blocked_at IS NULL
                RETURNING bot_id, user_id
            )
            INSERT INTO stat_events (at, bot_id, kind, user_id) SELECT @now, bot_id, 'block', user_id FROM blocked
            """);
        command.Parameters.AddWithValue("now", clock.GetUtcNow());
        command.Parameters.AddWithValue("bot", botId);
        command.Parameters.AddWithValue("user", userId);
        await command.ExecuteNonQueryAsync(ct);
    }
}

/// <summary>
/// Telegram's limits for one bot: about 30 messages a second overall (we keep to 25), and short bursts only to any
/// one chat (3 a second here; a gate reply is often a few calls in a row).
/// </summary>
public sealed class SendLimiter(int perSecond = 25, int perChatPerSecond = 3)
{
    private static readonly long Second = Stopwatch.Frequency;
    private readonly Queue<long> _recent = new();
    private readonly Dictionary<long, Queue<long>> _perChat = [];
    private int _sinceSweep;

    public async Task WaitAsync(long? chatId, CancellationToken ct)
    {
        while (true)
        {
            var now = Stopwatch.GetTimestamp();
            Prune(_recent, now);
            var wait = _recent.Count >= perSecond ? _recent.Peek() + Second - now : 0;

            Queue<long>? chat = null;
            if (chatId is { } id)
            {
                chat = _perChat.TryGetValue(id, out var existing) ? existing : _perChat[id] = new Queue<long>();
                Prune(chat, now);
                if (chat.Count >= perChatPerSecond) wait = Math.Max(wait, chat.Peek() + Second - now);
            }

            if (wait <= 0)
            {
                _recent.Enqueue(now);
                chat?.Enqueue(now);
                if (++_sinceSweep >= 1000) Sweep(now);
                return;
            }

            await Task.Delay(TimeSpan.FromSeconds((double)wait / Stopwatch.Frequency), ct);
        }
    }

    private static void Prune(Queue<long> queue, long now)
    {
        while (queue.Count > 0 && queue.Peek() <= now - Second) queue.Dequeue();
    }

    private void Sweep(long now)
    {
        _sinceSweep = 0;
        foreach (var (id, queue) in _perChat.ToList())
        {
            Prune(queue, now);
            if (queue.Count == 0) _perChat.Remove(id);
        }
    }
}
