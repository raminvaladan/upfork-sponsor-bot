namespace SponsorBot.Core.AdShop;

public enum RunState
{
    /// <summary>Waiting for its time. <see cref="AdRun.Problem"/> says what holds it up if its time came and it couldn't start.</summary>
    Scheduled,

    /// <summary>Handed to the bot's send queue: the post on its way, or the broadcast being queued.</summary>
    Posting,

    /// <summary>Running: the post is up, the sponsor's channel is in the gate, the broadcast is going out.</summary>
    Live,

    /// <summary>Over: the post came down (or stays and its pin ended), the campaign finished, the broadcast went out.</summary>
    Done,

    /// <summary>It couldn't run, for good. Its share of the order is owed back.</summary>
    Failed,
}

/// <summary>
/// One booked time of a paid order, run on its own: a post in the owner's channel (pinned and deleted on time), the
/// advertiser's channel in the gate (as a campaign), or a broadcast to everyone who started the card's bots.
/// </summary>
public sealed class AdRun
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public Guid OrderId { get; set; }

    public Guid SlotId { get; set; }

    public AdKind Kind { get; set; }

    public DateTimeOffset StartsAt { get; set; }

    public RunState State { get; set; }

    /// <summary>The card's terms when the order was paid: how long a post stays and is pinned, how long a sponsorship lasts.</summary>
    public int? StaysHours { get; set; }

    public int? PinHours { get; set; }

    public int? Days { get; set; }

    public int? Joins { get; set; }

    /// <summary>A post: the bot that posts, the channel, and the message once it's up.</summary>
    public Guid? BotId { get; set; }

    public long? ChatId { get; set; }

    public string? ChatTitle { get; set; }

    public string? ChatUsername { get; set; }

    public long? MessageId { get; set; }

    /// <summary>The queued send of the post, to read its message id from.</summary>
    public long? OutboxId { get; set; }

    /// <summary>When it actually started (the post went up, the campaign started, the broadcast was queued).</summary>
    public DateTimeOffset? StartedAt { get; set; }

    /// <summary>A pinned post is unpinned at this time.</summary>
    public DateTimeOffset? PinUntil { get; set; }

    public DateTimeOffset? UnpinnedAt { get; set; }

    /// <summary>A timed post is deleted at this time. Null: it stays.</summary>
    public DateTimeOffset? EndsAt { get; set; }

    public DateTimeOffset? EndedAt { get; set; }

    /// <summary>A sponsorship's campaign.</summary>
    public Guid? CampaignId { get; set; }

    /// <summary>A broadcast: how many it was queued for, and how many it reached.</summary>
    public int? Audience { get; set; }

    public int? Reached { get; set; }

    /// <summary>What went wrong, or what it waits for, in the owner's words.</summary>
    public string? Problem { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }

    public bool IsOver => State is RunState.Done or RunState.Failed;
}

public static class RunRules
{
    public const int MaxProblemLength = 300;

    /// <summary>
    /// How long past its time a run keeps trying to start (the owner can fix a bot's rights meanwhile) before it fails:
    /// a sponsorship may also be waiting for the channel's previous campaign to finish.
    /// </summary>
    public static TimeSpan GiveUpAfter(AdKind kind) => kind == AdKind.GateSponsorship ? TimeSpan.FromHours(24) : TimeSpan.FromHours(2);

    /// <summary>A channel post's public link, or for a private channel the link members can open.</summary>
    public static string? PostLink(long? chatId, string? username, long? messageId)
    {
        if (messageId is not { } id) return null;
        if (!string.IsNullOrEmpty(username)) return $"https://t.me/{username}/{id}";
        if (chatId is not { } chat) return null;
        var text = chat.ToString(System.Globalization.CultureInfo.InvariantCulture);
        return text.StartsWith("-100", StringComparison.Ordinal) ? $"https://t.me/c/{text[4..]}/{id}" : null;
    }
}
