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
public sealed record PaymentRow(Guid Id, string Txid, string Network, PaymentState State, PaymentProblem? Problem,
    string? Note, decimal Amount, string? FromAddress, string? ToAddress, DateTimeOffset? BlockTime, DateTimeOffset SubmittedAt,
    DateTimeOffset? DecidedAt, string Url, Guid? OrderId, long? OrderNumber, bool ByHand, PayCoin Coin, decimal CoinAmount);

public sealed record RevenueDay(DateOnly Day, decimal Amount);

/// <summary>
/// Money in: everything counted so far, this month (workspace time), the last 30 days day by day; what approved orders
/// still owe; and what's owed back to advertisers.
/// </summary>
public sealed record Revenue(decimal Received, decimal ThisMonth, decimal Last30, IReadOnlyList<RevenueDay> Days,
    decimal Awaiting, int AwaitingOrders, decimal RefundsDue, int RefundOrders, decimal Refunded, int Payments);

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

        payments.MapGet("/", async (string? state, SponsorBotDbContext db, CancellationToken ct) =>
        {
            var query = db.AdPayments.AsNoTracking().Where(p => p.State != PaymentState.Unassigned);
            query = state switch
            {
                "credited" => query.Where(p => p.State == PaymentState.Credited),
                "rejected" => query.Where(p => p.State == PaymentState.Rejected),
                "checking" => query.Where(p => p.State == PaymentState.Checking),
                _ => query,
            };
            var rows = await query.OrderByDescending(p => p.SubmittedAt).Take(300).ToListAsync(ct);
            return Results.Ok(rows.Select(ToRow).ToList());
        });
    }

    public static PaymentRow ToRow(AdPayment p) => new(p.Id, p.Txid, p.Network, p.State, p.Problem, Stored.Show(p.Note), p.Amount,
        p.FromAddress, p.ToAddress, p.BlockTime, p.SubmittedAt, p.DecidedAt,
        TronNetworks.TransactionUrl(p.Network == PaymentSettings.Nile ? TronNetwork.Nile : TronNetwork.Mainnet, p.Txid),
        p.OrderId, p.OrderNumber, p.CreditedBy is not null, p.Coin, p.CoinAmount);

    private static PaymentSettingsRow Row(PaymentSettings s)
    {
        var network = s.Network == PaymentSettings.Nile ? TronNetwork.Nile : TronNetwork.Mainnet;
        return new PaymentSettingsRow(s.Address, s.Network, s.ApiKeyProtected is not null, s.ApiKeyHint, s.WindowMinutes,
            s.GraceHours, s.Ready, TronNetworks.UsdtContract(network),
            s.Address is { } address ? TronNetworks.AddressUrl(network, address) : null, s.AcceptTrx, s.TrxRate);
    }

    /// <summary>The key's last four characters, behind dots.</summary>
    private static string Hint(string key) => "••••" + key[^Math.Min(4, key.Length)..];

    private static async Task<IResult> RevenueAsync(SponsorBotDbContext db, AdCalendar calendar, TrxRates rates, TimeProvider clock,
        CancellationToken ct)
    {
        var zone = (await calendar.ContextAsync(ct)).Zone;
        var now = clock.GetUtcNow();
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, zone).DateTime);
        var from = today.AddDays(-29);
        var monthStart = new DateOnly(today.Year, today.Month, 1);
        // A day before the earlier of the two, in UTC, is early enough for any time zone.
        var since = new DateTimeOffset((monthStart < from ? monthStart : from).AddDays(-1).ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);

        var credited = db.AdPayments.AsNoTracking().Where(p => p.State == PaymentState.Credited);
        var received = await credited.SumAsync(p => (decimal?)p.Amount, ct) ?? 0;
        var count = await credited.CountAsync(ct);
        var recent = await credited.Where(p => p.DecidedAt >= since).Select(p => new { p.Amount, p.DecidedAt }).ToListAsync(ct);
        var byDay = recent.GroupBy(p => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(p.DecidedAt!.Value, zone).DateTime))
            .ToDictionary(g => g.Key, g => g.Sum(p => p.Amount));
        var days = Enumerable.Range(0, 30).Select(i => from.AddDays(i)).Select(d => new RevenueDay(d, byDay.GetValueOrDefault(d))).ToList();

        // Order sums are in each order's coin: TRX ones count in USDT at their rate (or the market's).
        var awaiting = await db.AdOrders.AsNoTracking().Where(o => o.Status == OrderStatus.Payment)
            .Select(o => new { o.Total, o.Paid, o.Coin, o.TrxRate }).ToListAsync(ct);
        var owed = await db.AdOrders.AsNoTracking().Where(o => o.RefundDue > 0 && o.RefundedAt == null)
            .Select(o => new { Amount = o.RefundDue!.Value, o.Coin, o.TrxRate }).ToListAsync(ct);
        var refundedRows = await db.AdOrders.AsNoTracking().Where(o => o.RefundDue > 0 && o.RefundedAt != null)
            .Select(o => new { Amount = o.RefundDue!.Value, o.Coin, o.TrxRate }).ToListAsync(ct);
        var market = awaiting.Any(o => o.Coin == PayCoin.Trx) || owed.Any(o => o.Coin == PayCoin.Trx) || refundedRows.Any(o => o.Coin == PayCoin.Trx)
            ? await rates.MarketAsync(ct)
            : null;

        return Results.Ok(new Revenue(received, byDay.Where(d => d.Key >= monthStart && d.Key <= today).Sum(d => d.Value), days.Sum(d => d.Amount), days,
            awaiting.Sum(o => PaymentRules.UsdtValue(PaymentRules.Due(o.Total, o.Paid), o.Coin, o.TrxRate ?? market)), awaiting.Count,
            owed.Sum(o => PaymentRules.UsdtValue(o.Amount, o.Coin, o.TrxRate ?? market)), owed.Count,
            refundedRows.Sum(o => PaymentRules.UsdtValue(o.Amount, o.Coin, o.TrxRate ?? market)), count));
    }
}
