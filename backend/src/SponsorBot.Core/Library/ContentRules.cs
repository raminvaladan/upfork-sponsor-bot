using System.Security.Cryptography;
using System.Text;

namespace SponsorBot.Core.Library;

public static class ContentRules
{
    /// <summary>
    /// The longest timed view. Telegram lets a bot delete its messages for 48 hours; this leaves an hour of room for a
    /// busy queue.
    /// </summary>
    public const int MaxViewSeconds = 47 * 3600;

    public const int MinViewSeconds = 60;

    public const int MaxTitleLength = 120;

    public const int MaxCategoryLength = 40;

    /// <summary>The most items one content may hold.</summary>
    public const int MaxItems = 100;

    private const string CodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

    /// <summary>A new content code: 8 letters and digits, without look-alikes (0/O, 1/l/I).</summary>
    public static string NewCode() => RandomNumberGenerator.GetString(CodeAlphabet, 8);

    /// <summary>
    /// Whether a code has the shape this system gives out. Links with other payloads (?start=promo) are the owner's own
    /// tracking tags: they get the welcome, not "this link isn't active".
    /// </summary>
    public static bool LooksGenerated(string code) => code.Length == 8 && code.All(CodeAlphabet.Contains);

    /// <summary>Uploader invites start with this, so they can't be mistaken for a content code.</summary>
    public const string InvitePrefix = "up_";

    public static string NewInviteCode() => RandomNumberGenerator.GetString("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 8);

    /// <summary>
    /// Splits a /start payload into the content code and an optional source tag: "Ab3dEf7h" or "Ab3dEf7h-channel2".
    /// Anything else is not a content link.
    /// </summary>
    public static bool TryParseLink(string? payload, out string code, out string? source)
    {
        code = "";
        source = null;
        if (string.IsNullOrEmpty(payload) || payload.StartsWith(InvitePrefix, StringComparison.Ordinal)) return false;

        var dash = payload.IndexOf('-');
        var codePart = dash < 0 ? payload : payload[..dash];
        if (codePart.Length is < 6 or > 16 || !codePart.All(char.IsAsciiLetterOrDigit)) return false;

        code = codePart;
        if (dash >= 0)
        {
            var tag = payload[(dash + 1)..];
            if (tag.Length is > 0 and <= 32 && tag.All(c => char.IsAsciiLetterOrDigit(c) || c == '_')) source = tag;
        }
        return true;
    }

    public static string? CheckTitle(string? title) =>
        string.IsNullOrWhiteSpace(title) ? Words.T("Give it a title.", "عنوانی بگذارید.") :
        title.Trim().Length > MaxTitleLength ? Words.T($"Keep it under {MaxTitleLength} characters.",
            $"کمتر از {MaxTitleLength} کاراکتر باشد.") : null;

    public static string? CheckViewSeconds(ViewMode mode, int? seconds) => mode switch
    {
        ViewMode.Stays => null,
        _ when seconds is null => Words.T("Choose how long it stays.", "انتخاب کنید چقدر بماند."),
        _ when seconds < MinViewSeconds => Words.T("At least a minute.", "دست‌کم یک دقیقه."),
        _ when seconds > MaxViewSeconds => Words.T("At most 47 hours: Telegram lets a bot delete messages for 48.",
            "حداکثر 47 ساعت: تلگرام به ربات اجازه می‌دهد پیام‌ها را تا 48 ساعت پاک کند."),
        _ => null,
    };

    /// <summary>A title from the first caption or text line, else the first file name, else the fallback.</summary>
    public static string TitleFor(IReadOnlyList<ContentItem> items, string fallback)
    {
        foreach (var item in items)
        {
            var line = item.Text?.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .FirstOrDefault();
            if (!string.IsNullOrWhiteSpace(line)) return Clip(line, 80);
        }
        var name = items.Select(i => i.FileName).FirstOrDefault(n => !string.IsNullOrWhiteSpace(n));
        return name is not null ? Clip(name, 80) : fallback;
    }

    /// <summary>The content's kind: the items' kind when they're all alike, otherwise "mixed".</summary>
    public static string KindOf(IReadOnlyList<ContentItem> items) =>
        items.Select(i => i.Kind).Distinct().Count() == 1 ? items[0].Kind : "mixed";

    /// <summary>
    /// "45 seconds", "30 minutes", "1 hour 30 minutes", "2 days 3 hours"; in Persian "30 دقیقه", "1 ساعت و 30 دقیقه"
    /// (no plural after a number).
    /// </summary>
    public static string Describe(int seconds, Lang lang = Lang.En)
    {
        var fa = lang == Lang.Fa;
        string Part(int n, string unit, string persian) => fa ? $"{n} {persian}" : Plural(n, unit);
        if (seconds < 60) return Part(seconds, "second", "ثانیه");
        var span = TimeSpan.FromSeconds(seconds);
        var parts = new List<string>();
        if (span.Days > 0) parts.Add(Part(span.Days, "day", "روز"));
        if (span.Hours > 0) parts.Add(Part(span.Hours, "hour", "ساعت"));
        if (span.Minutes > 0 && span.Days == 0) parts.Add(Part(span.Minutes, "minute", "دقیقه"));
        return string.Join(fa ? " و " : " ", parts.Take(2));
    }

    private static string Plural(int n, string unit) => n == 1 ? $"1 {unit}" : $"{n} {unit}s";

    private static string Clip(string value, int max)
    {
        var flat = new StringBuilder(value.Length);
        foreach (var c in value) flat.Append(char.IsControl(c) ? ' ' : c);
        var text = flat.ToString().Trim();
        return text.Length <= max ? text : text[..(max - 1)].TrimEnd() + "…";
    }
}
