using SponsorBot.Core.AdShop;

namespace SponsorBot.Tests.Unit;

public class AdShopRulesTests
{
    private static readonly TimeZoneInfo Tehran = TimeZoneInfo.FindSystemTimeZoneById("Asia/Tehran");
    private static readonly TimeZoneInfo Berlin = TimeZoneInfo.FindSystemTimeZoneById("Europe/Berlin");

    private static DateTimeOffset Utc(int month, int day, int hour, int minute = 0) => new(2026, month, day, hour, minute, 0, TimeSpan.Zero);

    [Fact]
    public void A_weekly_pattern_becomes_wall_clock_times_in_the_workspace_zone()
    {
        // Monday and Wednesday at 10:00 and 21:30, Tehran time (UTC+3:30, no daylight saving).
        var pattern = new SlotPattern { Weekdays = [3, 1], Times = [21 * 60 + 30, 600], StartsOn = new DateOnly(2026, 10, 1) };
        var times = AdShopRules.Occurrences(pattern, Tehran, new DateOnly(2026, 10, 12), new DateOnly(2026, 10, 18)).ToList();
        times.ShouldBe([Utc(10, 12, 6, 30), Utc(10, 12, 18), Utc(10, 14, 6, 30), Utc(10, 14, 18)]);
    }

    [Fact]
    public void A_pattern_makes_slots_only_between_its_first_and_last_day()
    {
        var pattern = new SlotPattern
        {
            Weekdays = [1, 2, 3, 4, 5, 6, 7], Times = [600], StartsOn = new DateOnly(2026, 10, 14), EndsOn = new DateOnly(2026, 10, 16),
        };
        AdShopRules.Occurrences(pattern, Tehran, new DateOnly(2026, 10, 10), new DateOnly(2026, 10, 30)).Count().ShouldBe(3);
    }

    [Fact]
    public void Daylight_saving_shifts_are_handled()
    {
        // 29 March 2026: Berlin's clocks jump from 02:00 to 03:00, so 02:30 happens at 03:30 summer time.
        AdShopRules.At(new DateOnly(2026, 3, 29), 150, Berlin).ShouldBe(Utc(3, 29, 1, 30));
        // 25 October 2026: 02:30 happens twice; the slot is the first one (summer time, UTC+2).
        AdShopRules.At(new DateOnly(2026, 10, 25), 150, Berlin).ShouldBe(Utc(10, 25, 0, 30));
        // 10:00 stays 10:00 on the wall either side of the change.
        AdShopRules.At(new DateOnly(2026, 10, 24), 600, Berlin).ShouldBe(Utc(10, 24, 8));
        AdShopRules.At(new DateOnly(2026, 10, 26), 600, Berlin).ShouldBe(Utc(10, 26, 9));
    }

    [Fact]
    public void Weekdays_are_counted_from_Monday()
    {
        AdShopRules.IsoWeekday(new DateOnly(2026, 10, 12)).ShouldBe(1);
        AdShopRules.IsoWeekday(new DateOnly(2026, 10, 10)).ShouldBe(6);
        AdShopRules.IsoWeekday(new DateOnly(2026, 10, 11)).ShouldBe(7);
    }

    [Fact]
    public void A_slot_is_bookable_only_inside_the_shop_rules()
    {
        var now = Utc(10, 9, 12);
        var card = Guid.NewGuid();
        var settings = new AdShopSettings(14, 6, 3);
        AdSlot Slot(DateTimeOffset at, int capacity = 1, int taken = 0, bool removed = false) =>
            new() { StartsAt = at, Capacity = capacity, Taken = taken, RateCardIds = [card], Removed = removed };
        string? Why(AdSlot slot, IEnumerable<AdBlock>? blocks = null, bool byOwner = false) =>
            AdShopRules.WhyNotBookable(slot, card, blocks ?? [], settings, now, byOwner);

        Why(Slot(now.AddDays(1))).ShouldBeNull();
        Why(Slot(now.AddDays(1), removed: true)).ShouldBe("This slot was removed.");
        AdShopRules.WhyNotBookable(Slot(now.AddDays(1)), Guid.NewGuid(), [], settings, now).ShouldBe("This slot isn't for that rate card.");
        Why(Slot(now.AddHours(-1))).ShouldBe("This slot is already past.");
        Why(Slot(now.AddHours(5))).ShouldNotBeNull().ShouldStartWith("It's too soon");
        Why(Slot(now.AddDays(15))).ShouldBe("It's beyond the booking horizon.");
        Why(Slot(now.AddDays(1), capacity: 2, taken: 2)).ShouldBe("This slot is fully booked.");
        Why(Slot(now.AddDays(1)), [new AdBlock { StartsAt = now, EndsAt = now.AddDays(2) }]).ShouldBe("That time is blocked.");
        // A block ends where it ends: a slot at its end is free again.
        Why(Slot(now.AddDays(2)), [new AdBlock { StartsAt = now, EndsAt = now.AddDays(2) }]).ShouldBeNull();
        // The owner's own reservations skip the lead time and the horizon, never the rest.
        Why(Slot(now.AddHours(5)), byOwner: true).ShouldBeNull();
        Why(Slot(now.AddDays(40)), byOwner: true).ShouldBeNull();
        Why(Slot(now.AddHours(-1)), byOwner: true).ShouldNotBeNull();
    }

    [Fact]
    public void Rate_card_terms_are_checked()
    {
        AdShopRules.CheckName(" ").ShouldNotBeNull();
        AdShopRules.CheckName(new string('x', 61)).ShouldNotBeNull();
        AdShopRules.CheckPrice(null).ShouldNotBeNull();
        AdShopRules.CheckPrice(0).ShouldBe("A price above zero.");
        AdShopRules.CheckPrice(12.505m).ShouldBe("At most two decimals, like 12.50.");
        AdShopRules.CheckPrice(12.5m).ShouldBeNull();
        AdShopRules.CheckStays(null).ShouldBeNull();
        AdShopRules.CheckStays(24).ShouldBeNull();
        AdShopRules.CheckStays(48).ShouldNotBeNull().ShouldContain("48 hours");
        AdShopRules.CheckPin(6, 24).ShouldBeNull();
        AdShopRules.CheckPin(30, 24).ShouldBe("It can't stay pinned longer than it stays up.");
        AdShopRules.CheckPin(200, null).ShouldNotBeNull();
        AdShopRules.CheckSponsorship(null, null).ShouldNotBeNull();
        AdShopRules.CheckSponsorship(7, 500).ShouldBe("Days or joins, not both.");
        AdShopRules.CheckSponsorship(7, null).ShouldBeNull();
        AdShopRules.CheckSponsorship(null, 5).ShouldNotBeNull();
        AdShopRules.CheckSponsorship(null, 500).ShouldBeNull();
    }

    [Fact]
    public void What_the_advertiser_hands_over_fits_Telegram()
    {
        AdShopRules.CheckTextLimit(2000, Need.Optional).ShouldNotBeNull().ShouldContain("caption");
        AdShopRules.CheckTextLimit(1024, Need.Required).ShouldBeNull();
        AdShopRules.CheckTextLimit(4000, Need.None).ShouldBeNull();
        AdShopRules.CheckTextLimit(5000, Need.None).ShouldNotBeNull();
        AdShopRules.CheckMedia(Need.Required, false, false).ShouldNotBeNull();
        AdShopRules.CheckMedia(Need.None, false, false).ShouldBeNull();
        AdShopRules.CheckContent(AdKind.ChannelPost, Need.None, Need.None).ShouldNotBeNull();
        AdShopRules.CheckContent(AdKind.GateSponsorship, Need.None, Need.None).ShouldBeNull();
    }

    [Fact]
    public void Questions_get_ids_and_are_checked()
    {
        var clean = AdShopRules.CleanQuestions([
            new AdQuestion("", "  Your channel?  ", true, false),
            new AdQuestion("q1", "Anything else?", false, true),
            new AdQuestion("", "Budget?", false, false),
        ]);
        clean.Select(q => q.Id).ShouldBe(["q1", "q2", "q3"]);
        clean[0].Label.ShouldBe("Your channel?");
        AdShopRules.CheckQuestions(clean).ShouldBeNull();
        AdShopRules.CheckQuestions([new AdQuestion("q1", "Same", false, false), new AdQuestion("q2", "same ", false, false)])
            .ShouldBe("Two questions say the same.");
        AdShopRules.CheckQuestions(Enumerable.Range(1, 9).Select(i => new AdQuestion($"q{i}", $"Q{i}", false, false)).ToList())
            .ShouldNotBeNull();
        AdShopRules.ReadQuestions(AdShopRules.SerializeQuestions(clean)).ShouldBe(clean);
    }

    [Fact]
    public void Patterns_and_settings_are_checked()
    {
        AdShopRules.CheckWeekdays([]).ShouldNotBeNull();
        AdShopRules.CheckWeekdays([0]).ShouldNotBeNull();
        AdShopRules.CheckWeekdays([1, 7]).ShouldBeNull();
        AdShopRules.CheckTimes([]).ShouldNotBeNull();
        AdShopRules.CheckTimes([601]).ShouldBe("Times go in steps of 5 minutes.");
        AdShopRules.CheckTimes([1440]).ShouldNotBeNull();
        AdShopRules.CheckTimes(Enumerable.Range(0, 25).Select(i => i * 30).ToList()).ShouldNotBeNull();
        AdShopRules.CheckCapacity(0).ShouldNotBeNull();
        AdShopRules.CheckCapacity(21).ShouldNotBeNull();
        AdShopRules.CheckPatternDates(new DateOnly(2026, 10, 10), new DateOnly(2026, 10, 9)).ShouldNotBeNull();
        AdShopRules.CheckHorizon(0).ShouldNotBeNull();
        AdShopRules.CheckHorizon(366).ShouldNotBeNull();
        AdShopRules.CheckLead(-1).ShouldNotBeNull();
        AdShopRules.CheckMaxPerOrder(null).ShouldBeNull();
        AdShopRules.CheckMaxPerOrder(0).ShouldNotBeNull();
        AdShopRules.CheckBlock(Utc(10, 10, 0), Utc(10, 10, 0)).ShouldNotBeNull();
        AdShopRules.CheckBlock(Utc(10, 10, 0), Utc(10, 11, 0)).ShouldBeNull();
    }
}
