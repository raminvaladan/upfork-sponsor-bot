namespace SponsorBot.Core.Broadcasts;

public enum BroadcastStatus
{
    /// <summary>Being written: nothing goes out.</summary>
    Draft,

    /// <summary>Waits for its time; the audience is worked out when it comes.</summary>
    Scheduled,

    Sending,

    /// <summary>Held by the owner (or by a problem with its picture or video): what's queued waits, nothing new goes.</summary>
    Paused,

    Done,

    /// <summary>Stopped by the owner: whoever hadn't had it by then won't.</summary>
    Cancelled,
}

public enum RecipientState
{
    /// <summary>In the audience, not handed to the send queue yet.</summary>
    Waiting,

    /// <summary>In the bot's send queue.</summary>
    Queued,

    Sent,

    Failed,

    /// <summary>They had blocked the bot (Telegram said so when it tried).</summary>
    Blocked,

    /// <summary>Blocked the bot or were banned after the audience was worked out: not tried.</summary>
    Skipped,

    /// <summary>The broadcast was cancelled before their turn.</summary>
    Cancelled,
}

/// <summary>A link button under a broadcast, one per row.</summary>
public sealed record BroadcastButton(string Text, string Url);

/// <summary>
/// Who a broadcast goes to, besides "everyone who started the bots and neither blocked them nor was banned". Every
/// filter that's set must hold; empty lists and nulls mean "anyone".
/// </summary>
public sealed record Segment(
    int? JoinedWithinDays = null,
    int? ActiveWithinDays = null,
    int? InactiveForDays = null,
    string[]? Sources = null,
    string[]? Languages = null,
    Guid[]? ContentIds = null,
    bool PremiumOnly = false)
{
    public static readonly Segment Everyone = new();

    public bool IsEveryone => JoinedWithinDays is null && ActiveWithinDays is null && InactiveForDays is null &&
                              (Sources is null || Sources.Length == 0) && (Languages is null || Languages.Length == 0) &&
                              (ContentIds is null || ContentIds.Length == 0) && !PremiumOnly;
}

/// <summary>
/// A message to the people of one or more bots: text (Telegram HTML, with {first_name}), an optional picture, video or
/// GIF, and link buttons. It goes out through each bot's own send queue, a little at a time (<see cref="Rate"/> a
/// second), always behind replies to people using the bot. Ad shop broadcasts (phase 8) run as broadcasts too.
/// </summary>
public sealed class Broadcast
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    /// <summary>The owner's name for it, shown only in the panel.</summary>
    public required string Name { get; set; }

    public BroadcastStatus Status { get; set; }

    public Guid[] BotIds { get; set; } = [];

    /// <summary>JSON of a <see cref="Segment"/>.</summary>
    public string Segment { get; set; } = "{}";

    /// <summary>Telegram HTML; the caption when there's media.</summary>
    public string? Text { get; set; }

    /// <summary>photo, video or animation; the file is in <see cref="BroadcastMedia"/>.</summary>
    public string? MediaKind { get; set; }

    /// <summary>JSON array of <see cref="BroadcastButton"/>.</summary>
    public string Buttons { get; set; } = "[]";

    /// <summary>Telegram's protect_content: no forwarding or saving.</summary>
    public bool Protect { get; set; }

    /// <summary>Arrives without a sound.</summary>
    public bool Silent { get; set; }

    /// <summary>Messages a second per bot. Telegram allows about 30; replies to people using the bot come first.</summary>
    public int Rate { get; set; } = BroadcastRules.DefaultRate;

    public DateTimeOffset? ScheduledAt { get; set; }

    public DateTimeOffset? StartedAt { get; set; }

    public DateTimeOffset? PausedAt { get; set; }

    public DateTimeOffset? FinishedAt { get; set; }

    /// <summary>Why it stopped on its own (its picture couldn't be sent, no bot is running).</summary>
    public string? Problem { get; set; }

    public int Audience { get; set; }

    public int Sent { get; set; }

    public int Failed { get; set; }

    public int Blocked { get; set; }

    public int Skipped { get; set; }

    /// <summary>The ad shop time this broadcast is (phase 8): its message comes from the order.</summary>
    public Guid? AdRunId { get; set; }

    public long? OrderNumber { get; set; }

    public Guid? CreatedBy { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }

    public bool IsEditable => Status is BroadcastStatus.Draft or BroadcastStatus.Scheduled;

    public bool IsOver => Status is BroadcastStatus.Done or BroadcastStatus.Cancelled;
}

/// <summary>A broadcast's picture or video, uploaded in the panel, and the file id each bot got for it once it sent it.</summary>
public sealed class BroadcastMedia
{
    public Guid BroadcastId { get; set; }

    public required byte[] Data { get; set; }

    public required string ContentType { get; set; }

    public required string FileName { get; set; }

    /// <summary>JSON object: bot id → Telegram file id. File ids belong to the bot that uploaded the file.</summary>
    public string FileIds { get; set; } = "{}";
}

/// <summary>One person a broadcast goes to, through one bot (a person in two bots hears it once).</summary>
public sealed class BroadcastRecipient
{
    public Guid BroadcastId { get; set; }

    public Guid BotId { get; set; }

    public long UserId { get; set; }

    public RecipientState State { get; set; }

    public long? OutboxId { get; set; }

    public DateTimeOffset? DoneAt { get; set; }
}

public enum PostStatus
{
    Scheduled,

    /// <summary>Handed to the bot's send queue.</summary>
    Sending,

    Posted,

    Failed,

    Cancelled,
}

/// <summary>
/// A post in one of the owner's channels, with a Watch button that opens a content in the bot (with a source tag, so
/// statistics know which post brought people). Goes out now or at a set time, optionally pinned.
/// </summary>
public sealed class ChannelPost
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public Guid BotId { get; set; }

    public Guid ChannelId { get; set; }

    public long ChatId { get; set; }

    public required string ChatTitle { get; set; }

    public string? ChatUsername { get; set; }

    public Guid ContentId { get; set; }

    /// <summary>Telegram HTML; the caption when there's a cover picture.</summary>
    public required string Text { get; set; }

    public required string ButtonText { get; set; }

    /// <summary>The source tag on the Watch link.</summary>
    public string? Source { get; set; }

    public bool Pin { get; set; }

    public bool Silent { get; set; }

    public DateTimeOffset PostAt { get; set; }

    public PostStatus Status { get; set; }

    public long? OutboxId { get; set; }

    public long? MessageId { get; set; }

    public DateTimeOffset? PostedAt { get; set; }

    public string? Problem { get; set; }

    public Guid? CreatedBy { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }
}

/// <summary>A channel post's cover picture, uploaded in the panel.</summary>
public sealed class ChannelPostMedia
{
    public Guid PostId { get; set; }

    public required byte[] Data { get; set; }

    public required string ContentType { get; set; }

    public required string FileName { get; set; }
}
