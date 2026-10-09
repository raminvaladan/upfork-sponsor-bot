using Npgsql;
using SponsorBot.Core.Queue;
using SponsorBot.Host.Features.Bots;

namespace SponsorBot.Host.Features.Queue;

/// <summary>
/// Takes updates from the inbox and hands them to <see cref="UpdateHandler"/>, several at a time. Updates about the
/// same person are never handled at once and go in order; a failure is retried with backoff, then set aside as dead.
/// Any number of workers can run this side by side.
/// </summary>
public sealed class InboxProcessor(NpgsqlDataSource dataSource, IServiceScopeFactory scopes, Signals signals,
    TimeProvider clock, IConfiguration config, ILogger<InboxProcessor> logger) : BackgroundService
{
    /// <summary>How long a claimed update stays ours before another worker may take it over.</summary>
    public static readonly TimeSpan LockFor = TimeSpan.FromMinutes(2);

    // The earliest due update of each person whose previous one isn't still being handled; then lock what's free.
    private const string Claim = """
        WITH candidates AS (
            SELECT DISTINCT ON (i.bot_id, i.chat_key) i.id
            FROM inbox i
            JOIN bots b ON b.id = i.bot_id AND b.status = 'Active'
            WHERE ((i.status = 'Pending' AND i.next_attempt_at <= @now)
                   OR (i.status = 'Processing' AND i.locked_until < @now))
              AND NOT EXISTS (
                  SELECT 1 FROM inbox p
                  WHERE p.bot_id = i.bot_id AND p.chat_key = i.chat_key AND p.id <> i.id
                    AND p.status = 'Processing' AND p.locked_until >= @now)
            ORDER BY i.bot_id, i.chat_key, i.id
            LIMIT @limit
        ), locked AS (
            SELECT id FROM inbox WHERE id IN (SELECT id FROM candidates) FOR UPDATE SKIP LOCKED
        )
        UPDATE inbox SET status = 'Processing', locked_until = @lock, attempts = inbox.attempts + 1
        FROM locked WHERE inbox.id = locked.id
        RETURNING inbox.id, inbox.bot_id, inbox.update_id, inbox.kind, inbox.chat_key, inbox.payload::text, inbox.attempts
        """;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var concurrency = Math.Clamp(config.GetValue("Worker:Concurrency", 8), 1, 64);
        while (!stoppingToken.IsCancellationRequested)
        {
            List<ClaimedUpdate> batch;
            try
            {
                batch = await ClaimAsync(concurrency * 4, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Couldn't claim updates; trying again shortly");
                await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
                continue;
            }

            if (batch.Count == 0)
            {
                await signals.WaitAsync(Signals.Inbox, TimeSpan.FromSeconds(1), stoppingToken);
                continue;
            }

            await Parallel.ForEachAsync(batch,
                new ParallelOptions { MaxDegreeOfParallelism = concurrency, CancellationToken = stoppingToken },
                async (update, ct) => await ProcessAsync(update, ct));
        }
    }

    private async Task<List<ClaimedUpdate>> ClaimAsync(int limit, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        await using var command = dataSource.CreateCommand(Claim);
        command.Parameters.AddWithValue("now", now);
        command.Parameters.AddWithValue("lock", now + LockFor);
        command.Parameters.AddWithValue("limit", limit);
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
