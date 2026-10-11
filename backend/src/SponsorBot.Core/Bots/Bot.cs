namespace SponsorBot.Core.Bots;

public enum BotMode
{
    /// <summary>Telegram pushes updates to /tg/{id}. Needs the panel's public HTTPS address.</summary>
    Webhook,

    /// <summary>A worker asks Telegram for updates. Works anywhere, including development machines.</summary>
    Polling,
}

public enum BotStatus
{
    Active,

    /// <summary>Paused by the owner: no updates are taken in and nothing is sent.</summary>
    Paused,

    /// <summary>Telegram refused the token (revoked in BotFather). Replacing the token brings the bot back.</summary>
    TokenInvalid,
}

/// <summary>A Telegram bot the panel runs. The token is stored encrypted; only its last 4 characters are ever shown.</summary>
public sealed class Bot
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    /// <summary>The bot's own Telegram user id (the token's prefix). One install can't add the same bot twice.</summary>
    public long TelegramId { get; set; }

    public required string Username { get; set; }

    public required string Name { get; set; }

    public required string TokenProtected { get; set; }

    public required string TokenHint { get; set; }

    /// <summary>The secret Telegram sends with every webhook call, encrypted like the token.</summary>
    public required string WebhookSecretProtected { get; set; }

    public BotMode Mode { get; set; }

    /// <summary>
    /// The language the bot speaks: the defaults of its texts, and the dates, durations and lists it writes into them.
    /// Texts its owner rewrote stay as written.
    /// </summary>
    public Lang Language { get; set; } = Lang.En;

    public BotStatus Status { get; set; } = BotStatus.Active;

    /// <summary>Why the bot is in its status, when that needs explaining (Telegram's last error, for example).</summary>
    public string? StatusDetail { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }

    public static string HintFor(string token) => token.Length <= 4 ? token : token[^4..];
}

/// <summary>The bot's profile photo, fetched from Telegram and served by the panel (the token stays on the server).</summary>
public sealed class BotPhoto
{
    public Guid BotId { get; set; }

    public required byte[] Data { get; set; }

    public required string ContentType { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }
}
