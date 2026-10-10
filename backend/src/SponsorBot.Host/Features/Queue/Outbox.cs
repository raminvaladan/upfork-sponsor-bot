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

    public OutboxMessage Enqueue(Guid botId, long chatId, string method, JsonObject payload, short priority, string purpose,
        DateTimeOffset? notBefore = null, long? deliveryId = null)
    {
        var now = clock.GetUtcNow();
        var message = new OutboxMessage
        {
            BotId = botId,
            ChatId = chatId,
            Method = method,
            Payload = payload.ToJsonString(),
            Priority = priority,
            Purpose = purpose,
            DeliveryId = deliveryId,
            Status = OutboxStatus.Pending,
            CreatedAt = now,
            NotBefore = notBefore ?? now,
        };
        db.Outbox.Add(message);
        _touched.Add(botId);
        return message;
    }

    public void SendMessage(Guid botId, long chatId, string text, short priority, string purpose,
        DateTimeOffset? notBefore = null) =>
        Enqueue(botId, chatId, "sendMessage", new JsonObject
        {
            ["chat_id"] = chatId,
            ["text"] = text,
            ["link_preview_options"] = new JsonObject { ["is_disabled"] = true },
        }, priority, purpose, notBefore);

    /// <summary>A message in Telegram's HTML, optionally with an inline keyboard, sent no earlier than <paramref name="notBefore"/>.</summary>
    public void SendHtml(Guid botId, long chatId, string html, short priority, string purpose,
        JsonArray? inlineKeyboard = null, DateTimeOffset? notBefore = null, long? deliveryId = null)
    {
        var payload = new JsonObject
        {
            ["chat_id"] = chatId,
            ["text"] = html,
            ["parse_mode"] = "HTML",
            ["link_preview_options"] = new JsonObject { ["is_disabled"] = true },
        };
        if (inlineKeyboard is not null) payload["reply_markup"] = new JsonObject { ["inline_keyboard"] = inlineKeyboard };
        Enqueue(botId, chatId, "sendMessage", payload, priority, purpose, notBefore, deliveryId);
    }

    /// <summary>Marks a bot as having new messages written some other way (a broadcast's rows, inserted in bulk).</summary>
    public void Touch(Guid botId) => _touched.Add(botId);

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
