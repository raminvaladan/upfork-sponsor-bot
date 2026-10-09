using System.Text.Json.Nodes;
using Npgsql;
using NpgsqlTypes;
using SponsorBot.Core.Queue;
using SponsorBot.Host.Features.Queue;

namespace SponsorBot.Host.Features.Library;

/// <summary>
/// Ends timed views: every few seconds, deliveries whose time is up get a deleteMessages call queued for everything
/// the bot sent them. The deletion time lives in the database, so a restart in between changes nothing. Any number of
/// workers can run this; each delivery is taken by one.
/// </summary>
public sealed class DeletionSweeper(NpgsqlDataSource dataSource, TimeProvider clock, ILogger<DeletionSweeper> logger)
    : BackgroundService
{
    public static readonly TimeSpan Every = TimeSpan.FromSeconds(3);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    while (await SweepAsync(stoppingToken) > 0)
                    {
                    }
                }
                catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
                {
                    logger.LogWarning(ex, "Couldn't end timed views; trying again shortly");
                }
                await Task.Delay(Every, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    /// <summary>Handles up to 200 due deliveries; returns how many.</summary>
    public async Task<int> SweepAsync(CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        await using var connection = await dataSource.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var due = new List<(Guid Bot, long User, long[] Ids)>();
        await using (var command = new NpgsqlCommand("""
            WITH due AS (
                SELECT id FROM deliveries
                WHERE deleted_at IS NULL AND delete_at IS NOT NULL AND delete_at <= @now AND cardinality(message_ids) > 0
                ORDER BY delete_at
                LIMIT 200
                FOR UPDATE SKIP LOCKED
            )
            UPDATE deliveries d SET deleted_at = @now FROM due WHERE d.id = due.id
            RETURNING d.bot_id, d.user_id, d.message_ids
            """, connection, transaction))
        {
            command.Parameters.AddWithValue("now", now);
            await using var reader = await command.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
                due.Add((reader.GetGuid(0), reader.GetInt64(1), reader.GetFieldValue<long[]>(2)));
        }

        foreach (var (bot, user, ids) in due) await InsertDeletionAsync(connection, transaction, bot, user, ids, now, ct);
        foreach (var bot in due.Select(d => d.Bot).Distinct())
            await Signals.NotifyAsync(connection, Signals.Outbox, bot.ToString("N"), ct, transaction);
        await transaction.CommitAsync(ct);
        return due.Count;
    }

    /// <summary>Queues deleteMessages for messages that should already be gone (sent after their view ended).</summary>
    public static async Task QueueDeletionAsync(NpgsqlDataSource dataSource, Guid botId, long chatId, long[] ids,
        DateTimeOffset now, CancellationToken ct)
    {
        await using var connection = await dataSource.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        await InsertDeletionAsync(connection, transaction, botId, chatId, ids, now, ct);
        await Signals.NotifyAsync(connection, Signals.Outbox, botId.ToString("N"), ct, transaction);
        await transaction.CommitAsync(ct);
    }

    private static async Task InsertDeletionAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, Guid botId,
        long chatId, long[] ids, DateTimeOffset now, CancellationToken ct)
    {
        // deleteMessages takes up to 100 ids, and skips any it can no longer delete.
        foreach (var chunk in ids.Chunk(100))
        {
            var payload = new JsonObject
            {
                ["chat_id"] = chatId,
                ["message_ids"] = new JsonArray(chunk.Select(i => (JsonNode?)i).ToArray()),
            };
            await using var insert = new NpgsqlCommand("""
                INSERT INTO outbox (bot_id, chat_id, method, payload, priority, purpose, status, attempts, not_before, created_at)
                VALUES (@bot, @chat, 'deleteMessages', @payload, @priority, 'timed-delete', 'Pending', 0, @now, @now)
                """, connection, transaction);
            insert.Parameters.AddWithValue("bot", botId);
            insert.Parameters.AddWithValue("chat", chatId);
            insert.Parameters.AddWithValue("payload", NpgsqlDbType.Jsonb, payload.ToJsonString());
            insert.Parameters.AddWithValue("priority", OutboxPriority.Interactive);
            insert.Parameters.AddWithValue("now", now);
            await insert.ExecuteNonQueryAsync(ct);
        }
    }
}
