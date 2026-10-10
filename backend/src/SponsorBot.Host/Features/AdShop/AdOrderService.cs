using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Queue;
using SponsorBot.Data;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Host.Features.Gate;
using SponsorBot.Host.Features.Queue;

namespace SponsorBot.Host.Features.AdShop;

/// <summary>Whether an order went for review, and if not, which of its slots were gone.</summary>
public sealed record SubmitResult(bool Sent, IReadOnlyList<Guid> Gone);

/// <summary>
/// An order's life after it is put together: sent for review (its slots held), approved (held until it is paid, phase
/// 8), rejected with a reason, withdrawn, its slots changed by the owner, or expired when nobody reviewed it in time.
/// Every turn is told to the advertiser by the bot, in the bot's own (editable) words.
/// </summary>
public sealed class AdOrderService(SponsorBotDbContext db, AdCalendar calendar, Outbox outbox, BotProfiles profiles,
    TimeProvider clock, ILogger<AdOrderService> logger)
{
    /// <summary>Holds the draft's slots and puts it in the review queue. Nothing is held if any slot was taken meanwhile.</summary>
    public async Task<SubmitResult> SubmitAsync(AdOrder order, RateCard card, CancellationToken ct)
    {
        var (settings, _) = await calendar.ContextAsync(ct);
        var now = clock.GetUtcNow();
        var reviewBy = now.AddHours(settings.ReviewHours);
        try
        {
            await calendar.HoldAsync(order.SlotIds, card.Id, BookingState.Review, reviewBy, order.Id, null, byOwner: false, ct);
        }
        catch (BotProblem problem)
        {
            var free = (await calendar.FreeSlotsAsync(card.Id, null, null, ct)).Select(s => s.Id).ToHashSet();
            logger.LogInformation("Order #{Number} couldn't hold its slots: {Problem}", order.Number, problem.Message);
            return new SubmitResult(false, order.SlotIds.Where(id => !free.Contains(id)).ToList());
        }

        order.Status = OrderStatus.Review;
        order.Step = null;
        order.SubmittedAt = now;
        order.ReviewBy = reviewBy;
        order.SlotCount = order.SlotIds.Length;
        order.Total = order.Price * order.SlotCount;
        order.UpdatedAt = now;
        await NotifyAsync(order, MessageTexts.AdsSent, ct, ("hours", settings.ReviewHours));
        logger.LogInformation("Order #{Number} sent for review: {Card} × {Count}", order.Number, order.CardName, order.SlotCount);
        return new SubmitResult(true, []);
    }

    /// <summary>Approves an order waiting for review: its slots stay held while it is paid (phase 8 sets the payment window).</summary>
    public async Task ApproveAsync(AdOrder order, Guid? by, CancellationToken ct)
    {
        if (order.Status != OrderStatus.Review)
            throw new BotProblem(409, "invalid", "Only an order waiting for review can be approved.");
        var now = clock.GetUtcNow();
        await calendar.SetOrderStateAsync(order.Id, BookingState.Payment, null, ct);
        order.Status = OrderStatus.Payment;
        order.DecidedAt = now;
        order.DecidedBy = by;
        order.UpdatedAt = now;
        var zone = (await calendar.ContextAsync(ct)).Zone;
        await NotifyAsync(order, MessageTexts.AdsApproved, ct,
            ("count", order.SlotCount), ("slots", await SlotLinesAsync(order, zone, ct)), ("total", AdShopText.Usdt(order.Total)));
    }

    /// <summary>Rejects an order with a reason the bot passes on, and frees its slots.</summary>
    public async Task RejectAsync(AdOrder order, string reason, Guid? by, CancellationToken ct)
    {
        if (order.Status is not (OrderStatus.Review or OrderStatus.Payment))
            throw new BotProblem(409, "invalid", "This order isn't waiting for anything any more.");
        var now = clock.GetUtcNow();
        await calendar.ReleaseOrderAsync(order.Id, ReleaseReason.Rejected, ct);
        order.Status = OrderStatus.Rejected;
        order.RejectReason = reason.Trim();
        order.DecidedAt = now;
        order.DecidedBy = by;
        order.ClosedAt = now;
        order.UpdatedAt = now;
        await NotifyAsync(order, MessageTexts.AdsRejected, ct, ("reason", order.RejectReason));
    }

    /// <summary>The advertiser takes back an order still waiting for review; its slots are freed.</summary>
    public async Task WithdrawAsync(AdOrder order, CancellationToken ct)
    {
        if (order.Status != OrderStatus.Review) throw new BotProblem(409, "invalid", "Only an order in review can be withdrawn.");
        var now = clock.GetUtcNow();
        await calendar.ReleaseOrderAsync(order.Id, ReleaseReason.Cancelled, ct);
        order.Status = OrderStatus.Cancelled;
        order.ClosedAt = now;
        order.UpdatedAt = now;
        await NotifyAsync(order, MessageTexts.AdsWithdrawn, ct);
    }

    /// <summary>
    /// The owner moves an order to other slots before approving it: new ones are held (the owner may use any free slot
    /// of the card, inside the lead time or past the horizon too), dropped ones freed, and the total follows.
    /// </summary>
    public async Task ChangeSlotsAsync(AdOrder order, IReadOnlyCollection<Guid> slotIds, CancellationToken ct)
    {
        if (order.Status != OrderStatus.Review)
            throw new BotProblem(409, "invalid", "Only an order waiting for review can move to other times.");
        var wanted = slotIds.Distinct().ToList();
        if (wanted.Count == 0) throw new BotProblem(400, "invalid", "Keep at least one time.", "slotIds");
        var held = await db.AdBookings.Where(b => b.OrderId == order.Id && b.ReleasedAt == null)
            .Select(b => new { b.Id, b.SlotId }).ToListAsync(ct);

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var add = wanted.Where(id => held.All(h => h.SlotId != id)).ToList();
        if (add.Count > 0)
            await calendar.HoldAsync(add, order.RateCardId, BookingState.Review, order.ReviewBy, order.Id, null, byOwner: true, ct);
        foreach (var drop in held.Where(h => !wanted.Contains(h.SlotId)))
            await calendar.ReleaseAsync(drop.Id, ReleaseReason.Freed, ct);
        order.SlotIds = wanted.ToArray();
        order.SlotCount = wanted.Count;
        order.Total = order.Price * wanted.Count;
        order.UpdatedAt = clock.GetUtcNow();
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
    }

    /// <summary>
    /// The clock's part: orders nobody reviewed in time expire (their slots freed, the advertiser told), and drafts
    /// left alone for a day are dropped. Returns how many orders expired.
    /// </summary>
    public async Task<int> TickAsync(CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var due = await db.AdOrders.Where(o => o.Status == OrderStatus.Review && o.ReviewBy <= now)
            .OrderBy(o => o.ReviewBy).Take(200).ToListAsync(ct);
        foreach (var order in due)
        {
            await calendar.ReleaseOrderAsync(order.Id, ReleaseReason.Expired, ct);
            order.Status = OrderStatus.Expired;
            order.ClosedAt = now;
            order.UpdatedAt = now;
            await NotifyAsync(order, MessageTexts.AdsExpired, ct);
            logger.LogInformation("Order #{Number} expired unreviewed", order.Number);
        }
        var stale = now - OrderRules.DraftLifetime;
        await db.AdOrders.Where(o => o.Status == OrderStatus.Draft && o.UpdatedAt < stale).ExecuteDeleteAsync(ct);
        await db.SaveChangesAsync(ct);
        await outbox.FlushAsync(ct);
        return due.Count;
    }

    /// <summary>The order's times, a line each, in the workspace's zone.</summary>
    public async Task<string> SlotLinesAsync(AdOrder order, TimeZoneInfo zone, CancellationToken ct)
    {
        var ids = order.SlotIds;
        var times = await db.AdSlots.Where(s => ids.Contains(s.Id)).Select(s => s.StartsAt).ToListAsync(ct);
        return AdShopText.Lines(times, zone);
    }

    /// <summary>Tells the advertiser, through the order's bot, in that bot's words. Saved with the caller's changes.</summary>
    private async Task NotifyAsync(AdOrder order, string key, CancellationToken ct, params (string Name, object? Value)[] values)
    {
        var profile = await profiles.GetAsync(order.BotId, ct);
        var firstName = await db.BotUsers.Where(u => u.BotId == order.BotId && u.UserId == order.UserId)
            .Select(u => u.FirstName).SingleOrDefaultAsync(ct) ?? order.UserName;
        var text = profile.Text(key, [("first_name", firstName), ("order", order.Number), ("card", order.CardName), .. values]);
        outbox.SendHtml(order.BotId, order.UserId, text, OutboxPriority.Shop, "ad-order");
    }
}
