namespace SponsorBot.Core;

/// <summary>The two languages Sponsor Bot speaks: English, and Persian (right to left).</summary>
public enum Lang
{
    En,
    Fa,
}

public static class Langs
{
    /// <summary>"en" or "fa", as the panel's cookie and the API write it.</summary>
    public static string Code(this Lang lang) => lang == Lang.Fa ? "fa" : "en";

    /// <summary>A language from its code, or null when it isn't one.</summary>
    public static Lang? Parse(string? code) => code switch
    {
        "fa" => Lang.Fa,
        "en" => Lang.En,
        _ => null,
    };
}

/// <summary>
/// The language the server's own words go out in: what the panel shows of them (errors, field messages, notes) is in
/// the panel's language, set once per request from its cookie (<c>UseLanguage</c> in the Host), English otherwise.
/// What a bot says goes by that bot's own language instead (<c>BotProfile.Lang</c>), passed along explicitly, never
/// through this: a panel request in Persian can make an English bot speak.
/// </summary>
public static class Words
{
    private static readonly AsyncLocal<Lang> Ambient = new();

    public static Lang Current
    {
        get => Ambient.Value;
        set => Ambient.Value = value;
    }

    /// <summary>The words in the current language: <c>Words.T("Saved.", "ذخیره شد.")</c>.</summary>
    public static string T(string en, string fa) => Ambient.Value == Lang.Fa ? fa : en;

    /// <summary>The words in a given language, for what a bot says.</summary>
    public static string In(Lang lang, string en, string fa) => lang == Lang.Fa ? fa : en;

    /// <summary>A list in running text: "a, b, c" in English, "a، b، c" in Persian.</summary>
    public static string List(Lang lang, IEnumerable<string> items) => string.Join(lang == Lang.Fa ? "، " : ", ", items);
}

/// <summary>
/// How a Persian bot writes dates: Gregorian like the panel, with Persian weekday and month names and Western digits
/// ("چهارشنبه 14 اکتبر"). Spelled out here rather than taken from the system's culture data, so a server in any
/// language writes them the same.
/// </summary>
public static class PersianDates
{
    /// <summary>The Gregorian months, January first.</summary>
    public static readonly IReadOnlyList<string> Months =
        ["ژانویه", "فوریه", "مارس", "آوریل", "مه", "ژوئن", "ژوئیه", "اوت", "سپتامبر", "اکتبر", "نوامبر", "دسامبر"];

    /// <summary>The weekdays, by <see cref="DayOfWeek"/> (Sunday first).</summary>
    public static readonly IReadOnlyList<string> Weekdays =
        ["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه"];

    /// <summary>"چهارشنبه 14 اکتبر".</summary>
    public static string Day(DateTime date) => $"{Weekdays[(int)date.DayOfWeek]} {date.Day} {Months[date.Month - 1]}";
}
