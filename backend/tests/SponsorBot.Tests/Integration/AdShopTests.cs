using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using SponsorBot.Core.AdShop;
using SponsorBot.Host.Features.AdShop;
using SponsorBot.Host.Features.Bots;

namespace SponsorBot.Tests.Integration;

/// <summary>Phase 6 end to end: rate cards, weekly patterns, slots, blocks, holds and the capacity guarantee.</summary>
public class AdShopTests : IAsyncLifetime
{
    private readonly ApiFactory _api = new();
    private HttpClient _owner = null!;
    private Guid _botId;
    private string _token = null!;
    private const long Films = -1003000000001; // the owner's own channel, @night_owl_films
    private const long Extras = -1003000000002; // another of the owner's, where the bot may post but not delete
    private const long Sponsor = -1003000000003; // a sponsor's channel, run as a campaign

    // The tests' clock: Friday 9 October 2026, 12:00 UTC, which is 15:30 in the workspace (Asia/Tehran, UTC+3:30).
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
        _api.Telegram.AddChat(Extras, "Night Owl Extras", "night_owl_extras");
        _api.Telegram.MakeAdmin(_token, Extras, canDelete: false);
        _api.Telegram.AddChat(Sponsor, "Sponsor Two", "sponsor_two");
        _api.Telegram.MakeAdmin(_token, Sponsor);
    }

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    private static Guid Id(JsonElement row) => row.GetProperty("id").GetGuid();

    private async Task<JsonElement> OkAsync(HttpResponseMessage response)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static async Task<JsonElement> ErrorAsync(HttpResponseMessage response, HttpStatusCode status)
    {
        response.StatusCode.ShouldBe(status, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private async Task<Guid> AddChannelAsync(string username) =>
        Id((await OkAsync(await _owner.PostAsJsonAsync("/api/channels", new { query = $"@{username}", bots = new[] { _botId } })))[0]);

    private object PostCard(Guid channelId, string name = "Post in @night_owl_films", int? staysHours = 24, int? pinHours = 6) => new
    {
        name,
        description = "Your ad in front of 52,000 film fans.",
        price = 15m,
        kind = "channelPost",
        bots = new[] { _botId },
        channelId,
        staysHours,
        pinHours,
        textNeed = "required",
        textLimit = 1024,
        mediaNeed = "optional",
        allowPhoto = true,
        allowVideo = true,
        linkNeed = "optional",
        questions = new[] { new { id = "", label = "Which channel is this for?", required = true, @long = false } },
    };

    private async Task<Guid> CardAsync(object? body = null) =>
        Id(await OkAsync(await _owner.PostAsJsonAsync("/api/ad-shop/cards", body ?? PostCard(await AddChannelAsync("night_owl_films")))));

    private async Task<JsonElement> PatternAsync(Guid card, int[] times, int capacity = 1, int[]? weekdays = null) =>
        await OkAsync(await _owner.PostAsJsonAsync("/api/ad-shop/patterns", new
        {
            weekdays = weekdays ?? [1, 2, 3, 4, 5, 6, 7],
            times,
            capacity,
            cards = new[] { card },
        }));

    private async Task<List<JsonElement>> SlotsAsync(DateTimeOffset from, DateTimeOffset to)
    {
        var range = await _owner.GetFromJsonAsync<JsonElement>(
            $"/api/ad-shop/calendar?from={Uri.EscapeDataString(from.ToString("O"))}&to={Uri.EscapeDataString(to.ToString("O"))}");
        return range.GetProperty("slots").EnumerateArray().ToList();
    }

    private static DateTimeOffset StartsAt(JsonElement slot) => slot.GetProperty("startsAt").GetDateTimeOffset();

    /// <summary>A Tehran wall-clock time on a day in October 2026, as an instant.</summary>
    private static DateTimeOffset Tehran(int day, int hour, int minute = 0) => new(2026, 10, day, hour, minute, 0, TimeSpan.FromHours(3.5));

    private async Task<T> CalendarAsync<T>(Func<AdCalendar, Task<T>> run)
    {
        await using var scope = _api.Services.CreateAsyncScope();
        return await run(scope.ServiceProvider.GetRequiredService<AdCalendar>());
    }

    /// <summary>An advertiser's order in review for a card, as the bot makes them (phase 7), for bookings to belong to.</summary>
    private Task<Guid> OrderAsync(Guid card) => _api.DbAsync(async db =>
    {
        var order = new AdOrder
        {
            BotId = _botId, UserId = 777, UserName = "Advertiser", RateCardId = card, CardName = "Card", Price = 15,
            Status = OrderStatus.Review, CreatedAt = Now, UpdatedAt = Now,
        };
        db.AdOrders.Add(order);
        await db.SaveChangesAsync();
        return order.Id;
    });

    private async Task SettingsAsync(int horizonDays, int leadHours, int? maxSlotsPerOrder) =>
        await OkAsync(await _owner.PutAsJsonAsync("/api/ad-shop/settings", new { horizonDays, leadHours, maxSlotsPerOrder }));

    [Fact]
    public async Task Rate_cards_are_checked_and_kept_in_order()
    {
        var films = await AddChannelAsync("night_owl_films");
        var missing = await ErrorAsync(await _owner.PostAsJsonAsync("/api/ad-shop/cards", PostCard(Guid.Empty)), HttpStatusCode.BadRequest);
        missing.GetProperty("fields").GetProperty("channelId").GetString().ShouldNotBeNullOrEmpty();

        var post = await OkAsync(await _owner.PostAsJsonAsync("/api/ad-shop/cards", PostCard(films)));
        post.GetProperty("kind").GetString().ShouldBe("channelPost");
        post.GetProperty("postedBy").GetString().ShouldBe("night_owl_bot");
        post.GetProperty("chatTitle").GetString().ShouldBe("Night Owl Films");
        post.GetProperty("problem").ValueKind.ShouldBe(JsonValueKind.Null);
        post.GetProperty("questions")[0].GetProperty("id").GetString().ShouldBe("q1");
        post.GetProperty("slotsAhead").GetInt32().ShouldBe(0);

        // A sponsorship is days or joins, never both; it asks for no text or picture whatever is sent.
        var both = new { name = "Gate sponsor", price = 40m, kind = "gateSponsorship", bots = new[] { _botId }, days = 7, joins = 500 };
        (await ErrorAsync(await _owner.PostAsJsonAsync("/api/ad-shop/cards", both), HttpStatusCode.BadRequest))
            .GetProperty("fields").GetProperty("days").GetString().ShouldBe("Days or joins, not both.");
        var sponsorship = await OkAsync(await _owner.PostAsJsonAsync("/api/ad-shop/cards",
            new { name = "Gate sponsor, a week", price = 40m, kind = "gateSponsorship", bots = new[] { _botId }, days = 7, textNeed = "required", mediaNeed = "required" }));
        sponsorship.GetProperty("textNeed").GetString().ShouldBe("none");
        sponsorship.GetProperty("mediaNeed").GetString().ShouldBe("none");

        // A broadcast has to say something.
        var silent = new { name = "Broadcast", price = 25m, kind = "broadcast", bots = new[] { _botId }, textNeed = "none", mediaNeed = "none" };
        (await ErrorAsync(await _owner.PostAsJsonAsync("/api/ad-shop/cards", silent), HttpStatusCode.BadRequest))
            .GetProperty("fields").TryGetProperty("textNeed", out _).ShouldBeTrue();
        var broadcast = await OkAsync(await _owner.PostAsJsonAsync("/api/ad-shop/cards",
            new { name = "Broadcast to every user", price = 25m, kind = "broadcast", bots = new[] { _botId }, textNeed = "required", textLimit = 3000, mediaNeed = "none" }));

        var list = await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/cards");
        list.GetProperty("cards").EnumerateArray().Select(Id).ShouldBe([Id(post), Id(sponsorship), Id(broadcast)]);
        list.GetProperty("channels").EnumerateArray().Single().GetProperty("title").GetString().ShouldBe("Night Owl Films");

        (await _owner.PutAsJsonAsync("/api/ad-shop/card-order", new { ids = new[] { Id(broadcast), Id(post) } })).EnsureSuccessStatusCode();
        list = await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/cards");
        list.GetProperty("cards").EnumerateArray().Select(Id).ShouldBe([Id(broadcast), Id(post), Id(sponsorship)]);
    }

    [Fact]
    public async Task A_post_needs_a_channel_of_the_owner_where_the_bot_can_run_it()
    {
        // The bot may post in Extras but not delete there: a timed post couldn't come down, a lasting one is fine.
        var extras = await AddChannelAsync("night_owl_extras");
        var timed = await ErrorAsync(await _owner.PostAsJsonAsync("/api/ad-shop/cards", PostCard(extras)), HttpStatusCode.BadRequest);
        timed.GetProperty("fields").GetProperty("channelId").GetString().ShouldNotBeNull().ShouldContain("Delete messages");
        await OkAsync(await _owner.PostAsJsonAsync("/api/ad-shop/cards", PostCard(extras, staysHours: null, pinHours: 24)));

        // A sponsor's channel isn't the owner's to sell.
        var campaign = await OkAsync(await _owner.PostAsJsonAsync("/api/campaigns",
            new { name = "Sponsor Two", query = "@sponsor_two", bots = new[] { _botId }, target = 100 }));
        var sponsorRow = campaign.GetProperty("bots")[0].GetProperty("channelId").GetGuid();
        (await ErrorAsync(await _owner.PostAsJsonAsync("/api/ad-shop/cards", PostCard(sponsorRow)), HttpStatusCode.BadRequest))
            .GetProperty("fields").GetProperty("channelId").GetString().ShouldNotBeNull().ShouldContain("sponsor's channel");

        // Pinned longer than it stays up, or kept up past Telegram's 48 hours, is refused.
        var films = await AddChannelAsync("night_owl_films");
        (await ErrorAsync(await _owner.PostAsJsonAsync("/api/ad-shop/cards", PostCard(films, staysHours: 12, pinHours: 24)), HttpStatusCode.BadRequest))
            .GetProperty("fields").GetProperty("pinHours").GetString().ShouldBe("It can't stay pinned longer than it stays up.");
        (await ErrorAsync(await _owner.PostAsJsonAsync("/api/ad-shop/cards", PostCard(films, staysHours: 48, pinHours: null)), HttpStatusCode.BadRequest))
            .GetProperty("fields").TryGetProperty("staysHours", out _).ShouldBeTrue();

        // When the channel leaves the panel, the card says so.
        var card = Id(await OkAsync(await _owner.PostAsJsonAsync("/api/ad-shop/cards", PostCard(films))));
        (await _owner.DeleteAsync($"/api/channels/{films}")).EnsureSuccessStatusCode();
        var row = (await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/cards")).GetProperty("cards").EnumerateArray()
            .Single(c => Id(c) == card);
        row.GetProperty("problem").GetString().ShouldNotBeNull().ShouldContain("Night Owl Films was removed");

        // It can still be switched off, without picking another channel first.
        var off = await OkAsync(await _owner.PutAsJsonAsync($"/api/ad-shop/cards/{card}/active", new { active = false }));
        off.GetProperty("active").GetBoolean().ShouldBeFalse();
    }

    [Fact]
    public async Task A_weekly_pattern_fills_the_calendar_up_to_the_horizon()
    {
        await SettingsAsync(horizonDays: 14, leadHours: 6, maxSlotsPerOrder: 3);
        var card = await CardAsync();
        var pattern = await PatternAsync(card, [600, 840, 1260], capacity: 2);
        // It's 15:30 on Friday the 9th: today's 21:00, 13 whole days, then the 23rd's 10:00 and 14:00 (the horizon is 15:30).
        pattern.GetProperty("slotsAhead").GetInt32().ShouldBe(1 + 13 * 3 + 2);

        var slots = await SlotsAsync(Now, Now.AddDays(2));
        slots.Select(StartsAt).ShouldBe([Tehran(9, 21), Tehran(10, 10), Tehran(10, 14), Tehran(10, 21), Tehran(11, 10), Tehran(11, 14)]);
        slots.ShouldAllBe(s => s.GetProperty("capacity").GetInt32() == 2 && s.GetProperty("taken").GetInt32() == 0);

        // A day later the horizon has moved a day: the clock adds the new day's slots.
        _api.Clock.Advance(TimeSpan.FromDays(1));
        await _api.Services.GetRequiredService<AdShopClock>().TickAsync(sync: true, CancellationToken.None);
        var patterns = (await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/schedule")).GetProperty("patterns");
        patterns[0].GetProperty("slotsAhead").GetInt32().ShouldBe(42);
        (await SlotsAsync(Tehran(24, 0), Tehran(24, 16))).Select(StartsAt).ShouldBe([Tehran(24, 10), Tehran(24, 14)]);

        // A longer horizon fills further at once.
        await SettingsAsync(horizonDays: 30, leadHours: 6, maxSlotsPerOrder: null);
        (await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/schedule")).GetProperty("patterns")[0]
            .GetProperty("slotsAhead").GetInt32().ShouldBe(90);
    }

    [Fact]
    public async Task Changing_a_pattern_keeps_what_is_booked_and_replaces_the_rest()
    {
        await SettingsAsync(horizonDays: 7, leadHours: 0, maxSlotsPerOrder: 3);
        var card = await CardAsync();
        var pattern = Id(await PatternAsync(card, [600, 1260]));
        var booked = (await SlotsAsync(Tehran(10, 20), Tehran(10, 22))).Single();
        await OkAsync(await _owner.PostAsJsonAsync($"/api/ad-shop/slots/{Id(booked)}/reserve", new { cardId = card, note = "Deal with @cinema_daily" }));

        // 21:00 becomes 18:00: the booked 21:00 stays (as a slot of its own), every other 21:00 goes.
        await OkAsync(await _owner.PutAsJsonAsync($"/api/ad-shop/patterns/{pattern}", new
        {
            weekdays = new[] { 1, 2, 3, 4, 5, 6, 7 }, times = new[] { 600, 1080 }, capacity = 1, cards = new[] { card },
        }));
        var day = await SlotsAsync(Tehran(10, 0), Tehran(11, 0));
        day.Select(StartsAt).ShouldBe([Tehran(10, 10), Tehran(10, 18), Tehran(10, 21)]);
        var kept = day.Single(s => StartsAt(s) == Tehran(10, 21));
        Id(kept).ShouldBe(Id(booked));
        kept.GetProperty("patternId").ValueKind.ShouldBe(JsonValueKind.Null);
        kept.GetProperty("bookings")[0].GetProperty("note").GetString().ShouldBe("Deal with @cinema_daily");
        (await SlotsAsync(Tehran(11, 0), Tehran(12, 0))).Select(StartsAt).ShouldBe([Tehran(11, 10), Tehran(11, 18)]);

        // Deleting the pattern takes its free slots away; the booked one stays.
        (await _owner.DeleteAsync($"/api/ad-shop/patterns/{pattern}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await SlotsAsync(Now, Now.AddDays(8))).Select(Id).ShouldBe([Id(booked)]);
    }

    [Fact]
    public async Task A_slot_taken_out_of_a_pattern_stays_out()
    {
        await SettingsAsync(horizonDays: 7, leadHours: 0, maxSlotsPerOrder: 3);
        var card = await CardAsync();
        await PatternAsync(card, [600]);
        var slot = (await SlotsAsync(Tehran(12, 0), Tehran(13, 0))).Single();
        (await _owner.DeleteAsync($"/api/ad-shop/slots/{Id(slot)}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        await _api.Services.GetRequiredService<AdShopClock>().TickAsync(sync: true, CancellationToken.None);
        var again = (await SlotsAsync(Tehran(12, 0), Tehran(13, 0))).Single();
        Id(again).ShouldBe(Id(slot));
        again.GetProperty("removed").GetBoolean().ShouldBeTrue();
        (await CalendarAsync(c => c.FreeSlotsAsync(card, null, null, CancellationToken.None))).ShouldNotContain(s => s.Id == Id(slot));

        var restored = await OkAsync(await _owner.PutAsJsonAsync($"/api/ad-shop/slots/{Id(slot)}", new { restore = true }));
        restored.GetProperty("removed").GetBoolean().ShouldBeFalse();

        // A booked slot can't be removed.
        await OkAsync(await _owner.PostAsJsonAsync($"/api/ad-shop/slots/{Id(slot)}/reserve", new { cardId = card }));
        (await ErrorAsync(await _owner.DeleteAsync($"/api/ad-shop/slots/{Id(slot)}"), HttpStatusCode.Conflict))
            .GetProperty("code").GetString().ShouldBe("booked");
    }

    [Fact]
    public async Task A_slot_never_takes_more_than_its_capacity()
    {
        var card = await CardAsync();
        var added = await OkAsync(await _owner.PostAsJsonAsync("/api/ad-shop/slots",
            new { starts = new[] { Tehran(12, 20) }, capacity = 3, cards = new[] { card } }));
        var slot = Id(added.GetProperty("added")[0]);

        // Twenty orders after the same slot at the same moment: exactly three get a place.
        var attempts = await Task.WhenAll(Enumerable.Range(0, 20).Select(_ => Task.Run(async () =>
        {
            try
            {
                await CalendarAsync(c => c.HoldAsync([slot], card, BookingState.Review, Now.AddHours(12), null, null,
                    byOwner: false, CancellationToken.None));
                return true;
            }
            catch (BotProblem)
            {
                return false;
            }
        })));
        attempts.Count(won => won).ShouldBe(3);
        var row = await _api.DbAsync(db => db.AdSlots.AsNoTracking().SingleAsync(s => s.Id == slot));
        row.Taken.ShouldBe(3);
        (await _api.DbAsync(db => db.AdBookings.CountAsync(b => b.SlotId == slot && b.ReleasedAt == null))).ShouldBe(3);

        // Whatever the code did, the database itself refuses a slot over its capacity.
        var refused = await Should.ThrowAsync<PostgresException>(() => _api.DbAsync(db =>
            db.Database.ExecuteSqlAsync($"UPDATE ad_slots SET taken = capacity + 1 WHERE id = {slot}")));
        refused.SqlState.ShouldBe(PostgresErrorCodes.CheckViolation);

        // Nor can the owner shrink it below what's booked.
        (await ErrorAsync(await _owner.PutAsJsonAsync($"/api/ad-shop/slots/{slot}", new { capacity = 2 }), HttpStatusCode.BadRequest))
            .GetProperty("fields").GetProperty("capacity").GetString().ShouldNotBeNull().ShouldStartWith("3 places are booked");
    }

    [Fact]
    public async Task An_order_holds_all_its_slots_or_none()
    {
        await SettingsAsync(horizonDays: 30, leadHours: 0, maxSlotsPerOrder: 2);
        var card = await CardAsync();
        var added = await OkAsync(await _owner.PostAsJsonAsync("/api/ad-shop/slots",
            new { starts = new[] { Tehran(12, 10), Tehran(13, 10), Tehran(14, 10) }, capacity = 1, cards = new[] { card } }));
        var ids = added.GetProperty("added").EnumerateArray().Select(Id).ToList();

        // Over the per-order limit.
        (await Should.ThrowAsync<BotProblem>(() => CalendarAsync(c => c.HoldAsync(ids, card, BookingState.Review, null, null,
            null, byOwner: false, CancellationToken.None)))).Message.ShouldBe("At most 2 slots in one order.");

        // One of two is full: the other one isn't held either.
        await OkAsync(await _owner.PostAsJsonAsync($"/api/ad-shop/slots/{ids[1]}/reserve", new { cardId = card }));
        await Should.ThrowAsync<BotProblem>(() => CalendarAsync(c => c.HoldAsync([ids[0], ids[1]], card, BookingState.Review, null,
            null, null, byOwner: false, CancellationToken.None)));
        (await _api.DbAsync(db => db.AdSlots.AsNoTracking().SingleAsync(s => s.Id == ids[0]))).Taken.ShouldBe(0);
    }

    [Fact]
    public async Task Holds_run_out_and_give_their_place_back()
    {
        var card = await CardAsync();
        var slot = Id((await OkAsync(await _owner.PostAsJsonAsync("/api/ad-shop/slots",
            new { starts = new[] { Tehran(13, 10) }, capacity = 1, cards = new[] { card } }))).GetProperty("added")[0]);
        var hold = (await CalendarAsync(c => c.HoldAsync([slot], card, BookingState.Payment, Now.AddMinutes(15), null, null,
            byOwner: false, CancellationToken.None)))[0];
        (await CalendarAsync(c => c.FreeSlotsAsync(card, null, null, CancellationToken.None))).ShouldBeEmpty();

        _api.Clock.Advance(TimeSpan.FromMinutes(14));
        (await _api.Services.GetRequiredService<AdShopClock>().TickAsync(sync: false, CancellationToken.None)).ShouldBe(0);
        _api.Clock.Advance(TimeSpan.FromMinutes(2));
        (await _api.Services.GetRequiredService<AdShopClock>().TickAsync(sync: false, CancellationToken.None)).ShouldBe(1);

        var released = await _api.DbAsync(db => db.AdBookings.AsNoTracking().SingleAsync(b => b.Id == hold.Id));
        released.ReleasedFor.ShouldBe(ReleaseReason.Expired);
        (await _api.DbAsync(db => db.AdSlots.AsNoTracking().SingleAsync(s => s.Id == slot))).Taken.ShouldBe(0);
        (await CalendarAsync(c => c.FreeSlotsAsync(card, null, null, CancellationToken.None))).Select(s => s.Id).ShouldBe([slot]);
    }

    [Fact]
    public async Task Blocks_the_lead_time_and_the_horizon_keep_slots_out_of_the_shop()
    {
        await SettingsAsync(horizonDays: 10, leadHours: 6, maxSlotsPerOrder: 3);
        var card = await CardAsync();
        await PatternAsync(card, [1260]); // 21:00 every day: tonight's is 5.5 hours away, inside the lead time
        var block = await OkAsync(await _owner.PostAsJsonAsync("/api/ad-shop/blocks",
            new { startsAt = Tehran(12, 0), endsAt = Tehran(14, 0), note = "Holiday" }));

        var free = (await CalendarAsync(c => c.FreeSlotsAsync(card, null, null, CancellationToken.None))).Select(s => s.StartsAt).ToList();
        free.ShouldNotContain(Tehran(9, 21)); // too soon
        free.ShouldNotContain(Tehran(12, 21)); // blocked
        free.ShouldNotContain(Tehran(13, 21)); // blocked
        free.ShouldContain(Tehran(10, 21));
        free.ShouldContain(Tehran(14, 21));
        free.Max().ShouldBe(Tehran(18, 21)); // the horizon ends on the 19th at 15:30

        var blocked = (await SlotsAsync(Tehran(12, 0), Tehran(13, 0))).Single();
        blocked.GetProperty("blocked").GetBoolean().ShouldBeTrue();
        (await ErrorAsync(await _owner.PostAsJsonAsync($"/api/ad-shop/slots/{Id(blocked)}/reserve", new { cardId = card }), HttpStatusCode.Conflict))
            .GetProperty("message").GetString().ShouldBe("That time is blocked.");

        // The owner's own reservation may be inside the lead time.
        var tonight = (await SlotsAsync(Tehran(9, 20), Tehran(9, 22))).Single();
        (await OkAsync(await _owner.PostAsJsonAsync($"/api/ad-shop/slots/{Id(tonight)}/reserve", new { cardId = card })))
            .GetProperty("taken").GetInt32().ShouldBe(1);

        (await _owner.DeleteAsync($"/api/ad-shop/blocks/{Id(block)}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await CalendarAsync(c => c.FreeSlotsAsync(card, null, null, CancellationToken.None))).Select(s => s.StartsAt)
            .ShouldContain(Tehran(12, 21));
    }

    [Fact]
    public async Task Slots_of_their_own_are_added_once_and_move_while_free()
    {
        var card = await CardAsync();
        var times = new[] { Tehran(12, 9), Tehran(12, 12), Tehran(12, 18) };
        var first = await OkAsync(await _owner.PostAsJsonAsync("/api/ad-shop/slots", new { starts = times, capacity = 1, cards = new[] { card } }));
        first.GetProperty("added").GetArrayLength().ShouldBe(3);
        var again = await OkAsync(await _owner.PostAsJsonAsync("/api/ad-shop/slots", new { starts = times, capacity = 1, cards = new[] { card } }));
        again.GetProperty("added").GetArrayLength().ShouldBe(0);
        again.GetProperty("skipped").GetInt32().ShouldBe(3);
        (await ErrorAsync(await _owner.PostAsJsonAsync("/api/ad-shop/slots",
            new { starts = new[] { Now.AddHours(-1) }, capacity = 1, cards = new[] { card } }), HttpStatusCode.BadRequest)).GetProperty("code")
            .GetString().ShouldBe("invalid");

        var slot = Id(first.GetProperty("added")[0]);
        var moved = await OkAsync(await _owner.PutAsJsonAsync($"/api/ad-shop/slots/{slot}", new { startsAt = Tehran(12, 10) }));
        Id(moved).ShouldBe(slot);
        StartsAt(moved).ShouldBe(Tehran(12, 10));

        // A pattern's slot that moves leaves the pattern; its old time stays removed.
        await PatternAsync(card, [600], weekdays: [2]); // Tuesdays at 10:00
        var tuesday = (await SlotsAsync(Tehran(13, 0), Tehran(14, 0))).Single();
        var out_ = await OkAsync(await _owner.PutAsJsonAsync($"/api/ad-shop/slots/{Id(tuesday)}", new { startsAt = Tehran(13, 11) }));
        Id(out_).ShouldNotBe(Id(tuesday));
        out_.GetProperty("patternId").ValueKind.ShouldBe(JsonValueKind.Null);
        var day = await SlotsAsync(Tehran(13, 0), Tehran(14, 0));
        day.Single(s => Id(s) == Id(tuesday)).GetProperty("removed").GetBoolean().ShouldBeTrue();

        // A booked slot stays at its time.
        await OkAsync(await _owner.PostAsJsonAsync($"/api/ad-shop/slots/{Id(out_)}/reserve", new { cardId = card }));
        (await ErrorAsync(await _owner.PutAsJsonAsync($"/api/ad-shop/slots/{Id(out_)}", new { startsAt = Tehran(13, 12) }), HttpStatusCode.BadRequest))
            .GetProperty("fields").TryGetProperty("startsAt", out _).ShouldBeTrue();
    }

    [Fact]
    public async Task Reservations_are_freed_by_hand_but_orders_are_not()
    {
        var card = await CardAsync();
        var slot = Id((await OkAsync(await _owner.PostAsJsonAsync("/api/ad-shop/slots",
            new { starts = new[] { Tehran(12, 10) }, capacity = 2, cards = new[] { card } }))).GetProperty("added")[0]);
        var reserved = await OkAsync(await _owner.PostAsJsonAsync($"/api/ad-shop/slots/{slot}/reserve", new { cardId = card, note = "Barter" }));
        var booking = reserved.GetProperty("bookings")[0];
        booking.GetProperty("state").GetString().ShouldBe("reserved");
        var orderId = await OrderAsync(card);
        var order = (await CalendarAsync(c => c.HoldAsync([slot], card, BookingState.Review, null, orderId, null, false,
            CancellationToken.None)))[0];

        (await ErrorAsync(await _owner.DeleteAsync($"/api/ad-shop/bookings/{order.Id}"), HttpStatusCode.Conflict))
            .GetProperty("code").GetString().ShouldBe("order");
        (await _owner.DeleteAsync($"/api/ad-shop/bookings/{Id(booking)}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await _api.DbAsync(db => db.AdSlots.AsNoTracking().SingleAsync(s => s.Id == slot))).Taken.ShouldBe(1);

        var schedule = await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/schedule");
        schedule.GetProperty("upcoming").EnumerateArray().Single().GetProperty("state").GetString().ShouldBe("review");
        schedule.GetProperty("next30").GetProperty("booked").GetInt32().ShouldBe(1);
    }

    [Fact]
    public async Task Cards_with_bookings_are_switched_off_rather_than_deleted()
    {
        var card = await CardAsync();
        var other = await CardAsync(new { name = "Broadcast", price = 25m, kind = "broadcast", bots = new[] { _botId }, textNeed = "required", textLimit = 1000, mediaNeed = "none" });
        await PatternAsync(other, [600]);
        var shared = Id(await OkAsync(await _owner.PostAsJsonAsync("/api/ad-shop/patterns",
            new { weekdays = new[] { 1 }, times = new[] { 900 }, capacity = 1, cards = new[] { card, other } })));

        // Never booked: it goes, and so does its pattern (only for it); the shared one keeps the other card.
        (await _owner.DeleteAsync($"/api/ad-shop/cards/{other}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var patterns = (await _owner.GetFromJsonAsync<JsonElement>("/api/ad-shop/schedule")).GetProperty("patterns").EnumerateArray().ToList();
        patterns.Select(Id).ShouldBe([shared]);
        patterns[0].GetProperty("cards").EnumerateArray().Select(c => c.GetGuid()).ShouldBe([card]);
        (await SlotsAsync(Now, Now.AddDays(14))).ShouldAllBe(s => s.GetProperty("cards").EnumerateArray().All(c => c.GetGuid() == card));

        var slot = (await SlotsAsync(Now, Now.AddDays(8))).First();
        await OkAsync(await _owner.PostAsJsonAsync($"/api/ad-shop/slots/{Id(slot)}/reserve", new { cardId = card }));
        (await ErrorAsync(await _owner.DeleteAsync($"/api/ad-shop/cards/{card}"), HttpStatusCode.Conflict))
            .GetProperty("code").GetString().ShouldBe("in_use");
    }

    [Fact]
    public async Task Slot_times_follow_the_workspace_time_zone()
    {
        await SettingsAsync(horizonDays: 7, leadHours: 0, maxSlotsPerOrder: 3);
        var card = await CardAsync();
        await PatternAsync(card, [600]);
        var booked = (await SlotsAsync(Tehran(12, 0), Tehran(13, 0))).Single();
        await OkAsync(await _owner.PostAsJsonAsync($"/api/ad-shop/slots/{Id(booked)}/reserve", new { cardId = card }));

        (await _owner.PutAsJsonAsync("/api/workspace", new { name = "Night Owl Media", timeZone = "UTC" })).EnsureSuccessStatusCode();
        var day = await SlotsAsync(new DateTimeOffset(2026, 10, 13, 0, 0, 0, TimeSpan.Zero), new DateTimeOffset(2026, 10, 14, 0, 0, 0, TimeSpan.Zero));
        day.Select(StartsAt).ShouldBe([new DateTimeOffset(2026, 10, 13, 10, 0, 0, TimeSpan.Zero)]);
        // The booked one keeps its moment.
        (await SlotsAsync(Tehran(12, 0), Tehran(12, 12))).Select(Id).ShouldContain(Id(booked));
    }

    [Fact]
    public async Task The_overview_shows_today_s_slots_and_the_shop_s_room()
    {
        var card = await CardAsync();
        await PatternAsync(card, [1080, 1260], capacity: 2);
        var tonight = (await SlotsAsync(Tehran(9, 20), Tehran(9, 22))).Single();
        await OkAsync(await _owner.PostAsJsonAsync($"/api/ad-shop/slots/{Id(tonight)}/reserve", new { cardId = card }));

        var overview = await _owner.GetFromJsonAsync<JsonElement>("/api/overview");
        var today = overview.GetProperty("adToday").EnumerateArray().ToList();
        today.Select(StartsAt).ShouldBe([Tehran(9, 18), Tehran(9, 21)]);
        today[1].GetProperty("taken").GetInt32().ShouldBe(1);
        today[1].GetProperty("states")[0].GetString().ShouldBe("reserved");
        overview.GetProperty("rateCards").GetInt32().ShouldBe(1);
        overview.GetProperty("openPlaces").GetInt32().ShouldBeGreaterThan(100);
    }
}
