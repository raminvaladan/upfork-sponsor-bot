using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Bots;
using SponsorBot.Data;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Host.Features.Queue;

namespace SponsorBot.Host.Features.AdShop;

/// <summary>Whether an order went for review, and if not, which of its slots were gone.</summary>
public sealed record SubmitResult(bool Sent, IReadOnlyList<Guid> Gone);

/// <summary>
/// An order's life after it is put together: sent for review (its slots held), approved (held while it is paid, with
/// the payment details sent), rejected with a reason, withdrawn, its slots changed by the owner, or expired when nobody
/// reviewed it, or the advertiser didn't pay it, in time. Every turn is told to the advertiser by the bot.
/// </summary>
public sealed class AdOrderService(SponsorBotDbContext db, AdCalendar calendar, AdNotices notices, PaymentStore payments,
    TrxRates rates, Outbox outbox, TimeProvider clock, ILogger<AdOrderService> logger)
{
    /// <summary>An order can't be approved when its first time is closer than this: there'd be no time to pay.</summary>
    public static readonly TimeSpan MinTimeToPay = TimeSpan.FromMinutes(5);

    /// <summary>Holds the draft's slots and puts it in the review queue. Nothing is held if any slot was taken meanwhile.</summary>
    public async Task<SubmitResult> SubmitAsync(AdOrder order, RateCard card, CancellationToken ct)
    {
        var (settings, _) = await calendar.ContextAsync(ct);
        var now = clock.GetUtcNow();
        var reviewBy = await ReviewByAsync(order.SlotIds, now, settings.ReviewHours, ct);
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
        order.Total = order.Price * order.SlotCount * order.Blocks;
        order.UpdatedAt = now;
        // Held for the review time, or less when the first time comes sooner.
        await notices.SendAsync(order, MessageTexts.AdsSent, ct, ("hours", Math.Max(1, (int)(reviewBy - now).TotalHours)));
        logger.LogInformation("Order #{Number} sent for review: {Card} × {Count}", order.Number, order.CardName, order.SlotCount);
        return new SubmitResult(true, []);
    }

    /// <summary>The review deadline: the review time from <paramref name="from"/>, but never after the order's first time.</summary>
    private async Task<DateTimeOffset> ReviewByAsync(Guid[] slotIds, DateTimeOffset from, int hours, CancellationToken ct)
    {
        var first = await FirstTimeAsync(slotIds, ct);
        var by = from.AddHours(hours);
        return first is { } f && f < by ? f : by;
    }

    private async Task<DateTimeOffset?> FirstTimeAsync(Guid[] slotIds, CancellationToken ct) =>
        await db.AdSlots.Where(s => slotIds.Contains(s.Id)).MinAsync(s => (DateTimeOffset?)s.StartsAt, ct);

    /// <summary>
    /// Approves an order waiting for review: its slots stay held for the payment window (never past its first time),
    /// and the bot sends the approval, then the payment details.
    /// </summary>
    public async Task ApproveAsync(AdOrder order, Guid? by, CancellationToken ct)
    {
        if (order.Status != OrderStatus.Review)
            throw new BotProblem(409, "invalid", Words.T("Only an order waiting for review can be approved.",
                "فقط سفارشی که منتظر بررسی است تأیید می‌شود."));
        var settings = await payments.GetAsync(ct);
        if (!settings.Ready)
            throw new BotProblem(400, "no_payments", Words.T("Set the TRON address that takes payments first (Ad shop → Payments).",
                "اول آدرس TRON دریافت پرداخت را تعیین کنید (فروشگاه تبلیغات ← پرداخت‌ها)."));
        var now = clock.GetUtcNow();
        var first = await FirstTimeAsync(order.SlotIds, ct);
        if (first is { } f && f - now < MinTimeToPay)
            throw new BotProblem(409, "too_late", Words.T("Its first time is too close to pay for. Move it to a later time first.",
                "اولین زمانش برای پرداخت خیلی نزدیک است. اول آن را به زمانی دیرتر ببرید."));

        order.PayBy = PaymentRules.PayBy(now, TimeSpan.FromMinutes(settings.WindowMinutes), first);
        order.PayTo = settings.Address;
        // The TRX price is locked now: the bot quotes the other coin at it, and payments in it count at it. A card priced
        // in TRX always takes TRX; its USDT quote needs a price.
        order.TrxRate = await rates.RateAsync(order.Coin == PayCoin.Trx ? settings with { AcceptTrx = true } : settings, ct);
        await calendar.SetOrderStateAsync(order.Id, BookingState.Payment, order.PayBy, ct);
        order.Status = OrderStatus.Payment;
        order.DecidedAt = now;
        order.DecidedBy = by;
        order.UpdatedAt = now;
        var zone = (await calendar.ContextAsync(ct)).Zone;
        await notices.SendAsync(order, MessageTexts.AdsApproved, ct,
            ("count", order.SlotCount), ("slots", await notices.SlotLinesAsync(order, zone, ct)), ("total", AdShopText.Usdt(order.Total)));
        await notices.PaymentAsync(order, ct);
    }

    /// <summary>
    /// Rejects an order with a reason the bot passes on, and frees its slots. What was already paid for it is owed back.
    /// </summary>
    public async Task RejectAsync(AdOrder order, string reason, Guid? by, CancellationToken ct)
    {
        if (order.Status is not (OrderStatus.Review or OrderStatus.Payment))
            throw new BotProblem(409, "invalid", Words.T("This order isn't waiting for anything any more.",
                "این سفارش دیگر منتظر چیزی نیست."));
        var now = clock.GetUtcNow();
        await calendar.ReleaseOrderAsync(order.Id, ReleaseReason.Rejected, ct);
        order.Status = OrderStatus.Rejected;
        order.RejectReason = reason.Trim();
        order.DecidedAt = now;
        order.DecidedBy = by;
        order.ClosedAt = now;
        order.PayBy = null;
        order.UpdatedAt = now;
        await notices.SendAsync(order, MessageTexts.AdsRejected, ct, ("reason", order.RejectReason));
        await OweBackAsync(order, order.Paid, ct);
    }

    /// <summary>
    /// The advertiser takes back an order still waiting for review, or approved and not paid at all; its slots are freed.
    /// </summary>
    public async Task WithdrawAsync(AdOrder order, CancellationToken ct)
    {
        if (!CanWithdraw(order)) throw new BotProblem(409, "invalid", Words.T("Only an order in review, or not paid at all, can be withdrawn.",
            "فقط سفارشی که در حال بررسی است، یا اصلاً پرداخت نشده، پس گرفته می‌شود."));
        var now = clock.GetUtcNow();
        await calendar.ReleaseOrderAsync(order.Id, ReleaseReason.Cancelled, ct);
        order.Status = OrderStatus.Cancelled;
        order.ClosedAt = now;
        order.PayBy = null;
        order.UpdatedAt = now;
        await notices.SendAsync(order, MessageTexts.AdsWithdrawn, ct);
    }

    public static bool CanWithdraw(AdOrder order) =>
        order.Status == OrderStatus.Review || order is { Status: OrderStatus.Payment, Paid: 0 };

    /// <summary>
    /// The owner moves an order to other slots before approving it: new ones are held (the owner may use any free slot
    /// of the card, inside the lead time or past the horizon too), dropped ones freed, and the total follows.
    /// </summary>
    public async Task ChangeSlotsAsync(AdOrder order, IReadOnlyCollection<Guid> slotIds, CancellationToken ct)
    {
        if (order.Status != OrderStatus.Review)
            throw new BotProblem(409, "invalid", Words.T("Only an order waiting for review can move to other times.",
                "فقط سفارشی که منتظر بررسی است به زمان‌های دیگر منتقل می‌شود."));
        var wanted = slotIds.Distinct().ToList();
        if (wanted.Count == 0) throw new BotProblem(400, "invalid", Words.T("Keep at least one time.",
            "دست‌کم یک زمان نگه دارید."), "slotIds");
        var held = await db.AdBookings.Where(b => b.OrderId == order.Id && b.ReleasedAt == null)
            .Select(b => new { b.Id, b.SlotId }).ToListAsync(ct);
        var (settings, _) = await calendar.ContextAsync(ct);

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        order.ReviewBy = await ReviewByAsync(wanted.ToArray(), order.SubmittedAt ?? clock.GetUtcNow(), settings.ReviewHours, ct);
        var add = wanted.Where(id => held.All(h => h.SlotId != id)).ToList();
        if (add.Count > 0)
            await calendar.HoldAsync(add, order.RateCardId, BookingState.Review, order.ReviewBy, order.Id, null, byOwner: true, ct);
        foreach (var drop in held.Where(h => !wanted.Contains(h.SlotId)))
            await calendar.ReleaseAsync(drop.Id, ReleaseReason.Freed, ct);
        await calendar.SetOrderStateAsync(order.Id, BookingState.Review, order.ReviewBy, ct);
        order.SlotIds = wanted.ToArray();
        order.SlotCount = wanted.Count;
        order.Total = order.Price * wanted.Count;
        order.UpdatedAt = clock.GetUtcNow();
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
    }

    /// <summary>The owner sent a refund back: noted on the order, and the bot tells the advertiser.</summary>
    public async Task MarkRefundedAsync(AdOrder order, string? note, Guid? by, CancellationToken ct)
    {
        if (!order.OwesRefund) throw new BotProblem(409, "invalid", Words.T("Nothing is owed back on this order.",
            "در این سفارش بازپرداختی مانده نیست."));
        var now = clock.GetUtcNow();
        order.RefundedAt = now;
        order.RefundedBy = by;
        order.RefundNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        order.UpdatedAt = now;
        await notices.SendAsync(order, MessageTexts.AdsRefunded, ct,
            ("amount", AdShopText.Exact(order.RefundDue!.Value)), ("note", order.RefundNote));
    }

    /// <summary>Adds to what the owner owes back on an order (and tells the advertiser), when it's more than nothing.</summary>
    public async Task OweBackAsync(AdOrder order, decimal amount, CancellationToken ct, bool tell = true)
    {
        if (amount <= 0) return;
        order.RefundDue = (order.RefundDue ?? 0) + amount;
        order.RefundedAt = null;
        if (tell) await notices.RefundDueAsync(order, amount, ct);
    }

    /// <summary>
    /// The clock's part: orders nobody reviewed in time expire, approved orders not paid in time expire (what they paid
    /// is owed back), people paying in parts are reminded before the time runs out, and drafts left alone for a day are
    /// dropped. Returns how many orders expired.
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
            await notices.SendAsync(order, MessageTexts.AdsExpired, ct);
            logger.LogInformation("Order #{Number} expired unreviewed", order.Number);
        }

        // A payment still being looked up when the time ran out was sent in time: wait for its answer first.
        var unpaid = await db.AdOrders
            .Where(o => o.Status == OrderStatus.Payment && o.PayBy <= now &&
                        !db.AdPayments.Any(p => p.OrderId == o.Id && p.State == PaymentState.Checking))
            .OrderBy(o => o.PayBy).Take(200).ToListAsync(ct);
        foreach (var order in unpaid)
        {
            await calendar.ReleaseOrderAsync(order.Id, ReleaseReason.Expired, ct);
            order.Status = OrderStatus.Expired;
            order.ClosedAt = now;
            order.PayBy = null;
            order.UpdatedAt = now;
            await notices.SendAsync(order, MessageTexts.AdsPayExpired, ct);
            await OweBackAsync(order, order.Paid, ct);
            logger.LogInformation("Order #{Number} expired unpaid ({Paid} of {Total} USDT paid)", order.Number, order.Paid, order.Total);
        }

        var partial = await db.AdOrders
            .Where(o => o.Status == OrderStatus.Payment && o.Paid > 0 && o.PayBy > now && o.Reminders < PaymentRules.RemindAt.Length)
            .ToListAsync(ct);
        if (partial.Count > 0)
        {
            var settings = await payments.GetAsync(ct);
            var zone = (await calendar.ContextAsync(ct)).Zone;
            foreach (var order in partial)
            {
                if (PaymentRules.ReminderDue(now, order.PayBy!.Value, order.Reminders, order.LastPaidAt) is not { } mark) continue;
                order.Reminders = mark + 1;
                var lang = await notices.LangAsync(order, ct);
                await notices.SendAsync(order, MessageTexts.AdsPayReminder, ct,
                    ("due", AdShopText.Exact(order.Due)), ("paid", AdShopText.Exact(order.Paid)), ("total", AdShopText.Exact(order.Total)),
                    ("deadline", AdShopText.When(order.PayBy.Value, zone, lang)), ("left", AdShopText.Left(order.PayBy.Value - now, lang)),
                    ("address", settings.Address), ("or_coin", AdShopText.OrOther(order, lang)));
            }
        }

        var stale = now - OrderRules.DraftLifetime;
        await db.AdOrders.Where(o => o.Status == OrderStatus.Draft && o.UpdatedAt < stale).ExecuteDeleteAsync(ct);
        var forgotten = now - PaymentRules.UnassignedLifetime;
        await db.AdPayments.Where(p => p.State == PaymentState.Unassigned && p.SubmittedAt < forgotten).ExecuteDeleteAsync(ct);
        await db.SaveChangesAsync(ct);
        await outbox.FlushAsync(ct);
        return due.Count + unpaid.Count;
    }
}
