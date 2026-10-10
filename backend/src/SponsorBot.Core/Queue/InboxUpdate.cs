namespace SponsorBot.Core.Queue;

public enum InboxStatus
{
    Pending,
    Processing,
    Done,

    /// <summary>Failed too many times; kept for a while so the owner can look and retry.</summary>
    Dead,
}

/// <summary>
/// An update exactly as Telegram sent it. The webhook and the poller only write these; workers process them. Updates
/// about the same person (<see cref="ChatKey"/>) are handled one at a time and in order.
/// </summary>
public sealed class InboxUpdate
{
    public long Id { get; set; }

    public Guid BotId { get; set; }

    public long UpdateId { get; set; }

    /// <summary>message, callback_query, my_chat_member, chat_member, chat_join_request, or other.</summary>
    public required string Kind { get; set; }

    /// <summary>Whose update this is: the user, or the chat when there is no user. Orders processing.</summary>
    public long ChatKey { get; set; }

    public required string Payload { get; set; }

    public DateTimeOffset ReceivedAt { get; set; }

    public InboxStatus Status { get; set; }

    public int Attempts { get; set; }

    public DateTimeOffset NextAttemptAt { get; set; }

    public DateTimeOffset? LockedUntil { get; set; }

    public DateTimeOffset? ProcessedAt { get; set; }

    public string? Error { get; set; }
}

public enum OutboxStatus
{
    Pending,
    Sent,
    Failed,

    /// <summary>Kept back: a paused broadcast's messages wait here until it resumes.</summary>
    Held,

    /// <summary>Never sent: its broadcast or channel post was cancelled.</summary>
    Cancelled,
}

/// <summary>
/// A Bot API call waiting to be made. Everything a bot says goes through here, so one worker per bot can keep within
/// Telegram's rate limits. Lower <see cref="Priority"/> goes first.
/// </summary>
public sealed class OutboxMessage
{
    public long Id { get; set; }

    public Guid BotId { get; set; }

    public long ChatId { get; set; }

    public required string Method { get; set; }

    public required string Payload { get; set; }

    public short Priority { get; set; }

    /// <summary>What the message is for (welcome, delivery, gate…), for the panel and statistics.</summary>
    public required string Purpose { get; set; }

    /// <summary>The delivery this message belongs to: its message ids are recorded there once sent (for timed views).</summary>
    public long? DeliveryId { get; set; }

    /// <summary>The ad run it's part of: an ad shop broadcast, counted when it's done.</summary>
    public Guid? AdRunId { get; set; }

    /// <summary>The broadcast it's part of (phase 10): paused, resumed and counted with it.</summary>
    public Guid? BroadcastId { get; set; }

    public OutboxStatus Status { get; set; }

    public int Attempts { get; set; }

    public DateTimeOffset NotBefore { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset? SentAt { get; set; }

    /// <summary>Telegram's answer, e.g. the sent message (its id is needed to delete it later).</summary>
    public string? Result { get; set; }

    public string? Error { get; set; }
}

public static class OutboxPriority
{
    /// <summary>Replies to someone using the bot right now: the gate, deliveries, welcomes.</summary>
    public const short Interactive = 0;

    /// <summary>The ad shop's conversation and notices.</summary>
    public const short Shop = 1;

    /// <summary>Broadcasts: they wait for everything else.</summary>
    public const short Broadcast = 2;
}

/// <summary>Something exactly one worker may do at a time ("poll:{bot}", "send:{bot}", "janitor").</summary>
public sealed class Lease
{
    public required string Name { get; set; }

    public required string Owner { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }
}
