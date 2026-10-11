using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Queue;
using SponsorBot.Data;
using SponsorBot.Host.Features.Gate;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Telegram;

namespace SponsorBot.Host.Features.AdShop;

/// <summary>
/// What the bot tells an advertiser about their order, in that bot's own (editable) words: each turn of the order,
/// the payment details with the address's QR code, and how their ad ran. Queued with the caller's changes.
/// </summary>
public sealed partial class AdNotices(SponsorBotDbContext db, Outbox outbox, BotProfiles profiles, AdCalendar calendar,
    PaymentStore payments, TimeProvider clock)
{
    public const string Purpose = "ad-order";

    /// <summary>Tells the advertiser, through the order's bot.</summary>
    public async Task SendAsync(AdOrder order, string key, CancellationToken ct, params (string Name, object? Value)[] values) =>
        outbox.SendHtml(order.BotId, order.UserId, await TextAsync(order, key, ct, values), OutboxPriority.Shop, Purpose);

    /// <summary>A text addressed to the order's advertiser, with the order's own values filled in.</summary>
    public async Task<string> TextAsync(AdOrder order, string key, CancellationToken ct, params (string Name, object? Value)[] values)
    {
        var profile = await profiles.GetAsync(order.BotId, ct);
        var firstName = await db.BotUsers.Where(u => u.BotId == order.BotId && u.UserId == order.UserId)
            .Select(u => u.FirstName).SingleOrDefaultAsync(ct) ?? order.UserName;
        return Tidy(profile.Text(key, [("first_name", firstName), ("order", order.Number), ("card", AdShopText.CardLabel(order, profile.Lang)),
            ("coin", PaymentRules.Name(order.Coin)), .. values]));
    }

    /// <summary>The language of the order's bot, for the dates and durations put into its texts.</summary>
    public async Task<Lang> LangAsync(AdOrder order, CancellationToken ct) => (await profiles.GetAsync(order.BotId, ct)).Lang;

    /// <summary>The order's times, a line each, in the workspace's zone and the bot's language.</summary>
    public async Task<string> SlotLinesAsync(AdOrder order, TimeZoneInfo zone, CancellationToken ct)
    {
        var ids = order.SlotIds;
        var times = await db.AdSlots.Where(s => ids.Contains(s.Id)).Select(s => s.StartsAt).ToListAsync(ct);
        return AdShopText.Lines(times, zone, await LangAsync(order, ct));
    }

    /// <summary>
    /// The payment details: the address's QR code with the amount still due, the address (tap to copy), the network and
    /// the deadline as its caption.
    /// </summary>
    public async Task PaymentAsync(AdOrder order, CancellationToken ct)
    {
        var settings = await payments.GetAsync(ct);
        var address = order.PayTo ?? settings.Address;
        if (string.IsNullOrEmpty(address) || order.PayBy is not { } payBy) return;
        var zone = (await calendar.ContextAsync(ct)).Zone;
        var lang = await LangAsync(order, ct);
        var caption = await TextAsync(order, MessageTexts.AdsPayment, ct,
            ("amount", AdShopText.Exact(order.Due)), ("total", AdShopText.Exact(order.Total)), ("paid", AdShopText.Exact(order.Paid)),
            ("or_coin", AdShopText.OrOther(order, lang)),
            ("address", address), ("network", AdShopText.Network(settings.Network, lang, order.TakesTrx)),
            ("deadline", AdShopText.When(payBy, zone, lang)), ("left", AdShopText.Left(payBy - clock.GetUtcNow(), lang)));
        outbox.Enqueue(order.BotId, order.UserId, "sendPhoto", new JsonObject
        {
            ["chat_id"] = order.UserId,
            ["photo"] = TelegramApi.Attachment(PaymentStore.QrPng(address), "pay.png"),
            ["caption"] = caption,
            ["parse_mode"] = "HTML",
        }, OutboxPriority.Shop, Purpose);
    }

    /// <summary>Tells the advertiser money they paid will come back.</summary>
    public Task RefundDueAsync(AdOrder order, decimal amount, CancellationToken ct) =>
        SendAsync(order, MessageTexts.AdsRefundDue, ct, ("amount", AdShopText.Exact(amount)));

    /// <summary>A template whose variables came out empty leaves blank lines behind: two at most, none at the ends.</summary>
    public static string Tidy(string html) => BlankLines().Replace(html, "\n\n").Trim();

    [GeneratedRegex(@"\n{3,}")]
    private static partial Regex BlankLines();
}
