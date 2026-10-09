using System.Text.Json;
using Npgsql;
using NpgsqlTypes;
using SponsorBot.Core.Queue;

namespace SponsorBot.Host.Features.Queue;

/// <summary>
/// Where every update lands, from the webhook or the poller: written as-is, a duplicate update_id is dropped, and the
/// workers are woken. Nothing else happens here, so Telegram gets its answer in milliseconds.
/// </summary>
public sealed class InboxIntake(NpgsqlDataSource dataSource, TimeProvider clock)
{
    private const string Insert = """
        INSERT INTO inbox (bot_id, update_id, kind, chat_key, payload, received_at, status, attempts, next_attempt_at)
        VALUES (@bot, @update, @kind, @chat, @payload, @now, 'Pending', 0, @now)
        ON CONFLICT (bot_id, update_id) DO NOTHING
        """;

    /// <summary>Stores updates; returns how many were new. Anything that isn't an update is ignored.</summary>
    public async Task<int> AcceptAsync(Guid botId, IReadOnlyList<JsonElement> updates, CancellationToken ct)
    {
        if (updates.Count == 0) return 0;
        var now = clock.GetUtcNow();

        await using var connection = await dataSource.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var added = 0;
        foreach (var update in updates)
        {
            if (!UpdateEnvelope.TryRead(update, out var envelope)) continue;
            await using var command = new NpgsqlCommand(Insert, connection, transaction);
            command.Parameters.AddWithValue("bot", botId);
            command.Parameters.AddWithValue("update", envelope.UpdateId);
            command.Parameters.AddWithValue("kind", envelope.Kind);
            command.Parameters.AddWithValue("chat", envelope.ChatKey);
            command.Parameters.AddWithValue("payload", NpgsqlDbType.Jsonb, update.GetRawText());
            command.Parameters.AddWithValue("now", now);
            added += await command.ExecuteNonQueryAsync(ct);
        }

        if (added > 0) await Signals.NotifyAsync(connection, Signals.Inbox, "", ct, transaction);
        await transaction.CommitAsync(ct);
        return added;
    }
}
