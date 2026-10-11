using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Gating;
using SponsorBot.Core.Queue;
using SponsorBot.Data;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Host.Features.Gate;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Telegram;

namespace SponsorBot.Host.Features.AdShop;

/// <summary>
/// The ad shop inside a bot. /ads lists the cards on sale; Book starts an order that asks, one step at a time, for what
/// the card needs (a sponsorship's channel, or the ad's text, picture and link, then the owner's questions), each step
/// with Back and Cancel, and Skip where the card allows. An inline calendar offers only free days and times, up to the
/// per-order limit; a preview shows the ad exactly as it will run; and Send holds the slots and puts the order in the
/// review queue. /orders lists the advertiser's orders, and one in review can be withdrawn.
/// </summary>
public sealed partial class AdDesk(SponsorBotDbContext db, Outbox outbox, BotProfiles profiles, AdCalendar calendar,
    AdOrderService orders, AdPaymentService payments, AdNotices notices, ChannelService channels, TimeProvider clock)
{
    public const string CallbackPrefix = "ad:";

    /// <summary>t.me/bot?start=ads opens the shop.</summary>
    public const string StartPayload = "ads";

    private const int DaysPerPage = 12;

    private static readonly string[] InputSteps = [OrderRules.Channel, OrderRules.Text, OrderRules.Media, OrderRules.Link];

    /// <summary>/ads or /orders (also as /ads@bot), or null.</summary>
    public static string? Command(string? text)
    {
        var word = text?.Trim().Split(' ', '@')[0].ToLowerInvariant();
        return word is "/ads" or "/orders" ? word : null;
    }

    public async Task OnCommandAsync(Guid botId, TgUser user, string command, CancellationToken ct)
    {
        if (command == "/orders") await ShowOrdersAsync(botId, user, ct);
        else await ShowShopAsync(botId, user, null, ct);
    }

    // ── The shop and its cards ──────────────────────────────────────────────────────────────────────────────────

    /// <summary>The cards this bot sells that can be booked now (active, runnable, with a free slot).</summary>
    public async Task<List<RateCard>> OnSaleAsync(Guid botId, CancellationToken ct)
    {
        var cards = await db.RateCards.AsNoTracking().Where(c => c.Active && c.BotIds.Contains(botId))
            .OrderBy(c => c.Position).ThenBy(c => c.CreatedAt).ToListAsync(ct);
        var sale = new List<RateCard>();
        foreach (var card in cards)
        {
            if (card.Kind == AdKind.ChannelPost)
            {
                var channel = card.ChannelId is { } id ? await db.Channels.AsNoTracking().SingleOrDefaultAsync(c => c.Id == id, ct) : null;
                if (channel is null || !channel.IsAdmin || !channel.CanPostMessages || channel.CampaignId is not null) continue;
            }
            if ((await calendar.FreeSlotsAsync(card.Id, null, null, ct)).Count > 0) sale.Add(card);
        }
        return sale;
    }

    /// <summary>
    /// /ads: the intro (with the advertiser's orders, if any), then each card on sale as a message of its own: its name,
    /// price and terms in the text, and a single Book button under it, so a button never carries a price to misread.
    /// </summary>
    public async Task ShowShopAsync(Guid botId, TgUser user, TgMessage? edit, CancellationToken ct)
    {
        var profile = await profiles.GetAsync(botId, ct);
        var cards = await OnSaleAsync(botId, ct);
        var rows = new JsonArray();
        if (await db.AdOrders.AnyAsync(o => o.BotId == botId && o.UserId == user.Id && o.Status != OrderStatus.Draft, ct))
            rows.Add(Row(Button(profile.Text(MessageTexts.AdsOrdersButton), "orders")));
        var text = profile.For(user, cards.Count == 0 ? MessageTexts.AdsEmpty : MessageTexts.AdsIntro);
        Show(botId, user.Id, edit, text, rows.Count == 0 ? null : rows);
        foreach (var card in cards) ShowCard(profile, botId, user.Id, card, null);
    }

    private async Task ShowCardAsync(Guid botId, TgUser user, RateCard card, TgMessage? edit, CancellationToken ct) =>
        ShowCard(await profiles.GetAsync(botId, ct), botId, user.Id, card, edit);

    /// <summary>A card: in place of an older message (with Back to the shop), or as a new one.</summary>
    private void ShowCard(BotProfile profile, Guid botId, long chatId, RateCard card, TgMessage? edit)
    {
        var coin = PaymentRules.Name(card.Coin);
        var text = Tidy(profile.Text(MessageTexts.AdsCard, ("card", card.Name), ("price", AdShopText.Usdt(card.Price)), ("coin", coin),
            ("unit", AdShopText.Unit(card, profile.Lang)), ("terms", AdShopText.Terms(card, profile.Lang)), ("description", card.Description)));
        var rows = new JsonArray(
            Row(Button(profile.Text(MessageTexts.AdsBookButton, ("price", AdShopText.Usdt(card.Price)), ("coin", coin)), $"book:{card.Id:N}")));
        if (edit is not null) rows.Add(Row(Button(profile.Text(MessageTexts.AdsBackButton), "shop")));
        Show(botId, chatId, edit, text, rows);
    }

    // ── An order, step by step ─────────────────────────────────────────────────────────────────────────────────

    private Task<AdOrder?> DraftAsync(Guid botId, long userId, CancellationToken ct) =>
        db.AdOrders.SingleOrDefaultAsync(o => o.BotId == botId && o.UserId == userId && o.Status == OrderStatus.Draft, ct);

    private async Task StartAsync(Guid botId, TgUser user, RateCard card, CancellationToken ct)
    {
        if (await DraftAsync(botId, user.Id, ct) is { } old)
        {
            db.AdOrders.Remove(old);
            await db.SaveChangesAsync(ct);
        }
        var now = clock.GetUtcNow();
        var order = new AdOrder
        {
            BotId = botId,
            UserId = user.Id,
            UserName = user.LastName is null ? user.FirstName : $"{user.FirstName} {user.LastName}",
            Username = user.Username,
            RateCardId = card.Id,
            CardName = card.Name,
            Kind = card.Kind,
            Price = card.Price,
            Coin = card.Coin,
            Joins = card.Kind == AdKind.GateSponsorship ? card.Joins : null,
            Status = OrderStatus.Draft,
            Step = OrderRules.Next(card, null),
            CreatedAt = now,
            UpdatedAt = now,
        };
        db.AdOrders.Add(order);
        await db.SaveChangesAsync(ct);
        await AskAsync(order, card, user, null, ct);
    }

    /// <summary>Asks for the order's current step: a prompt with Skip (if allowed), Back and Cancel, the calendar, or the preview.</summary>
    private async Task AskAsync(AdOrder order, RateCard card, TgUser user, TgMessage? edit, CancellationToken ct)
    {
        var step = order.Step!;
        if (step == OrderRules.Slots)
        {
            await ShowCalendarAsync(order, card, user, edit, null, ct);
            return;
        }
        if (step == OrderRules.Preview)
        {
            await ShowPreviewAsync(order, card, user, ct);
            return;
        }

        var profile = await profiles.GetAsync(order.BotId, ct);
        if (step == OrderRules.Blocks)
        {
            // How many joins: the text lists each choice with what it comes to, the buttons carry just the number, three
            // to a row.
            var max = card.MaxBlocks ?? 1;
            var block = card.Joins ?? 0;
            var coin = PaymentRules.Name(card.Coin);
            var picks = AdShopText.BlockChoices(max);
            var list = string.Join("\n", picks.Select(n => "• " + Words.In(profile.Lang,
                $"{AdShopText.Count(block * n)} joins: {AdShopText.Usdt(card.Price * n)} {coin}",
                $"{AdShopText.Count(block * n)} عضو: {AdShopText.Usdt(card.Price * n)} {coin}")));
            var choices = new JsonArray();
            foreach (var chunk in picks.Chunk(3))
                choices.Add(Row(chunk.Select(n => Button(AdShopText.Count(block * n), $"blocks:{n}")).ToArray()));
            choices.Add(Nav(profile, step));
            Show(order.BotId, user.Id, edit, profile.Text(MessageTexts.AdsAskBlocks, ("block", AdShopText.Count(block)),
                ("price", AdShopText.Usdt(card.Price)), ("coin", coin), ("most", AdShopText.Count(block * max)), ("choices", list),
                ("card", card.Name)), choices);
            return;
        }
        string text;
        if (step == OrderRules.Channel) text = profile.Text(MessageTexts.AdsAskChannel, ("bots", await BotNamesAsync(card, profile.Lang, ct)));
        else if (step == OrderRules.Text) text = profile.Text(MessageTexts.AdsAskText, ("limit", AdShopText.Count(card.TextLimit)));
        else if (step == OrderRules.Media) text = profile.Text(MessageTexts.AdsAskMedia, ("media", AdShopText.MediaWord(card, profile.Lang)));
        else if (step == OrderRules.Link) text = profile.Text(MessageTexts.AdsAskLink);
        else
        {
            var questions = AdShopRules.ReadQuestions(card.Questions);
            var question = OrderRules.Question(card, step)!;
            text = profile.Text(MessageTexts.AdsAskQuestion, ("question", question.Label),
                ("number", questions.FindIndex(q => q.Id == question.Id) + 1), ("count", questions.Count));
        }

        Show(order.BotId, user.Id, edit, text, StepKeyboard(profile, card, step));
    }

    /// <summary>Every bot a card runs in, as the advertiser makes them admins: "@a", "@a and @b", "@a, @b and @c".</summary>
    private async Task<string> BotNamesAsync(RateCard card, Lang lang, CancellationToken ct)
    {
        var names = await db.Bots.AsNoTracking().Where(b => card.BotIds.Contains(b.Id)).OrderBy(b => b.CreatedAt)
            .Select(b => "@" + b.Username).ToListAsync(ct);
        if (names.Count <= 1) return names.FirstOrDefault() ?? "";
        var and = Words.In(lang, " and ", " و ");
        return string.Join(Words.In(lang, ", ", "، "), names[..^1]) + and + names[^1];
    }

    /// <summary>A step's buttons: Skip where the card allows, then Back and Cancel.</summary>
    private static JsonArray StepKeyboard(BotProfile profile, RateCard card, string step)
    {
        var rows = new JsonArray();
        if (OrderRules.CanSkip(card, step)) rows.Add(Row(Button(profile.Text(MessageTexts.AdsSkipButton), $"skip:{step}")));
        rows.Add(Nav(profile, step));
        return rows;
    }

    /// <summary>
    /// Something the advertiser sent while an order is in the making, or while one waits for payment (a transaction
    /// hash). False when there's no order to give it to.
    /// </summary>
    public async Task<bool> OnMessageAsync(Guid botId, TgUser user, JsonElement message, CancellationToken ct)
    {
        var order = await DraftAsync(botId, user.Id, ct);
        if (order is null)
            return await payments.OnMessageAsync(botId, user,
                message.TryGetProperty("text", out var said) ? said.GetString()
                : message.TryGetProperty("caption", out var captioned) ? captioned.GetString() : null, ct);
        var card = await db.RateCards.AsNoTracking().SingleOrDefaultAsync(c => c.Id == order.RateCardId, ct);
        if (card is null || !card.Active)
        {
            db.AdOrders.Remove(order);
            var gone = await profiles.GetAsync(botId, ct);
            outbox.SendHtml(botId, user.Id, gone.For(user, MessageTexts.AdsEmpty), OutboxPriority.Shop, "ad-shop");
            return true;
        }

        var text = message.TryGetProperty("text", out var t) ? t.GetString() : null;
        if (text?.Trim().ToLowerInvariant() is "/cancel")
        {
            await CancelAsync(order, user, ct);
            return true;
        }

        var profile = await profiles.GetAsync(botId, ct);
        var step = order.Step ?? OrderRules.Preview;
        string? problem = null;
        if (step == OrderRules.Channel) problem = await TakeChannelAsync(order, card, message, text, profile, ct);
        else if (step == OrderRules.Text) problem = TakeText(order, card, message, profile);
        else if (step == OrderRules.Media) problem = TakeMedia(order, card, message, profile);
        else if (step == OrderRules.Link)
        {
            var link = OrderRules.ReadLink(text);
            if (link is null) problem = profile.Text(MessageTexts.AdsBadLink);
            else order.Link = link;
        }
        else if (OrderRules.Question(card, step) is { } question)
        {
            var answer = (text ?? (message.TryGetProperty("caption", out var c) ? c.GetString() : null))?.Trim();
            var limit = OrderRules.AnswerLimit(question);
            if (string.IsNullOrEmpty(answer)) problem = profile.Text(MessageTexts.AdsNeedText);
            else if (answer.Length > limit)
                problem = profile.Text(MessageTexts.AdsTooLong, ("length", AdShopText.Count(answer.Length)), ("limit", AdShopText.Count(limit)));
            else order.Answers = OrderRules.SetAnswer(order.Answers, card, question, answer);
        }
        else
        {
            // The calendar or the preview is waiting for a tap, not a message: show it again.
            await AskAsync(order, card, user, null, ct);
            return true;
        }

        if (problem is not null)
        {
            // With the step's own buttons, so Skip or Back is right there.
            outbox.SendHtml(botId, user.Id, problem, OutboxPriority.Shop, "ad-shop", StepKeyboard(profile, card, step));
            return true;
        }

        order.Step = OrderRules.Next(card, step);
        // A photo or video sent with its caption at the text step answers the picture step too.
        if (step == OrderRules.Text && order.Step == OrderRules.Media && order.MediaFileId is not null)
            order.Step = OrderRules.Next(card, order.Step);
        order.UpdatedAt = clock.GetUtcNow();
        await AskAsync(order, card, user, null, ct);
        return true;
    }

    private async Task<string?> TakeChannelAsync(AdOrder order, RateCard card, JsonElement message, string? text,
        BotProfile profile, CancellationToken ct)
    {
        ChannelRef reference;
        if (ForwardedChat(message) is { } chatId) reference = new ChannelRef(null, chatId);
        else if (!ChannelRefs.TryParse(text, out reference!, out var error))
            return profile.Text(MessageTexts.AdsBadChannel, ("problem", error));

        Inspection inspection;
        try
        {
            inspection = await channels.InspectAsync(reference, card.BotIds, ct);
        }
        catch (BotProblem problem)
        {
            return profile.Text(MessageTexts.AdsBadChannel, ("problem", problem.Message));
        }

        var missing = inspection.Bots.FirstOrDefault(b => b.Status is not ("administrator" or "creator") || !b.CanInviteUsers);
        if (missing is not null)
            return profile.Text(MessageTexts.AdsBadChannel, ("problem", Words.In(profile.Lang,
                $"@{missing.BotUsername} isn’t an admin of {inspection.Title} with “Invite users via link” yet.",
                $"ربات @{missing.BotUsername} هنوز با دسترسی «دعوت کاربران با لینک» ادمین {inspection.Title} نیست.")));
        order.ChannelChatId = inspection.ChatId;
        order.ChannelTitle = inspection.Title;
        order.ChannelUsername = inspection.Username;
        return null;
    }

    private static long? ForwardedChat(JsonElement message)
    {
        if (message.TryGetProperty("forward_origin", out var origin) && origin.TryGetProperty("chat", out var chat) &&
            chat.TryGetProperty("id", out var id))
            return id.GetInt64();
        if (message.TryGetProperty("forward_from_chat", out var old) && old.TryGetProperty("id", out var oldId))
            return oldId.GetInt64();
        return null;
    }

    private static string? TakeText(AdOrder order, RateCard card, JsonElement message, BotProfile profile)
    {
        var media = Media(card, message);
        var text = message.TryGetProperty("text", out var t) ? t.GetString() : message.TryGetProperty("caption", out var c) ? c.GetString() : null;
        var entities = message.TryGetProperty("entities", out var e) ? e.GetRawText()
            : message.TryGetProperty("caption_entities", out var ce) ? ce.GetRawText() : null;
        if (string.IsNullOrWhiteSpace(text))
            return media is not null ? profile.Text(MessageTexts.AdsNeedText) : profile.Text(MessageTexts.AdsNeedText);
        if (text.Length > card.TextLimit)
            return profile.Text(MessageTexts.AdsTooLong, ("length", AdShopText.Count(text.Length)), ("limit", AdShopText.Count(card.TextLimit)));
        order.Text = text;
        order.Entities = entities;
        if (media is not null) (order.MediaKind, order.MediaFileId, order.PreviewFileId) = media.Value;
        return null;
    }

    private static string? TakeMedia(AdOrder order, RateCard card, JsonElement message, BotProfile profile)
    {
        if (Media(card, message) is not { } media)
            return profile.Text(MessageTexts.AdsNeedMedia, ("media", AdShopText.MediaWord(card, profile.Lang)));
        (order.MediaKind, order.MediaFileId, order.PreviewFileId) = media;
        // A caption on the picture is the ad's text when the text step hasn't given one.
        if (card.TextNeed != Need.None && string.IsNullOrEmpty(order.Text) &&
            message.TryGetProperty("caption", out var caption) && caption.GetString() is { Length: > 0 } text && text.Length <= card.TextLimit)
        {
            order.Text = text;
            order.Entities = message.TryGetProperty("caption_entities", out var e) ? e.GetRawText() : null;
        }
        return null;
    }

    /// <summary>A photo or video the card takes: its kind, its file, and a still for the panel.</summary>
    private static (string Kind, string FileId, string? PreviewId)? Media(RateCard card, JsonElement message)
    {
        if (card.MediaNeed == Need.None) return null;
        if (card.AllowPhoto && message.TryGetProperty("photo", out var photos) && photos.ValueKind == JsonValueKind.Array &&
            photos.GetArrayLength() > 0)
        {
            var sizes = photos.EnumerateArray().ToList();
            var largest = sizes[^1];
            // The panel shows a still of at most about a megapixel: the largest size up to 1280 px wide.
            var preview = sizes.LastOrDefault(s => s.TryGetProperty("width", out var w) && w.GetInt32() <= 1280);
            return ("photo", largest.GetProperty("file_id").GetString()!,
                (preview.ValueKind == JsonValueKind.Object ? preview : largest).GetProperty("file_id").GetString());
        }
        if (card.AllowVideo && message.TryGetProperty("video", out var video) && video.ValueKind == JsonValueKind.Object)
        {
            var thumb = video.TryGetProperty("thumbnail", out var th) ? th : video.TryGetProperty("thumb", out var old) ? old : default;
            return ("video", video.GetProperty("file_id").GetString()!,
                thumb.ValueKind == JsonValueKind.Object ? thumb.GetProperty("file_id").GetString() : null);
        }
        return null;
    }

    private async Task CancelAsync(AdOrder order, TgUser user, CancellationToken ct)
    {
        db.AdOrders.Remove(order);
        var profile = await profiles.GetAsync(order.BotId, ct);
        outbox.SendHtml(order.BotId, user.Id, profile.Text(MessageTexts.AdsCancelled), OutboxPriority.Shop, "ad-shop");
    }

    // ── The calendar ──────────────────────────────────────────────────────────────────────────────────────────

    /// <summary>
    /// Free days a page at a time, or one day's free times to tick. Picked times that were taken meanwhile drop out.
    /// </summary>
    private async Task ShowCalendarAsync(AdOrder order, RateCard card, TgUser user, TgMessage? edit, DateOnly? day,
        CancellationToken ct, int? page = null)
    {
        var (settings, zone) = await calendar.ContextAsync(ct);
        var profile = await profiles.GetAsync(order.BotId, ct);
        var free = await calendar.FreeSlotsAsync(card.Id, null, null, ct);
        order.SlotIds = order.SlotIds.Where(id => free.Any(s => s.Id == id)).ToArray();
        if (free.Count == 0)
        {
            Show(order.BotId, user.Id, edit, profile.Text(MessageTexts.AdsNoSlots), new JsonArray(Nav(profile, OrderRules.Slots)));
            return;
        }

        var days = free.GroupBy(s => AdShopRules.DayOf(s.StartsAt, zone)).OrderBy(g => g.Key).ToList();
        var picked = free.Where(s => order.SlotIds.Contains(s.Id)).Select(s => s.StartsAt).ToList();
        var max = settings.MaxSlotsPerOrder ?? free.Count;
        var text = Tidy(profile.Text(MessageTexts.AdsAskSlots, ("max", max), ("zone", ZoneName(zone)),
            ("picked", AdShopText.Lines(picked, zone, profile.Lang)), ("card", card.Name)));

        var rows = new JsonArray();
        if (day is { } d && days.FirstOrDefault(g => g.Key == d) is { } times)
        {
            foreach (var chunk in times.OrderBy(s => s.StartsAt).Chunk(4))
                rows.Add(new JsonArray(chunk.Select(s => (JsonNode?)Button(
                    (order.SlotIds.Contains(s.Id) ? "✓ " : "") + AdShopText.Clock(s.StartsAt, zone), $"slot:{s.Id:N}")).ToArray()));
            var back = days.FindIndex(g => g.Key == d) / DaysPerPage;
            rows.Add(Row(Button($"{profile.Text(MessageTexts.AdsDaysButton)} · {AdShopText.DayButton(d, profile.Lang)}", $"page:{back}")));
        }
        else
        {
            var count = (days.Count + DaysPerPage - 1) / DaysPerPage;
            var at = Math.Clamp(page ?? 0, 0, count - 1);
            foreach (var chunk in days.Skip(at * DaysPerPage).Take(DaysPerPage).Chunk(AdShopText.DaysPerRow(profile.Lang)))
                rows.Add(new JsonArray(chunk.Select(g => (JsonNode?)Button(
                    AdShopText.DayButton(g.Key, profile.Lang) + (g.Any(s => order.SlotIds.Contains(s.Id)) ? " ✓" : ""),
                    $"day:{g.Key:yyyyMMdd}")).ToArray()));
            if (count > 1)
            {
                var pager = new JsonArray();
                if (at > 0) pager.Add(Button("‹", $"page:{at - 1}"));
                pager.Add(Button($"{at + 1} / {count}", $"page:{at}"));
                if (at < count - 1) pager.Add(Button("›", $"page:{at + 1}"));
                rows.Add(pager);
            }
        }
        if (order.SlotIds.Length > 0)
            rows.Add(Row(Button(profile.Text(MessageTexts.AdsDoneButton, ("count", order.SlotIds.Length)), "done")));
        rows.Add(Nav(profile, OrderRules.Slots));
        Show(order.BotId, user.Id, edit, text, rows);
    }

    /// <summary>Ticks or unticks a time. Over the per-order limit, a pop-up says so.</summary>
    private async Task ToggleAsync(AdOrder order, RateCard card, TgCallbackQuery query, Guid slotId, CancellationToken ct)
    {
        var (settings, zone) = await calendar.ContextAsync(ct);
        var profile = await profiles.GetAsync(order.BotId, ct);
        var slot = (await calendar.FreeSlotsAsync(card.Id, null, null, ct)).FirstOrDefault(s => s.Id == slotId);
        if (order.SlotIds.Contains(slotId))
        {
            order.SlotIds = order.SlotIds.Where(id => id != slotId).ToArray();
        }
        else if (slot is null)
        {
            Answer(order.BotId, query, profile.Text(MessageTexts.AdsSlotsTaken), alert: true);
            await ShowCalendarAsync(order, card, query.From, query.Message, null, ct);
            return;
        }
        else if (settings.MaxSlotsPerOrder is { } max && order.SlotIds.Length >= max)
        {
            Answer(order.BotId, query, profile.Text(MessageTexts.AdsTooMany, ("max", max)), alert: true);
            return;
        }
        else
        {
            order.SlotIds = [.. order.SlotIds, slotId];
        }
        order.UpdatedAt = clock.GetUtcNow();
        Answer(order.BotId, query);
        var day = slot is null
            ? (await db.AdSlots.Where(s => s.Id == slotId).Select(s => (DateTimeOffset?)s.StartsAt).SingleOrDefaultAsync(ct)) is { } at
                ? AdShopRules.DayOf(at, zone) : (DateOnly?)null
            : AdShopRules.DayOf(slot.StartsAt, zone);
        await ShowCalendarAsync(order, card, query.From, query.Message, day, ct);
    }

    // ── The preview, and sending it ───────────────────────────────────────────────────────────────────────────

    /// <summary>The ad exactly as it will run, then the order with its times and total, and Send.</summary>
    private async Task ShowPreviewAsync(AdOrder order, RateCard card, TgUser user, CancellationToken ct)
    {
        var profile = await profiles.GetAsync(order.BotId, ct);
        var (_, zone) = await calendar.ContextAsync(ct);
        foreach (var (method, payload) in AdMessage(order, profile, user.Id))
            outbox.Enqueue(order.BotId, user.Id, method, payload, OutboxPriority.Shop, "ad-preview");

        var count = order.SlotIds.Length;
        var text = profile.Text(MessageTexts.AdsPreview, ("card", AdShopText.CardLabel(order, profile.Lang)), ("count", count),
            ("total", AdShopText.Usdt(order.Price * count * order.Blocks)), ("coin", PaymentRules.Name(order.Coin)),
            ("slots", await notices.SlotLinesAsync(order, zone, ct)));
        outbox.SendHtml(order.BotId, user.Id, text, OutboxPriority.Shop, "ad-shop", new JsonArray(
            Row(Button(profile.Text(MessageTexts.AdsSendButton), "send")),
            Row(Button(profile.Text(MessageTexts.AdsAgainButton), "again")),
            Nav(profile, OrderRules.Preview)));
    }

    /// <summary>
    /// The ad as it will run: its photo or video with the text as caption, or the text alone, with the link as a
    /// button; for a sponsorship, the gate with the advertiser's channel in it.
    /// </summary>
    public static List<(string Method, JsonObject Payload)> AdMessage(AdOrder order, BotProfile profile, long chatId)
    {
        if (order.Kind == AdKind.GateSponsorship)
        {
            var gate = new JsonObject
            {
                ["chat_id"] = chatId,
                ["text"] = profile.Text(MessageTexts.Gate, ("first_name", ""), ("title", "…"), ("count", 1)),
                ["parse_mode"] = "HTML",
            };
            var join = profile.Text(MessageTexts.JoinButton,
                ("channel", order.ChannelTitle ?? Words.In(profile.Lang, "your channel", "کانال شما")));
            gate["reply_markup"] = new JsonObject
            {
                ["inline_keyboard"] = new JsonArray(Row(order.ChannelUsername is { } u
                    ? new JsonObject { ["text"] = join, ["url"] = $"https://t.me/{u}" }
                    : Button(join, "noop"))),
            };
            return [("sendMessage", gate)];
        }

        var payload = new JsonObject { ["chat_id"] = chatId };
        var entities = string.IsNullOrEmpty(order.Entities) ? null : JsonNode.Parse(order.Entities);
        string method;
        if (order.MediaFileId is { } file)
        {
            method = order.MediaKind == "video" ? "sendVideo" : "sendPhoto";
            payload[order.MediaKind == "video" ? "video" : "photo"] = file;
            if (!string.IsNullOrEmpty(order.Text)) payload["caption"] = order.Text;
            if (entities is not null) payload["caption_entities"] = entities;
        }
        else
        {
            method = "sendMessage";
            payload["text"] = string.IsNullOrEmpty(order.Text) ? "…" : order.Text;
            if (entities is not null) payload["entities"] = entities;
            payload["link_preview_options"] = new JsonObject { ["is_disabled"] = true };
        }
        if (order.Link is { } link)
            payload["reply_markup"] = new JsonObject
            {
                ["inline_keyboard"] = new JsonArray(Row(new JsonObject { ["text"] = profile.Text(MessageTexts.AdsLinkButton), ["url"] = link })),
            };
        return [(method, payload)];
    }

    private async Task SendAsync(AdOrder order, RateCard card, TgUser user, CancellationToken ct)
    {
        if (order.SlotIds.Length == 0)
        {
            order.Step = OrderRules.Slots;
            await AskAsync(order, card, user, null, ct);
            return;
        }
        var result = await orders.SubmitAsync(order, card, ct);
        if (result.Sent) return;

        var profile = await profiles.GetAsync(order.BotId, ct);
        order.SlotIds = order.SlotIds.Where(id => !result.Gone.Contains(id)).ToArray();
        order.Step = OrderRules.Slots;
        order.UpdatedAt = clock.GetUtcNow();
        outbox.SendHtml(order.BotId, user.Id, profile.Text(MessageTexts.AdsSlotsTaken), OutboxPriority.Shop, "ad-shop");
        await AskAsync(order, card, user, null, ct);
    }

    // ── My orders ──────────────────────────────────────────────────────────────────────────────────────────────

    public async Task ShowOrdersAsync(Guid botId, TgUser user, CancellationToken ct)
    {
        var profile = await profiles.GetAsync(botId, ct);
        var (_, zone) = await calendar.ContextAsync(ct);
        var mine = await db.AdOrders.AsNoTracking()
            .Where(o => o.BotId == botId && o.UserId == user.Id && o.Status != OrderStatus.Draft)
            .OrderByDescending(o => o.Number).Take(10).ToListAsync(ct);
        if (mine.Count == 0)
        {
            outbox.SendHtml(botId, user.Id, profile.For(user, MessageTexts.AdsNoOrders), OutboxPriority.Shop, "ad-shop");
            return;
        }

        var slotIds = mine.SelectMany(o => o.SlotIds).ToList();
        var starts = await db.AdSlots.Where(s => slotIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, s => s.StartsAt, ct);
        var lines = mine.Select(o =>
        {
            var times = o.SlotIds.Select(id => starts.TryGetValue(id, out var at) ? at : (DateTimeOffset?)null).OfType<DateTimeOffset>().Order().ToList();
            var when = times.Count == 0 ? "" : AdShopText.When(times[0], zone, profile.Lang) + (times.Count > 1 ? $" +{times.Count - 1}" : "");
            return $"<b>#{o.Number}</b> · {BotTexts.H(o.CardName)}\n{BotTexts.H(when)}\n{BotTexts.H(profile.Text(StatusKey(o)))}";
        });
        var rows = new JsonArray();
        foreach (var o in mine.Where(o => o.Status == OrderStatus.Payment))
            rows.Add(Row(Button(profile.Text(MessageTexts.AdsPayButton, ("order", o.Number)), $"{AdPaymentService.PayAction}:{o.Number}")));
        foreach (var o in mine.Where(AdOrderService.CanWithdraw))
            rows.Add(Row(Button(profile.Text(MessageTexts.AdsWithdrawButton, ("order", o.Number)), $"withdraw:{o.Number}")));
        // The list is already escaped; the template's other parts are the owner's HTML.
        const string marker = "ORDERSLIST7F3A";
        var text = profile.Text(MessageTexts.AdsOrders, ("first_name", user.FirstName), ("orders", marker))
            .Replace(marker, string.Join("\n\n", lines), StringComparison.Ordinal);
        outbox.SendHtml(botId, user.Id, text, OutboxPriority.Shop, "ad-shop", rows.Count == 0 ? null : rows);
    }

    private static string StatusKey(AdOrder order) => order.Status switch
    {
        OrderStatus.Review => MessageTexts.AdsStatusReview,
        OrderStatus.Payment when order.Paid > 0 => MessageTexts.AdsStatusPartial,
        OrderStatus.Payment => MessageTexts.AdsStatusPayment,
        OrderStatus.Paid => MessageTexts.AdsStatusPaid,
        OrderStatus.Done => MessageTexts.AdsStatusDone,
        OrderStatus.Rejected => MessageTexts.AdsStatusRejected,
        OrderStatus.Expired => MessageTexts.AdsStatusExpired,
        _ => MessageTexts.AdsStatusCancelled,
    };

    // ── Buttons ───────────────────────────────────────────────────────────────────────────────────────────────

    /// <summary>A tap on one of the shop's buttons. Every tap is answered, so no button keeps spinning.</summary>
    public async Task OnCallbackAsync(Guid botId, TgCallbackQuery query, CancellationToken ct)
    {
        var data = query.Data![CallbackPrefix.Length..];
        var (action, arg) = data.IndexOf(':') is var i and >= 0 ? (data[..i], data[(i + 1)..]) : (data, "");
        var user = query.From;

        switch (action)
        {
            case "shop":
                Answer(botId, query);
                await ShowShopAsync(botId, user, query.Message, ct);
                return;
            case "orders":
                Answer(botId, query);
                await ShowOrdersAsync(botId, user, ct);
                return;
            case "card" or "book":
            {
                var card = Guid.TryParse(arg, out var cardId) ? (await OnSaleAsync(botId, ct)).FirstOrDefault(c => c.Id == cardId) : null;
                if (card is null)
                {
                    var profile = await profiles.GetAsync(botId, ct);
                    Answer(botId, query, profile.Text(MessageTexts.AdsNoSlots), alert: true);
                    await ShowShopAsync(botId, user, query.Message, ct);
                    return;
                }
                Answer(botId, query);
                if (action == "card") await ShowCardAsync(botId, user, card, query.Message, ct);
                else await StartAsync(botId, user, card, ct);
                return;
            }
            case "withdraw":
            {
                var order = long.TryParse(arg, out var number)
                    ? await db.AdOrders.SingleOrDefaultAsync(o => o.Number == number && o.BotId == botId && o.UserId == user.Id, ct)
                    : null;
                Answer(botId, query);
                if (order is not null && AdOrderService.CanWithdraw(order)) await orders.WithdrawAsync(order, ct);
                return;
            }
            case AdPaymentService.PayForAction:
                Answer(botId, query);
                await payments.AssignAsync(botId, user, arg, ct);
                return;
            case AdPaymentService.PayAction:
                Answer(botId, query);
                await payments.ShowAsync(botId, user, arg, ct);
                return;
            case "noop":
                Answer(botId, query);
                return;
        }

        // Everything else acts on the order in the making.
        var draft = await DraftAsync(botId, user.Id, ct);
        var draftCard = draft is null ? null : await db.RateCards.AsNoTracking().SingleOrDefaultAsync(c => c.Id == draft.RateCardId, ct);
        if (draft is null || draftCard is null)
        {
            var profile = await profiles.GetAsync(botId, ct);
            Answer(botId, query, profile.Text(MessageTexts.AdsCancelled));
            return;
        }

        switch (action)
        {
            case "cancel":
                Answer(botId, query);
                await CancelAsync(draft, user, ct);
                return;
            case "skip" or "back" when arg != draft.Step:
                // A button from an earlier step: that step is done.
                Answer(botId, query);
                return;
            case "skip":
                if (!OrderRules.CanSkip(draftCard, arg))
                {
                    Answer(botId, query);
                    return;
                }
                Clear(draft, draftCard, arg);
                draft.Step = OrderRules.Next(draftCard, arg);
                break;
            case "back":
                if (OrderRules.Previous(draftCard, arg) is not { } previous)
                {
                    Answer(botId, query);
                    db.AdOrders.Remove(draft);
                    await ShowCardAsync(botId, user, draftCard, null, ct);
                    return;
                }
                draft.Step = previous;
                break;
            case "blocks" when draft.Step == OrderRules.Blocks:
                if (!int.TryParse(arg, NumberStyles.None, CultureInfo.InvariantCulture, out var blocks) || blocks < 1 ||
                    blocks > (draftCard.MaxBlocks ?? 1) || draftCard.Joins is not { } perBlock)
                {
                    Answer(botId, query);
                    return;
                }
                draft.Blocks = blocks;
                draft.Joins = perBlock * blocks;
                draft.Step = OrderRules.Next(draftCard, OrderRules.Blocks);
                break;
            case "page" when draft.Step == OrderRules.Slots:
                Answer(botId, query);
                await ShowCalendarAsync(draft, draftCard, user, query.Message, null, ct,
                    int.TryParse(arg, NumberStyles.None, CultureInfo.InvariantCulture, out var page) ? page : 0);
                return;
            case "day" when draft.Step == OrderRules.Slots:
                Answer(botId, query);
                await ShowCalendarAsync(draft, draftCard, user, query.Message,
                    DateOnly.TryParseExact(arg, "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day) ? day : null, ct);
                return;
            case "slot" when draft.Step == OrderRules.Slots && Guid.TryParse(arg, out var slotId):
                await ToggleAsync(draft, draftCard, query, slotId, ct);
                return;
            case "done" when draft.Step == OrderRules.Slots && draft.SlotIds.Length > 0:
                if (draft.Kind != AdKind.GateSponsorship && string.IsNullOrEmpty(draft.Text) && draft.MediaFileId is null)
                {
                    // Both were optional and both were skipped: an ad needs one of them.
                    var profile = await profiles.GetAsync(botId, ct);
                    Answer(botId, query);
                    outbox.SendHtml(botId, user.Id, profile.Text(MessageTexts.AdsNeedText), OutboxPriority.Shop, "ad-shop");
                    draft.Step = OrderRules.Steps(draftCard).First(s => s is OrderRules.Text or OrderRules.Media);
                    draft.UpdatedAt = clock.GetUtcNow();
                    await AskAsync(draft, draftCard, user, null, ct);
                    return;
                }
                draft.Step = OrderRules.Preview;
                break;
            case "send" when draft.Step == OrderRules.Preview:
                Answer(botId, query);
                await SendAsync(draft, draftCard, user, ct);
                return;
            case "again":
                Answer(botId, query);
                (draft.Text, draft.Entities, draft.MediaKind, draft.MediaFileId, draft.PreviewFileId, draft.Link) =
                    (null, null, null, null, null, null);
                (draft.ChannelChatId, draft.ChannelTitle, draft.ChannelUsername) = (null, null, null);
                draft.Answers = "[]";
                draft.SlotIds = [];
                draft.Blocks = 1;
                draft.Joins = draftCard.Kind == AdKind.GateSponsorship ? draftCard.Joins : null;
                draft.Step = OrderRules.Next(draftCard, null);
                draft.UpdatedAt = clock.GetUtcNow();
                await AskAsync(draft, draftCard, user, null, ct);
                return;
            default:
                Answer(botId, query);
                return;
        }

        Answer(botId, query);
        draft.UpdatedAt = clock.GetUtcNow();
        await AskAsync(draft, draftCard, user, null, ct);
    }

    private static void Clear(AdOrder order, RateCard card, string step)
    {
        if (step == OrderRules.Text) (order.Text, order.Entities) = (null, null);
        else if (step == OrderRules.Media) (order.MediaKind, order.MediaFileId, order.PreviewFileId) = (null, null, null);
        else if (step == OrderRules.Link) order.Link = null;
        else if (OrderRules.Question(card, step) is { } question) order.Answers = OrderRules.SetAnswer(order.Answers, card, question, null);
    }

    // ── Sending ───────────────────────────────────────────────────────────────────────────────────────────────

    /// <summary>Edits the message the button was under, or sends a new one.</summary>
    private void Show(Guid botId, long chatId, TgMessage? edit, string html, JsonArray? keyboard)
    {
        if (edit is null)
        {
            outbox.SendHtml(botId, chatId, html, OutboxPriority.Shop, "ad-shop", keyboard);
            return;
        }
        var payload = new JsonObject
        {
            ["chat_id"] = edit.Chat.Id,
            ["message_id"] = edit.MessageId,
            ["text"] = html,
            ["parse_mode"] = "HTML",
            ["link_preview_options"] = new JsonObject { ["is_disabled"] = true },
        };
        if (keyboard is not null) payload["reply_markup"] = new JsonObject { ["inline_keyboard"] = keyboard };
        outbox.Enqueue(botId, chatId, "editMessageText", payload, OutboxPriority.Shop, "ad-shop");
    }

    private void Answer(Guid botId, TgCallbackQuery query, string? text = null, bool alert = false)
    {
        var payload = new JsonObject { ["callback_query_id"] = query.Id };
        if (text is not null)
        {
            payload["text"] = text.Length <= 200 ? text : text[..199] + "…";
            payload["show_alert"] = alert;
        }
        outbox.Enqueue(botId, query.From.Id, "answerCallbackQuery", payload, OutboxPriority.Interactive, "callback");
    }

    private static JsonObject Button(string text, string action) => new() { ["text"] = text, ["callback_data"] = CallbackPrefix + action };

    private static JsonArray Row(params JsonObject[] buttons) => new(buttons.Select(b => (JsonNode?)b).ToArray());

    private static JsonArray Nav(BotProfile profile, string step) =>
        Row(Button(profile.Text(MessageTexts.AdsBackButton), $"back:{step}"), Button(profile.Text(MessageTexts.AdsCancelButton), "cancel"));

    private static string ZoneName(TimeZoneInfo zone) => zone.Id.Replace('_', ' ');

    /// <summary>A template whose variables came out empty leaves blank lines behind: two at most, none at the ends.</summary>
    private static string Tidy(string html) => BlankLines().Replace(html, "\n\n").Trim();

    [GeneratedRegex(@"\n{3,}")]
    private static partial Regex BlankLines();
}
