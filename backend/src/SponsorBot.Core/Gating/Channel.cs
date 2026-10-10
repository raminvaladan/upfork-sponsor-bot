namespace SponsorBot.Core.Gating;

public enum ChannelHealth
{
    /// <summary>The bot is an admin there and there is a link to join: the channel takes part in the gate.</summary>
    Ready,

    /// <summary>The bot isn't an admin, so it can't see who joined. The gate skips the channel until it is.</summary>
    NotAdmin,

    /// <summary>A private channel the bot may not make invite links for, and nobody gave a join link.</summary>
    NoJoinLink,

    /// <summary>Telegram doesn't know the chat any more, or the bot was removed from it.</summary>
    Gone,
}

/// <summary>
/// A channel (or supergroup) visitors of one bot must join before they get content. Each bot checks membership in its
/// own channels, so the same channel used by two bots is two rows, each with that bot's own rights and invite link.
/// </summary>
public sealed class Channel
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public Guid BotId { get; set; }

    public long ChatId { get; set; }

    /// <summary>channel or supergroup.</summary>
    public required string Type { get; set; }

    public required string Title { get; set; }

    public string? Username { get; set; }

    public int? MemberCount { get; set; }

    public bool HasPhoto { get; set; }

    /// <summary>The bot's own status there: creator, administrator, member, left, kicked.</summary>
    public required string BotStatus { get; set; }

    public bool CanInviteUsers { get; set; }

    public bool CanPostMessages { get; set; }

    public bool CanDeleteMessages { get; set; }

    /// <summary>The bot may pin posts: "Edit messages of others" in a channel, "Pin messages" in a group.</summary>
    public bool CanPinMessages { get; set; }

    public ChannelHealth Health { get; set; }

    /// <summary>Telegram's own words when something is wrong.</summary>
    public string? HealthDetail { get; set; }

    /// <summary>An invite link the bot made for itself, named after the bot, so joins through the gate can be told apart.</summary>
    public string? InviteLink { get; set; }

    /// <summary>The owner's own join link, used instead of the bot's.</summary>
    public string? CustomJoinUrl { get; set; }

    /// <summary>
    /// The campaign this channel belongs to (a sponsor's channel). It is in the gate only while that campaign runs. Null:
    /// the owner's own channel, in the gate for good.
    /// </summary>
    public Guid? CampaignId { get; set; }

    /// <summary>The running campaign's own invite link, which credits joins to it.</summary>
    public string? CampaignLink { get; set; }

    /// <summary>
    /// The channel takes join requests: the bot's links ask to join, and a request counts as joined for the gate, so
    /// people get their content without waiting for the request to be accepted.
    /// </summary>
    public bool CountRequests { get; set; }

    /// <summary>The Join button's text for this channel. Null: the bot's "Join {channel}" text.</summary>
    public string? ButtonText { get; set; }

    /// <summary>Whether visitors must join it. Off keeps the channel (and its stats) without gating anyone.</summary>
    public bool InGate { get; set; } = true;

    /// <summary>Always required, outside the "channels per visit" rotation: the owner's own main channel, usually.</summary>
    public bool Pinned { get; set; }

    /// <summary>Order in the gate, lowest first.</summary>
    public int Position { get; set; }

    public DateTimeOffset AddedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }

    public DateTimeOffset CheckedAt { get; set; }

    /// <summary>
    /// Where a Join button takes people: the owner's link, else the running campaign's, else the bot's invite link, else
    /// the public link.
    /// </summary>
    public string? JoinUrl => CustomJoinUrl ?? CampaignLink ?? InviteLink ?? (Username is null ? null : $"https://t.me/{Username}");

    public bool IsAdmin => BotStatus is "administrator" or "creator";

    /// <summary>Works out <see cref="Health"/> from the bot's rights and the links there are.</summary>
    public void Assess() =>
        Health = !IsAdmin ? ChannelHealth.NotAdmin : JoinUrl is null ? ChannelHealth.NoJoinLink : ChannelHealth.Ready;
}

/// <summary>The channel's photo, fetched from Telegram and served by the panel.</summary>
public sealed class ChannelPhoto
{
    public Guid ChannelId { get; set; }

    public required byte[] Data { get; set; }

    public required string ContentType { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }
}

/// <summary>
/// One gate a visitor was shown: which channels they had to join, which they were missing, and when they got through.
/// The "I've joined" button carries its id.
/// </summary>
public sealed class GateVisit
{
    public long Id { get; set; }

    public Guid BotId { get; set; }

    public long UserId { get; set; }

    public Guid ContentId { get; set; }

    public string? Source { get; set; }

    /// <summary>Every channel picked for this visitor (rows of <see cref="Channel"/>).</summary>
    public Guid[] ChannelIds { get; set; } = [];

    /// <summary>The ones they weren't in when the gate opened: joins through the gate are counted from these.</summary>
    public Guid[] MissingAtStart { get; set; } = [];

    /// <summary>The Join buttons the gate message shows right now.</summary>
    public Guid[] Shown { get; set; } = [];

    public int Checks { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset? PassedAt { get; set; }
}

/// <summary>Someone joined a channel because the gate asked them to.</summary>
public sealed class ChannelJoin
{
    public long Id { get; set; }

    public Guid BotId { get; set; }

    public Guid ChannelId { get; set; }

    public long UserId { get; set; }

    public long? GateId { get; set; }

    public DateTimeOffset At { get; set; }
}

/// <summary>
/// A one-time link from the panel for adding a private channel: whoever opens the bot with it forwards a post from
/// the channel, and the bot notes which channel that was.
/// </summary>
public sealed class ChannelClaim
{
    public const string Prefix = "ch_";

    public required string Code { get; set; }

    public Guid BotId { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }

    /// <summary>Who opened the link; only their forwards count.</summary>
    public long? OpenedBy { get; set; }

    public long? ChatId { get; set; }

    public string? ChatTitle { get; set; }

    public string? ChatUsername { get; set; }

    public string? ChatType { get; set; }
}
