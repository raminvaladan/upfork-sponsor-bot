using Npgsql;
using SponsorBot.Core.Queue;
using SponsorBot.Host.Features.Bots;

namespace SponsorBot.Host.Features.Queue;

/// <summary>
/// Takes updates from the inbox and hands them to <see cref="UpdateHandler"/>, several at a time
/// (<c>Worker:Concurrency</c>, 32 by default: most of an update's time is spent waiting on Telegram). As soon as a few
/// finish, more are taken, so one slow update never holds up the others. Updates about the same person are never
/// handled at once and go in order; a failure is retried with backoff, then set aside as dead. Any number of workers
/// can run this side by side.
/// </summary>
public sealed class InboxProcessor(NpgsqlDataSource dataSource, IServiceScopeFactory scopes, Signals signals,
    TimeProvider clock, IConfiguration config, ILogger<InboxProcessor> logger) : BackgroundService
{
    /// <summary>How long a claimed update stays ours before another worker may take it over.</summary>
    public static readonly TimeSpan LockFor = TimeSpan.FromMinutes(2);

    public const int DefaultConcurrency = 32;

    // The oldest due updates, read in order through small partial indexes and stopping after @scan (so a long backlog
    // costs no more than a short one): waiting ones, and ones whose worker died with them in hand. Of those, the earliest
    // of each person whose previous update isn't still being handled; then lock what's free. Locking checks the status
    // again: another worker's claim that finished meanwhile may have taken the row, and it mustn't be handled twice.
    private const string Claim = """
        WITH due AS (
            (SELECT i.id, i.bot_id, i.chat_key FROM inbox i
             WHERE i.status = 'Pending' AND i.next_attempt_at <= @now
               AND i.bot_id = ANY(ARRAY(SELECT id FROM bots WHERE status = 'Active'))
             ORDER BY i.id LIMIT @scan)
            UNION ALL
            (SELECT i.id, i.bot_id, i.chat_key FROM inbox i
             WHERE i.status = 'Processing' AND i.locked_until < @now
               AND i.bot_id = ANY(ARRAY(SELECT id FROM bots WHERE status = 'Active'))
             ORDER BY i.id LIMIT @scan)
        ), candidates AS (
            SELECT DISTINCT ON (d.bot_id, d.chat_key) d.id
            FROM due d
            WHERE NOT EXISTS (
                  SELECT 1 FROM inbox p
                  WHERE p.status = 'Processing' AND p.bot_id = d.bot_id AND p.chat_key = d.chat_key AND p.id <> d.id
                    AND p.locked_until >= @now)
            ORDER BY d.bot_id, d.chat_key, d.id
            LIMIT @limit
        ), locked AS (
            SELECT id FROM inbox
            WHERE id IN (SELECT id FROM candidates)
              AND ((status = 'Pending' AND next_attempt_at <= @now) OR (status = 'Processing' AND locked_until < @now))
            FOR UPDATE SKIP LOCKED
        )
        UPDATE inbox SET status = 'Processing', locked_until = @lock, attempts = inbox.attempts + 1
        FROM locked WHERE inbox.id = locked.id
        RETURNING inbox.id, inbox.bot_id, inbox.update_id, inbox.kind, inbox.chat_key, inbox.payload::text, inbox.attempts
        """;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var concurrency = Math.Clamp(config.GetValue("Worker:Concurrency", DefaultConcurrency), 1, 256);
        // A free slot is a permit. Work is asked for once a quarter of them are free (or all that are, when the inbox
        // was empty), so the claim query runs a few times per round of updates rather than once per update.
        var slots = new SemaphoreSlim(concurrency, concurrency);
        var claimAt = Math.Max(1, concurrency / 4);
        try
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                var held = 0;
                try
                {
                    for (; held < claimAt; held++) await slots.WaitAsync(stoppingToken);
                    while (slots.Wait(0)) held++;
                }
                catch (OperationCanceledException)
                {
                    if (held > 0) slots.Release(held);
                    return;
                }

                List<ClaimedUpdate> batch;
                try
                {
                    batch = await ClaimAsync(held, stoppingToken);
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    slots.Release(held);
                    return;
                }
                catch (Exception ex)
                {
                    slots.Release(held);
                    logger.LogWarning(ex, "Couldn't claim updates; trying again shortly");
                    await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
                    continue;
                }

                if (batch.Count < held) slots.Release(held - batch.Count);
                foreach (var update in batch)
                    _ = Task.Run(async () =>
                    {
                        try
                        {
                            await ProcessAsync(update, stoppingToken);
                        }
                        finally
                        {
                            slots.Release();
                        }
                    }, CancellationToken.None);

                if (batch.Count == 0) await signals.WaitAsync(Signals.Inbox, TimeSpan.FromSeconds(1), stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
        finally
        {
            // Let the updates in hand finish (they stop at their next await once shutdown is signalled).
            for (var i = 0; i < concurrency; i++)
                if (!await slots.WaitAsync(TimeSpan.FromSeconds(10), CancellationToken.None)) break;
        }
    }

    private async Task<List<ClaimedUpdate>> ClaimAsync(int limit, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        await using var command = dataSource.CreateCommand(Claim);
        command.Parameters.AddWithValue("now", now);
        command.Parameters.AddWithValue("lock", now + LockFor);
        command.Parameters.AddWithValue("limit", limit);
        // Enough rows to find work past people whose earlier updates are still being handled (or waiting behind one).
        command.Parameters.AddWithValue("scan", Math.Max(limit * 16, 512));
        var claimed = new List<ClaimedUpdate>();
        await using var reader = await command.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
            claimed.Add(new ClaimedUpdate(reader.GetInt64(0), reader.GetGuid(1), reader.GetInt64(2), reader.GetString(3),
                reader.GetInt64(4), reader.GetString(5), reader.GetInt32(6)));
        return claimed.OrderBy(u => u.Id).ToList();
    }

    private async Task ProcessAsync(ClaimedUpdate update, CancellationToken ct)
    {
        try
        {
            await using (var scope = scopes.CreateAsyncScope())
                await scope.ServiceProvider.GetRequiredService<UpdateHandler>().HandleAsync(update, ct);
            await FinishAsync(update.Id, InboxStatus.Done, null, null, ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            // Shutting down: the lock runs out and another worker picks the update up.
        }
        catch (Exception ex)
        {
            var dead = update.Attempts >= Backoff.MaxAttempts;
            logger.Log(dead ? LogLevel.Error : LogLevel.Warning, ex,
                "Update {UpdateId} of bot {BotId} failed (attempt {Attempt}){Dead}", update.UpdateId, update.BotId,
                update.Attempts, dead ? "; set aside" : "");
            var next = clock.GetUtcNow() + Backoff.After(update.Attempts);
            await FinishAsync(update.Id, dead ? InboxStatus.Dead : InboxStatus.Pending, next,
                Truncate($"{ex.GetType().Name}: {ex.Message}", 2000), CancellationToken.None);
        }
    }

    private async Task FinishAsync(long id, InboxStatus status, DateTimeOffset? nextAttempt, string? error,
        CancellationToken ct)
    {
        await using var command = dataSource.CreateCommand("""
            UPDATE inbox SET status = @status, locked_until = NULL, error = @error,
                processed_at = CASE WHEN @status = 'Done' THEN @now ELSE processed_at END,
                next_attempt_at = COALESCE(@next, next_attempt_at)
            WHERE id = @id
            """);
        command.Parameters.AddWithValue("status", status.ToString());
        command.Parameters.AddWithValue("error", (object?)error ?? DBNull.Value);
        command.Parameters.AddWithValue("now", clock.GetUtcNow());
        command.Parameters.Add(new NpgsqlParameter("next", NpgsqlTypes.NpgsqlDbType.TimestampTz)
        {
            Value = (object?)nextAttempt ?? DBNull.Value,
        });
        command.Parameters.AddWithValue("id", id);
        await command.ExecuteNonQueryAsync(ct);
    }

    private static string Truncate(string value, int max) => value.Length <= max ? value : value[..max];
}
