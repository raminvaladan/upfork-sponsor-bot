using System.Text.RegularExpressions;
using SponsorBot.Core.Bots;

namespace SponsorBot.Core.Broadcasts;

/// <summary>What a broadcast or a channel post may hold, in the owner's words when it doesn't fit.</summary>
public static partial class BroadcastRules
{
    public const int MaxNameLength = 80;
    public const int MaxButtons = 6;
    public const int MaxButtonText = 64;
    public const int DefaultRate = 20;
    public const int MaxRate = 25;
    public const int MaxDays = 3650;
    public const int MaxSources = 20;
    public const int MaxContents = 50;

    /// <summary>Telegram takes photos up to 10 MB; videos and GIFs are kept under 20 MB so the panel's upload stays quick.</summary>
    public const int MaxPhotoBytes = 10 * 1024 * 1024;
    public const int MaxVideoBytes = 20 * 1024 * 1024;

    /// <summary>The variable a broadcast's text can use, filled in per person.</summary>
    public const string FirstName = "first_name";

    /// <summary>How a broadcast's text is checked: Telegram HTML, 4,096 characters (1,024 as a caption).</summary>
    public static TextSpec TextSpec(bool caption) =>
        new("broadcast", "Broadcast", "", TextFormat.Html, caption ? 1024 : 4096, "", [FirstName]);

    /// <summary>A channel post's text: the same HTML, but no person to name.</summary>
    public static TextSpec PostSpec(bool caption) =>
        new("channel_post", "Channel post", "", TextFormat.Html, caption ? 1024 : 4096, "", []);

    public static string? CheckName(string? name) =>
        string.IsNullOrWhiteSpace(name) ? "Give it a name; only you see it." :
        name.Trim().Length > MaxNameLength ? $"Keep it under {MaxNameLength} characters." : null;

    /// <summary>A broadcast needs text, a picture, or both.</summary>
    public static string? CheckText(string? text, bool hasMedia)
    {
        if (string.IsNullOrWhiteSpace(text)) return hasMedia ? null : "Write the message, or add a picture or video.";
        return MessageTexts.Check(TextSpec(hasMedia), text);
    }

    public static string? CheckPostText(string? text, bool hasMedia) =>
        string.IsNullOrWhiteSpace(text) ? "Write the post." : MessageTexts.Check(PostSpec(hasMedia), text);

    public static string? CheckButtons(IReadOnlyList<BroadcastButton>? buttons)
    {
        if (buttons is null) return null;
        if (buttons.Count > MaxButtons) return $"At most {MaxButtons} buttons.";
        foreach (var button in buttons)
        {
            if (string.IsNullOrWhiteSpace(button.Text)) return "Every button needs its text.";
            if (button.Text.Trim().Length > MaxButtonText) return $"Button texts fit in {MaxButtonText} characters.";
            if (CheckUrl(button.Url) is { } problem) return problem;
        }
        return null;
    }

    public static string? CheckButtonText(string? text) =>
        string.IsNullOrWhiteSpace(text) ? "The button needs its text." :
        text.Trim().Length > MaxButtonText ? $"Button texts fit in {MaxButtonText} characters." : null;

    public static string? CheckUrl(string? url) =>
        string.IsNullOrWhiteSpace(url) ? "Every button needs a link." :
        url.Length > 512 ? "That link is too long." :
        !Uri.TryCreate(url.Trim(), UriKind.Absolute, out var uri) || uri.Scheme is not ("https" or "http" or "tg")
            ? "Links start with https://, http:// or tg://."
            : null;

    public static string? CheckRate(int rate) =>
        rate is < 1 or > MaxRate ? $"Between 1 and {MaxRate} messages a second." : null;

    public static string? CheckSegment(Segment segment)
    {
        foreach (var days in new[] { segment.JoinedWithinDays, segment.ActiveWithinDays, segment.InactiveForDays })
            if (days is < 1 or > MaxDays)
                return $"Days run from 1 to {MaxDays}.";
        if (segment.ActiveWithinDays is { } active && segment.InactiveForDays is { } inactive && inactive >= active)
            return "Nobody can be active in the last days and away for longer at once.";
        if (segment.Sources is { Length: > MaxSources }) return $"At most {MaxSources} source tags.";
        if (segment.Sources?.Any(s => s.Length > 0 && !SourceTag().IsMatch(s)) == true)
            return "Source tags are letters, digits and _, as in the links.";
        if (segment.Languages?.Any(l => !LanguageCode().IsMatch(l)) == true) return "Languages are two- or three-letter codes, like en or fa.";
        if (segment.ContentIds is { Length: > MaxContents }) return $"At most {MaxContents} pieces of content.";
        return null;
    }

    /// <summary>The kind of file an upload is, or the reason it can't be one.</summary>
    public static (string? Kind, string? Problem) CheckMedia(string contentType, long length)
    {
        var kind = contentType switch
        {
            "image/jpeg" or "image/png" or "image/webp" => "photo",
            "video/mp4" => "video",
            "image/gif" => "animation",
            _ => null,
        };
        if (kind is null) return (null, "Use a JPEG, PNG or WebP picture, an MP4 video or a GIF.");
        if (length == 0) return (null, "That file is empty.");
        var max = kind == "photo" ? MaxPhotoBytes : MaxVideoBytes;
        return length > max ? (null, $"Keep it under {max / 1024 / 1024} MB.") : (kind, null);
    }

    /// <summary>Only pictures as channel post covers: the content itself stays behind the gate.</summary>
    public static (string? Kind, string? Problem) CheckCover(string contentType, long length)
    {
        var (kind, problem) = CheckMedia(contentType, length);
        return kind is "photo" or null ? (kind, problem) : (null, "A cover is a picture: JPEG, PNG or WebP.");
    }

    public static string? CheckSource(string? source) =>
        string.IsNullOrEmpty(source) || SourceTag().IsMatch(source) ? null : "Source tags are up to 32 letters, digits and _.";

    /// <summary>A source tag from a channel's username or title: "cinema_club" → "cinema_club", "Film Facts!" → "Film_Facts".</summary>
    public static string TagFor(string? username, string title)
    {
        var raw = Regex.Replace(username ?? title, "[^A-Za-z0-9_]+", "_").Trim('_');
        return raw.Length == 0 ? "post" : raw.Length > 32 ? raw[..32] : raw;
    }

    [GeneratedRegex("^[A-Za-z0-9_]{1,32}$")]
    private static partial Regex SourceTag();

    [GeneratedRegex("^[a-z]{2,3}$")]
    private static partial Regex LanguageCode();
}
