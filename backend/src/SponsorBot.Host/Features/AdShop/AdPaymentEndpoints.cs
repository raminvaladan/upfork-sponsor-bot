using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.AdShop;
using SponsorBot.Data;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;
using SponsorBot.Tron;

namespace SponsorBot.Host.Features.AdShop;

/// <summary>The payment settings as the panel sees them: never the key itself, only whether there is one and its end.</summary>
public sealed record PaymentSettingsRow(string? Address, string Network, bool HasKey, string? KeyHint, int WindowMinutes,
    int GraceHours, bool Ready, string UsdtContract, string? AddressUrl, bool AcceptTrx, decimal? TrxRate);

/// <param name="ApiKey">A new key; left out (or empty) keeps the one there is.</param>
/// <param name="AcceptTrx">Take TRX too; left out keeps the current choice.</param>
/// <param name="TrxRate">A fixed price of 1 TRX in USDT; null follows the market.</param>
public sealed record PaymentSettingsInput(string? Address, string? Network, string? ApiKey, bool ClearKey, int? WindowMinutes,
    int? GraceHours, bool? AcceptTrx = null, decimal? TrxRate = null);

/// <summary>TRX's price in USDT: the market's now (null when no source answers), and the owner's fixed one, if set.</summary>
public sealed record TrxPriceRow(decimal? Market, decimal? Fixed);

/// <summary>Tries TronGrid with these (or the saved) settings before anything depends on them.</summary>
public sealed record PaymentTestInput(string? Network, string? ApiKey);

/// <param name="Amount">What it brought, in USDT (a TRX payment at its order's rate).</param>
/// <param name="CoinAmount">How much of <paramref name="Coin"/> it moved.</param>
/// <param name="Order">The order it's for, as the payments table shows it (left out where the order is already on screen).</param>
public sealed record PaymentRow(Guid Id, string Txid, string Network, PaymentState State, PaymentProblem? Problem,
    string? Note, decimal Amount, string? FromAddress, string? ToAddress, DateTimeOffset? BlockTime, DateTimeOffset SubmittedAt,
    DateTimeOffset? DecidedAt, string Url, Guid? OrderId, long? OrderNumber, bool ByHand, PayCoin Coin, decimal CoinAmount,
    PaymentOrder? Order = null);

/// <summary>
/// Who paid and for what: the order's number and card, the advertiser, and the channel it's about (theirs for a
/// sponsorship, the post's for a channel post; none for a broadcast). Its picture: /ad-shop/orders/{id}/channel-photo.
/// </summary>
public sealed record PaymentOrder(Guid Id, long Number, string CardName, AdKind Kind, string Name, string? Username,
    Guid BotId, string BotUsername, string? ChannelTitle, string? ChannelUsername, PayCoin Coin);

public sealed record PaymentCounts(int All, int Credited, int Rejected, int Checking);

/// <summary>A page of payments, newest first, with how many match in all and per state (for the tabs).</summary>
public sealed record PaymentsPage(IReadOnlyList<PaymentRow> Payments, int Total, int Page, int PageSize, PaymentCounts Counts);

public sealed record RevenueDay(DateOnly Day, Money Amount);

/// <summary>
/// Money in, per coin as it came: everything counted so far, this month (workspace time), the last 30 days day by day;
/// what approved orders still owe and what's owed back to advertisers, in each order's coin.
/// </summary>
public sealed record Revenue(Money Received, Money ThisMonth, Money Last30, IReadOnlyList<RevenueDay> Days,
    Money Awaiting, int AwaitingOrders, Money RefundsDue, int RefundOrders, Money Refunded, int Payments);

/// <summary>Payments: the settings (address, network, TronGrid key, windows), the revenue, and every payment on record.</summary>
public static class AdPaymentEndpoints
{
    public static void MapAdPayments(this RouteGroupBuilder api)
    {
        var payments = api.MapGroup("/ad-shop/payments");

        payments.MapGet("/settings", async (PaymentStore store, CancellationToken ct) => Results.Ok(Row(await store.GetAsync(ct))));

        payments.MapPut("/settings", async (PaymentSettingsInput input, PaymentStore store, SponsorBotDbContext db,
            HttpContext http, TimeProvider clock, CancellationToken ct) =>
        {
            var address = string.IsNullOrWhiteSpace(input.Address) ? null : input.Address.Trim();
            var errors = new FieldErrors()
                .Check("address", address is not null && !TronAddress.IsValid(address)
                    ? Words.T("That isn't a TRON address. It starts with T and has 34 letters and digits; copy it from your wallet.",
                        "این آدرس TRON نیست. با T شروع می‌شود و 34 حرف و رقم دارد؛ آن را از کیف پولتان کپی کنید.")
                    : null)
                .Check("network", PaymentRules.CheckNetwork(input.Network))
                .Check("windowMinutes", input.WindowMinutes is { } window ? PaymentRules.CheckWindow(window) : Words.T("How long they have to pay.",
                    "چقدر برای پرداخت وقت دارند."))
                .Check("graceHours", input.GraceHours is { } grace ? PaymentRules.CheckGrace(grace) : Words.T("How long they have for the rest.",
                    "چقدر برای باقی‌مانده وقت دارند."))
                .Check("apiKey", input.ApiKey is { Length: > 200 } ? Words.T("That's too long for a TronGrid key.",
                    "این برای یک کلید TronGrid خیلی بلند است.") : null)
                .Check("trxRate", PaymentRules.CheckTrxRate(input.TrxRate));
            if (errors.Any) return errors.ToResult();

            var current = await store.GetAsync(ct);
            var key = input.ApiKey?.Trim();
            var settings = new PaymentSettings(address, input.Network!,
                input.ClearKey ? null : key is { Length: > 0 } ? store.Protect(key) : current.ApiKeyProtected,
                input.ClearKey ? null : key is { Length: > 0 } ? Hint(key) : current.ApiKeyHint,
                input.WindowMinutes!.Value, input.GraceHours!.Value, input.AcceptTrx ?? current.AcceptTrx, input.TrxRate);
            await store.SetAsync(settings, clock.GetUtcNow(), ct);
            Audit.Add(db, http, clock, "adshop.payments", data: new
            {
                settings.Address, settings.Network, settings.WindowMinutes, settings.GraceHours, Key = settings.ApiKeyHint,
                settings.AcceptTrx, settings.TrxRate,
            });
            await db.SaveChangesAsync(ct);
            return Results.Ok(Row(settings));
        }).RequireAuthorization(WorkspaceEndpoints.FullPolicy);

        payments.MapPost("/settings/test", async (PaymentTestInput input, PaymentStore store, TronGridClient tron, CancellationToken ct) =>
        {
            var saved = await store.GetAsync(ct);
            var network = (input.Network ?? saved.Network) == PaymentSettings.Nile ? TronNetwork.Nile : TronNetwork.Mainnet;
            var key = input.ApiKey is { Length: > 0 } typed ? typed.Trim() : store.ApiKey(saved);
            try
            {
                var block = await tron.GetLatestBlockAsync(network, key, ct);
                return Results.Ok(new { block, network = network == TronNetwork.Nile ? PaymentSettings.Nile : PaymentSettings.Mainnet, hasKey = key is not null });
            }
            catch (TronGridException e) when (e.IsKeyRefused)
            {
                return ApiResults.Error(400, "key_refused", Words.T("TronGrid refused this API key. Copy it again from trongrid.io.",
                    "TronGrid این کلید API را نپذیرفت. دوباره آن را از trongrid.io کپی کنید."));
            }
            catch (TronGridException e)
            {
                return ApiResults.Error(502, "tron_unreachable", Words.T($"{e.Message} Try again in a moment.",
                    $"{e.Message} کمی بعد دوباره امتحان کنید."));
            }
        }).RequireAuthorization(WorkspaceEndpoints.FullPolicy);

        payments.MapGet("/trx-price", async (PaymentStore store, TrxRates rates, CancellationToken ct) =>
            Results.Ok(new TrxPriceRow(await rates.MarketAsync(ct), (await store.GetAsync(ct)).TrxRate)));

        payments.MapGet("/revenue", RevenueAsync);

        payments.MapGet("/", ListAsync);
    }

    public const int PageSize = 25;

    /// <summary>
    /// Payments newest first: in a state, a coin, the last few days, one bot's; searched by transaction hash, sending
    /// address, order number, channel, advertiser or card.
    /// </summary>
    private static async Task<IResult> ListAsync(string? state, string? coin, string? q, int? days, Guid? bot, int? page,
        SponsorBotDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var query =
            from p in db.AdPayments.AsNoTracking()
            where p.State != PaymentState.Unassigned
            join o in db.AdOrders.AsNoTracking() on p.OrderId equals o.Id into orders
            from o in orders.DefaultIfEmpty()
            join c in db.RateCards.AsNoTracking() on o.RateCardId equals c.Id into cards
            from c in cards.DefaultIfEmpty()
            select new { p, o, c };
        if (bot is { } botId) query = query.Where(x => x.p.BotId == botId);
        if (coin is "usdt" or "trx")
        {
            var picked = coin == "trx" ? PayCoin.Trx : PayCoin.Usdt;
            query = query.Where(x => x.p.Coin == picked);
        }
        if (days is > 0 and <= 3650)
        {
            var since = clock.GetUtcNow().AddDays(-days.Value);
            query = query.Where(x => (x.p.BlockTime ?? x.p.SubmittedAt) >= since);
        }
        if (!string.IsNullOrWhiteSpace(q))
        {
            var text = q.Trim();
            var like = "%" + text.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
            long? number = long.TryParse(text.TrimStart('#'), out var n) ? n : null;
            query = query.Where(x => EF.Functions.ILike(x.p.Txid, like) ||
                (x.p.FromAddress != null && EF.Functions.ILike(x.p.FromAddress, like)) ||
                (number != null && x.p.OrderNumber == number) ||
                (x.o != null && (EF.Functions.ILike(x.o.UserName, like) || EF.Functions.ILike(x.o.CardName, like) ||
                    (x.o.Username != null && EF.Functions.ILike(x.o.Username, like)) ||
                    (x.o.ChannelTitle != null && EF.Functions.ILike(x.o.ChannelTitle, like)) ||
                    (x.o.ChannelUsername != null && EF.Functions.ILike(x.o.ChannelUsername, like)))) ||
                (x.c != null && ((x.c.ChatTitle != null && EF.Functions.ILike(x.c.ChatTitle, like)) ||
                    (x.c.ChatUsername != null && EF.Functions.ILike(x.c.ChatUsername, like)))));
        }

        var states = await query.GroupBy(x => x.p.State).Select(g => new { State = g.Key, Count = g.Count() }).ToListAsync(ct);
        int Count(PaymentState s) => states.Where(x => x.State == s).Sum(x => x.Count);
        var counts = new PaymentCounts(states.Sum(s => s.Count), Count(PaymentState.Credited), Count(PaymentState.Rejected),
            Count(PaymentState.Checking));
        query = state switch
        {
            "credited" => query.Where(x => x.p.State == PaymentState.Credited),
            "rejected" => query.Where(x => x.p.State == PaymentState.Rejected),
            "checking" => query.Where(x => x.p.State == PaymentState.Checking),
            _ => query,
        };
        var total = state switch
        {
            "credited" => counts.Credited,
            "rejected" => counts.Rejected,
            "checking" => counts.Checking,
            _ => counts.All,
        };
        var at = Math.Clamp(page ?? 0, 0, Math.Max(0, (total - 1) / PageSize));
        var rows = await query.OrderByDescending(x => x.p.BlockTime ?? x.p.SubmittedAt).ThenByDescending(x => x.p.SubmittedAt)
            .Skip(at * PageSize).Take(PageSize).ToListAsync(ct);
        var bots = await db.Bots.AsNoTracking().ToDictionaryAsync(b => b.Id, b => b.Username, ct);
        return Results.Ok(new PaymentsPage(rows.Select(x => ToRow(x.p, x.o is not { } o ? null : new PaymentOrder(o.Id, o.Number,
                o.CardName, o.Kind, o.UserName, o.Username, o.BotId, bots.GetValueOrDefault(o.BotId, ""),
                o.Kind == AdKind.ChannelPost ? x.c?.ChatTitle : o.ChannelTitle,
                o.Kind == AdKind.ChannelPost ? x.c?.ChatUsername : o.ChannelUsername, o.Coin))).ToList(),
            total, at, PageSize, counts));
    }

    public static PaymentRow ToRow(AdPayment p) => ToRow(p, null);

    public static PaymentRow ToRow(AdPayment p, PaymentOrder? order) => new(p.Id, p.Txid, p.Network, p.State, p.Problem,
        Stored.Show(p.Note), p.Amount, p.FromAddress, p.ToAddress, p.BlockTime, p.SubmittedAt, p.DecidedAt,
        TronNetworks.TransactionUrl(p.Network == PaymentSettings.Nile ? TronNetwork.Nile : TronNetwork.Mainnet, p.Txid),
        p.OrderId, p.OrderNumber, p.CreditedBy is not null, p.Coin, p.CoinAmount, order);

    private static PaymentSettingsRow Row(PaymentSettings s)
    {
        var network = s.Network == PaymentSettings.Nile ? TronNetwork.Nile : TronNetwork.Mainnet;
        return new PaymentSettingsRow(s.Address, s.Network, s.ApiKeyProtected is not null, s.ApiKeyHint, s.WindowMinutes,
            s.GraceHours, s.Ready, TronNetworks.UsdtContract(network),
            s.Address is { } address ? TronNetworks.AddressUrl(network, address) : null, s.AcceptTrx, s.TrxRate);
    }

    /// <summary>The key's last four characters, behind dots.</summary>
    private static string Hint(string key) => "••••" + key[^Math.Min(4, key.Length)..];

    private static async Task<IResult> RevenueAsync(SponsorBotDbContext db, AdCalendar calendar, TimeProvider clock, CancellationToken ct)
    {
        var zone = (await calendar.ContextAsync(ct)).Zone;
        var now = clock.GetUtcNow();
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, zone).DateTime);
        var from = today.AddDays(-29);
        var monthStart = new DateOnly(today.Year, today.Month, 1);
        // A day before the earlier of the two, in UTC, is early enough for any time zone.
        var since = new DateTimeOffset((monthStart < from ? monthStart : from).AddDays(-1).ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);

        // What came in, in the coin it came in: a TRX payment is TRX here, whatever its order was priced in.
        var credited = db.AdPayments.AsNoTracking().Where(p => p.State == PaymentState.Credited);
        var totals = await credited.GroupBy(p => p.Coin).Select(g => new { Coin = g.Key, Amount = g.Sum(p => p.CoinAmount), Count = g.Count() })
            .ToListAsync(ct);
        var received = Money.Sum(totals, t => t.Coin, t => t.Amount);
        var count = totals.Sum(t => t.Count);
        var recent = await credited.Where(p => p.DecidedAt >= since).Select(p => new { p.CoinAmount, p.Coin, p.DecidedAt }).ToListAsync(ct);
        var byDay = recent.GroupBy(p => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(p.DecidedAt!.Value, zone).DateTime))
            .ToDictionary(g => g.Key, g => Money.Sum(g, p => p.Coin, p => p.CoinAmount));
        var days = Enumerable.Range(0, 30).Select(i => from.AddDays(i))
            .Select(d => new RevenueDay(d, byDay.GetValueOrDefault(d) ?? Money.Zero)).ToList();
        var thisMonth = byDay.Where(d => d.Key >= monthStart && d.Key <= today).Aggregate(Money.Zero, (sum, d) => sum + d.Value);
        var last30 = days.Aggregate(Money.Zero, (sum, d) => sum + d.Amount);

        // What orders owe, and what's owed back, in each order's own coin.
        var awaiting = await db.AdOrders.AsNoTracking().Where(o => o.Status == OrderStatus.Payment)
            .Select(o => new { o.Total, o.Paid, o.Coin }).ToListAsync(ct);
        var owed = await db.AdOrders.AsNoTracking().Where(o => o.RefundDue > 0 && o.RefundedAt == null)
            .Select(o => new { Amount = o.RefundDue!.Value, o.Coin }).ToListAsync(ct);
        var refunded = await db.AdOrders.AsNoTracking().Where(o => o.RefundDue > 0 && o.RefundedAt != null)
            .Select(o => new { Amount = o.RefundDue!.Value, o.Coin }).ToListAsync(ct);

        return Results.Ok(new Revenue(received, thisMonth, last30, days,
            Money.Sum(awaiting, o => o.Coin, o => PaymentRules.Due(o.Total, o.Paid)), awaiting.Count,
            Money.Sum(owed, o => o.Coin, o => o.Amount), owed.Count,
            Money.Sum(refunded, o => o.Coin, o => o.Amount), count));
    }
}
