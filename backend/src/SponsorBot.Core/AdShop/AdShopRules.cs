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
        string.IsNullOrWhiteSpace(name) ? Words.T("Give it a name advertisers will understand, like “Post in @films, 24 h”.",
            "نامی بگذارید که تبلیغ‌دهنده‌ها بفهمند، مثل «پست در @films، 24 ساعت».") :
        name.Trim().Length > MaxNameLength ? Words.T($"Keep it under {MaxNameLength} characters.",
            $"کمتر از {MaxNameLength} کاراکتر باشد.") : null;

    public static string? CheckDescription(string? description) =>
        description is not null && description.Trim().Length > MaxDescriptionLength
            ? Words.T($"Keep it under {MaxDescriptionLength} characters.",
                $"کمتر از {MaxDescriptionLength} کاراکتر باشد.") : null;

    public static string? CheckPrice(decimal? price) =>
        price is null ? Words.T("Set a price in USDT.", "قیمت را به USDT تعیین کنید.") :
        price <= 0 ? Words.T("A price above zero.", "قیمتی بیشتر از صفر.") :
        price > MaxPrice ? Words.T("That price is too large.", "این قیمت خیلی زیاد است.") :
        decimal.Round(price.Value, 2) != price.Value ? Words.T("At most two decimals, like 12.50.",
            "حداکثر دو رقم اعشار، مثل 12.50.") : null;

    public static string? CheckStays(int? hours) =>
        hours is null ? null :
        hours < 1 || hours > MaxStaysHours
            ? Words.T($"Between 1 and {MaxStaysHours} hours: Telegram lets bots delete only posts younger than 48 hours. Or let it stay.",
                $"بین 1 تا {MaxStaysHours} ساعت: تلگرام فقط به ربات‌ها اجازه می‌دهد پست‌های کمتر از 48 ساعت را پاک کنند. یا بگذارید بماند.")
            : null;

    public static string? CheckPin(int? pinHours, int? staysHours) =>
        pinHours is null ? null :
        pinHours < 1 ? Words.T("At least an hour.", "دست‌کم یک ساعت.") :
        staysHours is { } stays && pinHours > stays ? Words.T("It can't stay pinned longer than it stays up.",
            "نمی‌تواند بیشتر از مدتی که می‌ماند سنجاق بماند.") :
        pinHours > MaxPinHours ? Words.T($"At most a week ({MaxPinHours} hours).",
            $"حداکثر یک هفته ({MaxPinHours} ساعت).") : null;

    public const int MaxBlocks = 100;

    /// <summary>Sold by the block: a sponsorship by joins, from 2 to <see cref="MaxBlocks"/> blocks.</summary>
    public static string? CheckBlocks(int? maxBlocks, AdKind kind, int? joins) =>
        maxBlocks is null ? null
        : kind != AdKind.GateSponsorship || joins is null
            ? Words.T("Only a sponsorship by joins is sold by the block.", "فقط اسپانسری بر اساس تعداد عضو بسته‌ای فروخته می‌شود.")
        : maxBlocks is < 2 or > MaxBlocks
            ? Words.T($"Between 2 and {MaxBlocks} blocks.", $"بین 2 تا {MaxBlocks} بسته.")
        : null;

    public static string? CheckSponsorship(int? days, int? joins) =>
        days is null && joins is null ? Words.T("Give it a number of days or a number of joins.",
            "تعداد روز یا تعداد عضویت را مشخص کنید.") :
        days is not null && joins is not null ? Words.T("Days or joins, not both.", "روز یا عضویت، نه هر دو.") :
        days is < 1 or > MaxDays ? Words.T($"Between 1 and {MaxDays} days.", $"بین 1 تا {MaxDays} روز.") :
        joins is < MinJoins or > MaxJoins ? Words.T($"Between {MinJoins} and {MaxJoins:N0} joins.",
            $"بین {MinJoins} تا {MaxJoins:N0} عضویت.") : null;

    public static string? CheckTextLimit(int limit, Need media) =>
        limit < 1 ? Words.T("At least 1 character.", "دست‌کم 1 کاراکتر.") :
        media != Need.None && limit > CaptionLimit
            ? Words.T($"With a photo or video the text is a caption: at most {CaptionLimit} characters.",
                $"با عکس یا ویدیو، متن کپشن است: حداکثر {CaptionLimit} کاراکتر.") :
        limit > MessageLimit ? Words.T($"Telegram messages hold at most {MessageLimit} characters.",
            $"پیام تلگرام حداکثر {MessageLimit} کاراکتر جا دارد.") : null;

    public static string? CheckMedia(Need media, bool photo, bool video) =>
        media != Need.None && !photo && !video ? Words.T("Allow photos, videos or both.",
            "عکس، ویدیو یا هر دو را مجاز کنید.") : null;

    /// <summary>A post or a broadcast has to say something: text, a photo or video, or both.</summary>
    public static string? CheckContent(AdKind kind, Need text, Need media) =>
        kind != AdKind.GateSponsorship && text == Need.None && media == Need.None
            ? Words.T("The ad needs text, a photo or video, or both.", "تبلیغ متن، عکس یا ویدیو، یا هر دو لازم دارد.") : null;

    public static string? CheckQuestions(IReadOnlyList<AdQuestion> questions)
    {
        if (questions.Count > MaxQuestions) return Words.T($"At most {MaxQuestions} questions.", $"حداکثر {MaxQuestions} سؤال.");
        if (questions.Any(q => string.IsNullOrWhiteSpace(q.Label))) return Words.T("Every question needs its wording.",
            "هر سؤال متن خودش را لازم دارد.");
        if (questions.Any(q => q.Label.Trim().Length > MaxQuestionLength)) return Words.T($"Keep each question under {MaxQuestionLength} characters.",
            $"هر سؤال کمتر از {MaxQuestionLength} کاراکتر باشد.");
        if (questions.Select(q => q.Label.Trim().ToLowerInvariant()).Distinct().Count() != questions.Count) return Words.T("Two questions say the same.",
            "دو سؤال یک چیز را می‌پرسند.");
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
        weekdays is null || weekdays.Count == 0 ? Words.T("Pick at least one day.", "دست‌کم یک روز را انتخاب کنید.") :
        weekdays.Any(d => d is < 1 or > 7) ? Words.T("Days run from 1 (Monday) to 7 (Sunday).",
            "روزها از 1 (دوشنبه) تا 7 (یکشنبه) هستند.") : null;

    public static string? CheckTimes(IReadOnlyCollection<int>? times) =>
        times is null || times.Count == 0 ? Words.T("Add at least one time.", "دست‌کم یک ساعت اضافه کنید.") :
        times.Distinct().Count() > MaxTimesPerPattern ? Words.T($"At most {MaxTimesPerPattern} times a day.",
            $"حداکثر {MaxTimesPerPattern} زمان در روز.") :
        times.Any(t => t is < 0 or >= 1440) ? Words.T("Times run from 00:00 to 23:55.", "ساعت‌ها از 00:00 تا 23:55 هستند.") :
        times.Any(t => t % 5 != 0) ? Words.T("Times go in steps of 5 minutes.", "ساعت‌ها در گام‌های 5 دقیقه‌ای هستند.") : null;

    public static string? CheckCapacity(int? capacity) =>
        capacity is null or < 1 ? Words.T("At least 1 ad a slot.", "دست‌کم 1 تبلیغ در هر جایگاه.") :
        capacity > MaxCapacity ? Words.T($"At most {MaxCapacity} ads a slot.",
            $"حداکثر {MaxCapacity} تبلیغ در هر جایگاه.") : null;

    public static string? CheckCards(IReadOnlyCollection<Guid>? cards) =>
        cards is null || cards.Count == 0 ? Words.T("Pick the rate cards it can be booked for.",
            "تعرفه‌هایی را که می‌شود برایشان رزرو کرد انتخاب کنید.") : null;

    public static string? CheckPatternDates(DateOnly startsOn, DateOnly? endsOn) =>
        endsOn is { } end && end < startsOn ? Words.T("It has to end on or after its first day.",
            "باید در روز اولش یا بعد از آن تمام شود.") : null;

    public static string? CheckHorizon(int? days) =>
        days is null or < 1 or > MaxHorizonDays ? Words.T($"Between 1 day and a year ({MaxHorizonDays} days).",
            $"بین 1 روز تا یک سال ({MaxHorizonDays} روز).") : null;

    public static string? CheckLead(int? hours) =>
        hours is null or < 0 or > MaxLeadHours ? Words.T($"Between 0 and {MaxLeadHours} hours (a week).",
            $"بین 0 تا {MaxLeadHours} ساعت (یک هفته).") : null;

    public static string? CheckMaxPerOrder(int? slots) =>
        slots is < 1 or > MaxSlotsPerOrder ? Words.T($"Between 1 and {MaxSlotsPerOrder}, or every free slot.",
            $"بین 1 تا {MaxSlotsPerOrder}، یا همهٔ جایگاه‌های خالی.") : null;

    public static string? CheckNote(string? note) =>
        note is not null && note.Trim().Length > MaxNoteLength ? Words.T($"Keep it under {MaxNoteLength} characters.",
            $"کمتر از {MaxNoteLength} کاراکتر باشد.") : null;

    public static string? CheckBlock(DateTimeOffset? startsAt, DateTimeOffset? endsAt) =>
        startsAt is null || endsAt is null ? Words.T("Give it a start and an end.", "شروع و پایان را مشخص کنید.") :
        endsAt <= startsAt ? Words.T("It has to end after it starts.", "پایان باید بعد از شروع باشد.") :
        (endsAt.Value - startsAt.Value).TotalDays > MaxBlockDays ? Words.T("At most a year at a time.",
            "هر بار حداکثر یک سال.") : null;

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
        if (slot.Removed) return Words.T("This slot was removed.", "این جایگاه حذف شده است.");
        if (!slot.RateCardIds.Contains(cardId)) return Words.T("This slot isn't for that rate card.",
            "این جایگاه برای آن تعرفه نیست.");
        if (slot.StartsAt <= now) return Words.T("This slot is already past.", "زمان این جایگاه گذشته است.");
        if (!byOwner && slot.StartsAt < LeadEnd(settings, now))
            return Words.T($"It's too soon: bookings close {settings.LeadHours} hours before a slot.",
                $"خیلی نزدیک است: رزرو {settings.LeadHours} ساعت پیش از هر جایگاه بسته می‌شود.");
        if (!byOwner && slot.StartsAt > HorizonEnd(settings, now)) return Words.T("It's beyond the booking horizon.",
            "بیرون از بازهٔ رزرو است.");
        if (blocks.Any(b => b.Covers(slot.StartsAt))) return Words.T("That time is blocked.", "این زمان مسدود است.");
        if (slot.Free == 0) return Words.T("This slot is fully booked.", "این جایگاه کامل رزرو شده است.");
        return null;
    }
}
