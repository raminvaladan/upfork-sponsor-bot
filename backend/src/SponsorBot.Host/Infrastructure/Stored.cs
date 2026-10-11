using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace SponsorBot.Host.Infrastructure;

/// <summary>
/// A sentence the server keeps and shows later: why an ad's time waits or failed, why a broadcast or a channel post
/// stopped, what a payment check found. It's stored in English (<see cref="Write"/>), whoever's request or job made it,
/// and shown in the reader's language when read (<see cref="Stored.Show"/>). <see cref="Say"/> is the same sentence as
/// an answer given now. Values are numbered: {0}, {1}.
/// </summary>
public sealed class Phrase
{
    private readonly Regex _match;

    public Phrase(string en, string fa)
    {
        En = en;
        Fa = fa;
        _match = Compile(en);
    }

    public string En { get; }

    public string Fa { get; }

    /// <summary>The sentence to store: English, with its values in.</summary>
    public string Write(params object?[] values) => Fill(En, values);

    /// <summary>The sentence in the current language, for an answer given now.</summary>
    public string Say(params object?[] values) => Fill(Words.Current == Lang.Fa ? Fa : En, values);

    /// <summary>The stored English sentence in Persian, or null when it isn't this phrase.</summary>
    internal string? Read(string stored)
    {
        var match = _match.Match(stored);
        if (!match.Success) return null;
        var values = new List<object?>();
        for (var i = 0; match.Groups[$"v{i}"] is { Success: true } group; i++) values.Add(group.Value);
        return Fill(Fa, [.. values]);
    }

    private static string Fill(string template, object?[] values) =>
        string.Format(CultureInfo.InvariantCulture, template, values);

    private static Regex Compile(string template)
    {
        var pattern = new StringBuilder("^");
        var seen = new HashSet<string>();
        var at = 0;
        foreach (Match slot in Regex.Matches(template, @"\{(\d+)\}"))
        {
            pattern.Append(Regex.Escape(template[at..slot.Index]));
            var name = $"v{slot.Groups[1].Value}";
            pattern.Append(seen.Add(name) ? $"(?<{name}>.+?)" : $@"\k<{name}>");
            at = slot.Index + slot.Length;
        }
        pattern.Append(Regex.Escape(template[at..])).Append('$');
        return new Regex(pattern.ToString(), RegexOptions.Singleline | RegexOptions.CultureInvariant);
    }
}

/// <summary>Every sentence the server stores to show later, and showing one in the reader's language.</summary>
public static class Stored
{
    // Ads: why a time waits, or couldn't run.
    public static readonly Phrase OrderNotPaid = new("Its order isn't paid.", "سفارشش پرداخت نشده است.");
    public static readonly Phrase CardGone = new("Its rate card is gone.", "تعرفه‌اش دیگر وجود ندارد.");
    public static readonly Phrase ChannelGoneNamed = new("{0} isn't in the panel any more.", "{0} دیگر در پنل نیست.");
    public static readonly Phrase ChannelGone = new("Its channel isn't in the panel any more.", "کانالش دیگر در پنل نیست.");
    public static readonly Phrase BotNotRunning = new("@{0} isn't running.", "ربات @{0} اجرا نمی‌شود.");
    public static readonly Phrase NoChannel = new("The order has no channel.", "سفارش کانالی ندارد.");
    public static readonly Phrase NoBotRunning = new("None of its bots is running.", "هیچ‌کدام از ربات‌هایش اجرا نمی‌شود.");
    public static readonly Phrase PostRefused = new("Telegram refused the post: {0}", "تلگرام پست را نپذیرفت: {0}");
    public static readonly Phrase PostLost = new("The post was lost on its way.", "پست در راه گم شد.");

    // What stops a bot from running posts in a channel: rate cards show it now, an ad's time stores it.
    public static readonly Phrase BotLeftChannel = new("@{0} isn't in {1} any more.", "ربات @{0} دیگر در {1} نیست.");
    public static readonly Phrase CantPost = new("@{0} can't post in {1}. Make it an admin there with “Post messages”.",
        "ربات @{0} نمی‌تواند در {1} پست بگذارد. آن را با دسترسی «ارسال پیام» آنجا ادمین کنید.");
    public static readonly Phrase CantDelete = new(
        "@{0} can't delete posts in {1}, so timed posts couldn't come down. Give it “Delete messages”, or let posts stay.",
        "ربات @{0} نمی‌تواند پست‌های {1} را پاک کند، پس پست‌های زمان‌دار پایین نمی‌آیند. دسترسی «حذف پیام‌ها» را به آن بدهید، یا بگذارید پست‌ها بمانند.");
    public static readonly Phrase CantPin = new("@{0} can't pin posts in {1}. Give it “Edit messages of others”, or don't pin.",
        "ربات @{0} نمی‌تواند پست‌های {1} را سنجاق کند. دسترسی «ویرایش پیام‌های دیگران» را به آن بدهید، یا سنجاق نکنید.");

    // Broadcasts.
    public static readonly Phrase BroadcastBotNotRunning = new("Its bot isn't running.", "رباتش اجرا نمی‌شود.");
    public static readonly Phrase MediaRefused = new("Telegram didn't take its {0}: {1}", "تلگرام فایل آن ({0}) را نپذیرفت: {1}");

    // Channel posts.
    public static readonly Phrase PostChannelGone = new("The channel isn't in the panel any more.", "کانال دیگر در پنل نیست.");
    public static readonly Phrase ChannelLost = new("@{0} can't find {1} any more.", "ربات @{0} دیگر {1} را پیدا نمی‌کند.");
    public static readonly Phrase CantPostShort = new("@{0} can't post in {1}: make it an admin with “Post messages”.",
        "ربات @{0} نمی‌تواند در {1} پست بگذارد: آن را با دسترسی «ارسال پیام» ادمین کنید.");
    public static readonly Phrase ContentRemoved = new("The content was removed.", "محتوا حذف شده است.");
    public static readonly Phrase ContentOff = new("“{0}” is switched off or has ended.", "«{0}» خاموش است یا تمام شده است.");
    public static readonly Phrase GoesUnpinned = new("@{0} can't pin in {1}, so it goes up unpinned.",
        "ربات @{0} نمی‌تواند در {1} سنجاق کند، پس بدون سنجاق منتشر می‌شود.");

    // Payment checks.
    public static readonly Phrase KeyRefused = new("TronGrid refused the API key. Check it under Payments.",
        "TronGrid کلید API را نپذیرفت. آن را در بخش پرداخت‌ها بررسی کنید.");
    public static readonly Phrase TronUnreachable = new("TRON couldn't be reached; trying again.", "به TRON دسترسی نبود؛ دوباره تلاش می‌شود.");
    public static readonly Phrase Confirming = new("Found on TRON; waiting for it to be confirmed.", "روی TRON پیدا شد؛ در انتظار تأیید.");
    public static readonly Phrase NotOnTron = new("Not on TRON yet.", "هنوز روی TRON نیست.");
    public static readonly Phrase TrxPriceUnknown = new("TRX's price couldn't be fetched; trying again.",
        "قیمت TRX گرفته نشد؛ دوباره تلاش می‌شود.");

    // A channel's health.
    public static readonly Phrase TelegramSilent = new("Telegram didn't say", "تلگرام دلیلی نگفت");

    // Fixed sentences first, so "Its channel isn't in the panel any more." isn't read as a channel called "Its channel".
    private static readonly Phrase[] All = new[]
    {
        OrderNotPaid, CardGone, ChannelGoneNamed, ChannelGone, BotNotRunning, NoChannel, NoBotRunning, PostRefused, PostLost,
        BotLeftChannel, CantPost, CantDelete, CantPin, BroadcastBotNotRunning, MediaRefused, PostChannelGone, ChannelLost,
        CantPostShort, ContentRemoved, ContentOff, GoesUnpinned, KeyRefused, TronUnreachable, Confirming, NotOnTron,
        TrxPriceUnknown, TelegramSilent,
    }.OrderBy(p => p.En.Count(c => c == '{')).ToArray();

    /// <summary>
    /// A stored sentence in the reader's language: its Persian when it's one of the server's own, otherwise as stored
    /// (Telegram's own words, an owner's note).
    /// </summary>
    public static string? Show(string? text)
    {
        if (text is null || Words.Current != Lang.Fa) return text;
        foreach (var phrase in All)
            if (phrase.Read(text) is { } persian) return persian;
        return text;
    }
}
