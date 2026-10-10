using SponsorBot.Core.AdShop;
using SponsorBot.Host.Features.AdShop;
using SponsorBot.Tron;
using SponsorBot.Tron.Fake;

namespace SponsorBot.Tests.Unit;

public class PaymentTests
{
    private static readonly DateTimeOffset Approved = new(2026, 10, 9, 12, 0, 0, TimeSpan.Zero);
    private static readonly string Shop = TronAddress.FromHex("11223344556677889900aabbccddeeff00112233")!;
    private static readonly string Buyer = TronAddress.FromHex("aabbccddeeff00112233445566778899aabbccdd")!;
    private static readonly string Elsewhere = TronAddress.FromHex("0000000000000000000000000000000000000001")!;

    [Fact]
    public void Tron_addresses_are_checked_to_the_last_character()
    {
        TronAddress.IsValid(TronNetworks.UsdtContract(TronNetwork.Mainnet)).ShouldBeTrue();
        TronAddress.IsValid(TronNetworks.UsdtContract(TronNetwork.Nile)).ShouldBeTrue();
        TronAddress.IsValid(Shop).ShouldBeTrue();
        TronAddress.ToHex(Shop).ShouldBe("11223344556677889900aabbccddeeff00112233");
        TronAddress.FromHex("41" + "11223344556677889900aabbccddeeff00112233").ShouldBe(Shop);

        // One character changed breaks the checksum; the wrong length or alphabet isn't an address at all.
        var typo = Shop[..10] + (Shop[10] == 'a' ? 'b' : 'a') + Shop[11..];
        TronAddress.IsValid(typo).ShouldBeFalse();
        TronAddress.IsValid(Shop[..33]).ShouldBeFalse();
        TronAddress.IsValid("0x" + new string('a', 40)).ShouldBeFalse();
        TronAddress.IsValid(null).ShouldBeFalse();
    }

    [Fact]
    public void A_transaction_hash_is_found_on_its_own_or_in_a_link()
    {
        var hash = new string('a', 32) + new string('B', 32);
        TransactionIds.Find(hash).ShouldBe(hash.ToLowerInvariant());
        TransactionIds.Find($"  paid! {hash}  ").ShouldBe(hash.ToLowerInvariant());
        TransactionIds.Find($"https://tronscan.org/#/transaction/{hash}").ShouldBe(hash.ToLowerInvariant());
        TransactionIds.Find("0x" + hash).ShouldBe(hash.ToLowerInvariant());
        TransactionIds.Normalize("0x" + hash).ShouldBe(hash.ToLowerInvariant());

        TransactionIds.Find(hash[..63]).ShouldBeNull();
        TransactionIds.Find(hash + "c").ShouldBeNull();
        TransactionIds.Find($"{hash} and {new string('c', 64)}").ShouldBeNull();
        TransactionIds.Find("hello").ShouldBeNull();
        TransactionIds.Find(null).ShouldBeNull();
    }

    private static ChainTransaction Confirmed(DateTimeOffset at, params UsdtTransfer[] transfers) =>
        new("tx", ChainTransactionState.Confirmed, at, transfers);

    [Fact]
    public void Only_confirmed_usdt_to_the_shop_after_approval_counts()
    {
        var later = Approved.AddMinutes(3);
        var now = Approved.AddMinutes(5);

        var paid = PaymentCheck.Evaluate(Confirmed(later, new UsdtTransfer(Buyer, Shop, 15_000_000)), Shop, Approved, now, now);
        paid.Verdict.ShouldBe(PaymentVerdict.Credit);
        paid.AmountMicros.ShouldBe(15_000_000);
        paid.FromAddress.ShouldBe(Buyer);

        // Two transfers to the shop in one transaction (an exchange's batch) add up; others in it don't count.
        PaymentCheck.Evaluate(Confirmed(later, new UsdtTransfer(Buyer, Shop, 5_000_000), new UsdtTransfer(Buyer, Elsewhere, 9_000_000),
            new UsdtTransfer(Buyer, Shop, 2_500_000)), Shop, Approved, now, now).AmountMicros.ShouldBe(7_500_000);

        var elsewhere = PaymentCheck.Evaluate(Confirmed(later, new UsdtTransfer(Buyer, Elsewhere, 15_000_000)), Shop, Approved, now, now);
        (elsewhere.Verdict, elsewhere.Reason, elsewhere.ToAddress).ShouldBe((PaymentVerdict.Reject, PaymentReason.WrongAddress, Elsewhere));
        PaymentCheck.Evaluate(Confirmed(later), Shop, Approved, now, now).Reason.ShouldBe(PaymentReason.NoUsdt);
        PaymentCheck.Evaluate(new ChainTransaction("tx", ChainTransactionState.Failed, later, []), Shop, Approved, now, now)
            .Reason.ShouldBe(PaymentReason.Failed);

        // Sent before the approval: the chain is public, so it can't count on its own (but its amount is kept).
        var early = PaymentCheck.Evaluate(Confirmed(Approved.AddMinutes(-10), new UsdtTransfer(Buyer, Shop, 15_000_000)), Shop, Approved, now, now);
        (early.Verdict, early.Reason, early.AmountMicros).ShouldBe((PaymentVerdict.Reject, PaymentReason.TooEarly, 15_000_000L));
        PaymentCheck.Evaluate(Confirmed(Approved.AddMinutes(-1), new UsdtTransfer(Buyer, Shop, 1)), Shop, Approved, now, now)
            .Verdict.ShouldBe(PaymentVerdict.Credit);
    }

    [Fact]
    public void Unknown_or_unconfirmed_transactions_are_waited_for_then_turned_down()
    {
        var sent = Approved.AddMinutes(1);
        PaymentCheck.Evaluate(ChainTransaction.NotFound("tx"), Shop, Approved, sent, sent.AddMinutes(14))
            .ShouldBe(new PaymentCheckResult(PaymentVerdict.Wait, PaymentReason.NotFoundYet));
        PaymentCheck.Evaluate(ChainTransaction.NotFound("tx"), Shop, Approved, sent, sent.AddMinutes(15))
            .ShouldBe(new PaymentCheckResult(PaymentVerdict.Reject, PaymentReason.NotOnTron));
        var unconfirmed = new ChainTransaction("tx", ChainTransactionState.Unconfirmed, sent, []);
        PaymentCheck.Evaluate(unconfirmed, Shop, Approved, sent, sent.AddMinutes(1)).Reason.ShouldBe(PaymentReason.Confirming);
        PaymentCheck.Evaluate(unconfirmed, Shop, Approved, sent, sent.AddMinutes(20)).Reason.ShouldBe(PaymentReason.NeverConfirmed);
    }

    [Fact]
    public async Task The_client_reads_transfers_from_tron_s_event_log()
    {
        var tron = new FakeTronGrid { RequiredKey = "key-1" };
        var client = new TronGridClient(new HttpClient(tron));
        var at = Approved.AddMinutes(2);
        var usdt = tron.Pay(TronNetwork.Nile, Buyer, Shop, 12.5m, at);
        var unconfirmed = tron.Pay(TronNetwork.Nile, Buyer, Shop, 1m, at, confirmed: false);
        var fake = tron.Pay(TronNetwork.Nile, Buyer, Shop, 99m, at, contract: Elsewhere);
        var trx = tron.PayTrx(TronNetwork.Nile, at);

        var tx = await client.GetTransactionAsync(TronNetwork.Nile, "key-1", usdt, CancellationToken.None);
        tx.State.ShouldBe(ChainTransactionState.Confirmed);
        tx.BlockTime.ShouldBe(at);
        tx.UsdtTransfers.ShouldBe([new UsdtTransfer(Buyer, Shop, 12_500_000)]);
        (await client.GetTransactionAsync(TronNetwork.Nile, "key-1", unconfirmed, CancellationToken.None)).State
            .ShouldBe(ChainTransactionState.Unconfirmed);
        // A token that merely calls itself USDT isn't USDT.
        (await client.GetTransactionAsync(TronNetwork.Nile, "key-1", fake, CancellationToken.None)).UsdtTransfers.ShouldBeEmpty();
        (await client.GetTransactionAsync(TronNetwork.Nile, "key-1", trx, CancellationToken.None)).UsdtTransfers.ShouldBeEmpty();
        // Each network knows only its own transactions.
        (await client.GetTransactionAsync(TronNetwork.Mainnet, "key-1", usdt, CancellationToken.None)).State
            .ShouldBe(ChainTransactionState.NotFound);
        tron.Fail(usdt);
        (await client.GetTransactionAsync(TronNetwork.Nile, "key-1", usdt, CancellationToken.None)).State
            .ShouldBe(ChainTransactionState.Failed);

        (await client.GetLatestBlockAsync(TronNetwork.Nile, "key-1", CancellationToken.None)).ShouldBe(tron.Block);
        (await Should.ThrowAsync<TronGridException>(() => client.GetLatestBlockAsync(TronNetwork.Nile, "wrong", CancellationToken.None)))
            .IsKeyRefused.ShouldBeTrue();
        tron.Calls.ShouldAllBe(c => c.Host == "nile.trongrid.io" || c.Host == "api.trongrid.io");
        tron.Calls.ShouldContain(c => c.Path == "walletsolidity/gettransactioninfobyid" && c.Key == "key-1");
        tron.Down = true;
        (await Should.ThrowAsync<TronGridException>(() => client.GetLatestBlockAsync(TronNetwork.Nile, "key-1", CancellationToken.None)))
            .IsKeyRefused.ShouldBeFalse();
    }

    [Fact]
    public void Deadlines_never_pass_the_first_time_and_reminders_come_once_each()
    {
        var window = TimeSpan.FromMinutes(15);
        PaymentRules.PayBy(Approved, window, Approved.AddDays(2)).ShouldBe(Approved.AddMinutes(15));
        PaymentRules.PayBy(Approved, window, Approved.AddMinutes(10)).ShouldBe(Approved.AddMinutes(10));
        PaymentRules.PayBy(Approved, window, null).ShouldBe(Approved.AddMinutes(15));
        PaymentRules.Due(30, 10).ShouldBe(20);
        PaymentRules.Due(30, 35).ShouldBe(0);

        var payBy = Approved.AddHours(48);
        PaymentRules.ReminderDue(Approved.AddHours(23), payBy, 0, Approved).ShouldBeNull();
        PaymentRules.ReminderDue(Approved.AddHours(25), payBy, 0, Approved).ShouldBe(0);
        PaymentRules.ReminderDue(Approved.AddHours(25), payBy, 1, Approved).ShouldBeNull();
        PaymentRules.ReminderDue(Approved.AddHours(46), payBy, 1, Approved).ShouldBe(1);
        PaymentRules.ReminderDue(Approved.AddHours(46), payBy, 2, Approved).ShouldBeNull();
        // Skipped straight past the first mark: only the later one goes.
        PaymentRules.ReminderDue(Approved.AddHours(46), payBy, 0, Approved).ShouldBe(1);
        // Never right after they paid something, and never once the time is up.
        PaymentRules.ReminderDue(Approved.AddHours(46), payBy, 1, Approved.AddHours(45.5)).ShouldBeNull();
        PaymentRules.ReminderDue(Approved.AddHours(49), payBy, 0, Approved).ShouldBeNull();
    }

    [Fact]
    public void Amounts_to_pay_are_written_exactly_and_times_left_plainly()
    {
        AdShopText.Exact(45m).ShouldBe("45");
        AdShopText.Exact(12.5m).ShouldBe("12.50");
        AdShopText.Exact(0.123456m).ShouldBe("0.123456");
        AdShopText.Exact(1200.1m).ShouldBe("1,200.10");
        AdShopText.Left(TimeSpan.FromMinutes(15)).ShouldBe("15 minutes");
        AdShopText.Left(TimeSpan.FromSeconds(20)).ShouldBe("1 minute");
        AdShopText.Left(TimeSpan.FromMinutes(90)).ShouldBe("1 hour 30 minutes");
        AdShopText.Left(TimeSpan.FromHours(5.5)).ShouldBe("5 hours");
        AdShopText.Left(TimeSpan.FromHours(48)).ShouldBe("2 days");
        AdShopText.Left(TimeSpan.FromHours(30)).ShouldBe("1 day 6 hours");
        AdShopText.Network(PaymentSettings.Nile).ShouldContain("Nile");
    }

    [Fact]
    public void Post_links_point_at_public_and_private_channels()
    {
        RunRules.PostLink(-1001234567890, "cinema_club", 42).ShouldBe("https://t.me/cinema_club/42");
        RunRules.PostLink(-1001234567890, null, 42).ShouldBe("https://t.me/c/1234567890/42");
        RunRules.PostLink(-1001234567890, null, null).ShouldBeNull();
    }
}
