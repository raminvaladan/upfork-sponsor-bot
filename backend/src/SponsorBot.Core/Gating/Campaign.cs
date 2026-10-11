using System.Security.Cryptography;

namespace SponsorBot.Core.Gating;

public enum CampaignStatus
{
    /// <summary>Waiting for its start time.</summary>
    Scheduled,

    /// <summary>In the gate: visitors are asked to join the sponsor's channel.</summary>
    Running,

    /// <summary>Out of the gate for now: paused by the owner, or because the bot lost its admin rights there.</summary>
    Paused,

    Finished,
}

/// <summary>How much a campaign is shown when the gate picks only some channels per visit.</summary>
public enum CampaignPriority
{
    Low = 1,
    Normal = 2,
    High = 3,
}

public enum PauseReason
{
    Owner,

    /// <summary>The bot can't check members there any more. The campaign resumes on its own once it can.</summary>
    LostRights,
}

public enum FinishReason
{
    Target,
    EndDate,

    /// <summary>The owner ended it early.</summary>
    Stopped,
}

/// <summary>
/// A sponsor slot the owner sold: a sponsor's channel in the gate of one or more bots, from a start to an end or a join
/// target, at a price. Joins are credited through its own invite link (and through the gate), leaves are noted as they
/// happen, and the sponsor follows it on a private report page.
/// </summary>
public sealed class Campaign
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public required string Name { get; set; }

    /// <summary>The sponsor's channel, as it was when the campaign was made.</summary>
    public long ChatId { get; set; }

    public required string ChatTitle { get; set; }

    public string? ChatUsername { get; set; }

    /// <summary>The bots whose gates it runs in.</summary>
    public Guid[] BotIds { get; set; } = [];

    public CampaignStatus Status { get; set; }

    public PauseReason? PausedFor { get; set; }

    public FinishReason? FinishedFor { get; set; }

    public DateTimeOffset StartsAt { get; set; }

    /// <summary>Null: runs until the target is reached.</summary>
    public DateTimeOffset? EndsAt { get; set; }

    /// <summary>Null: runs until the end date.</summary>
    public int? Target { get; set; }

    /// <summary>Count only people who are still in (joins minus leaves) towards the target.</summary>
    public bool CountNet { get; set; }

    /// <summary>The most joins a day; once reached, the campaign sits out until tomorrow (workspace time).</summary>
    public int? DailyCap { get; set; }

    public decimal? Price { get; set; }

    public string Currency { get; set; } = "USDT";

    public CampaignPriority Priority { get; set; } = CampaignPriority.Normal;

    /// <summary>Content categories it shows for. Empty: all content.</summary>
    public string[] Categories { get; set; } = [];

    /// <summary>The secret part of the sponsor's report link.</summary>
    public required string ReportToken { get; set; }

    public int Joins { get; set; }

    public int LeftCount { get; set; }

    public int JoinsToday { get; set; }

    /// <summary>The workspace day <see cref="JoinsToday"/> counts.</summary>
    public DateOnly? JoinsDay { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }

    public DateTimeOffset? StartedAt { get; set; }

    public DateTimeOffset? FinishedAt { get; set; }

    /// <summary>What counts towards the target.</summary>
    public int Progress => CountNet ? Joins - LeftCount : Joins;

    public bool IsOpen => Status != CampaignStatus.Finished;
}

/// <summary>One person a campaign brought in, and whether (and when) they left again.</summary>
public sealed class CampaignJoin
{
    public long Id { get; set; }

    public Guid CampaignId { get; set; }

    public Guid BotId { get; set; }

    public long UserId { get; set; }

    public DateTimeOffset JoinedAt { get; set; }

    public DateTimeOffset? LeftAt { get; set; }

    /// <summary>link (the campaign's invite link), gate (joined while the gate asked), or request (a join request).</summary>
    public required string Via { get; set; }
}

/// <summary>A request to join a channel that only takes requests. Channels set to count them treat it as joined.</summary>
public sealed class JoinRequest
{
    public Guid BotId { get; set; }

    public long ChatId { get; set; }

    public long UserId { get; set; }

    public string? InviteLink { get; set; }

    public DateTimeOffset At { get; set; }
}

public static class CampaignRules
{
    public const int MaxNameLength = 80;

    public const int MaxTarget = 10_000_000;

    public const int MaxCategories = 20;

    public static readonly string[] Currencies = ["USDT", "TRX", "USD", "TON", "IRT"];

    /// <summary>A report link nobody can guess: 24 characters, about 143 bits.</summary>
    public static string NewReportToken() =>
        RandomNumberGenerator.GetString("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789", 24);

    public static string? CheckName(string? name) =>
        string.IsNullOrWhiteSpace(name) ? Words.T("Give it a name, like the sponsor's.", "نامی بگذارید، مثلاً نام اسپانسر.") :
        name.Trim().Length > MaxNameLength ? Words.T($"Keep it under {MaxNameLength} characters.",
            $"کمتر از {MaxNameLength} کاراکتر باشد.") : null;

    public static string? CheckTarget(int? target) =>
        target is null ? null : target < 1 ? Words.T("At least 1 join.",
            "دست‌کم 1 عضویت.") : target > MaxTarget ? Words.T("That's more than any channel holds.",
            "این بیشتر از ظرفیت هر کانالی است.") : null;

    public static string? CheckDailyCap(int? cap, int? target) =>
        cap is null ? null : cap < 1 ? Words.T("At least 1 a day.",
            "دست‌کم 1 در روز.") : target is { } t && cap > t ? Words.T("More than the whole target.",
            "بیشتر از کل هدف است.") : null;

    public static string? CheckDates(DateTimeOffset startsAt, DateTimeOffset? endsAt, int? target) =>
        endsAt is null && target is null ? Words.T("Give it an end date, a join target, or both.",
            "تاریخ پایان، هدف عضویت یا هر دو را مشخص کنید.") :
        endsAt is { } end && end <= startsAt ? Words.T("It has to end after it starts.", "پایان باید بعد از شروع باشد.") : null;

    public static string? CheckPrice(decimal? price, string? currency) =>
        price is < 0 ? Words.T("A price can't be negative.", "قیمت نمی‌تواند منفی باشد.") :
        price > 1_000_000_000m ? Words.T("That price is too large.", "این قیمت خیلی زیاد است.") :
        currency is not null && !Currencies.Contains(currency) ? Words.T("Pick one of the listed currencies.",
            "یکی از ارزهای فهرست را انتخاب کنید.") : null;

    /// <summary>
    /// How far along the campaign should be by now if joins came evenly between its start and end, as joins. Null when
    /// it has no end date or no target, or hasn't started.
    /// </summary>
    public static int? ExpectedBy(Campaign campaign, DateTimeOffset now)
    {
        if (campaign.Target is not { } target || campaign.EndsAt is not { } end || campaign.StartedAt is not { } start) return null;
        var total = (end - start).TotalSeconds;
        if (total <= 0) return target;
        var share = Math.Clamp((now - start).TotalSeconds / total, 0, 1);
        return (int)Math.Round(target * share);
    }
}
