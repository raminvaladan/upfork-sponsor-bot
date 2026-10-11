using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Gating;
using SponsorBot.Core.Queue;
using SponsorBot.Host.Features.AdShop;
using SponsorBot.Host.Features.Campaigns;
using SponsorBot.Telegram.Fake;
using SponsorBot.Tron;

namespace SponsorBot.Tests.Integration;

/// <summary>Phase 8 end to end: paying for approved orders in USDT (or TRX) on TRON, and the run queue that runs the ads.</summary>
public class AdPaymentTests : IAsyncLifetime
{
    private readonly ApiFactory _api = new();
    private HttpClient _owner = null!;
    private Guid _botId;
    private string _token = null!;
    private Guid _films;
    private Guid _card;
    private const long Films = -1004000000001;
    private const long Sponsor = -1004000000002;
    private const long Advertiser = 4242;
    private const string Name = "Dana";
    private const string Key = "nile-key-0f3a";
    private static readonly string Shop = TronAddress.FromHex("11223344556677889900aabbccddeeff00112233")!;
    private static readonly string Wallet = TronAddress.FromHex("aabbccddeeff00112233445566778899aabbccdd")!;
    private static readonly string Elsewhere = TronAddress.FromHex("0000000000000000000000000000000000000001")!;

    // Friday 9 October 2026, 12:00 UTC: 15:30 in the workspace (Asia/Tehran).
    private DateTimeOffset Now => _api.Clock.GetUtcNow();

    // Wednesday 14 October, 10:00 and 21:00 in Tehran.
    private static readonly DateTimeOffset WedMorning = new(2026, 10, 14, 6, 30, 0, TimeSpan.Zero);

    public async Task InitializeAsync()
    {
        await _api.InitializeAsync();
        _api.Tron.RequiredKey = Key;
        _owner = await _api.SetUpAsync();
        _token = _api.Telegram.AddBot("night_owl_bot", "Night Owl Films");
        var response = await _owner.PostAsJsonAsync("/api/bots", new { token = _token, mode = "polling" });
        _botId = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        _api.Telegram.AddChat(Films, "Night Owl Films", "night_owl_films", members: 52_000);
        _api.Telegram.MakeAdmin(_token, Films);
        _films = Id((await Ok(await _owner.PostAsJsonAsync("/api/channels", new { query = "@night_owl_films", bots = new[] { _botId } })))[0]);
        await Ok(await _owner.PutAsJsonAsync("/api/ad-shop/settings", new { horizonDays = 14, leadHours = 0, maxSlotsPerOrder = 3, reviewHours = 24 }));
        _card = Id(await Ok(await _owner.PostAsJsonAsync("/api/ad-shop/cards", new
        {
            name = "Post in @night_owl_films", price = 15m, kind = "channelPost", bots = new[] { _botId }, channelId = _films,
            staysHours = 24, pinHours = 6, textNeed = "required", textLimit = 200, mediaNeed = "none", linkNeed = "optional",
        })));
        await Ok(await _owner.PostAsJsonAsync("/api/ad-shop/patterns",
            new { weekdays = new[] { 1, 2, 3, 4, 5, 6, 7 }, times = new[] { 600, 1260 }, capacity = 2, cards = new[] { _card } }));
    }

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    // ── Helpers ─────────────────────────────────────────────────────────────────────────────────────────────────

    private static Guid Id(JsonElement row) => row.GetProperty("id").GetGuid();

    private static async Task<JsonElement> Ok(HttpResponseMessage response)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    /// <summary>The shop's payments: USDT only unless <paramref name="trx"/> (most tests read the USDT-only words).</summary>
    private async Task SetUpPaymentsAsync(bool trx = false, decimal? trxRate = null) => await Ok(await _owner.PutAsJsonAsync(
        "/api/ad-shop/payments/settings",
        new { address = Shop, network = "nile", apiKey = Key, windowMinutes = 15, graceHours = 48, acceptTrx = trx, trxRate }));

    private FakeBot Bot => _api.Telegram.Bot(_token);

    private List<FakeSent> Seen(long chat = Advertiser) => Bot.Sent
        .Where(s => s.Method is "sendMessage" or "editMessageText" or "sendPhoto" or "sendVideo" &&
                    s.Payload["chat_id"]?.GetValue<long>() == chat)
        .ToList();

    private FakeSent Last(long chat = Advertiser) => Seen(chat).Last();

    private static string Text(FakeSent sent) =>
        sent.Payload["text"]?.GetValue<string>() ?? sent.Payload["caption"]?.GetValue<string>() ?? "";

    /// <summary>Everything the advertiser read since <paramref name="from"/>, joined.</summary>
    private string Since(int from) => string.Join("\n---\n", Seen().Skip(from).Select(Text));

    private static List<JsonObject> Buttons(FakeSent sent) =>
        sent.Payload["reply_markup"]?["inline_keyboard"]?.AsArray().SelectMany(r => r!.AsArray()).Select(b => b!.AsObject()).ToList() ?? [];

    private static JsonObject Button(FakeSent sent, string text) =>
        Buttons(sent).FirstOrDefault(b => b["text"]!.GetValue<string>().Contains(text, StringComparison.Ordinal))
        ?? throw new InvalidOperationException($"No “{text}” button in: {string.Join(" | ", Buttons(sent).Select(b => b["text"]))}");

    private async Task SendAsync(JsonObject update)
    {
        var id = _api.Telegram.QueueUpdate(_token, update);
        await ApiFactory.Eventually(() => _api.DbAsync(db =>
            db.Inbox.AnyAsync(i => i.BotId == _botId && i.UpdateId == id && i.Status == InboxStatus.Done)), $"update {id} to be handled");
        await SettleAsync();
    }

    private async Task SettleAsync()
    {
        await Task.Delay(50);
        await ApiFactory.Eventually(() => _api.DbAsync(async db =>
            !await db.Inbox.AnyAsync(i => i.Status == InboxStatus.Pending || i.Status == InboxStatus.Processing) &&
            !await db.Outbox.AnyAsync(o => o.Status == OutboxStatus.Pending && o.NotBefore <= Now)), "the bot to answer");
    }

    private Task SayAsync(string text, long user = Advertiser) => SendAsync(Updates.PrivateText(user, Name, text));

    private Task TapAsync(string text, FakeSent? under = null, long user = Advertiser)
    {
        var sent = under ?? Last(user);
        var data = Button(sent, text)["callback_data"]!.GetValue<string>();
        return SendAsync(Updates.Callback(user, Name, sent.MessageId, data));
    }

    /// <summary>A card's own message on /ads: the latest one titled with its name.</summary>
    private FakeSent Card(string name, long user = Advertiser) =>
        Seen(user).Last(s => Text(s).StartsWith($"<b>{name}", StringComparison.Ordinal));

    /// <summary>Taps Book under a card's message.</summary>
    private Task BookAsync(string card, long user = Advertiser) => TapAsync("Book", Card(card, user), user);

    /// <summary>A post order for Wednesday's times (both, or the morning only), sent for review.</summary>
    private async Task<AdOrder> PlaceOrderAsync(string card = "Post in @night_owl_films", bool evening = false, long user = Advertiser)
    {
        await SayAsync("/ads", user);
        await BookAsync(card, user);
        await SayAsync("Fresh popcorn, every night", user);
        await TapAsync("Skip", null, user);
        await TapAsync("Wed 14 Oct", null, user);
        await TapAsync("10:00", null, user);
        if (evening) await TapAsync("21:00", null, user);
        await TapAsync("Done", null, user);
        await TapAsync("Send for review", null, user);
        return await _api.DbAsync(db => db.AdOrders.AsNoTracking().Where(o => o.UserId == user).OrderByDescending(o => o.Number).FirstAsync());
    }

    private async Task ApproveAsync(AdOrder order)
    {
        await Ok(await _owner.PostAsync($"/api/ad-shop/orders/{order.Id}/approve", null));
        await SettleAsync();
    }

    private Task<AdOrder> OrderAsync(long number) => _api.DbAsync(db => db.AdOrders.AsNoTracking().SingleAsync(o => o.Number == number));

    /// <summary>The quick loop: payments looked up on TRON, then the run queue.</summary>
    private async Task RunAsync()
    {
        await _api.Services.GetRequiredService<AdShopRunner>().TickAsync(CancellationToken.None);
        await SettleAsync();
    }

    /// <summary>The slow clock: deadlines and reminders.</summary>
    private async Task<int> ClockAsync()
    {
        var expired = await _api.Services.GetRequiredService<AdShopClock>().TickAsync(sync: false, CancellationToken.None);
        await SettleAsync();
        return expired;
    }

    private string Pay(decimal amount, string? to = null, DateTimeOffset? at = null, bool confirmed = true) =>
        _api.Tron.Pay(TronNetwork.Nile, Wallet, to ?? Shop, amount, at ?? Now, confirmed);

    private Task<int> TakenAsync(Guid slot) => _api.DbAsync(db => db.AdSlots.Where(s => s.Id == slot).Select(s => s.Taken).SingleAsync());

    // ── Settings ────────────────────────────────────────────────────────────────────────────────────────────────

    [Fact]
    public async Task Payment_settings_check_the_address_and_keep_the_key_secret()
    {
        // Nothing can be approved before there's an address to pay.
        var order = await PlaceOrderAsync();
        var early = await _owner.PostAsync($"/api/ad-shop/orders/{order.Id}/approve", null);
        early.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await early.Content.ReadAsStringAsync()).ShouldContain("no_payments");

        var bad = await _owner.PutAsJsonAsync("/api/ad-shop/payments/settings",
            new { address = Shop[..33] + "x", network = "nile", windowMinutes = 2, graceHours = 48 });
        bad.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var fields = (await bad.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("fields");
        fields.GetProperty("address").GetString()!.ShouldContain("isn't a TRON address");
        fields.GetProperty("windowMinutes").GetString()!.ShouldContain("Between 5 minutes");

        var saved = await Ok(await _owner.PutAsJsonAsync("/api/ad-shop/payments/settings",
            new { address = Shop, network = "nile", apiKey = Key, windowMinutes = 20, graceHours = 24 }));
        saved.GetProperty("hasKey").GetBoolean().ShouldBeTrue();
        saved.GetProperty("keyHint").GetString().ShouldBe("••••0f3a");
        saved.GetProperty("ready").GetBoolean().ShouldBeTrue();
        saved.GetProperty("usdtContract").GetString().ShouldBe(TronNetworks.UsdtContract(TronNetwork.Nile));
        saved.ToString().ShouldNotContain(Key);
        (await _api.DbAsync(db => db.AppSettings.SingleAsync(s => s.Key == PaymentSettings.Key))).Value.ShouldNotContain(Key);

        // Saving again without a key keeps it; the test reaches TronGrid with it.
        await Ok(await _owner.PutAsJsonAsync("/api/ad-shop/payments/settings",
            new { address = Shop, network = "nile", windowMinutes = 15, graceHours = 48 }));
        var test = await Ok(await _owner.PostAsJsonAsync("/api/ad-shop/payments/settings/test", new { }));
        test.GetProperty("block").GetInt64().ShouldBe(_api.Tron.Block);
        _api.Tron.Calls.Last().ShouldBe(("nile.trongrid.io", "wallet/getnowblock", (string?)Key));
        var refused = await _owner.PostAsJsonAsync("/api/ad-shop/payments/settings/test", new { apiKey = "wrong" });
        refused.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await refused.Content.ReadAsStringAsync()).ShouldContain("key_refused");
        _api.Logs.ShouldNotContain(line => line.Contains(Key));

        await ApproveAsync(order);
        (await OrderAsync(order.Number)).PayTo.ShouldBe(Shop);
    }

    // ── Paying ──────────────────────────────────────────────────────────────────────────────────────────────────

    [Fact]
    public async Task An_order_paid_in_full_is_booked_and_its_post_runs_on_time()
    {
        await SetUpPaymentsAsync();
        var order = await PlaceOrderAsync();
        await ApproveAsync(order);
        var approved = await OrderAsync(order.Number);
        approved.PayBy.ShouldBe(Now.AddMinutes(15));
        (await _api.DbAsync(db => db.AdBookings.SingleAsync(b => b.OrderId == order.Id))).HoldUntil.ShouldBe(Now.AddMinutes(15));
        Last().Method.ShouldBe("sendPhoto");
        Text(Last()).ShouldContain("Send exactly <b>15 USDT</b>");

        // Anything but a hash gets a reminder of how to pay.
        await SayAsync("how do I pay?");
        Text(Last()).ShouldContain("To pay for order #1001, send <b>15 USDT</b>");

        var txid = Pay(15m);
        await SayAsync($"Done! https://nile.tronscan.org/#/transaction/{txid}");
        Text(Last()).ShouldContain("Checking your payment for order #1001");
        await RunAsync();
        Text(Last()).ShouldContain("Order #1001 is paid.");
        Text(Last()).ShouldContain("• Wed, Oct 14 · 10:00");

        var paid = await OrderAsync(order.Number);
        (paid.Status, paid.Paid, paid.PaidAt, paid.PayBy).ShouldBe((OrderStatus.Paid, 15m, (DateTimeOffset?)Now, (DateTimeOffset?)null));
        (await _api.DbAsync(db => db.AdBookings.SingleAsync(b => b.OrderId == order.Id))).State.ShouldBe(BookingState.Paid);
        var detail = await _owner.GetFromJsonAsync<JsonElement>($"/api/ad-shop/orders/{order.Id}");
        var payment = detail.GetProperty("payments")[0];
        payment.GetProperty("state").GetString().ShouldBe("credited");
        payment.GetProperty("amount").GetDecimal().ShouldBe(15m);
        payment.GetProperty("fromAddress").GetString().ShouldBe(Wallet);
        payment.GetProperty("url").GetString().ShouldBe($"https://nile.tronscan.org/#/transaction/{txid}");
        detail.GetProperty("runs")[0].GetProperty("state").GetString().ShouldBe("scheduled");
        var revenue = await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/payments/revenue");
        revenue.GetProperty("received").GetProperty("usdt").GetDecimal().ShouldBe(15m);
        revenue.GetProperty("thisMonth").GetProperty("usdt").GetDecimal().ShouldBe(15m);
        revenue.GetProperty("days")[29].GetProperty("amount").GetProperty("usdt").GetDecimal().ShouldBe(15m);
        var list = await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/payments");
        list.GetProperty("payments").GetArrayLength().ShouldBe(1);
        list.GetProperty("counts").GetProperty("credited").GetInt32().ShouldBe(1);
        var listed = list.GetProperty("payments")[0].GetProperty("order");
        (listed.GetProperty("number").GetInt64(), listed.GetProperty("channelTitle").GetString()).ShouldBe((order.Number, "Night Owl Films"));
        // Searched by hash, by order number and by channel; filtered by coin.
        (await _owner.GetFromJsonAsync<JsonElement>($"/api/ad-shop/payments?q={txid[..10]}")).GetProperty("total").GetInt32().ShouldBe(1);
        (await _owner.GetFromJsonAsync<JsonElement>($"/api/ad-shop/payments?q=%23{order.Number}")).GetProperty("total").GetInt32().ShouldBe(1);
        (await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/payments?q=owl%20films")).GetProperty("total").GetInt32().ShouldBe(1);
        (await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/payments?q=nothing-like-it")).GetProperty("total").GetInt32().ShouldBe(0);
        (await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/payments?coin=trx")).GetProperty("total").GetInt32().ShouldBe(0);

        // Nothing happens before its time.
        await RunAsync();
        Bot.Sent.ShouldNotContain(s => s.Payload["chat_id"] != null && s.Payload["chat_id"]!.GetValue<long>() == Films);

        // At its time it goes up in the channel, pinned quietly, and the advertiser gets the link.
        _api.Clock.Advance(WedMorning - Now);
        var heard = Seen().Count;
        await RunAsync();
        await RunAsync();
        var post = Bot.Sent.Single(s => s.Method == "sendMessage" && s.Payload["chat_id"]!.GetValue<long>() == Films);
        post.Payload["text"]!.GetValue<string>().ShouldBe("Fresh popcorn, every night");
        var pin = Bot.Sent.Single(s => s.Method == "pinChatMessage");
        pin.Payload["message_id"]!.GetValue<long>().ShouldBe(post.MessageId);
        pin.Payload["disable_notification"]!.GetValue<bool>().ShouldBeTrue();
        Since(heard).ShouldContain($"Your ad for order #1001 is up</b> in Night Owl Films:\nhttps://t.me/night_owl_films/{post.MessageId}");
        var run = await _api.DbAsync(db => db.AdRuns.AsNoTracking().SingleAsync());
        (run.State, run.MessageId, run.PinUntil, run.EndsAt).ShouldBe((RunState.Live, (long?)post.MessageId,
            (DateTimeOffset?)WedMorning.AddHours(6), (DateTimeOffset?)WedMorning.AddHours(24)));

        // Unpinned after six hours, deleted after a day, and the order is done.
        _api.Clock.Advance(TimeSpan.FromHours(6));
        await RunAsync();
        Bot.Sent.Single(s => s.Method == "unpinChatMessage").Payload["message_id"]!.GetValue<long>().ShouldBe(post.MessageId);
        _api.Clock.Advance(TimeSpan.FromHours(18));
        await RunAsync();
        Bot.Sent.Single(s => s.Method == "deleteMessage").Payload["chat_id"]!.GetValue<long>().ShouldBe(Films);
        (await _api.DbAsync(db => db.AdRuns.AsNoTracking().SingleAsync())).State.ShouldBe(RunState.Done);
        var done = await OrderAsync(order.Number);
        (done.Status, done.DoneAt).ShouldBe((OrderStatus.Done, (DateTimeOffset?)Now));
        Text(Last()).ShouldContain("Order #1001 has run in full.");
        await SayAsync("/orders");
        Text(Last()).ShouldContain("✔ Ran");
    }

    [Fact]
    public async Task Part_payments_get_time_for_the_rest_then_expire_with_a_refund_due()
    {
        await SetUpPaymentsAsync();
        var order = await PlaceOrderAsync(evening: true);
        order.Total.ShouldBe(30m);
        await ApproveAsync(order);
        await SayAsync(Pay(10m));
        await RunAsync();
        Text(Last()).ShouldContain("Received <b>10 USDT</b> of 30 for order #1001.");
        Text(Last()).ShouldContain("Send the remaining <b>20 USDT</b>");
        var partial = await OrderAsync(order.Number);
        (partial.Status, partial.Paid, partial.PayBy).ShouldBe((OrderStatus.Payment, 10m, (DateTimeOffset?)Now.AddHours(48)));
        (await _api.DbAsync(db => db.AdBookings.Where(b => b.OrderId == order.Id).Select(b => b.HoldUntil).ToListAsync()))
            .ShouldAllBe(h => h == Now.AddHours(48));
        await SayAsync("/orders");
        Text(Last()).ShouldContain("💳 Part paid");
        Buttons(Last()).ShouldNotContain(b => b["text"]!.GetValue<string>().StartsWith("Withdraw"));

        // Reminded with a day to go, and again with three hours.
        _api.Clock.Advance(TimeSpan.FromHours(23));
        var heard = Seen().Count;
        await ClockAsync();
        Seen().Count.ShouldBe(heard);
        _api.Clock.Advance(TimeSpan.FromHours(2));
        await ClockAsync();
        Text(Last()).ShouldContain("Order #1001: <b>20 USDT</b> still to pay");
        await ClockAsync();
        Seen().Count.ShouldBe(heard + 1);
        _api.Clock.Advance(TimeSpan.FromHours(21));
        await ClockAsync();
        Text(Last()).ShouldContain("(2 hours left)");

        // Time's up: the times are free again, and what they paid is owed back.
        _api.Clock.Advance(TimeSpan.FromHours(3));
        heard = Seen().Count;
        (await ClockAsync()).ShouldBe(1);
        Since(heard).ShouldContain("Order #1001 wasn’t paid in time");
        Since(heard).ShouldContain("The 10 USDT you paid for order #1001 will be sent back to you.");
        var expired = await OrderAsync(order.Number);
        (expired.Status, expired.RefundDue, expired.OwesRefund).ShouldBe((OrderStatus.Expired, (decimal?)10m, true));
        foreach (var slot in order.SlotIds) (await TakenAsync(slot)).ShouldBe(0);

        var refunds = await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/orders?state=refunds");
        refunds.GetProperty("orders").GetArrayLength().ShouldBe(1);
        refunds.GetProperty("summary").GetProperty("refundsDue").GetProperty("usdt").GetDecimal().ShouldBe(10m);
        (await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/orders/attention")).GetProperty("refunds").GetInt32().ShouldBe(1);
        (await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/payments/revenue")).GetProperty("refundsDue").GetProperty("usdt").GetDecimal().ShouldBe(10m);

        await Ok(await _owner.PostAsJsonAsync($"/api/ad-shop/orders/{order.Id}/refunded", new { note = "Sent back in 9f2c…41ab." }));
        await SettleAsync();
        Text(Last()).ShouldContain("The 10 USDT for order #1001 was sent back to you.");
        Text(Last()).ShouldContain("Sent back in 9f2c…41ab.");
        (await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/orders/attention")).GetProperty("refunds").GetInt32().ShouldBe(0);
        (await _owner.PostAsJsonAsync($"/api/ad-shop/orders/{order.Id}/refunded", new { })).StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task Payments_that_can_t_count_are_turned_down_with_the_reason()
    {
        await SetUpPaymentsAsync();
        var order = await PlaceOrderAsync();
        var sentEarly = Pay(15m, at: Now.AddMinutes(-30));
        await ApproveAsync(order);

        async Task<string> TryAsync(string txid)
        {
            await SayAsync(txid);
            await RunAsync();
            return Text(Last());
        }

        (await TryAsync(Pay(15m, to: Elsewhere))).ShouldContain($"This payment went to <code>{Elsewhere}</code>, not to the address for order #1001");
        // This shop takes USDT only, so TRX can't pay.
        (await TryAsync(_api.Tron.PayTrx(TronNetwork.Nile, Now, Wallet, Shop, 50m))).ShouldContain("didn’t send USDT on TRON. Other tokens");
        var failed = Pay(15m);
        _api.Tron.Fail(failed);
        (await TryAsync(failed)).ShouldContain("failed on TRON, so nothing moved");
        (await TryAsync(_api.Tron.Pay(TronNetwork.Mainnet, Wallet, Shop, 15m, Now))).ShouldContain("Checking");

        // A hash TRON doesn't know is looked for a quarter of an hour, then turned down.
        var unknown = new string('7', 64);
        await SayAsync(unknown);
        await RunAsync();
        (await _api.DbAsync(db => db.AdPayments.SingleAsync(p => p.Txid == unknown))).Note.ShouldBe("Not on TRON yet.");
        _api.Clock.Advance(TimeSpan.FromMinutes(15));
        await RunAsync();
        Text(Last()).ShouldContain("I can’t find this transaction on TRON.");

        (await TryAsync(sentEarly)).ShouldContain("was made before order #1001 was approved");
        var rejected = await _owner.GetFromJsonAsync<JsonElement>($"/api/ad-shop/orders/{order.Id}");
        var early = rejected.GetProperty("payments").EnumerateArray().Single(p => p.GetProperty("problem").GetString() == "tooEarly");
        early.GetProperty("amount").GetDecimal().ShouldBe(15m);
        (await OrderAsync(order.Number)).Status.ShouldBe(OrderStatus.Payment);

        // The owner knows it was for this order and counts it by hand.
        var counted = await Ok(await _owner.PostAsync($"/api/ad-shop/orders/{order.Id}/payments/{Id(early)}/credit", null));
        counted.GetProperty("order").GetProperty("status").GetString().ShouldBe("paid");
        await SettleAsync();
        Text(Last()).ShouldContain("Order #1001 is paid.");
        counted.GetProperty("payments").EnumerateArray().Single(p => Id(p) == Id(early)).GetProperty("byHand").GetBoolean().ShouldBeTrue();

        // And a transaction pays once.
        var second = await PlaceOrderAsync();
        await ApproveAsync(second);
        await SayAsync(sentEarly);
        Text(Last()).ShouldContain("already been used to pay for an order");
        (await _api.DbAsync(db => db.AdPayments.CountAsync(p => p.State == PaymentState.Checking))).ShouldBe(0);
    }

    [Fact]
    public async Task Unpaid_orders_expire_but_a_payment_sent_in_time_still_counts()
    {
        await SetUpPaymentsAsync();
        var first = await PlaceOrderAsync();
        await ApproveAsync(first);
        _api.Clock.Advance(TimeSpan.FromMinutes(14));
        (await ClockAsync()).ShouldBe(0);
        _api.Clock.Advance(TimeSpan.FromMinutes(2));
        (await ClockAsync()).ShouldBe(1);
        Text(Last()).ShouldContain("Order #1001 wasn’t paid in time");
        Text(Last()).ShouldNotContain("sent back");
        (await TakenAsync(first.SlotIds.Single())).ShouldBe(0);

        // Paid with a minute to spare, confirmed only after the deadline: it counts.
        var second = await PlaceOrderAsync();
        await ApproveAsync(second);
        _api.Clock.Advance(TimeSpan.FromMinutes(14));
        var txid = Pay(15m, confirmed: false);
        await SayAsync(txid);
        await RunAsync();
        (await _api.DbAsync(db => db.AdPayments.SingleAsync(p => p.Txid == txid))).Note!.ShouldContain("waiting for it to be confirmed");
        _api.Clock.Advance(TimeSpan.FromMinutes(3));
        (await ClockAsync()).ShouldBe(0);
        _api.Tron.Confirm(txid);
        await RunAsync();
        (await OrderAsync(second.Number)).Status.ShouldBe(OrderStatus.Paid);

        // One approved and not paid at all can still be withdrawn.
        var third = await PlaceOrderAsync();
        await ApproveAsync(third);
        await SayAsync("/orders");
        await TapAsync($"Withdraw #{third.Number}");
        (await OrderAsync(third.Number)).Status.ShouldBe(OrderStatus.Cancelled);
    }

    [Fact]
    public async Task Someone_with_two_orders_to_pay_says_which_one_and_overpaying_is_owed_back()
    {
        await SetUpPaymentsAsync();
        var first = await PlaceOrderAsync();
        var second = await PlaceOrderAsync();
        await ApproveAsync(first);
        await ApproveAsync(second);

        await SayAsync("/orders");
        Text(Last()).ShouldContain("✅ Approved, awaiting payment");
        var heard = Seen().Count;
        await TapAsync($"Pay #{first.Number}");
        Seen()[heard].Method.ShouldBe("sendPhoto");

        await SayAsync(Pay(20m));
        Text(Last()).ShouldBe("Which order is this payment for?");
        Buttons(Last()).Select(b => b["text"]!.GetValue<string>()).ShouldBe(["#1001 · 15 USDT", "#1002 · 15 USDT"]);
        await TapAsync("#1002");
        Text(Last()).ShouldContain("Checking your payment for order #1002");
        heard = Seen().Count;
        await RunAsync();
        Since(heard).ShouldContain("Order #1002 is paid.");
        Since(heard).ShouldContain("The 5 USDT you paid for order #1002 will be sent back to you.");
        var paid = await OrderAsync(second.Number);
        (paid.Status, paid.Paid, paid.RefundDue).ShouldBe((OrderStatus.Paid, 20m, (decimal?)5m));
        (await OrderAsync(first.Number)).Status.ShouldBe(OrderStatus.Payment);
    }

    // ── TRX ─────────────────────────────────────────────────────────────────────────────────────────────────────

    private string PayTrx(decimal trx, string? to = null) => _api.Tron.PayTrx(TronNetwork.Nile, Now, Wallet, to ?? Shop, trx);

    [Fact]
    public async Task An_order_can_be_paid_in_trx_at_the_rate_locked_when_it_was_approved()
    {
        await SetUpPaymentsAsync(trx: true);
        var settings = await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/payments/settings");
        (settings.GetProperty("acceptTrx").GetBoolean(), settings.GetProperty("trxRate").ValueKind).ShouldBe((true, JsonValueKind.Null));
        (await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/payments/trx-price")).GetProperty("market").GetDecimal().ShouldBe(0.30m);

        var order = await PlaceOrderAsync();
        await ApproveAsync(order);
        (await OrderAsync(order.Number)).TrxRate.ShouldBe(0.30m);
        Text(Last()).ShouldContain("Send exactly <b>15 USDT or 50 TRX</b> on the TRON Nile testnet to this address");
        await SayAsync("how do I pay?");
        Text(Last()).ShouldContain("send <b>15 USDT or 50 TRX</b>");

        // The market moves; the order keeps its rate. 20 TRX are 6 USDT of it.
        _api.Tron.TrxPrice = 0.40m;
        await SayAsync(PayTrx(20m));
        await RunAsync();
        Text(Last()).ShouldContain("Received <b>6 USDT</b> of 15 for order #1001");
        Text(Last()).ShouldContain("Send the remaining <b>9 USDT or 30 TRX</b>");

        await SayAsync(PayTrx(30m));
        await RunAsync();
        Text(Last()).ShouldContain("Order #1001 is paid.");
        var paid = await OrderAsync(order.Number);
        (paid.Status, paid.Paid, paid.RefundDue).ShouldBe((OrderStatus.Paid, 15m, (decimal?)null));

        var payments = (await _owner.GetFromJsonAsync<JsonElement>($"/api/ad-shop/orders/{order.Id}")).GetProperty("payments");
        payments.EnumerateArray().Select(p => (p.GetProperty("coin").GetString(), p.GetProperty("coinAmount").GetDecimal(),
            p.GetProperty("amount").GetDecimal())).ShouldBe([("trx", 20m, 6m), ("trx", 30m, 9m)]);
        // What came in was TRX, and it shows as TRX.
        var revenue = await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/payments/revenue");
        (revenue.GetProperty("received").GetProperty("trx").GetDecimal(), revenue.GetProperty("received").GetProperty("usdt").GetDecimal())
            .ShouldBe((50m, 0m));
    }

    [Fact]
    public async Task A_fixed_trx_rate_wins_and_trx_to_the_wrong_address_is_turned_down()
    {
        await SetUpPaymentsAsync(trx: true, trxRate: 0.25m);
        var order = await PlaceOrderAsync();
        await ApproveAsync(order);
        (await OrderAsync(order.Number)).TrxRate.ShouldBe(0.25m);
        Text(Last()).ShouldContain("<b>15 USDT or 60 TRX</b>");

        await SayAsync(PayTrx(60m, to: Elsewhere));
        await RunAsync();
        Text(Last()).ShouldContain($"This payment went to <code>{Elsewhere}</code>");

        // A little over the TRX figure settles it, and nothing is owed back for the rounding.
        await SayAsync(PayTrx(60.004m));
        await RunAsync();
        var paid = await OrderAsync(order.Number);
        (paid.Status, paid.Paid).ShouldBe((OrderStatus.Paid, 15.001m));
    }

    [Fact]
    public async Task Without_a_trx_price_an_order_is_quoted_in_usdt_and_trx_waits_for_one()
    {
        _api.Tron.TrxPrice = null;
        await SetUpPaymentsAsync(trx: true);
        var order = await PlaceOrderAsync();
        await ApproveAsync(order);
        (await OrderAsync(order.Number)).TrxRate.ShouldBeNull();
        Text(Last()).ShouldContain("Send exactly <b>15 USDT</b> on the TRON Nile testnet (TRC-20) to this address");

        // TRX sent anyway waits for a price, then counts at it.
        await SayAsync(PayTrx(50m));
        await RunAsync();
        var waiting = await _api.DbAsync(db => db.AdPayments.AsNoTracking().SingleAsync());
        (waiting.State, waiting.Note).ShouldBe((PaymentState.Checking, "TRX's price couldn't be fetched; trying again."));

        _api.Tron.TrxPrice = 0.30m;
        _api.Clock.Advance(TimeSpan.FromMinutes(2));
        await RunAsync();
        var paid = await OrderAsync(order.Number);
        (paid.Status, paid.TrxRate).ShouldBe((OrderStatus.Paid, (decimal?)0.30m));
    }

    // ── Running ─────────────────────────────────────────────────────────────────────────────────────────────────

    private async Task PayInFullAsync(AdOrder order)
    {
        await ApproveAsync(order);
        await SayAsync(Pay(order.Total));
        await RunAsync();
        (await OrderAsync(order.Number)).Status.ShouldBe(OrderStatus.Paid);
    }

    [Fact]
    public async Task A_gate_sponsorship_runs_as_a_campaign_and_reports_its_joins()
    {
        await SetUpPaymentsAsync();
        var card = Id(await Ok(await _owner.PostAsJsonAsync("/api/ad-shop/cards",
            new { name = "Gate sponsor, a day", price = 40m, kind = "gateSponsorship", bots = new[] { _botId }, days = 1 })));
        await Ok(await _owner.PostAsJsonAsync("/api/ad-shop/patterns",
            new { weekdays = new[] { 3 }, times = new[] { 600 }, capacity = 1, cards = new[] { card } }));
        _api.Telegram.AddChat(Sponsor, "Popcorn Daily", "popcorn_daily");
        _api.Telegram.MakeAdmin(_token, Sponsor);

        await SayAsync("/ads");
        await BookAsync("Gate sponsor, a day");
        await SayAsync("@popcorn_daily");
        await TapAsync("Wed 14 Oct");
        await TapAsync("10:00");
        await TapAsync("Done");
        await TapAsync("Send for review");
        var order = await _api.DbAsync(db => db.AdOrders.AsNoTracking().SingleAsync());
        await PayInFullAsync(order);

        _api.Clock.Advance(WedMorning - Now);
        await RunAsync();
        var campaign = await _api.DbAsync(db => db.Campaigns.AsNoTracking().SingleAsync());
        (campaign.ChatId, campaign.Status, campaign.EndsAt).ShouldBe((Sponsor, CampaignStatus.Running, (DateTimeOffset?)Now.AddDays(1)));
        campaign.Name.ShouldBe("Order #1001 · Popcorn Daily");
        Text(Last()).ShouldContain("Popcorn Daily is in the gate now</b> for order #1001.");
        Text(Last()).ShouldContain($"https://panel.test/r/{campaign.ReportToken}");
        (await _api.DbAsync(db => db.AdRuns.AsNoTracking().SingleAsync())).CampaignId.ShouldBe(campaign.Id);

        _api.Clock.Advance(TimeSpan.FromDays(1));
        await _api.Services.GetRequiredService<CampaignClock>().TickAsync(CancellationToken.None);
        await RunAsync();
        var heard = Seen().Count;
        await RunAsync();
        Seen().Count.ShouldBe(heard);
        Text(Seen()[^2]).ShouldContain("Order #1001: <b>0</b> people joined Popcorn Daily through the gate.");
        Text(Last()).ShouldContain("Order #1001 has run in full.");
    }

    [Fact]
    public async Task A_sponsorship_priced_per_thousand_joins_in_trx_sells_by_the_block_and_closes_at_its_total()
    {
        await SetUpPaymentsAsync(trx: true);
        var bad = await _owner.PostAsJsonAsync("/api/ad-shop/cards",
            new { name = "Per day", price = 30m, coin = "trx", kind = "gateSponsorship", bots = new[] { _botId }, days = 1, maxBlocks = 5 });
        bad.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var card = Id(await Ok(await _owner.PostAsJsonAsync("/api/ad-shop/cards", new
        {
            name = "Gate sponsor, per 1,000", price = 30m, coin = "trx", kind = "gateSponsorship", bots = new[] { _botId }, joins = 1000,
            maxBlocks = 10,
        })));
        var row = (await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/cards")).GetProperty("cards").EnumerateArray()
            .Single(c => Id(c) == card);
        (row.GetProperty("coin").GetString(), row.GetProperty("maxBlocks").GetInt32()).ShouldBe(("trx", 10));
        await Ok(await _owner.PostAsJsonAsync("/api/ad-shop/patterns",
            new { weekdays = new[] { 3 }, times = new[] { 600 }, capacity = 1, cards = new[] { card } }));
        _api.Telegram.AddChat(Sponsor, "Popcorn Daily", "popcorn_daily");
        _api.Telegram.MakeAdmin(_token, Sponsor);

        await SayAsync("/ads");
        var listed = Card("Gate sponsor, per 1,000");
        Text(listed).ShouldContain("<b>30 TRX</b> per 1,000 joins");
        Text(listed).ShouldContain("Priced per 1,000 joins, up to 10,000: until they’ve all joined");
        Buttons(listed).Select(b => b["text"]!.GetValue<string>()).ShouldBe(["Book"]);
        await TapAsync("Book", listed);
        Text(Last()).ShouldContain("Add @night_owl_bot to your channel as admin");
        await SayAsync("@popcorn_daily");
        // The choices and their sums are in the text; the buttons carry just the number.
        Text(Last()).ShouldContain("Every 1,000 joins cost <b>30 TRX</b>:");
        Text(Last()).ShouldContain("• 3,000 joins: 90 TRX");
        Text(Last()).ShouldContain("• 10,000 joins: 300 TRX");
        Buttons(Last()).Select(b => b["text"]!.GetValue<string>()).ShouldBe(["1,000", "2,000", "3,000", "5,000", "10,000", "‹ Back", "✖ Cancel"]);
        await TapAsync("3,000");
        await TapAsync("Wed 14 Oct");
        await TapAsync("10:00");
        await TapAsync("Done");
        Text(Last()).ShouldContain("Gate sponsor, per 1,000 · 3,000 joins × 1 = <b>90 TRX</b>");
        await TapAsync("Send for review");
        var order = await _api.DbAsync(db => db.AdOrders.AsNoTracking().SingleAsync());
        (order.Coin, order.Blocks, order.Joins, order.Total).ShouldBe((PayCoin.Trx, 3, (int?)3000, 90m));

        await ApproveAsync(order);
        Text(Last()).ShouldContain("Send exactly <b>90 TRX or 27 USDT</b> on the TRON Nile testnet");

        // USDT counts at the order's rate: 9 USDT are 30 TRX of it.
        await SayAsync(Pay(9m));
        await RunAsync();
        Text(Last()).ShouldContain("Received <b>30 TRX</b> of 90 for order #1001");
        Text(Last()).ShouldContain("Send the remaining <b>60 TRX or 18 USDT</b>");
        await SayAsync(PayTrx(60m));
        await RunAsync();
        var paid = await OrderAsync(order.Number);
        (paid.Status, paid.Paid).ShouldBe((OrderStatus.Paid, 90m));
        // 9 USDT and 60 TRX came in: each shows in its own coin.
        var received = (await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/payments/revenue")).GetProperty("received");
        (received.GetProperty("usdt").GetDecimal(), received.GetProperty("trx").GetDecimal()).ShouldBe((9m, 60m));

        // It runs as a campaign that closes once all 3,000 joined.
        _api.Clock.Advance(WedMorning - Now);
        await RunAsync();
        var campaign = await _api.DbAsync(db => db.Campaigns.AsNoTracking().SingleAsync());
        (campaign.Target, campaign.Price, campaign.Currency, campaign.EndsAt).ShouldBe(((int?)3000, (decimal?)90m, "TRX", (DateTimeOffset?)null));
    }

    [Fact]
    public async Task A_broadcast_goes_to_everyone_once_and_reports_its_reach()
    {
        await SetUpPaymentsAsync();
        var card = Id(await Ok(await _owner.PostAsJsonAsync("/api/ad-shop/cards", new
        {
            name = "Broadcast to everyone", price = 50m, kind = "broadcast", bots = new[] { _botId },
            textNeed = "required", textLimit = 1000, mediaNeed = "none", linkNeed = "optional",
        })));
        await Ok(await _owner.PostAsJsonAsync("/api/ad-shop/patterns",
            new { weekdays = new[] { 3 }, times = new[] { 600 }, capacity = 1, cards = new[] { card } }));
        foreach (var user in new long[] { 5001, 5002, 5003 }) await SendAsync(Updates.Start(user, $"Viewer {user}"));
        await _api.DbAsync(db => db.BotUsers.Where(u => u.UserId == 5003).ExecuteUpdateAsync(u => u.SetProperty(x => x.BlockedAt, Now)));

        var order = await PlaceOrderAsync("Broadcast to everyone");
        await PayInFullAsync(order);
        _api.Clock.Advance(WedMorning - Now);
        await RunAsync();
        var run = await _api.DbAsync(db => db.AdRuns.AsNoTracking().SingleAsync());
        run.Audience.ShouldBe(3);
        foreach (var user in new long[] { Advertiser, 5001, 5002 })
            Seen(user).ShouldContain(s => Text(s) == "Fresh popcorn, every night");
        Seen(5003).ShouldNotContain(s => Text(s) == "Fresh popcorn, every night");
        (await _api.DbAsync(db => db.Outbox.Where(o => o.AdRunId == run.Id).Select(o => o.Priority).Distinct().ToListAsync()))
            .ShouldBe([OutboxPriority.Broadcast]);

        await RunAsync();
        (await _api.DbAsync(db => db.AdRuns.AsNoTracking().SingleAsync())).Reached.ShouldBe(3);
        // It ran as a broadcast, so it shows on the Broadcasts page with its order.
        var listed = (await _owner.GetFromJsonAsync<JsonElement>("/api/broadcasts")).EnumerateArray().Single();
        listed.GetProperty("name").GetString().ShouldBe("Ad order #1001");
        listed.GetProperty("orderNumber").GetInt64().ShouldBe(1001);
        listed.GetProperty("status").GetString().ShouldBe("done");
        listed.GetProperty("sent").GetInt32().ShouldBe(3);
        Text(Seen()[^2]).ShouldContain("Order #1001: your ad reached <b>3</b> people.");
        Text(Last()).ShouldContain("Order #1001 has run in full.");
    }

    [Fact]
    public async Task A_time_that_can_t_run_waits_then_fails_and_its_share_is_owed_back()
    {
        await SetUpPaymentsAsync();
        var order = await PlaceOrderAsync();
        await PayInFullAsync(order);

        // The bot lost its right to post before the time came.
        _api.Telegram.MakeAdmin(_token, Films, canPost: false);
        await _api.DbAsync(db => db.Channels.Where(c => c.Id == _films).ExecuteUpdateAsync(c => c.SetProperty(x => x.CanPostMessages, false)));
        _api.Clock.Advance(WedMorning - Now);
        await RunAsync();
        var waiting = await _api.DbAsync(db => db.AdRuns.AsNoTracking().SingleAsync());
        waiting.State.ShouldBe(RunState.Scheduled);
        waiting.Problem!.ShouldContain("@night_owl_bot can't post in Night Owl Films");
        var detail = await _owner.GetFromJsonAsync<JsonElement>($"/api/ad-shop/orders/{order.Id}");
        detail.GetProperty("runs")[0].GetProperty("canRetry").GetBoolean().ShouldBeTrue();

        // Trying again by hand while it still can't post changes nothing.
        await Ok(await _owner.PostAsync($"/api/ad-shop/orders/{order.Id}/runs/{waiting.Id}/retry", null));

        _api.Clock.Advance(TimeSpan.FromHours(2));
        await RunAsync();
        (await _api.DbAsync(db => db.AdRuns.AsNoTracking().SingleAsync())).State.ShouldBe(RunState.Failed);
        var failed = await OrderAsync(order.Number);
        (failed.Status, failed.RefundDue).ShouldBe((OrderStatus.Done, (decimal?)15m));
        Text(Last()).ShouldContain("Your ad for order #1001 couldn’t run at Wed, Oct 14 · 10:00. Its share, 15 USDT, will be sent back to you.");
        Bot.Sent.ShouldNotContain(s => s.Payload["chat_id"] != null && s.Payload["chat_id"]!.GetValue<long>() == Films);
    }
}
