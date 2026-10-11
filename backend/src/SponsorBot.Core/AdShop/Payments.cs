namespace SponsorBot.Core.AdShop;

/// <summary>
/// How the shop takes payment: USDT (TRC-20) to the owner's own TRON address, on mainnet or the Nile testnet, checked
/// through TronGrid with the owner's key (kept encrypted), and, when <see cref="AcceptTrx"/>, TRX (TRON's own coin) to the
/// same address: an order under a dollar isn't worth a USDT transfer's fee. A card is priced in either coin; an order
/// approved while TRX is taken (or priced in it) locks a rate (<see cref="AdOrder.TrxRate"/>), the market's or the owner's
/// fixed <see cref="TrxRate"/>, and is quoted in the other coin at it.
/// An approved order has <see cref="WindowMinutes"/> to pay; once part of it is paid, the rest may follow within
/// <see cref="GraceHours"/>.
/// </summary>
/// <param name="Network">"mainnet" or "nile".</param>
/// <param name="ApiKeyProtected">The TronGrid key, encrypted with the install's key ring. Null: none (TronGrid then throttles hard).</param>
/// <param name="ApiKeyHint">The key's last four characters, for the panel.</param>
/// <param name="AcceptTrx">Orders can be paid in TRX too.</param>
/// <param name="TrxRate">A fixed price of 1 TRX in USDT; null follows the market.</param>
public sealed record PaymentSettings(string? Address, string Network, string? ApiKeyProtected, string? ApiKeyHint,
    int WindowMinutes, int GraceHours, bool AcceptTrx = true, decimal? TrxRate = null)
{
    public const string Key = "payments";

    public const string Mainnet = "mainnet";

    public const string Nile = "nile";

    public static readonly PaymentSettings Default = new(null, Mainnet, null, null, 15, 48);

    /// <summary>An address is set: approved orders can be paid.</summary>
    public bool Ready => !string.IsNullOrEmpty(Address);
}

/// <summary>
/// The coins an order can be paid in: USDT (TRC-20), the prices' own, and TRX, TRON's own coin, counted at the rate the
/// order locked when it was approved.
/// </summary>
public enum PayCoin
{
    Usdt,
    Trx,
}

/// <summary>
/// Money in the shop's two coins, kept apart: what came in as TRX is shown as TRX, what came in as USDT as USDT, and the
/// two are never added up into one figure.
/// </summary>
public sealed record Money(decimal Usdt, decimal Trx)
{
    public static readonly Money Zero = new(0, 0);

    public static Money Of(PayCoin coin, decimal amount) => coin == PayCoin.Trx ? new Money(0, amount) : new Money(amount, 0);

    public static Money operator +(Money a, Money b) => new(a.Usdt + b.Usdt, a.Trx + b.Trx);

    /// <summary>The amounts of some things, each in its own coin, added up per coin.</summary>
    public static Money Sum<T>(IEnumerable<T> items, Func<T, PayCoin> coin, Func<T, decimal> amount) =>
        items.Aggregate(Zero, (sum, item) => sum + Of(coin(item), amount(item)));

    public decimal In(PayCoin coin) => coin == PayCoin.Trx ? Trx : Usdt;
}

public enum PaymentState
{
    /// <summary>Sent by someone with several orders waiting for payment, before they said which one it's for.</summary>
    Unassigned,

    /// <summary>Being looked up on TRON: not found or not confirmed yet.</summary>
    Checking,

    /// <summary>Counted towards its order.</summary>
    Credited,

    /// <summary>It can't pay the order; <see cref="AdPayment.Problem"/> says why.</summary>
    Rejected,
}

/// <summary>Why a payment wasn't counted.</summary>
public enum PaymentProblem
{
    /// <summary>Still unknown to TRON after a quarter of an hour: a wrong hash, or another network.</summary>
    NotOnTron,

    NeverConfirmed,

    /// <summary>It failed on the chain, so nothing moved.</summary>
    Failed,

    /// <summary>
    /// It moved none of the coins the order takes: no USDT, and no TRX where TRX isn't taken (another token, or one
    /// pretending to be USDT).
    /// </summary>
    NoUsdt,

    /// <summary>The coins went to another address.</summary>
    WrongAddress,

    /// <summary>Sent before the order was approved. The owner may still count it by hand.</summary>
    TooEarly,

    /// <summary>The same transaction already paid an order.</summary>
    Used,

    /// <summary>Its order had closed (expired, rejected) by the time it was confirmed: it's refunded, not counted.</summary>
    Closed,
}

/// <summary>
/// A transaction an advertiser sent to pay an order: looked up on TRON, then counted, or turned down with a reason.
/// Several can add up to one order. Payments stay on record when their order or bot goes, for the revenue figures.
/// </summary>
public sealed class AdPayment
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    /// <summary>Null until the advertiser says which order it pays, or once that order is gone.</summary>
    public Guid? OrderId { get; set; }

    public long? OrderNumber { get; set; }

    public Guid BotId { get; set; }

    public long UserId { get; set; }

    /// <summary>64 lower-case hex characters.</summary>
    public required string Txid { get; set; }

    /// <summary>The network it was checked on: "mainnet" or "nile".</summary>
    public required string Network { get; set; }

    public PaymentState State { get; set; }

    public PaymentProblem? Problem { get; set; }

    /// <summary>While checking: what it waits for ("not found yet", "confirming").</summary>
    public string? Note { get; set; }

    /// <summary>
    /// What reached the shop's address, in USDT (also for one turned down as too early or closed): a TRX payment at its
    /// order's rate. The revenue figures add these up.
    /// </summary>
    public decimal Amount { get; set; }

    /// <summary>The coin it was paid in.</summary>
    public PayCoin Coin { get; set; }

    /// <summary>How much of <see cref="Coin"/> it moved: the USDT, or the TRX.</summary>
    public decimal CoinAmount { get; set; }

    /// <summary>Who sent it: where a refund goes.</summary>
    public string? FromAddress { get; set; }

    /// <summary>Where it went: the shop's address, or the wrong one.</summary>
    public string? ToAddress { get; set; }

    public DateTimeOffset? BlockTime { get; set; }

    public int Checks { get; set; }

    public DateTimeOffset SubmittedAt { get; set; }

    public DateTimeOffset NextCheckAt { get; set; }

    public DateTimeOffset? CheckedAt { get; set; }

    /// <summary>When it was counted or turned down.</summary>
    public DateTimeOffset? DecidedAt { get; set; }

    /// <summary>The panel user who counted it by hand (one sent too early).</summary>
    public Guid? CreditedBy { get; set; }
}

/// <summary>Rules and sums for paying orders.</summary>
public static class PaymentRules
{
    public const int MinWindowMinutes = 5;
    public const int MaxWindowMinutes = 24 * 60;
    public const int MinGraceHours = 1;
    public const int MaxGraceHours = 7 * 24;
    public const int MaxNoteLength = 200;

    /// <summary>A lookup that found nothing, or an unconfirmed transaction, is looked at again this often.</summary>
    public static readonly TimeSpan CheckEvery = TimeSpan.FromSeconds(10);

    /// <summary>Someone who pays part of an order is reminded when this much (and then the second) is left.</summary>
    public static readonly TimeSpan[] RemindAt = [TimeSpan.FromHours(24), TimeSpan.FromHours(3)];

    /// <summary>A reminder never follows a payment message closer than this.</summary>
    public static readonly TimeSpan QuietAfterPayment = TimeSpan.FromHours(1);

    public static readonly TimeSpan UnassignedLifetime = TimeSpan.FromDays(1);

    public static string? CheckWindow(int minutes) =>
        minutes is < MinWindowMinutes or > MaxWindowMinutes ? Words.T($"Between {MinWindowMinutes} minutes and 24 hours.",
            $"بین {MinWindowMinutes} دقیقه تا 24 ساعت.") : null;

    public static string? CheckGrace(int hours) =>
        hours is < MinGraceHours or > MaxGraceHours ? Words.T($"Between {MinGraceHours} hour and 7 days.",
            $"بین {MinGraceHours} ساعت تا 7 روز.") : null;

    /// <summary>A fixed TRX price, in USDT: positive, and a price TRX could have.</summary>
    public static string? CheckTrxRate(decimal? rate) =>
        rate is null ? null
        : rate <= 0 || rate > 1000 ? Words.T("A price above zero, like 0.30.", "قیمتی بیشتر از صفر، مثل 0.30.")
        : decimal.Round(rate.Value, 6) != rate.Value ? Words.T("At most six decimals.", "حداکثر شش رقم اعشار.")
        : null;

    /// <summary>
    /// What an amount of USDT comes to in TRX at a rate (USDT per TRX): rounded up to the cent of a TRX, so paying the
    /// figure shown always covers it.
    /// </summary>
    public static decimal TrxFor(decimal usdt, decimal rate) => usdt <= 0 || rate <= 0 ? 0 : Math.Ceiling(usdt / rate * 100m) / 100m;

    /// <summary>What an amount of TRX is worth in USDT at a rate, to the millionth.</summary>
    public static decimal UsdtFor(decimal trx, decimal rate) => decimal.Round(trx * rate, 6);

    /// <summary>What an amount of USDT is worth in TRX at a rate, to the millionth (a payment's exact credit).</summary>
    public static decimal TrxValue(decimal usdt, decimal rate) => rate <= 0 ? 0 : decimal.Round(usdt / rate, 6);

    /// <summary>
    /// An amount in one coin quoted in the other, rounded up to the cent so paying the figure shown always covers it:
    /// USDT in TRX, or TRX in USDT.
    /// </summary>
    public static decimal Quote(decimal amount, PayCoin from, decimal rate) =>
        from == PayCoin.Usdt ? TrxFor(amount, rate) : amount <= 0 || rate <= 0 ? 0 : Math.Ceiling(amount * rate * 100m) / 100m;

    /// <summary>What an amount of one coin counts for in another, exactly, at a rate.</summary>
    public static decimal Convert(decimal amount, PayCoin from, PayCoin to, decimal rate) =>
        from == to ? amount : from == PayCoin.Trx ? UsdtFor(amount, rate) : TrxValue(amount, rate);

    /// <summary>What an amount in a coin is worth in USDT, at a rate (TRX without one counts as nothing).</summary>
    public static decimal UsdtValue(decimal amount, PayCoin coin, decimal? rate) =>
        coin == PayCoin.Usdt ? amount : rate is { } r ? UsdtFor(amount, r) : 0;

    /// <summary>"USDT" or "TRX".</summary>
    public static string Name(PayCoin coin) => coin == PayCoin.Trx ? "TRX" : "USDT";

    public static string? CheckNetwork(string? network) =>
        network is PaymentSettings.Mainnet or PaymentSettings.Nile ? null : Words.T("Pick mainnet or the Nile testnet.",
            "شبکهٔ اصلی یا شبکهٔ آزمایشی Nile را انتخاب کنید.");

    /// <summary>
    /// When an approved order has to be paid by: the payment window from now, but never after its first time, since an
    /// ad can't run unpaid.
    /// </summary>
    public static DateTimeOffset PayBy(DateTimeOffset now, TimeSpan window, DateTimeOffset? firstTime) =>
        firstTime is { } first && first < now + window ? first : now + window;

    /// <summary>What's still to pay; never below zero.</summary>
    public static decimal Due(decimal total, decimal paid) => Math.Max(0, total - paid);

    public static decimal FromMicros(long micros) => micros / 1_000_000m;

    /// <summary>Which reminder is due now, or null: one per <see cref="RemindAt"/> mark, never right after a payment.</summary>
    public static int? ReminderDue(DateTimeOffset now, DateTimeOffset payBy, int sent, DateTimeOffset? lastPaidAt)
    {
        if (sent >= RemindAt.Length || payBy <= now) return null;
        if (lastPaidAt is { } last && now - last < QuietAfterPayment) return null;
        var left = payBy - now;
        for (var i = RemindAt.Length - 1; i >= sent; i--)
            if (left <= RemindAt[i])
                return i;
        return null;
    }
}
