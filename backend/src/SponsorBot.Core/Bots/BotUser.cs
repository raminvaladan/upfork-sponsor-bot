namespace SponsorBot.Core.Bots;

/// <summary>Someone who started a bot. One row per bot and Telegram user.</summary>
public sealed class BotUser
{
    public Guid BotId { get; set; }

    public long UserId { get; set; }

    public required string FirstName { get; set; }

    public string? LastName { get; set; }

    public string? Username { get; set; }

    public string? LanguageCode { get; set; }

    public bool IsPremium { get; set; }

    public DateTimeOffset FirstSeenAt { get; set; }

    public DateTimeOffset LastSeenAt { get; set; }

    /// <summary>The /start payload of their first visit: which post or link brought them.</summary>
    public string? FirstSource { get; set; }

    public int Starts { get; set; }

    /// <summary>When they blocked the bot (from my_chat_member, or a failed send). Null while they haven't.</summary>
    public DateTimeOffset? BlockedAt { get; set; }

    /// <summary>
    /// The start of the workspace hour in which they last counted as active: statistics write one "active" event per
    /// person and hour, and this is how the next message in the same hour knows not to write another.
    /// </summary>
    public DateTimeOffset? ActiveHour { get; set; }

    /// <summary>When the owner banned them from this bot: it answers them with the "banned" text and nothing else.</summary>
    public DateTimeOffset? BannedAt { get; set; }

    public string? BanReason { get; set; }

    public Guid? BannedBy { get; set; }

    public string DisplayName => LastName is null ? FirstName : $"{FirstName} {LastName}";
}

/// <summary>
/// A group or channel the bot has been added to, as Telegram reported it (my_chat_member). Phase 4 builds the
/// channel picker on this, so owners pick channels where the bot is already an admin instead of typing ids.
/// </summary>
public sealed class BotChat
{
    public Guid BotId { get; set; }

    public long ChatId { get; set; }

    /// <summary>channel, supergroup or group.</summary>
    public required string Type { get; set; }

    public string? Title { get; set; }

    public string? Username { get; set; }

    /// <summary>The bot's own status there: administrator, member, left, kicked.</summary>
    public required string BotStatus { get; set; }

    public bool CanInviteUsers { get; set; }

    public bool CanPostMessages { get; set; }

    public bool CanDeleteMessages { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }
}
