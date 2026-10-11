namespace SponsorBot.Tron;

/// <summary>What to do with a transaction someone says paid an order, once it's been looked up.</summary>
public enum PaymentVerdict
{
    /// <summary>Not on the network, or not confirmed, yet: look again shortly.</summary>
    Wait,

    /// <summary>It can't pay the order; <see cref="PaymentCheckResult.Reason"/> says why.</summary>
    Reject,

    /// <summary>
    /// USDT (or TRX, where it's taken) reached the shop's address after the order was approved: count it, unless it
    /// already paid something.
    /// </summary>
    Credit,
}

public enum PaymentReason
{
    None,

    /// <summary>The network doesn't know it yet (just sent, maybe).</summary>
    NotFoundYet,

    /// <summary>In a block, waiting to be confirmed.</summary>
    Confirming,

    /// <summary>Still unknown after <see cref="PaymentCheck.GiveUpAfter"/>: a wrong id, or another network.</summary>
    NotOnTron,

    /// <summary>Never confirmed within <see cref="PaymentCheck.GiveUpAfter"/>.</summary>
    NeverConfirmed,

    /// <summary>Confirmed, but it failed, so nothing moved.</summary>
    Failed,

    /// <summary>It moved no USDT, and no TRX where TRX is taken (another token, or a token pretending to be USDT).</summary>
    NoUsdt,

    /// <summary>The coins went to another address.</summary>
    WrongAddress,

    /// <summary>Sent before the order was approved, so it can't have been for it (the chain is public).</summary>
    TooEarly,
}

/// <param name="AmountMicros">
/// What reached the shop's address, in millionths of <paramref name="Coin"/> (micro-USDT, or sun for TRX), also for a
/// payment sent too early.
/// </param>
/// <param name="FromAddress">Who sent it, for a refund.</param>
/// <param name="ToAddress">Where it went: the shop's address, or the other one it went to instead.</param>
public sealed record PaymentCheckResult(PaymentVerdict Verdict, PaymentReason Reason, long AmountMicros = 0,
    string? FromAddress = null, string? ToAddress = null, TronCoin Coin = TronCoin.Usdt);

/// <summary>
/// The rules a transaction must meet to pay an order: confirmed on TRON and successful, moving the network's official
/// USDT (or, where the order takes it, TRX) into the shop's address, and sent after the order was approved. USDT wins
/// when a transaction moved both. Whether it already paid an order is checked against the database when it's credited.
/// The amount is no rule here: payments add up until they reach the total.
/// </summary>
public static class PaymentCheck
{
    /// <summary>A transfer may carry a block time up to this much before the approval (clocks differ).</summary>
    public static readonly TimeSpan ClockSkew = TimeSpan.FromMinutes(2);

    /// <summary>How long a transaction the network can't find, or can't confirm, is looked for before it's turned down.</summary>
    public static readonly TimeSpan GiveUpAfter = TimeSpan.FromMinutes(15);

    public static PaymentCheckResult Evaluate(ChainTransaction tx, string address, DateTimeOffset approvedAt,
        DateTimeOffset submittedAt, DateTimeOffset now, bool acceptTrx = false)
    {
        var givingUp = now - submittedAt >= GiveUpAfter;
        switch (tx.State)
        {
            case ChainTransactionState.NotFound:
                return givingUp ? Reject(PaymentReason.NotOnTron) : new(PaymentVerdict.Wait, PaymentReason.NotFoundYet);
            case ChainTransactionState.Unconfirmed:
                return givingUp ? Reject(PaymentReason.NeverConfirmed) : new(PaymentVerdict.Wait, PaymentReason.Confirming);
            case ChainTransactionState.Failed:
                return Reject(PaymentReason.Failed);
        }

        var trx = acceptTrx ? tx.TrxTransfers : [];
        if (tx.UsdtTransfers.Count == 0 && trx.Count == 0) return Reject(PaymentReason.NoUsdt);

        var usdtToShop = tx.UsdtTransfers.Where(t => t.ToAddress == address).ToList();
        var trxToShop = trx.Where(t => t.ToAddress == address).ToList();
        var (coin, amount, from) = usdtToShop.Count > 0 ? (TronCoin.Usdt, usdtToShop.Sum(t => t.AmountMicros), usdtToShop[0].FromAddress)
            : trxToShop.Count > 0 ? (TronCoin.Trx, trxToShop.Sum(t => t.AmountSun), trxToShop[0].FromAddress)
            : (TronCoin.Usdt, 0L, null);
        if (from is null)
            return tx.UsdtTransfers.Count > 0
                ? new(PaymentVerdict.Reject, PaymentReason.WrongAddress, 0, tx.UsdtTransfers[0].FromAddress, tx.UsdtTransfers[0].ToAddress)
                : new(PaymentVerdict.Reject, PaymentReason.WrongAddress, 0, trx[0].FromAddress, trx[0].ToAddress, TronCoin.Trx);

        if (tx.BlockTime is { } sent && sent < approvedAt - ClockSkew)
            return new(PaymentVerdict.Reject, PaymentReason.TooEarly, amount, from, address, coin);
        return new(PaymentVerdict.Credit, PaymentReason.None, amount, from, address, coin);
    }

    private static PaymentCheckResult Reject(PaymentReason reason) => new(PaymentVerdict.Reject, reason);
}
