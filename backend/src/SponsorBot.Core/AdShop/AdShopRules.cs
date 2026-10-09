using System.Text.Json;

namespace SponsorBot.Core.AdShop;

/// <summary>The ad shop's limits, its checks, and the calendar arithmetic: patterns into instants, slots into "bookable".</summary>
public static class AdShopRules
{
    public const int MaxNameLength = 60;

    public const int MaxDescriptionLength = 400;

    public const decimal MaxPrice = 100_000m;

    /// <summary>Telegram's limit for a caption, which is what the text is when a photo or video goes with it.</summary>
    public const int CaptionLimit = 1024;

    /// <summary>Telegram's limit for a text message.</summary>
    public const int MessageLimit = 4096;

    /// <summary>Bots can delete only messages younger than 48 hours; an hour's margin keeps a busy queue inside it.</summary>
    public const int MaxStaysHours = 47;

    public const int MaxPinHours = 168;

    public const int MaxDays = 90;

    public const int MinJoins = 10;

    public const int MaxJoins = 1_000_000;

    public const int MaxQuestions = 8;

    public const int MaxQuestionLength = 120;

    public const int MaxCards = 50;

    public const int MaxTimesPerPattern = 24;

    public const int MaxCapacity = 20;

    public const int MaxHorizonDays = 365;

    public const int MaxLeadHours = 168;

    public const int MaxSlotsPerOrder = 50;

    public const int MaxSlotsAtOnce = 200;

    public const int MaxNoteLength = 200;

    public const int MaxBlockDays = 366;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    // ── Rate cards ────────────────────────────────────────────────────────────────────────────────────────────────

    public static string? CheckName(string? name) =>
        string.IsNullOrWhiteSpace(name) ? "Give it a name advertisers will understand, like “Post in @films, 24 h”." :
        name.Trim().Length > MaxNameLength ? $"Keep it under {MaxNameLength} characters." : null;

    public static string? CheckDescription(string? description) =>
        description is not null && description.Trim().Length > MaxDescriptionLength
            ? $"Keep it under {MaxDescriptionLength} characters." : null;

    public static string? CheckPrice(decimal? price) =>
        price is null ? "Set a price in USDT." :
        price <= 0 ? "A price above zero." :
        price > MaxPrice ? "That price is too large." :
        decimal.Round(price.Value, 2) != price.Value ? "At most two decimals, like 12.50." : null;

    public static string? CheckStays(int? hours) =>
        hours is null ? null :
        hours < 1 || hours > MaxStaysHours
            ? $"Between 1 and {MaxStaysHours} hours: Telegram lets bots delete only posts younger than 48 hours. Or let it stay."
            : null;

    public static string? CheckPin(int? pinHours, int? staysHours) =>
        pinHours is null ? null :
        pinHours < 1 ? "At least an hour." :
        staysHours is { } stays && pinHours > stays ? "It can't stay pinned longer than it stays up." :
        pinHours > MaxPinHours ? $"At most a week ({MaxPinHours} hours)." : null;

    public static string? CheckSponsorship(int? days, int? joins) =>
        days is null && joins is null ? "Give it a number of days or a number of joins." :
        days is not null && joins is not null ? "Days or joins, not both." :
        days is < 1 or > MaxDays ? $"Between 1 and {MaxDays} days." :
        joins is < MinJoins or > MaxJoins ? $"Between {MinJoins} and {MaxJoins:N0} joins." : null;

    public static string? CheckTextLimit(int limit, Need media) =>
        limit < 1 ? "At least 1 character." :
        media != Need.None && limit > CaptionLimit
            ? $"With a photo or video the text is a caption: at most {CaptionLimit} characters." :
        limit > MessageLimit ? $"Telegram messages hold at most {MessageLimit} characters." : null;

    public static string? CheckMedia(Need media, bool photo, bool video) =>
        media != Need.None && !photo && !video ? "Allow photos, videos or both." : null;

    /// <summary>A post or a broadcast has to say something: text, a photo or video, or both.</summary>
    public static string? CheckContent(AdKind kind, Need text, Need media) =>
        kind != AdKind.GateSponsorship && text == Need.None && media == Need.None
            ? "The ad needs text, a photo or video, or both." : null;

    public static string? CheckQuestions(IReadOnlyList<AdQuestion> questions)
    {
        if (questions.Count > MaxQuestions) return $"At most {MaxQuestions} questions.";
        if (questions.Any(q => string.IsNullOrWhiteSpace(q.Label))) return "Every question needs its wording.";
        if (questions.Any(q => q.Label.Trim().Length > MaxQuestionLength)) return $"Keep each question under {MaxQuestionLength} characters.";
        if (questions.Select(q => q.Label.Trim().ToLowerInvariant()).Distinct().Count() != questions.Count) return "Two questions say the same.";
        return null;
    }

    /// <summary>Tidies the owner's questions: trimmed wording, and a short stable id for each one that has none.</summary>
    public static List<AdQuestion> CleanQuestions(IEnumerable<AdQuestion>? questions)
    {
        var used = new HashSet<string>(StringComparer.Ordinal);
        var result = new List<AdQuestion>();
        foreach (var q in questions ?? [])
        {
            var id = string.IsNullOrWhiteSpace(q.Id) || q.Id.Length > 16 || !used.Add(q.Id) ? NewQuestionId(used) : q.Id;
            result.Add(new AdQuestion(id, (q.Label ?? "").Trim(), q.Required, q.Long));
        }
        return result;
    }

    private static string NewQuestionId(HashSet<string> used)
    {
        for (var i = 1; ; i++)
            if (used.Add($"q{i}")) return $"q{i}";
    }

    public static string SerializeQuestions(IReadOnlyList<AdQuestion> questions) => JsonSerializer.Serialize(questions, Json);

    public static List<AdQuestion> ReadQuestions(string json) =>
        JsonSerializer.Deserialize<List<AdQuestion>>(json, Json) ?? [];

    // ── Patterns, slots and the shop's settings ──────────────────────────────────────────────────────────────────

    public static string? CheckWeekdays(IReadOnlyCollection<int>? weekdays) =>
        weekdays is null || weekdays.Count == 0 ? "Pick at least one day." :
        weekdays.Any(d => d is < 1 or > 7) ? "Days run from 1 (Monday) to 7 (Sunday)." : null;

    public static string? CheckTimes(IReadOnlyCollection<int>? times) =>
        times is null || times.Count == 0 ? "Add at least one time." :
        times.Distinct().Count() > MaxTimesPerPattern ? $"At most {MaxTimesPerPattern} times a day." :
        times.Any(t => t is < 0 or >= 1440) ? "Times run from 00:00 to 23:55." :
        times.Any(t => t % 5 != 0) ? "Times go in steps of 5 minutes." : null;

    public static string? CheckCapacity(int? capacity) =>
        capacity is null or < 1 ? "At least 1 ad a slot." :
        capacity > MaxCapacity ? $"At most {MaxCapacity} ads a slot." : null;

    public static string? CheckCards(IReadOnlyCollection<Guid>? cards) =>
        cards is null || cards.Count == 0 ? "Pick the rate cards it can be booked for." : null;

    public static string? CheckPatternDates(DateOnly startsOn, DateOnly? endsOn) =>
        endsOn is { } end && end < startsOn ? "It has to end on or after its first day." : null;

    public static string? CheckHorizon(int? days) =>
        days is null or < 1 or > MaxHorizonDays ? $"Between 1 day and a year ({MaxHorizonDays} days)." : null;

    public static string? CheckLead(int? hours) =>
        hours is null or < 0 or > MaxLeadHours ? $"Between 0 and {MaxLeadHours} hours (a week)." : null;

    public static string? CheckMaxPerOrder(int? slots) =>
        slots is < 1 or > MaxSlotsPerOrder ? $"Between 1 and {MaxSlotsPerOrder}, or every free slot." : null;

    public static string? CheckNote(string? note) =>
        note is not null && note.Trim().Length > MaxNoteLength ? $"Keep it under {MaxNoteLength} characters." : null;

    public static string? CheckBlock(DateTimeOffset? startsAt, DateTimeOffset? endsAt) =>
        startsAt is null || endsAt is null ? "Give it a start and an end." :
        endsAt <= startsAt ? "It has to end after it starts." :
        (endsAt.Value - startsAt.Value).TotalDays > MaxBlockDays ? "At most a year at a time." : null;

    /// <summary>1 for Monday through 7 for Sunday.</summary>
    public static int IsoWeekday(DateOnly day) => ((int)day.DayOfWeek + 6) % 7 + 1;

    /// <summary>
    /// The instant a wall-clock time on a day stands for in a zone. A time a daylight-saving jump skips happens an hour
    /// later, as the clocks then show it; a time that happens twice is taken the first time.
    /// </summary>
    public static DateTimeOffset At(DateOnly day, int minutes, TimeZoneInfo zone)
    {
        var local = day.ToDateTime(TimeOnly.MinValue).AddMinutes(minutes);
        if (zone.IsInvalidTime(local)) local = local.AddHours(1);
        var offset = zone.IsAmbiguousTime(local) ? zone.GetAmbiguousTimeOffsets(local).Max() : zone.GetUtcOffset(local);
        return new DateTimeOffset(local, offset).ToUniversalTime();
    }

    /// <summary>The day an instant falls on in a zone.</summary>
    public static DateOnly DayOf(DateTimeOffset at, TimeZoneInfo zone) => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(at, zone).DateTime);

    /// <summary>Every slot time a pattern makes between two days (both included), earliest first.</summary>
    public static IEnumerable<DateTimeOffset> Occurrences(SlotPattern pattern, TimeZoneInfo zone, DateOnly from, DateOnly to)
    {
        var first = pattern.StartsOn > from ? pattern.StartsOn : from;
        var last = pattern.EndsOn is { } end && end < to ? end : to;
        var times = pattern.Times.Distinct().Order().ToArray();
        var seen = new HashSet<DateTimeOffset>();
        for (var day = first; day <= last; day = day.AddDays(1))
        {
            if (!pattern.Weekdays.Contains(IsoWeekday(day))) continue;
            foreach (var minutes in times)
            {
                var at = At(day, minutes, zone);
                if (seen.Add(at)) yield return at;
            }
        }
    }

    /// <summary>The latest slot the shop sells: the horizon counted from now.</summary>
    public static DateTimeOffset HorizonEnd(AdShopSettings settings, DateTimeOffset now) => now.AddDays(settings.HorizonDays);

    /// <summary>The earliest slot the shop still sells: there has to be time to review and pay before it.</summary>
    public static DateTimeOffset LeadEnd(AdShopSettings settings, DateTimeOffset now) => now.AddHours(settings.LeadHours);

    /// <summary>
    /// Why a slot can't take a booking for a rate card now, or null when it can. The owner's own reservations skip the
    /// shop's lead time and horizon: those are for advertisers.
    /// </summary>
    public static string? WhyNotBookable(AdSlot slot, Guid cardId, IEnumerable<AdBlock> blocks, AdShopSettings settings,
        DateTimeOffset now, bool byOwner = false)
    {
        if (slot.Removed) return "This slot was removed.";
        if (!slot.RateCardIds.Contains(cardId)) return "This slot isn't for that rate card.";
        if (slot.StartsAt <= now) return "This slot is already past.";
        if (!byOwner && slot.StartsAt < LeadEnd(settings, now))
            return $"It's too soon: bookings close {settings.LeadHours} hours before a slot.";
        if (!byOwner && slot.StartsAt > HorizonEnd(settings, now)) return "It's beyond the booking horizon.";
        if (blocks.Any(b => b.Covers(slot.StartsAt))) return "That time is blocked.";
        if (slot.Free == 0) return "This slot is fully booked.";
        return null;
    }
}
