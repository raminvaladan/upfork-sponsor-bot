using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Queue;
using SponsorBot.Data;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Host.Features.Gate;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Host.Infrastructure;
using SponsorBot.Telegram;
using SponsorBot.Tron;

namespace SponsorBot.Host.Features.AdShop;

/// <summary>
/// Paying for approved orders. The advertiser sends the bot a transaction hash; it's looked up on TRON through TronGrid
/// (again and again while the network hasn't confirmed it) and checked against every rule: confirmed and successful,
/// the network's USDT or (where the order takes it) TRX, to the address the order showed, after the approval, never
/// used before. What it brought is added to the order, TRX at the order's locked rate: paid in full books the order
/// and schedules its runs; paid in part starts the grace for the rest.
/// </summary>
public sealed class AdPaymentService(SponsorBotDbContext db, AdCalendar calendar, AdNotices notices, AdOrderService orders,
    AdRunService runs, PaymentStore store, TronGridClient tron, TrxRates rates, BotProfiles profiles, Outbox outbox,
    Signals signals, TimeProvider clock, ILogger<AdPaymentService> logger)
{
    public const string PayForAction = "payfor";

    public const string PayAction = "pay";

    // ── In the bot ──────────────────────────────────────────────────────────────────────────────────────────────

    /// <summary>
    /// A message from someone with an order waiting for payment: a transaction hash goes to be checked; anything else
    /// gets a reminder of how to pay. False when they have nothing to pay (the message is someone else's business).
    /// </summary>
    public async Task<bool> OnMessageAsync(Guid botId, TgUser user, string? text, CancellationToken ct)
    {
        var waiting = await db.AdOrders.Where(o => o.BotId == botId && o.UserId == user.Id && o.Status == OrderStatus.Payment)
            .OrderBy(o => o.Number).ToListAsync(ct);
        if (waiting.Count == 0) return false;
        var profile = await profiles.GetAsync(botId, ct);

        var txid = TransactionIds.Find(text);
        if (txid is null)
        {
            if (string.IsNullOrWhiteSpace(text) || text.TrimStart().StartsWith('/')) return false;
            var first = waiting[0];
            var zone = (await calendar.ContextAsync(ct)).Zone;
            var settings = await store.GetAsync(ct);
            await notices.SendAsync(first, MessageTexts.AdsPayHint, ct, ("due", AdShopText.Exact(first.Due)),
                ("or_coin", AdShopText.OrOther(first, profile.Lang)),
                ("address", first.PayTo ?? settings.Address), ("deadline", first.PayBy is { } by ? AdShopText.When(by, zone, profile.Lang) : ""));
            return true;
        }

        var existing = await db.AdPayments.AsNoTracking().FirstOrDefaultAsync(p => p.Txid == txid && p.State != PaymentState.Rejected, ct);
        if (existing is not null)
        {
            var mine = existing.UserId == user.Id && existing.BotId == botId;
            var key = !mine || existing.State == PaymentState.Credited ? MessageTexts.AdsPayUsed : MessageTexts.AdsPayChecking;
            if (mine && existing.State == PaymentState.Unassigned) await AskWhichAsync(botId, user, existing.Id, waiting, profile, ct);
            else outbox.SendHtml(botId, user.Id, profile.Text(key, ("order", existing.OrderNumber ?? waiting[0].Number), ("txid", txid)),
                OutboxPriority.Shop, AdNotices.Purpose);
            return true;
        }

        var network = (await store.GetAsync(ct)).Network;
        var now = clock.GetUtcNow();
        var payment = new AdPayment
        {
            BotId = botId,
            UserId = user.Id,
            Txid = txid,
            Network = network,
            State = waiting.Count == 1 ? PaymentState.Checking : PaymentState.Unassigned,
            OrderId = waiting.Count == 1 ? waiting[0].Id : null,
            OrderNumber = waiting.Count == 1 ? waiting[0].Number : null,
            SubmittedAt = now,
            NextCheckAt = now,
        };
        db.AdPayments.Add(payment);
        if (payment.State == PaymentState.Unassigned)
        {
            await AskWhichAsync(botId, user, payment.Id, waiting, profile, ct);
            return true;
        }
        await notices.SendAsync(waiting[0], MessageTexts.AdsPayChecking, ct, ("txid", txid));
        signals.Pulse(Signals.Payments);
        return true;
    }

    private Task AskWhichAsync(Guid botId, TgUser user, Guid paymentId, List<AdOrder> waiting, BotProfile profile, CancellationToken ct)
    {
        var rows = new JsonArray();
        foreach (var order in waiting.Take(8))
            rows.Add(new JsonArray(new JsonObject
            {
                ["text"] = profile.Text(MessageTexts.AdsPayForButton, ("order", order.Number), ("amount", AdShopText.Exact(order.Due)),
                    ("coin", PaymentRules.Name(order.Coin))),
                ["callback_data"] = $"{AdDesk.CallbackPrefix}{PayForAction}:{paymentId:N}:{order.Number}",
            }));
        outbox.SendHtml(botId, user.Id, profile.Text(MessageTexts.AdsPayWhich), OutboxPriority.Shop, AdNotices.Purpose, rows);
        return Task.CompletedTask;
    }

    /// <summary>The advertiser said which order a payment is for (a tap on one of the "which order" buttons).</summary>
    public async Task AssignAsync(Guid botId, TgUser user, string arg, CancellationToken ct)
    {
        var parts = arg.Split(':');
        if (parts.Length != 2 || !Guid.TryParse(parts[0], out var paymentId) || !long.TryParse(parts[1], out var number)) return;
        var payment = await db.AdPayments.SingleOrDefaultAsync(p => p.Id == paymentId && p.BotId == botId && p.UserId == user.Id &&
                                                                    p.State == PaymentState.Unassigned, ct);
        var order = await db.AdOrders.SingleOrDefaultAsync(o => o.Number == number && o.BotId == botId && o.UserId == user.Id &&
                                                                o.Status == OrderStatus.Payment, ct);
        if (payment is null || order is null) return;
        payment.OrderId = order.Id;
        payment.OrderNumber = order.Number;
        payment.State = PaymentState.Checking;
        payment.NextCheckAt = clock.GetUtcNow();
        await notices.SendAsync(order, MessageTexts.AdsPayChecking, ct, ("txid", payment.Txid));
        signals.Pulse(Signals.Payments);
    }

    /// <summary>Sends an order's payment details again (the Pay button in /orders).</summary>
    public async Task ShowAsync(Guid botId, TgUser user, string arg, CancellationToken ct)
    {
        if (!long.TryParse(arg, out var number)) return;
        var order = await db.AdOrders.AsNoTracking().SingleOrDefaultAsync(o => o.Number == number && o.BotId == botId &&
                                                                               o.UserId == user.Id && o.Status == OrderStatus.Payment, ct);
        if (order is not null) await notices.PaymentAsync(order, ct);
    }

    // ── Checking ────────────────────────────────────────────────────────────────────────────────────────────────

    /// <summary>
    /// Looks up the payments due a look (new ones at once, unconfirmed ones every few seconds). Stops for now when
    /// TronGrid can't be reached. Returns how many were decided.
    /// </summary>
    public async Task<int> CheckDueAsync(CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var due = await db.AdPayments.Where(p => p.State == PaymentState.Checking && p.NextCheckAt <= now)
            .OrderBy(p => p.NextCheckAt).Take(20).Select(p => p.Id).ToListAsync(ct);
        if (due.Count == 0) return 0;
        var settings = await store.GetAsync(ct);
        var key = store.ApiKey(settings);
        var decided = 0;
        foreach (var id in due)
        {
            var outcome = await CheckAsync(id, settings, key, ct);
            if (outcome is null) break;
            if (outcome.Value) decided++;
        }
        return decided;
    }

    /// <summary>One payment: true when decided, false when it's still waiting, null when TronGrid couldn't be asked.</summary>
    private async Task<bool?> CheckAsync(Guid paymentId, PaymentSettings settings, string? apiKey, CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        var payment = await db.AdPayments.SingleAsync(p => p.Id == paymentId, ct);
        var network = payment.Network == PaymentSettings.Nile ? TronNetwork.Nile : TronNetwork.Mainnet;
        var now = clock.GetUtcNow();

        ChainTransaction tx;
        try
        {
            tx = await tron.GetTransactionAsync(network, apiKey, payment.Txid, ct);
        }
        catch (TronGridException e)
        {
            logger.LogWarning("Couldn't look up a payment on TRON: {Error}", e.Message);
            payment.Note = e.IsKeyRefused ? Stored.KeyRefused.Write() : Stored.TronUnreachable.Write();
            payment.NextCheckAt = now + TimeSpan.FromSeconds(30);
            await db.SaveChangesAsync(ct);
            return null;
        }

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var order = payment.OrderId is { } orderId ? await LockAsync(orderId, ct) : null;
        payment.Checks++;
        payment.CheckedAt = now;
        payment.BlockTime = tx.BlockTime;
        if (order is null)
        {
            Reject(payment, PaymentProblem.Closed, now);
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return true;
        }

        var address = order.PayTo ?? settings.Address ?? "";
        // An order priced or quoted in TRX takes it even if the shop stopped taking TRX since.
        var takesTrx = settings.AcceptTrx || order.TakesTrx;
        var result = PaymentCheck.Evaluate(tx, address, order.DecidedAt ?? order.SubmittedAt ?? order.CreatedAt, payment.SubmittedAt,
            now, takesTrx);
        payment.FromAddress = result.FromAddress ?? payment.FromAddress;
        payment.ToAddress = result.ToAddress ?? payment.ToAddress;
        payment.Coin = result.Coin == TronCoin.Trx ? PayCoin.Trx : PayCoin.Usdt;
        payment.CoinAmount = PaymentRules.FromMicros(result.AmountMicros);
        payment.Amount = payment.Coin == PayCoin.Usdt ? payment.CoinAmount : 0;
        var credit = payment.CoinAmount;
        if (payment.CoinAmount > 0 && (payment.Coin != order.Coin || payment.Coin == PayCoin.Trx))
        {
            // The other coin counts at the order's rate (one that has none locks today's now); TRX's USDT value, for the
            // revenue, too.
            if (order.TrxRate is null && await rates.RateAsync(settings with { AcceptTrx = true }, ct) is { } rate) order.TrxRate = rate;
            if (order.TrxRate is { } locked)
            {
                credit = PaymentRules.Convert(payment.CoinAmount, payment.Coin, order.Coin, locked);
                if (payment.Coin == PayCoin.Trx) payment.Amount = PaymentRules.UsdtFor(payment.CoinAmount, locked);
                // Paying the other coin's figure the bot showed settles the order, whatever the rounding.
                if (payment.Coin != order.Coin && order.Status == OrderStatus.Payment && order.DueOther is { } dueOther &&
                    payment.CoinAmount >= dueOther)
                    credit = Math.Max(credit, order.Due);
            }
            else if (payment.Coin != order.Coin)
            {
                payment.Note = Stored.TrxPriceUnknown.Write();
                payment.NextCheckAt = now + TimeSpan.FromMinutes(1);
                await db.SaveChangesAsync(ct);
                await transaction.CommitAsync(ct);
                return false;
            }
        }
        var decided = true;
        switch (result.Verdict)
        {
            case PaymentVerdict.Wait:
                payment.Note = result.Reason == PaymentReason.Confirming ? Stored.Confirming.Write() : Stored.NotOnTron.Write();
                payment.NextCheckAt = now + PaymentRules.CheckEvery;
                decided = false;
                break;
            case PaymentVerdict.Reject:
                var problem = result.Reason switch
                {
                    PaymentReason.NeverConfirmed => PaymentProblem.NeverConfirmed,
                    PaymentReason.Failed => PaymentProblem.Failed,
                    PaymentReason.NoUsdt => PaymentProblem.NoUsdt,
                    PaymentReason.WrongAddress => PaymentProblem.WrongAddress,
                    PaymentReason.TooEarly => PaymentProblem.TooEarly,
                    _ => PaymentProblem.NotOnTron,
                };
                Reject(payment, problem, now);
                await notices.SendAsync(order, ProblemText(problem), ct, ("txid", payment.Txid), ("to", payment.ToAddress),
                    ("coins", AdShopText.Coins(takesTrx, await notices.LangAsync(order, ct))));
                logger.LogInformation("A payment for order #{Number} was turned down: {Problem}", order.Number, problem);
                break;
            default:
                await CreditAsync(order, payment, credit, now, ct);
                break;
        }
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        await outbox.FlushAsync(ct);
        return decided;
    }

    /// <summary>The order, locked for the rest of the transaction, so two payments can't both count against the same total.</summary>
    private async Task<AdOrder?> LockAsync(Guid orderId, CancellationToken ct) =>
        await db.AdOrders.FromSql($"SELECT * FROM ad_orders WHERE id = {orderId} FOR UPDATE").SingleOrDefaultAsync(ct);

    private static void Reject(AdPayment payment, PaymentProblem problem, DateTimeOffset now)
    {
        payment.State = PaymentState.Rejected;
        payment.Problem = problem;
        payment.Note = null;
        payment.DecidedAt = now;
    }

    public static string ProblemText(PaymentProblem problem) => problem switch
    {
        PaymentProblem.Failed => MessageTexts.AdsPayFailed,
        PaymentProblem.NoUsdt => MessageTexts.AdsPayNoUsdt,
        PaymentProblem.WrongAddress => MessageTexts.AdsPayWrongAddress,
        PaymentProblem.TooEarly => MessageTexts.AdsPayTooEarly,
        PaymentProblem.Used => MessageTexts.AdsPayUsed,
        _ => MessageTexts.AdsPayNotFound,
    };

    /// <summary>
    /// Counts a payment towards its (locked) order, as <paramref name="credit"/> in the order's coin. The order may have
    /// closed while it was being checked: then what it brought is owed back instead. Paid in full books the order; the
    /// first part payment starts the grace for the rest.
    /// </summary>
    private async Task CreditAsync(AdOrder order, AdPayment payment, decimal credit, DateTimeOffset now, CancellationToken ct)
    {
        payment.DecidedAt = now;
        payment.Note = null;
        if (order.Status != OrderStatus.Payment)
        {
            payment.State = PaymentState.Rejected;
            payment.Problem = PaymentProblem.Closed;
            await orders.OweBackAsync(order, credit, ct);
            return;
        }

        payment.State = PaymentState.Credited;
        var first = order.Paid == 0;
        order.Paid += credit;
        order.LastPaidAt = now;
        order.UpdatedAt = now;
        logger.LogInformation("Order #{Number}: {CoinAmount} {Coin} counted as {Credit} {OrderCoin}, {Paid} of {Total}", order.Number,
            payment.CoinAmount, payment.Coin, credit, order.Coin, order.Paid, order.Total);
        if (order.Paid >= order.Total)
        {
            await PaidAsync(order, now, ct);
            return;
        }

        var zone = (await calendar.ContextAsync(ct)).Zone;
        if (first)
        {
            var settings = await store.GetAsync(ct);
            var firstTime = await db.AdSlots.Where(s => order.SlotIds.Contains(s.Id)).MinAsync(s => (DateTimeOffset?)s.StartsAt, ct);
            order.PayBy = PaymentRules.PayBy(now, TimeSpan.FromHours(settings.GraceHours), firstTime);
            await calendar.SetOrderStateAsync(order.Id, BookingState.Payment, order.PayBy, ct);
        }
        var lang = await notices.LangAsync(order, ct);
        await notices.SendAsync(order, MessageTexts.AdsPayPartial, ct,
            ("paid", AdShopText.Exact(order.Paid)), ("total", AdShopText.Exact(order.Total)), ("due", AdShopText.Exact(order.Due)),
            ("deadline", AdShopText.When(order.PayBy!.Value, zone, lang)), ("left", AdShopText.Left(order.PayBy.Value - now, lang)),
            ("address", order.PayTo), ("or_coin", AdShopText.OrOther(order, lang)));
    }

    /// <summary>Paid in full: the order is booked, its times run on their own, and anything paid above the total is owed back.</summary>
    private async Task PaidAsync(AdOrder order, DateTimeOffset now, CancellationToken ct)
    {
        order.Status = OrderStatus.Paid;
        order.PaidAt = now;
        order.PayBy = null;
        await calendar.SetOrderStateAsync(order.Id, BookingState.Paid, null, ct);
        await runs.ScheduleAsync(order, ct);
        var zone = (await calendar.ContextAsync(ct)).Zone;
        await notices.SendAsync(order, MessageTexts.AdsPayPaid, ct, ("slots", await notices.SlotLinesAsync(order, zone, ct)),
            ("paid", AdShopText.Exact(order.Paid)), ("total", AdShopText.Exact(order.Total)));
        await orders.OweBackAsync(order, order.Paid - order.Total, ct);
        logger.LogInformation("Order #{Number} is paid", order.Number);
    }

    // ── In the panel ────────────────────────────────────────────────────────────────────────────────────────────

    /// <summary>
    /// The owner counts a payment that was turned down for being sent before the approval: it did reach the address,
    /// and they know it was for this order.
    /// </summary>
    public async Task CreditByHandAsync(Guid orderId, Guid paymentId, Guid? by, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var order = await LockAsync(orderId, ct) ?? throw new BotProblem(404, "not_found", Words.T("That order isn't here any more.",
            "این سفارش دیگر اینجا نیست."));
        var payment = await db.AdPayments.SingleOrDefaultAsync(p => p.Id == paymentId && p.OrderId == orderId, ct)
            ?? throw new BotProblem(404, "not_found", Words.T("That payment isn't on this order.",
                "این پرداخت مال این سفارش نیست."));
        if (payment is not { State: PaymentState.Rejected, Problem: PaymentProblem.TooEarly } || payment.Amount <= 0)
            throw new BotProblem(409, "invalid", Words.T("Only a payment sent before the approval can be counted by hand.",
                "فقط پرداختی که پیش از تأیید فرستاده شده دستی حساب می‌شود."));
        if (order.Status != OrderStatus.Payment)
            throw new BotProblem(409, "invalid", Words.T("This order isn't waiting for payment any more.",
                "این سفارش دیگر منتظر پرداخت نیست."));
        if (await db.AdPayments.AnyAsync(p => p.Txid == payment.Txid && p.Id != payment.Id && p.State != PaymentState.Rejected, ct))
            throw new BotProblem(409, "used", Words.T("This transaction already counts towards an order.",
                "این تراکنش از قبل برای یک سفارش حساب شده است."));
        var credit = payment.Coin == order.Coin ? payment.CoinAmount
            : order.TrxRate is { } rate ? PaymentRules.Convert(payment.CoinAmount, payment.Coin, order.Coin, rate)
            : throw new BotProblem(409, "no_rate", Words.T("This order has no TRX price to count the other coin at.",
                "این سفارش نرخ TRX ندارد که ارز دیگر با آن حساب شود."));
        payment.Problem = null;
        payment.CreditedBy = by;
        await CreditAsync(order, payment, credit, clock.GetUtcNow(), ct);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
    }
}
