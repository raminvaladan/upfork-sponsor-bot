using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using SponsorBot.Core.Queue;
using SponsorBot.Data;

namespace SponsorBot.Host.Features.Queue;

/// <summary>Queues Bot API calls for a bot's sender. Call <see cref="FlushAsync"/> after saving to wake it.</summary>
public sealed class Outbox(SponsorBotDbContext db, TimeProvider clock)
{
    private readonly HashSet<Guid> _touched = [];

    public void Enqueue(Guid botId, long chatId, string method, JsonObject payload, short priority, string purpose,
        DateTimeOffset? notBefore = null)
    {
        var now = clock.GetUtcNow();
        db.Outbox.Add(new OutboxMessage
        {
            BotId = botId,
            ChatId = chatId,
            Method = method,
            Payload = payload.ToJsonString(),
            Priority = priority,
            Purpose = purpose,
            Status = OutboxStatus.Pending,
            CreatedAt = now,
            NotBefore = notBefore ?? now,
        });
        _touched.Add(botId);
    }

    public void SendMessage(Guid botId, long chatId, string text, short priority, string purpose) =>
        Enqueue(botId, chatId, "sendMessage", new JsonObject
        {
            ["chat_id"] = chatId,
            ["text"] = text,
            ["link_preview_options"] = new JsonObject { ["is_disabled"] = true },
        }, priority, purpose);

    /// <summary>Wakes the senders of every bot that got a message. The rows must already be saved.</summary>
    public async Task FlushAsync(CancellationToken ct)
    {
        if (_touched.Count == 0) return;
        var connection = (NpgsqlConnection)db.Database.GetDbConnection();
        var opened = connection.State != global::System.Data.ConnectionState.Open;
        if (opened) await connection.OpenAsync(ct);
        try
        {
            foreach (var botId in _touched) await Signals.NotifyAsync(connection, Signals.Outbox, botId.ToString("N"), ct);
        }
        finally
        {
            if (opened) await connection.CloseAsync();
        }
        _touched.Clear();
    }
}
