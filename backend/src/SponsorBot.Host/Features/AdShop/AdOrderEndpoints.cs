using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Bots;
using SponsorBot.Data;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Host.Features.Gate;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;
using SponsorBot.Telegram;

namespace SponsorBot.Host.Features.AdShop;

public sealed record OrderRow(Guid Id, long Number, Guid BotId, string BotUsername, long UserId, string Name,
    string? Username, Guid RateCardId, string CardName, AdKind Kind, decimal Price, int SlotCount, decimal Total,
    OrderStatus Status, DateTimeOffset? FirstSlotAt, DateTimeOffset? SubmittedAt, DateTimeOffset? ReviewBy,
    DateTimeOffset? DecidedAt, string? MediaKind, bool HasPreview, string? ChannelTitle, DateTimeOffset CreatedAt,
    decimal Paid, DateTimeOffset? PayBy, decimal? RefundDue, DateTimeOffset? RefundedAt, decimal? TrxRate, decimal? DueOther,
    PayCoin Coin, int Blocks, int? Joins);

/// <summary>
/// Waiting for review and for payment, booked, and owed back; what's in review is worth, what approved orders still owe,
/// and how many reviews run out within three hours.
/// </summary>
/// <summary>The queue's numbers; the sums are per coin, each order counting in its own.</summary>
public sealed record OrderSummary(int Review, int Payment, Money InReview, int ExpiringSoon, int Booked, Money Awaiting,
    int Refunds, Money RefundsDue);

public sealed record OrderList(IReadOnlyList<OrderRow> Orders, OrderSummary Summary);

public sealed record OrderSlot(Guid SlotId, DateTimeOffset StartsAt, BookingState? State);

/// <summary>One booked time running: where and when it went up, its pin and its end, or what holds it up.</summary>
public sealed record RunRow(Guid Id, Guid SlotId, DateTimeOffset StartsAt, AdKind Kind, RunState State, string? ChatTitle,
    string? Link, DateTimeOffset? StartedAt, DateTimeOffset? PinUntil, DateTimeOffset? UnpinnedAt, DateTimeOffset? EndsAt,
    DateTimeOffset? EndedAt, Guid? CampaignId, int? CampaignJoins, int? Audience, int? Reached, string? Problem, bool CanRetry);

/// <summary>An order with everything the review needs, including the ad ready to draw: its HTML and its button's words.</summary>
public sealed record OrderDetail(OrderRow Order, string? Text, string Html, string? Link, string LinkButton,
    long? ChannelChatId, string? ChannelUsername, string GateHtml, string JoinButton, IReadOnlyList<AdAnswer> Answers,
    IReadOnlyList<OrderSlot> Slots, string? RejectReason, string? DecidedByName, DateTimeOffset? ClosedAt, string BotName,
    bool BotHasPhoto, Guid? PostChannelId, string? PostChannelTitle, bool PostChannelHasPhoto,
    IReadOnlyList<PaymentRow> Payments, IReadOnlyList<RunRow> Runs, string? PayTo, string Network, string? RefundNote,
    bool PaymentsReady);

public sealed record SlotOption(Guid Id, DateTimeOffset StartsAt, int Capacity, int Taken, bool Held);

public sealed record RejectInput(string? Reason);

public sealed record OrderSlotsInput(Guid[]? SlotIds);

public sealed record RefundInput(string? Note);

/// <summary>The review queue in the panel: ad orders from the bots, to approve, reject, or move to other times first.</summary>
public static class AdOrderEndpoints
{
    public const long MaxPreviewBytes = 1_000_000;

    public static void MapAdOrders(this RouteGroupBuilder api)
    {
        // Reviewing orders is an operator's work too.
        var manage = WorkspaceEndpoints.OperatePolicy;
        var orders = api.MapGroup("/ad-shop/orders");

        orders.MapGet("/", ListAsync);
        orders.MapGet("/attention", async (SponsorBotDbContext db, CancellationToken ct) => Results.Ok(new
        {
            review = await db.AdOrders.CountAsync(o => o.Status == OrderStatus.Review, ct),
            refunds = await db.AdOrders.CountAsync(o => o.RefundDue > 0 && o.RefundedAt == null, ct),
        }));
        orders.MapGet("/{id:guid}", async (Guid id, SponsorBotDbContext db, BotProfiles profiles, PaymentStore store,
            TimeProvider clock, CancellationToken ct) =>
        {
            var order = await db.AdOrders.AsNoTracking().SingleOrDefaultAsync(o => o.Id == id && o.Status != OrderStatus.Draft, ct);
            return order is null ? NotFound() : Results.Ok(await DetailAsync(db, profiles, store, clock, order, ct));
        });
        orders.MapGet("/{id:guid}/media", MediaAsync);
        orders.MapGet("/{id:guid}/channel-photo", ChannelPhotoAsync);
        orders.MapGet("/{id:guid}/slot-options", SlotOptionsAsync);

        orders.MapPost("/{id:guid}/approve", (Guid id, AdOrderService service, SponsorBotDbContext db, BotProfiles profiles,
            Outbox outbox, HttpContext http, TimeProvider clock, CancellationToken ct) =>
            Act(id, db, profiles, outbox, http, clock, "adshop.order.approve", o => service.ApproveAsync(o, http.User.UserId(), ct), ct))
            .RequireAuthorization(manage);

        orders.MapPost("/{id:guid}/reject", (Guid id, RejectInput input, AdOrderService service, SponsorBotDbContext db,
            BotProfiles profiles, Outbox outbox, HttpContext http, TimeProvider clock, CancellationToken ct) =>
        {
            if (OrderRules.CheckReason(input.Reason) is { } error) return Task.FromResult(new FieldErrors().Check("reason", error).ToResult());
            return Act(id, db, profiles, outbox, http, clock, "adshop.order.reject",
                o => service.RejectAsync(o, input.Reason!, http.User.UserId(), ct), ct);
        }).RequireAuthorization(manage);

        orders.MapPut("/{id:guid}/slots", (Guid id, OrderSlotsInput input, AdOrderService service, SponsorBotDbContext db,
            BotProfiles profiles, Outbox outbox, HttpContext http, TimeProvider clock, CancellationToken ct) =>
            Act(id, db, profiles, outbox, http, clock, "adshop.order.slots",
                o => service.ChangeSlotsAsync(o, input.SlotIds ?? [], ct), ct))
            .RequireAuthorization(manage);

        orders.MapPost("/{id:guid}/refunded", (Guid id, RefundInput input, AdOrderService service, SponsorBotDbContext db,
            BotProfiles profiles, Outbox outbox, HttpContext http, TimeProvider clock, CancellationToken ct) =>
        {
            if (input.Note is { Length: > PaymentRules.MaxNoteLength })
                return Task.FromResult(new FieldErrors().Check("note", Words.T($"Keep it under {PaymentRules.MaxNoteLength} characters.",
                    $"کمتر از {PaymentRules.MaxNoteLength} کاراکتر باشد.")).ToResult());
            return Act(id, db, profiles, outbox, http, clock, "adshop.order.refunded",
                o => service.MarkRefundedAsync(o, input.Note, http.User.UserId(), ct), ct);
        }).RequireAuthorization(manage);

        orders.MapPost("/{id:guid}/payments/{paymentId:guid}/credit", (Guid id, Guid paymentId, AdPaymentService service,
            SponsorBotDbContext db, BotProfiles profiles, Outbox outbox, HttpContext http, TimeProvider clock, CancellationToken ct) =>
            Act(id, db, profiles, outbox, http, clock, "adshop.payment.credit",
                o => service.CreditByHandAsync(o.Id, paymentId, http.User.UserId(), ct), ct))
            .RequireAuthorization(manage);

        orders.MapPost("/{id:guid}/runs/{runId:guid}/retry", (Guid id, Guid runId, AdRunService runs, SponsorBotDbContext db,
            BotProfiles profiles, Outbox outbox, HttpContext http, TimeProvider clock, CancellationToken ct) =>
            Act(id, db, profiles, outbox, http, clock, "adshop.run.retry", async o =>
            {
                var run = await db.AdRuns.SingleOrDefaultAsync(r => r.Id == runId && r.OrderId == o.Id, ct)
                    ?? throw new BotProblem(404, "not_found", Words.T("That time isn't on this order.",
                        "این زمان در این سفارش نیست."));
                await runs.RetryAsync(run, ct);
            }, ct))
            .RequireAuthorization(manage);
    }

    private static async Task<IResult> ListAsync(string? state, Guid? bot, SponsorBotDbContext db, TimeProvider clock,
        CancellationToken ct)
    {
        var query = db.AdOrders.AsNoTracking().Where(o => o.Status != OrderStatus.Draft);
        if (bot is { } botId) query = query.Where(o => o.BotId == botId);
        var all = await query.ToListAsync(ct);
        var now = clock.GetUtcNow();
        var shown = state switch
        {
            "payment" => all.Where(o => o.Status == OrderStatus.Payment),
            "booked" => all.Where(o => o.Status == OrderStatus.Paid),
            "refunds" => all.Where(o => o.OwesRefund),
            "closed" => all.Where(o => o.Status is OrderStatus.Rejected or OrderStatus.Cancelled or OrderStatus.Expired or OrderStatus.Done),
            "all" => all,
            _ => all.Where(o => o.Status == OrderStatus.Review),
        };
        // Waiting ones by their deadline, the rest newest first.
        var ordered = shown.OrderBy(o => o.Status is OrderStatus.Review or OrderStatus.Payment ? 0 : 1)
            .ThenBy(o => o.Status == OrderStatus.Review ? o.ReviewBy : o.Status == OrderStatus.Payment ? o.PayBy : null)
            .ThenByDescending(o => o.SubmittedAt ?? o.CreatedAt)
            .Take(200).ToList();
        var review = all.Where(o => o.Status == OrderStatus.Review).ToList();
        var payment = all.Where(o => o.Status == OrderStatus.Payment).ToList();
        var refunds = all.Where(o => o.OwesRefund).ToList();
        return Results.Ok(new OrderList(await RowsAsync(db, ordered, ct), new OrderSummary(
            review.Count,
            payment.Count,
            Money.Sum(review, o => o.Coin, o => o.Total),
            review.Count(o => o.ReviewBy <= now.AddHours(3)),
            all.Count(o => o.Status == OrderStatus.Paid),
            Money.Sum(payment, o => o.Coin, o => o.Due),
            refunds.Count,
            Money.Sum(refunds, o => o.Coin, o => o.RefundDue ?? 0))));
    }

    internal static async Task<List<OrderRow>> RowsAsync(SponsorBotDbContext db, IReadOnlyList<AdOrder> orders, CancellationToken ct)
    {
        if (orders.Count == 0) return [];
        var bots = await db.Bots.AsNoTracking().ToDictionaryAsync(b => b.Id, b => b.Username, ct);
        var slotIds = orders.SelectMany(o => o.SlotIds).Distinct().ToList();
        var starts = await db.AdSlots.AsNoTracking().Where(s => slotIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, s => s.StartsAt, ct);
        return orders.Select(o => new OrderRow(o.Id, o.Number, o.BotId, bots.GetValueOrDefault(o.BotId, Words.T("removed bot",
            "ربات حذف‌شده")),
            o.UserId, o.UserName, o.Username, o.RateCardId, o.CardName, o.Kind, o.Price, o.SlotCount, o.Total, o.Status,
            o.SlotIds.Select(id => starts.TryGetValue(id, out var at) ? at : (DateTimeOffset?)null).OfType<DateTimeOffset>()
                .Order().Cast<DateTimeOffset?>().FirstOrDefault(),
            o.SubmittedAt, o.ReviewBy, o.DecidedAt, o.MediaKind, o.PreviewFileId is not null, o.ChannelTitle, o.CreatedAt,
            o.Paid, o.PayBy, o.RefundDue, o.RefundedAt, o.TrxRate, o.Status == OrderStatus.Payment ? o.DueOther : null, o.Coin,
            o.Blocks, o.Joins)).ToList();
    }

    private static async Task<OrderDetail> DetailAsync(SponsorBotDbContext db, BotProfiles profiles, PaymentStore store,
        TimeProvider clock, AdOrder order, CancellationToken ct)
    {
        var row = (await RowsAsync(db, [order], ct))[0];
        var profile = await profiles.GetAsync(order.BotId, ct);
        var bot = await db.Bots.AsNoTracking().Where(b => b.Id == order.BotId).Select(b => new { b.Name, b.Id }).SingleAsync(ct);
        var hasPhoto = await db.BotPhotos.AnyAsync(p => p.BotId == order.BotId, ct);
        var ids = order.SlotIds;
        var starts = await db.AdSlots.AsNoTracking().Where(s => ids.Contains(s.Id)).ToDictionaryAsync(s => s.Id, s => s.StartsAt, ct);
        var states = await db.AdBookings.AsNoTracking().Where(b => b.OrderId == order.Id && b.ReleasedAt == null)
            .ToDictionaryAsync(b => b.SlotId, b => b.State, ct);
        var decidedBy = order.DecidedBy is { } by
            ? await db.PanelUsers.Where(u => u.Id == by).Select(u => u.Name).SingleOrDefaultAsync(ct)
            : null;
        // A post runs in the card's channel: the preview says so.
        var card = await db.RateCards.AsNoTracking().Where(c => c.Id == order.RateCardId)
            .Select(c => new { c.ChannelId, c.ChatTitle }).SingleOrDefaultAsync(ct);
        var channel = card?.ChannelId is { } channelId
            ? await db.Channels.AsNoTracking().Where(c => c.Id == channelId).Select(c => new { c.Id, c.Title, c.HasPhoto }).SingleOrDefaultAsync(ct)
            : null;
        var settings = await store.GetAsync(ct);
        var payments = await db.AdPayments.AsNoTracking().Where(p => p.OrderId == order.Id).OrderBy(p => p.SubmittedAt).ToListAsync(ct);
        var runs = await db.AdRuns.AsNoTracking().Where(r => r.OrderId == order.Id).OrderBy(r => r.StartsAt).ToListAsync(ct);
        var campaignIds = runs.Where(r => r.CampaignId is not null).Select(r => r.CampaignId!.Value).ToList();
        var joins = await db.Campaigns.AsNoTracking().Where(c => campaignIds.Contains(c.Id)).ToDictionaryAsync(c => c.Id, c => c.Joins, ct);
        var now = clock.GetUtcNow();
        return new OrderDetail(row, order.Text, TelegramEntities.ToHtml(order.Text, order.Entities), order.Link,
            profile.Text(MessageTexts.AdsLinkButton), order.ChannelChatId, order.ChannelUsername,
            profile.Text(MessageTexts.Gate, ("first_name", ""), ("title", "…"), ("count", 1)),
            profile.Text(MessageTexts.JoinButton, ("channel", order.ChannelTitle ?? Words.In(profile.Lang, "their channel",
                "کانال آن‌ها"))),
            OrderRules.ReadAnswers(order.Answers),
            ids.Where(starts.ContainsKey).Select(id => new OrderSlot(id, starts[id], states.TryGetValue(id, out var s) ? s : null))
                .OrderBy(s => s.StartsAt).ToList(),
            order.RejectReason, decidedBy, order.ClosedAt, bot.Name, hasPhoto,
            order.Kind == AdKind.ChannelPost ? channel?.Id : null,
            order.Kind == AdKind.ChannelPost ? channel?.Title ?? card?.ChatTitle : null,
            order.Kind == AdKind.ChannelPost && channel?.HasPhoto == true,
            payments.Select(AdPaymentEndpoints.ToRow).ToList(),
            runs.Select(r => new RunRow(r.Id, r.SlotId, r.StartsAt, r.Kind, r.State, r.ChatTitle,
                r.Kind == AdKind.ChannelPost ? RunRules.PostLink(r.ChatId, r.ChatUsername, r.MessageId) : null,
                r.StartedAt, r.PinUntil, r.UnpinnedAt, r.EndsAt, r.EndedAt, r.CampaignId,
                r.CampaignId is { } c && joins.TryGetValue(c, out var j) ? j : null, r.Audience, r.Reached, Stored.Show(r.Problem),
                r.State == RunState.Scheduled && r.StartsAt <= now)).ToList(),
            order.PayTo, settings.Network, order.RefundNote, settings.Ready);
    }

    /// <summary>A still of the ad's picture (the photo, or the video's thumbnail), fetched from Telegram once and kept.</summary>
    /// <summary>
    /// The picture of the channel an order is about: a post's channel (stored with the channel), or the advertiser's
    /// channel of a sponsorship: stored once its campaign is in the gate, before that asked of Telegram through the
    /// order's bot and kept in memory for a few hours. None: 404, and the panel shows the channel's initials.
    /// </summary>
    private static async Task<IResult> ChannelPhotoAsync(Guid id, SponsorBotDbContext db, BotDirectory directory, TelegramApi api,
        IMemoryCache cache, HttpContext http, CancellationToken ct)
    {
        var order = await db.AdOrders.AsNoTracking().Where(o => o.Id == id)
            .Select(o => new { o.BotId, o.Kind, o.RateCardId, o.ChannelChatId }).SingleOrDefaultAsync(ct);
        if (order is null) return Results.NotFound();
        http.Response.Headers.CacheControl = "private, max-age=3600";

        Guid? stored = null;
        if (order.Kind == AdKind.ChannelPost)
            stored = await db.RateCards.AsNoTracking().Where(c => c.Id == order.RateCardId).Select(c => c.ChannelId).SingleOrDefaultAsync(ct);
        else if (order.ChannelChatId is { } chatId)
            stored = await db.Channels.AsNoTracking().Where(c => c.ChatId == chatId && c.HasPhoto).Select(c => (Guid?)c.Id)
                .FirstOrDefaultAsync(ct);
        if (stored is { } channelId && await db.ChannelPhotos.AsNoTracking().SingleOrDefaultAsync(p => p.ChannelId == channelId, ct) is { } photo)
            return Results.File(photo.Data, photo.ContentType, lastModified: photo.UpdatedAt);
        if (order.Kind != AdKind.GateSponsorship || order.ChannelChatId is not { } chat) return Results.NotFound();

        var key = $"order-channel-photo:{order.BotId}:{chat}";
        if (!cache.TryGetValue(key, out (byte[] Data, string Type)? found))
        {
            found = null;
            if (await directory.GetAsync(order.BotId, ct) is { } bot)
            {
                try
                {
                    var info = await api.GetChatAsync(bot.Token, chat.ToString(CultureInfo.InvariantCulture), ct);
                    if (info.Photo is { } picture)
                    {
                        var file = await api.GetFileAsync(bot.Token, picture.SmallFileId, ct);
                        if (file.FilePath is not null)
                            found = (await api.DownloadFileAsync(bot.Token, file.FilePath, ChannelService.MaxPhotoBytes, ct),
                                file.FilePath.EndsWith(".png", StringComparison.OrdinalIgnoreCase) ? "image/png" : "image/jpeg");
                    }
                }
                catch (TelegramException)
                {
                    // The bot left the channel, or Telegram is away: the initials will do.
                }
            }
            cache.Set(key, found, new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = TimeSpan.FromHours(found is null ? 1 : 6) });
        }
        return found is { } image ? Results.File(image.Data, image.Type) : Results.NotFound();
    }

    private static async Task<IResult> MediaAsync(Guid id, SponsorBotDbContext db, BotDirectory directory, TelegramApi api,
        TimeProvider clock, HttpContext http, ILoggerFactory logs, CancellationToken ct)
    {
        var cached = await db.AdOrderMedia.AsNoTracking().SingleOrDefaultAsync(m => m.OrderId == id, ct);
        if (cached is null)
        {
            var order = await db.AdOrders.AsNoTracking().SingleOrDefaultAsync(o => o.Id == id, ct);
            if (order?.PreviewFileId is not { } fileId || await directory.GetAsync(order.BotId, ct) is not { } bot) return Results.NotFound();
            try
            {
                var file = await api.GetFileAsync(bot.Token, fileId, ct);
                if (file.FilePath is null) return Results.NotFound();
                var bytes = await api.DownloadFileAsync(bot.Token, file.FilePath, MaxPreviewBytes, ct);
                var type = Path.GetExtension(file.FilePath).ToLowerInvariant() switch
                {
                    ".png" => "image/png",
                    ".webp" => "image/webp",
                    _ => "image/jpeg",
                };
                cached = new AdOrderMedia { OrderId = id, Data = bytes, ContentType = type, FetchedAt = clock.GetUtcNow() };
                db.AdOrderMedia.Add(cached);
                await db.SaveChangesAsync(ct);
            }
            catch (TelegramException ex)
            {
                logs.CreateLogger("AdOrders").LogInformation("Order {Id}: its picture couldn't be fetched: {Error}", id, ex.Description);
                return Results.NotFound();
            }
            catch (DbUpdateException)
            {
                // Two requests fetched it at once: the other one kept it.
            }
        }
        if (cached is null) return Results.NotFound();
        http.Response.Headers.CacheControl = "private, max-age=3600";
        return Results.File(cached.Data, cached.ContentType);
    }

    /// <summary>
    /// The times an order could move to: every future slot of its card with room (the owner isn't held to the lead
    /// time or the horizon), and the ones it holds now.
    /// </summary>
    private static async Task<IResult> SlotOptionsAsync(Guid id, SponsorBotDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var order = await db.AdOrders.AsNoTracking().SingleOrDefaultAsync(o => o.Id == id, ct);
        if (order is null) return NotFound();
        var now = clock.GetUtcNow();
        var held = await db.AdBookings.Where(b => b.OrderId == id && b.ReleasedAt == null).Select(b => b.SlotId).ToListAsync(ct);
        var cardId = order.RateCardId;
        var slots = await db.AdSlots.AsNoTracking()
            .Where(s => !s.Removed && s.StartsAt > now && s.RateCardIds.Contains(cardId) && (s.Taken < s.Capacity || held.Contains(s.Id)))
            .OrderBy(s => s.StartsAt).Take(400).ToListAsync(ct);
        var first = slots.FirstOrDefault()?.StartsAt ?? now;
        var last = slots.LastOrDefault()?.StartsAt ?? now;
        var blocks = await db.AdBlocks.AsNoTracking().Where(b => b.EndsAt > first && b.StartsAt <= last).ToListAsync(ct);
        return Results.Ok(slots.Where(s => held.Contains(s.Id) || !blocks.Any(b => b.Covers(s.StartsAt)))
            .Select(s => new SlotOption(s.Id, s.StartsAt, s.Capacity, s.Taken, held.Contains(s.Id))).ToList());
    }

    /// <summary>Loads the order, runs the decision, audits it, saves, wakes the bot's sender, and answers with the order.</summary>
    private static Task<IResult> Act(Guid id, SponsorBotDbContext db, BotProfiles profiles, Outbox outbox, HttpContext http,
        TimeProvider clock, string action, Func<AdOrder, Task> run, CancellationToken ct) => BotsEndpoints.Run(async () =>
    {
        var order = await db.AdOrders.SingleOrDefaultAsync(o => o.Id == id && o.Status != OrderStatus.Draft, ct);
        if (order is null) return NotFound();
        await run(order);
        Audit.Add(db, http, clock, action, target: order.Id.ToString(),
            data: new { order.Number, order.Status, order.SlotCount, order.Total, order.RejectReason });
        await db.SaveChangesAsync(ct);
        await outbox.FlushAsync(ct);
        return Results.Ok(await DetailAsync(db, profiles, http.RequestServices.GetRequiredService<PaymentStore>(), clock, order, ct));
    });

    private static IResult NotFound() => ApiResults.Error(404, "not_found", Words.T("That order doesn't exist any more.",
        "این سفارش دیگر وجود ندارد."));
}
