namespace SponsorBot.Core.Statistics;

/// <summary>What happened, in one word. The hourly roll-up counts each kind, and some by content, source or channel.</summary>
public static class StatKind
{
    /// <summary>Someone sent /start (every time, not only the first).</summary>
    public const string Start = "start";

    /// <summary>Someone started the bot for the first time. Its source is the tag of the link that brought them.</summary>
    public const string NewUser = "user";

    /// <summary>Someone used the bot (a message or a button): written once per person and hour of the workspace.</summary>
    public const string Active = "active";

    /// <summary>A content link was opened, and the content was there to have.</summary>
    public const string Open = "open";

    /// <summary>The gate was shown: the visitor still had channels to join.</summary>
    public const string Gate = "gate";

    /// <summary>The visitor joined everything the gate asked for and got through.</summary>
    public const string Pass = "pass";

    /// <summary>Content was sent.</summary>
    public const string Deliver = "deliver";

    /// <summary>A channel joined because the gate asked; its ref is the channel.</summary>
    public const string Join = "join";

    public const string Block = "block";

    public const string Unblock = "unblock";

    public static readonly string[] All = [Start, NewUser, Active, Open, Gate, Pass, Deliver, Join, Block, Unblock];
}

/// <summary>
/// One thing that happened in a bot, written in the same transaction as the update that made it happen (so a retried
/// update never counts twice). Kept for <c>Janitor.KeepEvents</c>; the hourly roll-ups (<see cref="StatHour"/>) and
/// active days (<see cref="UserDay"/>) are kept for good.
/// </summary>
public sealed class StatEvent
{
    public long Id { get; set; }

    public DateTimeOffset At { get; set; }

    public Guid BotId { get; set; }

    public required string Kind { get; set; }

    public long? UserId { get; set; }

    public Guid? ContentId { get; set; }

    /// <summary>The channel of a join.</summary>
    public Guid? RefId { get; set; }

    /// <summary>The source tag of the link (t.me/bot?start=code-tag), when there was one.</summary>
    public string? Source { get; set; }
}

/// <summary>
/// How many of one kind of event a bot had in one hour of the workspace's time zone: <see cref="Metric"/> is the kind
/// ("deliver"), or the kind by a dimension ("deliver.content", "user.source", "join.channel") with <see cref="Key"/>
/// naming which one. <see cref="Hour"/> is the hour's start as an instant, so in Tehran (UTC+3:30) hours start at :30 UTC.
/// </summary>
public sealed class StatHour
{
    public DateTimeOffset Hour { get; set; }

    public Guid BotId { get; set; }

    public required string Metric { get; set; }

    public string Key { get; set; } = "";

    public int Value { get; set; }
}

/// <summary>A day (in the workspace's time zone) on which someone used a bot: active people over any range, counted once.</summary>
public sealed class UserDay
{
    public DateOnly Day { get; set; }

    public Guid BotId { get; set; }

    public long UserId { get; set; }
}

/// <summary>The roll-up's place: hours before <see cref="Through"/> are in <see cref="StatHour"/>, in this time zone.</summary>
public sealed record StatsState(DateTimeOffset Through, string Zone)
{
    public const string Key = "stats";
}

/// <summary>The dimensions the roll-up counts by, beside each kind's total.</summary>
public static class StatMetric
{
    public const string ByContent = ".content";
    public const string BySource = ".source";
    public const string ByChannel = ".channel";

    /// <summary>The kinds counted per content, for the top content table.</summary>
    public static readonly string[] ContentKinds = [StatKind.Open, StatKind.Gate, StatKind.Deliver];

    /// <summary>The kinds counted per source tag, for the sources table.</summary>
    public static readonly string[] SourceKinds = [StatKind.NewUser, StatKind.Open, StatKind.Gate, StatKind.Pass, StatKind.Deliver];
}

/// <summary>The dates a statistics page covers: whole days of the workspace, both ends included.</summary>
public static class StatsRange
{
    public const int DefaultDays = 30;

    /// <summary>About three years: long enough for any look back, short enough to stay quick.</summary>
    public const int MaxDays = 1100;

    /// <summary>
    /// Reads "yyyy-mm-dd" bounds. Missing ones mean the last <see cref="DefaultDays"/> days up to today; a range that
    /// ends after today ends today. Returns an error to show, or null.
    /// </summary>
    public static string? TryParse(string? from, string? to, DateOnly today, out DateOnly first, out DateOnly last)
    {
        first = today.AddDays(1 - DefaultDays);
        last = today;
        if (!string.IsNullOrEmpty(to))
        {
            if (!DateOnly.TryParseExact(to, "yyyy-MM-dd", out var parsed)) return Words.T("The end date isn't a date.",
                "تاریخ پایان، تاریخ معتبری نیست.");
            last = parsed > today ? today : parsed;
            first = last.AddDays(1 - DefaultDays);
        }
        if (!string.IsNullOrEmpty(from))
        {
            if (!DateOnly.TryParseExact(from, "yyyy-MM-dd", out var parsed)) return Words.T("The start date isn't a date.",
                "تاریخ شروع، تاریخ معتبری نیست.");
            first = parsed;
        }
        if (first > last) return Words.T("The start date is after the end date.", "تاریخ شروع بعد از تاریخ پایان است.");
        if (last.DayNumber - first.DayNumber + 1 > MaxDays) return Words.T($"Pick at most {MaxDays} days.",
            $"حداکثر {MaxDays} روز انتخاب کنید.");
        return null;
    }

    /// <summary>The same number of days just before: what the page compares with.</summary>
    public static (DateOnly First, DateOnly Last) Previous(DateOnly first, DateOnly last)
    {
        var days = last.DayNumber - first.DayNumber + 1;
        return (first.AddDays(-days), first.AddDays(-1));
    }
}
