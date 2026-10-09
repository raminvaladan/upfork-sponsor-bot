using System.Text.Json;

namespace SponsorBot.Core.Queue;

/// <summary>The bits of a raw update needed to queue it, read without deserialising the whole thing.</summary>
public readonly record struct UpdateEnvelope(long UpdateId, string Kind, long ChatKey)
{
    private static readonly string[] Kinds =
        ["message", "callback_query", "my_chat_member", "chat_member", "chat_join_request", "channel_post", "edited_message"];

    /// <summary>Returns false for anything that isn't a Telegram update.</summary>
    public static bool TryRead(JsonElement update, out UpdateEnvelope envelope)
    {
        envelope = default;
        if (update.ValueKind != JsonValueKind.Object ||
            !update.TryGetProperty("update_id", out var idElement) ||
            !idElement.TryGetInt64(out var updateId))
            return false;

        foreach (var kind in Kinds)
        {
            if (!update.TryGetProperty(kind, out var body) || body.ValueKind != JsonValueKind.Object) continue;
            envelope = new UpdateEnvelope(updateId, kind, KeyOf(kind, body));
            return true;
        }

        envelope = new UpdateEnvelope(updateId, "other", 0);
        return true;
    }

    // The person the update is about, so one person's updates are handled in order. In channels and groups that is
    // the member, not the chat: thousands of people joining one sponsor channel must not queue behind each other.
    private static long KeyOf(string kind, JsonElement body)
    {
        if (kind is "chat_member" && body.TryGetProperty("new_chat_member", out var member) &&
            member.TryGetProperty("user", out var memberUser) && memberUser.TryGetProperty("id", out var memberId))
            return memberId.GetInt64();
        if (body.TryGetProperty("from", out var from) && from.TryGetProperty("id", out var fromId))
            return fromId.GetInt64();
        if (body.TryGetProperty("chat", out var chat) && chat.TryGetProperty("id", out var chatId))
            return chatId.GetInt64();
        return 0;
    }
}

public static class StartCommand
{
    /// <summary>
    /// Reads "/start", "/start payload" and "/start@BotName payload". The payload is what follows ?start= in a deep
    /// link: at most 64 characters of A-Z a-z 0-9 _ -.
    /// </summary>
    public static bool TryParse(string? text, out string? payload)
    {
        payload = null;
        if (string.IsNullOrWhiteSpace(text)) return false;
        var trimmed = text.Trim();
        if (!trimmed.StartsWith("/start", StringComparison.Ordinal)) return false;

        var rest = trimmed[6..];
        if (rest.StartsWith('@'))
        {
            var space = rest.IndexOf(' ');
            rest = space < 0 ? "" : rest[space..];
        }
        else if (rest.Length > 0 && !char.IsWhiteSpace(rest[0]))
        {
            return false; // "/starter" is not /start
        }

        rest = rest.Trim();
        if (rest.Length == 0) return true;
        if (rest.Length > 64 || !rest.All(c => char.IsAsciiLetterOrDigit(c) || c is '_' or '-')) return true;
        payload = rest;
        return true;
    }
}

public static class Backoff
{
    private static readonly TimeSpan[] Steps =
    [
        TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(30), TimeSpan.FromMinutes(2), TimeSpan.FromMinutes(10),
        TimeSpan.FromHours(1),
    ];

    /// <summary>After this many failed attempts an update is set aside as dead.</summary>
    public static int MaxAttempts => Steps.Length + 1;

    /// <summary>How long to wait before attempt number <paramref name="attempts"/> + 1.</summary>
    public static TimeSpan After(int attempts) => Steps[Math.Clamp(attempts - 1, 0, Steps.Length - 1)];
}
