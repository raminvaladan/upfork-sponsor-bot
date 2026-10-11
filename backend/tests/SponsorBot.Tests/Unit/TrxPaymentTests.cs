using SponsorBot.Core.AdShop;
using SponsorBot.Tron;
using SponsorBot.Tron.Fake;

namespace SponsorBot.Tests.Unit;

/// <summary>Paying in TRX, TRON's own coin, as well as USDT: reading it on the chain, the rules, the rate.</summary>
public class TrxPaymentTests
{
    private static readonly DateTimeOffset Approved = new(2026, 10, 9, 12, 0, 0, TimeSpan.Zero);
    private static readonly string Shop = TronAddress.FromHex("11223344556677889900aabbccddeeff00112233")!;
    private static readonly string Buyer = TronAddress.FromHex("aabbccddeeff00112233445566778899aabbccdd")!;
    private static readonly string Elsewhere = TronAddress.FromHex("0000000000000000000000000000000000000001")!;

    private static ChainTransaction Trx(DateTimeOffset at, params TrxTransfer[] transfers) =>
        new("tx", ChainTransactionState.Confirmed, at, []) { TrxTransfers = transfers };

    [Fact]
    public void Trx_counts_only_where_the_order_takes_it()
    {
        var later = Approved.AddMinutes(3);
        var now = Approved.AddMinutes(5);
        var sent = Trx(later, new TrxTransfer(Buyer, Shop, 50_000_000));

        var paid = PaymentCheck.Evaluate(sent, Shop, Approved, now, now, acceptTrx: true);
        (paid.Verdict, paid.Coin, paid.AmountMicros, paid.FromAddress).ShouldBe((PaymentVerdict.Credit, TronCoin.Trx, 50_000_000L, Buyer));
        PaymentCheck.Evaluate(sent, Shop, Approved, now, now).Reason.ShouldBe(PaymentReason.NoUsdt);

        var elsewhere = PaymentCheck.Evaluate(Trx(later, new TrxTransfer(Buyer, Elsewhere, 50_000_000)), Shop, Approved, now, now, true);
        (elsewhere.Reason, elsewhere.ToAddress, elsewhere.Coin).ShouldBe((PaymentReason.WrongAddress, Elsewhere, TronCoin.Trx));
        PaymentCheck.Evaluate(Trx(Approved.AddMinutes(-10), new TrxTransfer(Buyer, Shop, 50_000_000)), Shop, Approved, now, now, true)
            .Reason.ShouldBe(PaymentReason.TooEarly);

        // USDT is still USDT where TRX is taken too.
        var usdt = new ChainTransaction("tx", ChainTransactionState.Confirmed, later, [new UsdtTransfer(Buyer, Shop, 15_000_000)]);
        PaymentCheck.Evaluate(usdt, Shop, Approved, now, now, true).Coin.ShouldBe(TronCoin.Usdt);
    }

    [Fact]
    public void Trx_amounts_round_up_to_cover_the_price()
    {
        PaymentRules.TrxFor(15m, 0.30m).ShouldBe(50m);
        PaymentRules.TrxFor(0.5m, 0.3301m).ShouldBe(1.52m); // 1.5147… → 1.52: paying it never falls short
        PaymentRules.TrxFor(0m, 0.30m).ShouldBe(0m);
        PaymentRules.UsdtFor(50m, 0.30m).ShouldBe(15m);
        PaymentRules.UsdtFor(1.52m, 0.3301m).ShouldBe(0.501752m);
        PaymentRules.CheckTrxRate(null).ShouldBeNull();
        PaymentRules.CheckTrxRate(0.3m).ShouldBeNull();
        PaymentRules.CheckTrxRate(0m).ShouldNotBeNull();
        PaymentRules.CheckTrxRate(0.1234567m).ShouldNotBeNull();

        var order = new AdOrder { UserName = "Dana", CardName = "Post", Total = 15m, Paid = 6m, TrxRate = 0.30m };
        order.DueTrx.ShouldBe(30m);
        new AdOrder { UserName = "Dana", CardName = "Post", Total = 15m }.DueTrx.ShouldBeNull();
    }

    [Fact]
    public async Task The_client_reads_a_plain_trx_transfer_and_the_market_price()
    {
        var tron = new FakeTronGrid();
        var client = new TronGridClient(new HttpClient(tron));
        var at = Approved.AddMinutes(2);
        var trx = tron.PayTrx(TronNetwork.Nile, at, Buyer, Shop, 50m);
        var unconfirmed = tron.PayTrx(TronNetwork.Nile, at, Buyer, Shop, 5m, confirmed: false);

        var tx = await client.GetTransactionAsync(TronNetwork.Nile, null, trx, CancellationToken.None);
        tx.State.ShouldBe(ChainTransactionState.Confirmed);
        tx.UsdtTransfers.ShouldBeEmpty();
        tx.TrxTransfers.ShouldBe([new TrxTransfer(Buyer, Shop, 50_000_000)]);
        (await client.GetTransactionAsync(TronNetwork.Nile, null, unconfirmed, CancellationToken.None)).State
            .ShouldBe(ChainTransactionState.Unconfirmed);
        tron.Calls.ShouldContain(c => c.Path == "walletsolidity/gettransactionbyid");

        var prices = new TrxPriceClient(new HttpClient(tron));
        (await prices.GetUsdtPerTrxAsync(CancellationToken.None)).ShouldBe(0.30m);
        tron.TrxPrice = null;
        (await prices.GetUsdtPerTrxAsync(CancellationToken.None)).ShouldBeNull();
    }
}
