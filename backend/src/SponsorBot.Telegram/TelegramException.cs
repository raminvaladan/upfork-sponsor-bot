namespace SponsorBot.Telegram;

/// <summary>Telegram answered ok=false, or couldn't be reached at all (ErrorCode 0).</summary>
public sealed class TelegramException(int errorCode, string description, int? retryAfter = null, Exception? inner = null)
    : Exception($"Telegram {errorCode}: {description}", inner)
{
    public int ErrorCode { get; } = errorCode;

    public string Description { get; } = description;

    /// <summary>Seconds to wait, when Telegram says "Too Many Requests".</summary>
    public int? RetryAfter { get; } = retryAfter;

    /// <summary>The token was revoked or never existed.</summary>
    public bool IsUnauthorized => ErrorCode is 401 or 404;

    public bool IsTooManyRequests => ErrorCode == 429;

    /// <summary>The user blocked the bot, or deleted their account: sending to them will never work again.</summary>
    public bool IsBlockedByUser => ErrorCode == 403 &&
        (Description.Contains("blocked", StringComparison.OrdinalIgnoreCase) ||
         Description.Contains("deactivated", StringComparison.OrdinalIgnoreCase));

    /// <summary>Network trouble or a Telegram-side failure: worth trying again.</summary>
    public bool IsTransient => ErrorCode is 0 or >= 500 || IsTooManyRequests;
}
