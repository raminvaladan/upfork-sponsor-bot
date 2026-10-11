using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Gating;
using SponsorBot.Core.Queue;
using SponsorBot.Data;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Telegram;
using static SponsorBot.Host.Features.Bots.BotTexts;

namespace SponsorBot.Host.Features.Gate;

/// <summary>
/// Adding a private channel, which a bot can't look up by name: the panel makes a one-time link, whoever opens it
/// forwards the bot a post from the channel, and the post's origin names the channel.
/// </summary>
public sealed class ChannelClaims(SponsorBotDbContext db, Outbox outbox, TimeProvider clock)
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(15);

    public static string NewCode() => RandomNumberGenerator.GetString("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 8);

    /// <summary>/start ch_XXXX: the link from the panel was opened.</summary>
    public async Task OpenAsync(Guid botId, TgUser from, string payload, CancellationToken ct)
    {
        var code = payload[ChannelClaim.Prefix.Length..];
        var claim = await db.ChannelClaims.SingleOrDefaultAsync(c => c.Code == code && c.BotId == botId, ct);
        if (claim is null || claim.ExpiresAt <= clock.GetUtcNow() || claim.ChatId is not null ||
            (claim.OpenedBy is { } opener && opener != from.Id))
        {
            outbox.SendMessage(botId, from.Id, Say("This link has expired or was already used. Make a new one in the panel.",
                "این لینک منقضی شده یا قبلاً استفاده شده است. یک لینک تازه در پنل بسازید."), OutboxPriority.Interactive, "channel-claim");
            return;
        }

        claim.OpenedBy = from.Id;
        outbox.SendHtml(botId, from.Id,
            Say("<b>Now forward me any post from the channel you want to add.</b>\n\nThe post isn't saved; it only tells me which channel it is.",
                "<b>حالا یک پست از کانالی که می‌خواهید اضافه کنید برایم فوروارد کنید.</b>\n\nپست ذخیره نمی‌شود؛ فقط به من می‌گوید کدام کانال است."),
            OutboxPriority.Interactive, "channel-claim");
    }

    /// <summary>A forwarded channel post from someone with an open claim. Returns false for every other message.</summary>
    public async Task<bool> TakeForwardAsync(Guid botId, TgUser from, JsonElement message, CancellationToken ct)
    {
        if (OriginChat(message) is not { } chat) return false;
        var now = clock.GetUtcNow();
        var claim = await db.ChannelClaims
            .Where(c => c.BotId == botId && c.OpenedBy == from.Id && c.ChatId == null && c.ExpiresAt > now)
            .OrderByDescending(c => c.ExpiresAt)
            .FirstOrDefaultAsync(ct);
        if (claim is null) return false;

        claim.ChatId = chat.GetProperty("id").GetInt64();
        claim.ChatTitle = Clip(chat.TryGetProperty("title", out var title) ? title.GetString() : null, 256);
        claim.ChatUsername = chat.TryGetProperty("username", out var username) ? username.GetString() : null;
        claim.ChatType = chat.TryGetProperty("type", out var type) ? type.GetString() : "channel";
        outbox.SendHtml(botId, from.Id,
            Say($"✅ Got it: <b>{H(claim.ChatTitle ?? "the channel")}</b>. Finish adding it in the panel.",
                $"✅ دریافت شد: <b>{H(claim.ChatTitle ?? "کانال")}</b>. افزودنش را در پنل تمام کنید."),
            OutboxPriority.Interactive, "channel-claim");
        return true;
    }

    /// <summary>The channel a forwarded message came from (forward_origin, or the older forward_from_chat).</summary>
    private static JsonElement? OriginChat(JsonElement message)
    {
        if (message.TryGetProperty("forward_origin", out var origin) &&
            origin.TryGetProperty("type", out var type) && type.GetString() == "channel" &&
            origin.TryGetProperty("chat", out var chat))
            return chat;
        if (message.TryGetProperty("forward_from_chat", out var legacy) &&
            legacy.TryGetProperty("type", out var legacyType) && legacyType.GetString() == "channel")
            return legacy;
        return null;
    }

    private static string? Clip(string? value, int max) => value is null || value.Length <= max ? value : value[..max];
}
