namespace SponsorBot.Core.Library;

public enum ViewMode
{
    /// <summary>The files stay in the visitor's chat.</summary>
    Stays,

    /// <summary>The bot deletes what it sent after <see cref="Content.ViewSeconds"/>.</summary>
    Timed,
}

/// <summary>Something a bot hands out behind one deep link: a file, an album, a text, or a pack of several.</summary>
public sealed class Content
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public Guid BotId { get; set; }

    /// <summary>The part of t.me/&lt;bot&gt;?start=&lt;code&gt; that names this content. Letters and digits only.</summary>
    public required string Code { get; set; }

    public required string Title { get; set; }

    public string? Category { get; set; }

    /// <summary>video, photo, document, audio, voice, animation, text… or "mixed" for a pack of different kinds.</summary>
    public required string Kind { get; set; }

    public int ItemCount { get; set; }

    public long TotalBytes { get; set; }

    public ViewMode ViewMode { get; set; } = ViewMode.Stays;

    /// <summary>For timed views: how long the files stay, at most <see cref="ContentRules.MaxViewSeconds"/>.</summary>
    public int? ViewSeconds { get; set; }

    /// <summary>Telegram's protect_content: no forwarding, no saving.</summary>
    public bool Protect { get; set; } = true;

    public bool Active { get; set; } = true;

    /// <summary>Whether visitors pass the gate first. Off for teasers and free samples.</summary>
    public bool Gated { get; set; } = true;

    /// <summary>After this the link answers "not active any more".</summary>
    public DateTimeOffset? ExpiresAt { get; set; }

    /// <summary>The Telegram user who uploaded it.</summary>
    public long UploadedBy { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }

    public List<ContentItem> Items { get; set; } = [];

    public bool IsAvailable(DateTimeOffset now) => Active && (ExpiresAt is null || ExpiresAt > now);
}

/// <summary>One file or text inside a content, kept as Telegram described it so it can be sent again by file_id.</summary>
public sealed class ContentItem
{
    public long Id { get; set; }

    public Guid ContentId { get; set; }

    public int Position { get; set; }

    public required string Kind { get; set; }

    /// <summary>The file to send again. Null for text.</summary>
    public string? FileId { get; set; }

    public string? FileUniqueId { get; set; }

    public string? FileName { get; set; }

    public string? MimeType { get; set; }

    public long? FileSize { get; set; }

    public int? Duration { get; set; }

    /// <summary>Items that arrived as one album share this, and are sent as an album again.</summary>
    public string? MediaGroupId { get; set; }

    /// <summary>The caption or text, as plain text.</summary>
    public string? Text { get; set; }

    /// <summary>Telegram's formatting entities for <see cref="Text"/>, as JSON.</summary>
    public string? Entities { get; set; }

    public bool HasSpoiler { get; set; }
}

/// <summary>One time a visitor got a content. Timed views remember the sent messages so they can be deleted.</summary>
public sealed class Delivery
{
    public long Id { get; set; }

    public Guid BotId { get; set; }

    public Guid ContentId { get; set; }

    public long UserId { get; set; }

    /// <summary>The source tag of the link (t.me/bot?start=code-source), if it had one.</summary>
    public string? Source { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    /// <summary>Message ids the bot sent for this delivery, filled in as they go out.</summary>
    public long[] MessageIds { get; set; } = [];

    public DateTimeOffset? DeleteAt { get; set; }

    public DateTimeOffset? DeletedAt { get; set; }
}

/// <summary>Someone allowed to upload content to a bot by sending it files.</summary>
public sealed class Uploader
{
    public Guid BotId { get; set; }

    public long UserId { get; set; }

    public required string Name { get; set; }

    public string? Username { get; set; }

    public DateTimeOffset AddedAt { get; set; }
}

/// <summary>A one-time code from the panel; whoever opens the bot with it becomes an uploader.</summary>
public sealed class UploaderInvite
{
    public required string Code { get; set; }

    public Guid BotId { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }

    public long? UsedBy { get; set; }

    public DateTimeOffset? UsedAt { get; set; }
}

/// <summary>An uploader's /pack in progress: items collected until /done.</summary>
public sealed class UploadDraft
{
    public Guid BotId { get; set; }

    public long UserId { get; set; }

    /// <summary>The items so far, as a JSON array of <see cref="ContentItem"/>-shaped objects.</summary>
    public required string Items { get; set; }

    public DateTimeOffset StartedAt { get; set; }
}
