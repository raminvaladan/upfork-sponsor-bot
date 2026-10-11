using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Queue;
using SponsorBot.Host.Features.AdShop;
using SponsorBot.Telegram.Fake;

namespace SponsorBot.Tests.Integration;

/// <summary>Phase 7 end to end: ordering in the bot, step by step, and the panel's review queue.</summary>
public class AdOrderTests : IAsyncLifetime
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
    private static readonly string ShopAddress = SponsorBot.Tron.TronAddress.FromHex("11223344556677889900aabbccddeeff00112233")!;

    // Friday 9 October 2026, 12:00 UTC: 15:30 in the workspace (Asia/Tehran).
    private DateTimeOffset Now => _api.Clock.GetUtcNow();

    public async Task InitializeAsync()
    {
        await _api.InitializeAsync();
        _owner = await _api.SetUpAsync();
        _token = _api.Telegram.AddBot("night_owl_bot", "Night Owl Films");
        var response = await _owner.PostAsJsonAsync("/api/bots", new { token = _token, mode = "polling" });
        _botId = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        _api.Telegram.AddChat(Films, "Night Owl Films", "night_owl_films", members: 52_000);
        _api.Telegram.MakeAdmin(_token, Films);
        _films = Id((await Ok(await _owner.PostAsJsonAsync("/api/channels", new { query = "@night_owl_films", bots = new[] { _botId } })))[0]);
        await Ok(await _owner.PutAsJsonAsync("/api/ad-shop/settings", new { horizonDays = 14, leadHours = 0, maxSlotsPerOrder = 2, reviewHours = 24 }));
        await Ok(await _owner.PutAsJsonAsync("/api/ad-shop/payments/settings",
            new { address = ShopAddress, network = "nile", windowMinutes = 15, graceHours = 48 }));
        _card = Id(await Ok(await _owner.PostAsJsonAsync("/api/ad-shop/cards", new
        {
            name = "Post in @night_owl_films, 24 h",
            price = 15m,
            kind = "channelPost",
            bots = new[] { _botId },
            channelId = _films,
            staysHours = 24,
            textNeed = "required",
            textLimit = 100,
            mediaNeed = "optional",
            allowPhoto = true,
            allowVideo = true,
            linkNeed = "required",
            questions = new[] { new { id = "", label = "Which product is this for?", required = true, @long = false } },
        })));
        await Ok(await _owner.PostAsJsonAsync("/api/ad-shop/patterns",
            new { weekdays = new[] { 1, 2, 3, 4, 5, 6, 7 }, times = new[] { 600, 1260 }, capacity = 1, cards = new[] { _card } }));
    }

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    // ── Helpers ─────────────────────────────────────────────────────────────────────────────────────────────────

    private static Guid Id(JsonElement row) => row.GetProperty("id").GetGuid();

    private static async Task<JsonElement> Ok(HttpResponseMessage response)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private FakeBot Bot => _api.Telegram.Bot(_token);

    /// <summary>What the bot sent the advertiser that they can see: messages, edits, photos and videos.</summary>
    private List<FakeSent> Seen(long chat = Advertiser) => Bot.Sent
        .Where(s => s.Method is "sendMessage" or "editMessageText" or "sendPhoto" or "sendVideo" &&
                    s.Payload["chat_id"]?.GetValue<long>() == chat)
        .ToList();

    private FakeSent Last(long chat = Advertiser) => Seen(chat).Last();

    private static string Text(FakeSent sent) =>
        sent.Payload["text"]?.GetValue<string>() ?? sent.Payload["caption"]?.GetValue<string>() ?? "";

    private static List<JsonObject> Buttons(FakeSent sent) =>
        sent.Payload["reply_markup"]?["inline_keyboard"]?.AsArray().SelectMany(r => r!.AsArray()).Select(b => b!.AsObject()).ToList() ?? [];

    private static JsonObject Button(FakeSent sent, string text) =>
        Buttons(sent).FirstOrDefault(b => b["text"]!.GetValue<string>().Contains(text, StringComparison.Ordinal))
        ?? throw new InvalidOperationException($"No “{text}” button in: {string.Join(" | ", Buttons(sent).Select(b => b["text"]))}");

    /// <summary>Hands the bot an update and waits until it has answered everything.</summary>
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
            !await db.Outbox.AnyAsync(o => o.Status == OutboxStatus.Pending)), "the bot to answer");
    }

    private Task SayAsync(string text, long user = Advertiser) => SendAsync(Updates.PrivateText(user, Name, text));

    private Task TapAsync(string text, FakeSent? under = null, long user = Advertiser)
    {
        var sent = under ?? Last(user);
        var data = Button(sent, text)["callback_data"]!.GetValue<string>();
        return SendAsync(Updates.Callback(user, Name, sent.MessageId, data));
    }

    private Task<AdOrder> OrderAsync() => _api.DbAsync(db => db.AdOrders.AsNoTracking().OrderByDescending(o => o.Number).FirstAsync());

    /// <summary>A card's own message on /ads: the latest one titled with its name.</summary>
    private FakeSent Card(string name, long user = Advertiser) =>
        Seen(user).Last(s => Text(s).StartsWith($"<b>{name}", StringComparison.Ordinal));

    /// <summary>Taps Book under a card's message.</summary>
    private Task BookAsync(string card, long user = Advertiser) => TapAsync("Book", Card(card, user), user);


    private Task<int> TakenAsync(Guid slot) => _api.DbAsync(db => db.AdSlots.Where(s => s.Id == slot).Select(s => s.Taken).SingleAsync());

    /// <summary>Goes through a whole order quickly: text, no picture, link, answer, the first free times, then Send.</summary>
    private async Task<AdOrder> PlaceOrderAsync(int slots = 1, long user = Advertiser)
    {
        await SayAsync("/ads", user);
        await BookAsync("Post in @night_owl_films", user);
        await SayAsync("Fresh popcorn, every night", user);
        await TapAsync("Skip", null, user);
        await SayAsync("https://night-owl.example", user);
        await SayAsync("Popcorn", user);
        for (var i = 0; i < slots; i++)
        {
            // The first day with nothing picked yet, then its first free time.
            var day = Buttons(Last(user)).First(b => b["callback_data"]!.GetValue<string>().StartsWith("ad:day:") &&
                                                     !b["text"]!.GetValue<string>().EndsWith('✓'));
            await TapAsync(day["text"]!.GetValue<string>(), null, user);
            var time = Buttons(Last(user)).First(b => b["callback_data"]!.GetValue<string>().StartsWith("ad:slot:") &&
                                                      !b["text"]!.GetValue<string>().StartsWith('✓'));
            await TapAsync(time["text"]!.GetValue<string>(), null, user);
            if (i < slots - 1) await TapAsync("‹ Days", null, user);
        }
        await TapAsync("Done", null, user);
        await TapAsync("Send for review", null, user);
        return await OrderAsync();
    }

    // ── Ordering in the bot ─────────────────────────────────────────────────────────────────────────────────────

    [Fact]
    public async Task An_advertiser_orders_an_ad_step_by_step()
    {
        await SayAsync("/ads");
        Seen().ShouldContain(s => Text(s).Contains("Advertise with @night_owl_bot"));
        // Each card is its own message: the details in the text, a single Book under it.
        var card = Card("Post in @night_owl_films");
        Text(card).ShouldContain("<b>15 USDT</b> a slot");
        Text(card).ShouldContain("Posted in @night_owl_films");
        Text(card).ShouldContain("Up for 24 h, then deleted");
        Buttons(card).Select(b => b["text"]!.GetValue<string>()).ShouldBe(["Book"]);

        await TapAsync("Book", card);
        Text(Last()).ShouldContain("The ad’s text");
        Text(Last()).ShouldContain("up to 100 characters");
        Buttons(Last()).Select(b => b["text"]!.GetValue<string>()).ShouldBe(["‹ Back", "✖ Cancel"]);

        // Too long, then right, with its formatting.
        await SayAsync(new string('x', 150));
        Text(Last()).ShouldBe("That’s 150 characters; this takes up to 100. Shorten it and send it again.");
        var withBold = Updates.PrivateText(Advertiser, Name, "Fresh popcorn, every night");
        withBold["message"]!["entities"] = new JsonArray(new JsonObject { ["type"] = "bold", ["offset"] = 0, ["length"] = 5 });
        await SendAsync(withBold);
        Text(Last()).ShouldContain("The photo or video");
        Button(Last(), "Skip");

        // Back, and the text again.
        await TapAsync("‹ Back");
        Text(Last()).ShouldContain("The ad’s text");
        await SendAsync(withBold);

        await SendAsync(Updates.Photo(Advertiser, Name, "PHOTO-AD"));
        Text(Last()).ShouldContain("The link");
        Buttons(Last()).ShouldNotContain(b => b["text"]!.GetValue<string>() == "Skip");
        await SayAsync("hello");
        Text(Last()).ShouldContain("doesn’t look like a link");
        await SayAsync("night-owl.example/popcorn");
        Text(Last()).ShouldContain("Which product is this for?");
        await SayAsync("Popcorn");

        // The calendar: only free days, then a day's times, ticked up to the limit of two.
        Text(Last()).ShouldContain("Pick a day");
        Text(Last()).ShouldContain("Asia/Tehran");
        Buttons(Last()).First()["text"]!.GetValue<string>().ShouldBe("Fri 9 Oct");
        await TapAsync("Sat 10 Oct");
        Buttons(Last()).Take(2).Select(b => b["text"]!.GetValue<string>()).ShouldBe(["10:00", "21:00"]);
        await TapAsync("10:00");
        Button(Last(), "✓ 10:00");
        await TapAsync("21:00");
        await TapAsync("‹ Days");
        Button(Last(), "Sat 10 Oct ✓");
        await TapAsync("Sun 11 Oct");
        await TapAsync("10:00");
        var alert = Bot.Sent.Last(s => s.Method == "answerCallbackQuery");
        alert.Payload["text"]!.GetValue<string>().ShouldBe("Up to 2 times in one order.");
        alert.Payload["show_alert"]!.GetValue<bool>().ShouldBeTrue();

        // The preview: the ad as it will run, then the order.
        var before = Seen().Count;
        await TapAsync("Done · 2");
        var preview = Seen()[before];
        preview.Method.ShouldBe("sendPhoto");
        preview.Payload["photo"]!.GetValue<string>().ShouldBe("PHOTO-AD");
        preview.Payload["caption"]!.GetValue<string>().ShouldBe("Fresh popcorn, every night");
        preview.Payload["caption_entities"]![0]!["type"]!.GetValue<string>().ShouldBe("bold");
        Button(preview, "Learn more")["url"]!.GetValue<string>().ShouldBe("https://night-owl.example/popcorn");
        Text(Last()).ShouldContain("× 2 = <b>30 USDT</b>");
        Text(Last()).ShouldContain("• Sat, Oct 10 · 10:00\n• Sat, Oct 10 · 21:00");

        await TapAsync("Send for review");
        Text(Last()).ShouldContain("Order #1001 is in review.");
        Text(Last()).ShouldContain("held for 18 hours");

        var order = await OrderAsync();
        order.Number.ShouldBe(1001);
        order.Status.ShouldBe(OrderStatus.Review);
        order.SlotCount.ShouldBe(2);
        order.Total.ShouldBe(30m);
        var firstTime = new DateTimeOffset(2026, 10, 10, 6, 30, 0, TimeSpan.Zero);
        order.ReviewBy.ShouldBe(firstTime);
        order.Link.ShouldBe("https://night-owl.example/popcorn");
        order.MediaKind.ShouldBe("photo");
        OrderRules.ReadAnswers(order.Answers).Single().Answer.ShouldBe("Popcorn");
        var bookings = await _api.DbAsync(db => db.AdBookings.AsNoTracking().Where(b => b.OrderId == order.Id).ToListAsync());
        bookings.Count.ShouldBe(2);
        bookings.ShouldAllBe(b => b.State == BookingState.Review && b.HoldUntil == firstTime);

        // In the panel's review queue, with the ad ready to draw and its picture.
        var list = await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/orders");
        list.GetProperty("summary").GetProperty("review").GetInt32().ShouldBe(1);
        list.GetProperty("summary").GetProperty("inReview").GetProperty("usdt").GetDecimal().ShouldBe(30m);
        list.GetProperty("summary").GetProperty("inReview").GetProperty("trx").GetDecimal().ShouldBe(0m);
        var detail = await _owner.GetFromJsonAsync<JsonElement>($"/api/ad-shop/orders/{order.Id}");
        detail.GetProperty("html").GetString().ShouldBe("<b>Fresh</b> popcorn, every night");
        detail.GetProperty("slots").GetArrayLength().ShouldBe(2);
        detail.GetProperty("answers")[0].GetProperty("answer").GetString().ShouldBe("Popcorn");
        var media = await _owner.GetAsync($"/api/ad-shop/orders/{order.Id}/media");
        media.StatusCode.ShouldBe(HttpStatusCode.OK);
        media.Content.Headers.ContentType!.MediaType.ShouldBe("image/png");
        (await _api.DbAsync(db => db.AdOrderMedia.CountAsync())).ShouldBe(1);

        // My orders.
        await SayAsync("/orders");
        Text(Last()).ShouldContain("<b>#1001</b> · Post in @night_owl_films, 24 h");
        Text(Last()).ShouldContain("⏳ In review");
        Button(Last(), "Withdraw #1001");
    }

    [Fact]
    public async Task The_owner_approves_moves_or_rejects_orders()
    {
        var first = await PlaceOrderAsync();
        var approved = await Ok(await _owner.PostAsync($"/api/ad-shop/orders/{first.Id}/approve", null));
        approved.GetProperty("order").GetProperty("status").GetString().ShouldBe("payment");
        await SettleAsync();
        (await _api.DbAsync(db => db.AdBookings.Where(b => b.OrderId == first.Id).Select(b => b.State).SingleAsync()))
            .ShouldBe(BookingState.Payment);
        Text(Seen()[^2]).ShouldContain("Order #1001 is approved.");
        Text(Seen()[^2]).ShouldContain("Total: <b>15 USDT</b>");
        Text(Seen()[^2]).ShouldContain("• Fri, Oct 9 · 21:00");
        // Then the payment details: the address's QR code, with the amount and the address to copy.
        Last().Method.ShouldBe("sendPhoto");
        Last().Payload["photo"]!["uploaded"]!.GetValue<string>().ShouldBe("pay.png");
        // TRX is taken by default, at the market's price (0.30 USDT on the fake).
        Text(Last()).ShouldContain("Send exactly <b>15 USDT or 50 TRX</b> on the TRON Nile testnet");
        Text(Last()).ShouldContain($"<code>{ShopAddress}</code>");
        Text(Last()).ShouldContain("(15 minutes from now)");
        (await _owner.PostAsync($"/api/ad-shop/orders/{first.Id}/approve", null)).StatusCode.ShouldBe(HttpStatusCode.Conflict);

        // The next one is moved to another time, then turned down.
        var second = await PlaceOrderAsync(slots: 1);
        var old = second.SlotIds.Single();
        var options = await _owner.GetFromJsonAsync<JsonElement>($"/api/ad-shop/orders/{second.Id}/slot-options");
        options.EnumerateArray().ShouldContain(o => o.GetProperty("held").GetBoolean() && Id(o) == old);
        options.EnumerateArray().ShouldNotContain(o => Id(o) == first.SlotIds.Single());
        var other = Id(options.EnumerateArray().Last(o => !o.GetProperty("held").GetBoolean()));
        var moved = await Ok(await _owner.PutAsJsonAsync($"/api/ad-shop/orders/{second.Id}/slots", new { slotIds = new[] { old, other } }));
        moved.GetProperty("order").GetProperty("total").GetDecimal().ShouldBe(30m);
        moved = await Ok(await _owner.PutAsJsonAsync($"/api/ad-shop/orders/{second.Id}/slots", new { slotIds = new[] { other } }));
        moved.GetProperty("slots").EnumerateArray().Select(s => s.GetProperty("slotId").GetGuid()).ShouldBe([other]);
        (await TakenAsync(old)).ShouldBe(0);
        (await TakenAsync(other)).ShouldBe(1);

        (await _owner.PostAsJsonAsync($"/api/ad-shop/orders/{second.Id}/reject", new { reason = " " }))
            .StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var rejected = await Ok(await _owner.PostAsJsonAsync($"/api/ad-shop/orders/{second.Id}/reject",
            new { reason = "These times are taken by a launch of ours." }));
        rejected.GetProperty("order").GetProperty("status").GetString().ShouldBe("rejected");
        await SettleAsync();
        (await TakenAsync(other)).ShouldBe(0);
        Text(Last()).ShouldContain("Order #1002 wasn’t approved.");
        Text(Last()).ShouldContain("These times are taken by a launch of ours.");

        var queue = await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/orders?state=all");
        queue.GetProperty("orders").EnumerateArray().Select(o => o.GetProperty("number").GetInt64()).ShouldBe([1002, 1001], ignoreOrder: true);
        (await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/orders/attention")).GetProperty("review").GetInt32().ShouldBe(0);
    }

    [Fact]
    public async Task Orders_nobody_reviews_in_time_expire()
    {
        // Its time is tonight at 21:00 in Tehran (17:30 UTC), sooner than the 24 hours the review may take: that's the deadline.
        var order = await PlaceOrderAsync();
        order.ReviewBy.ShouldBe(new DateTimeOffset(2026, 10, 9, 17, 30, 0, TimeSpan.Zero));
        _api.Clock.Advance(TimeSpan.FromHours(5));
        (await _api.Services.GetRequiredService<AdShopClock>().TickAsync(sync: false, CancellationToken.None)).ShouldBe(0);
        _api.Clock.Advance(TimeSpan.FromHours(1));
        (await _api.Services.GetRequiredService<AdShopClock>().TickAsync(sync: false, CancellationToken.None)).ShouldBe(1);
        await SettleAsync();
        (await OrderAsync()).Status.ShouldBe(OrderStatus.Expired);
        (await TakenAsync(order.SlotIds.Single())).ShouldBe(0);
        Text(Last()).ShouldContain("Order #1001 wasn’t reviewed in time");
    }

    [Fact]
    public async Task A_time_taken_meanwhile_sends_the_advertiser_back_to_the_calendar()
    {
        await SayAsync("/ads");
        await BookAsync("Post in @night_owl_films");
        await SayAsync("Fresh popcorn");
        await TapAsync("Skip");
        await SayAsync("https://night-owl.example");
        await SayAsync("Popcorn");
        await TapAsync("Sat 10 Oct");
        await TapAsync("10:00");
        await TapAsync("Done");
        var draft = await OrderAsync();

        // The owner reserves that very time by hand before the advertiser sends.
        await Ok(await _owner.PostAsJsonAsync($"/api/ad-shop/slots/{draft.SlotIds.Single()}/reserve", new { cardId = _card }));
        await TapAsync("Send for review");
        Seen()[^2].Payload["text"]!.GetValue<string>().ShouldStartWith("Someone just booked one of your times.");
        Text(Last()).ShouldContain("Pick a day");
        var after = await OrderAsync();
        after.Status.ShouldBe(OrderStatus.Draft);
        after.Step.ShouldBe(OrderRules.Slots);
        after.SlotIds.ShouldBeEmpty();
        (await _api.DbAsync(db => db.AdBookings.CountAsync(b => b.OrderId == draft.Id))).ShouldBe(0);
    }

    [Fact]
    public async Task Advertisers_cancel_while_ordering_and_withdraw_in_review()
    {
        await SayAsync("/ads");
        await BookAsync("Post in @night_owl_films");
        await SayAsync("/cancel");
        Text(Last()).ShouldBe("Cancelled. Nothing is booked.");
        (await _api.DbAsync(db => db.AdOrders.CountAsync())).ShouldBe(0);

        // While no order is in the making, other messages aren't the shop's.
        var seen = Seen().Count;
        await SayAsync("hello there");
        Seen().Count.ShouldBe(seen);

        var order = await PlaceOrderAsync();
        await SayAsync("/orders");
        await TapAsync("Withdraw #");
        Text(Last()).ShouldContain($"Order #{order.Number} was withdrawn");
        (await OrderAsync()).Status.ShouldBe(OrderStatus.Cancelled);
        (await TakenAsync(order.SlotIds.Single())).ShouldBe(0);
    }

    [Fact]
    public async Task A_gate_sponsorship_asks_for_the_advertiser_s_channel()
    {
        var sponsorship = Id(await Ok(await _owner.PostAsJsonAsync("/api/ad-shop/cards",
            new { name = "Gate sponsor, a week", price = 40m, kind = "gateSponsorship", bots = new[] { _botId }, days = 7 })));
        await Ok(await _owner.PostAsJsonAsync("/api/ad-shop/patterns",
            new { weekdays = new[] { 1 }, times = new[] { 720 }, capacity = 2, cards = new[] { sponsorship } }));
        _api.Telegram.AddChat(Sponsor, "Popcorn Daily", "popcorn_daily");

        await SayAsync("/ads");
        await BookAsync("Gate sponsor, a week");
        Text(Last()).ShouldContain("Add @night_owl_bot to your channel as admin");
        await SayAsync("@popcorn_daily");
        Text(Last()).ShouldContain("That channel can’t take part yet.");
        _api.Telegram.MakeAdmin(_token, Sponsor);
        await SayAsync("t.me/popcorn_daily");
        Text(Last()).ShouldContain("Pick a day");
        await TapAsync("Mon 12 Oct");
        await TapAsync("12:00");
        var before = Seen().Count;
        await TapAsync("Done");
        var gate = Seen()[before];
        Button(gate, "Join Popcorn Daily")["url"]!.GetValue<string>().ShouldBe("https://t.me/popcorn_daily");
        await TapAsync("Send for review");

        var order = await OrderAsync();
        order.Status.ShouldBe(OrderStatus.Review);
        order.ChannelChatId.ShouldBe(Sponsor);
        order.ChannelTitle.ShouldBe("Popcorn Daily");
        order.Total.ShouldBe(40m);
    }

    [Fact]
    public async Task Optional_steps_can_be_skipped_but_an_ad_needs_text_or_a_picture()
    {
        var light = Id(await Ok(await _owner.PostAsJsonAsync("/api/ad-shop/cards", new
        {
            name = "Quick post", price = 5m, kind = "channelPost", bots = new[] { _botId }, channelId = _films, staysHours = 6,
            textNeed = "optional", textLimit = 200, mediaNeed = "optional", allowPhoto = true, allowVideo = false, linkNeed = "none",
        })));
        await Ok(await _owner.PostAsJsonAsync("/api/ad-shop/patterns",
            new { weekdays = new[] { 1, 2, 3, 4, 5, 6, 7 }, times = new[] { 900 }, capacity = 1, cards = new[] { light } }));

        await SayAsync("/ads");
        await BookAsync("Quick post");
        await TapAsync("Skip");
        Text(Last()).ShouldContain("The photo");
        // A video isn't what this card takes.
        await SendAsync(Updates.File(Advertiser, Name, "video", "VIDEO-1"));
        Text(Last()).ShouldBe("Send a photo here.");
        await TapAsync("Skip");
        await TapAsync("Sat 10 Oct");
        await TapAsync("15:00");
        await TapAsync("Done");
        Seen()[^2].Payload["text"]!.GetValue<string>().ShouldBe("Send the text as a message.");
        Text(Last()).ShouldContain("The ad’s text");

        // A photo with its caption at the text step answers both.
        await SendAsync(Updates.Photo(Advertiser, Name, "PHOTO-2", caption: "Tonight only"));
        Text(Last()).ShouldContain("Pick a day");
        var order = await OrderAsync();
        order.Text.ShouldBe("Tonight only");
        order.MediaFileId.ShouldBe("PHOTO-2");
    }

    [Fact]
    public async Task The_menu_and_the_deep_link_follow_the_shop()
    {
        await ApiFactory.Eventually(() => Task.FromResult(Bot.Calls.Any(c => c.Method == "setMyCommands")), "the menu");
        var set = Bot.Calls.Last(c => c.Method == "setMyCommands");
        set.Payload["commands"]!.AsArray().Select(c => c!["command"]!.GetValue<string>()).ShouldBe(["ads", "orders"]);
        set.Payload["commands"]![0]!["description"]!.GetValue<string>().ShouldBe("Advertise here");

        await SendAsync(Updates.Start(Advertiser, Name, payload: "ads"));
        Seen().ShouldContain(s => Text(s).Contains("Advertise with @night_owl_bot"));

        await Ok(await _owner.PutAsJsonAsync($"/api/ad-shop/cards/{_card}/active", new { active = false }));
        await SettleAsync();
        Bot.Calls.ShouldContain(c => c.Method == "deleteMyCommands");
        await SayAsync("/ads");
        Text(Last()).ShouldBe("There’s nothing to book right now. Check back soon.");
    }
}
