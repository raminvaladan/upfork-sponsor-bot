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
        string.IsNullOrWhiteSpace(name) ? Words.T("Give it a name; only you see it.",
            "نامی بگذارید؛ فقط خودتان آن را می‌بینید.") :
        name.Trim().Length > MaxNameLength ? Words.T($"Keep it under {MaxNameLength} characters.",
            $"کمتر از {MaxNameLength} کاراکتر باشد.") : null;

    /// <summary>A broadcast needs text, a picture, or both.</summary>
    public static string? CheckText(string? text, bool hasMedia)
    {
        if (string.IsNullOrWhiteSpace(text)) return hasMedia ? null : Words.T("Write the message, or add a picture or video.",
            "پیام را بنویسید، یا عکس یا ویدیویی اضافه کنید.");
        return MessageTexts.Check(TextSpec(hasMedia), text);
    }

    public static string? CheckPostText(string? text, bool hasMedia) =>
        string.IsNullOrWhiteSpace(text) ? Words.T("Write the post.",
            "پست را بنویسید.") : MessageTexts.Check(PostSpec(hasMedia), text);

    public static string? CheckButtons(IReadOnlyList<BroadcastButton>? buttons)
    {
        if (buttons is null) return null;
        if (buttons.Count > MaxButtons) return Words.T($"At most {MaxButtons} buttons.", $"حداکثر {MaxButtons} دکمه.");
        foreach (var button in buttons)
        {
            if (string.IsNullOrWhiteSpace(button.Text)) return Words.T("Every button needs its text.",
                "هر دکمه متن خودش را لازم دارد.");
            if (button.Text.Trim().Length > MaxButtonText) return Words.T($"Button texts fit in {MaxButtonText} characters.",
                $"متن دکمه در {MaxButtonText} کاراکتر جا می‌شود.");
            if (CheckUrl(button.Url) is { } problem) return problem;
        }
        return null;
    }

    public static string? CheckButtonText(string? text) =>
        string.IsNullOrWhiteSpace(text) ? Words.T("The button needs its text.", "دکمه متن لازم دارد.") :
        text.Trim().Length > MaxButtonText ? Words.T($"Button texts fit in {MaxButtonText} characters.",
            $"متن دکمه در {MaxButtonText} کاراکتر جا می‌شود.") : null;

    public static string? CheckUrl(string? url) =>
        string.IsNullOrWhiteSpace(url) ? Words.T("Every button needs a link.", "هر دکمه یک لینک لازم دارد.") :
        url.Length > 512 ? Words.T("That link is too long.", "این لینک خیلی بلند است.") :
        !Uri.TryCreate(url.Trim(), UriKind.Absolute, out var uri) || uri.Scheme is not ("https" or "http" or "tg")
            ? Words.T("Links start with https://, http:// or tg://.", "لینک‌ها با https://، http:// یا tg:// شروع می‌شوند.")
            : null;

    public static string? CheckRate(int rate) =>
        rate is < 1 or > MaxRate ? Words.T($"Between 1 and {MaxRate} messages a second.",
            $"بین 1 تا {MaxRate} پیام در ثانیه.") : null;

    public static string? CheckSegment(Segment segment)
    {
        foreach (var days in new[] { segment.JoinedWithinDays, segment.ActiveWithinDays, segment.InactiveForDays })
            if (days is < 1 or > MaxDays)
                return Words.T($"Days run from 1 to {MaxDays}.", $"روزها از 1 تا {MaxDays} هستند.");
        if (segment.ActiveWithinDays is { } active && segment.InactiveForDays is { } inactive && inactive >= active)
            return Words.T("Nobody can be active in the last days and away for longer at once.",
                "هیچ‌کس نمی‌تواند هم در روزهای اخیر فعال بوده باشد و هم مدت بیشتری غایب.");
        if (segment.Sources is { Length: > MaxSources }) return Words.T($"At most {MaxSources} source tags.",
            $"حداکثر {MaxSources} برچسب منبع.");
        if (segment.Sources?.Any(s => s.Length > 0 && !SourceTag().IsMatch(s)) == true)
            return Words.T("Source tags are letters, digits and _, as in the links.",
                "برچسب منبع از حروف، رقم‌ها و _ است، مثل لینک‌ها.");
        if (segment.Languages?.Any(l => !LanguageCode().IsMatch(l)) == true) return Words.T("Languages are two- or three-letter codes, like en or fa.",
            "زبان‌ها کدهای دو یا سه حرفی‌اند، مثل en یا fa.");
        if (segment.ContentIds is { Length: > MaxContents }) return Words.T($"At most {MaxContents} pieces of content.",
            $"حداکثر {MaxContents} محتوا.");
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
        if (kind is null) return (null, Words.T("Use a JPEG, PNG or WebP picture, an MP4 video or a GIF.",
            "یک تصویر JPEG، PNG یا WebP، ویدیوی MP4 یا GIF به کار ببرید."));
        if (length == 0) return (null, Words.T("That file is empty.", "این فایل خالی است."));
        var max = kind == "photo" ? MaxPhotoBytes : MaxVideoBytes;
        return length > max ? (null, Words.T($"Keep it under {max / 1024 / 1024} MB.",
            $"کمتر از {max / 1024 / 1024} مگابایت باشد.")) : (kind, null);
    }

    /// <summary>Only pictures as channel post covers: the content itself stays behind the gate.</summary>
    public static (string? Kind, string? Problem) CheckCover(string contentType, long length)
    {
        var (kind, problem) = CheckMedia(contentType, length);
        return kind is "photo" or null ? (kind, problem) : (null, Words.T("A cover is a picture: JPEG, PNG or WebP.",
            "کاور یک تصویر است: JPEG، PNG یا WebP."));
    }

    public static string? CheckSource(string? source) =>
        string.IsNullOrEmpty(source) || SourceTag().IsMatch(source) ? null : Words.T("Source tags are up to 32 letters, digits and _.",
            "برچسب منبع حداکثر 32 حرف، رقم و _ است.");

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
