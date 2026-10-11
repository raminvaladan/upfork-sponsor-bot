namespace SponsorBot.Host.Features.Bots;

/// <summary>
/// What a bot says to its uploaders, who are the owner's own team, in the bot's language (the update being handled
/// sets it). What it says to visitors is editable per bot and lives in <see cref="SponsorBot.Core.Bots.MessageTexts"/>.
/// Texts sent as HTML escape whatever came from people with <see cref="H"/>.
/// </summary>
public static class BotTexts
{
    /// <summary>Escapes text for Telegram's HTML parse mode.</summary>
    public static string H(string? text) => SponsorBot.Core.Bots.MessageTexts.Escape(text);

    /// <summary>The words in the bot's language; Persian gets the marks that keep /commands and @usernames whole.</summary>
    public static string Say(string en, string fa) =>
        Words.Current == Lang.Fa ? SponsorBot.Core.Bots.MessageTexts.SettleText(fa) : en;

    public static string UploaderHelp(string botUsername) => Say($"""
        <b>You can upload to @{H(botUsername)}.</b>

        Send a file, a video, a photo or an album here and it gets its own link, ready for a channel post.

        /pack — bundle several files (or text) under one link, then /done
        /list — your latest links
        /cancel — drop a pack in progress

        Titles, timed views and protection are set in the panel.
        """, $"""
        <b>شما می‌توانید در @{H(botUsername)} آپلود کنید.</b>

        یک فایل، ویدیو، عکس یا آلبوم اینجا بفرستید تا لینک خودش را بگیرد، آمادهٔ پست در کانال.

        • چند فایل یا متن زیر یک لینک: /pack و در آخر /done
        • آخرین لینک‌های شما: /list
        • رها کردن بستهٔ نیمه‌کاره: /cancel

        عنوان، مشاهدهٔ زمان‌دار و محافظت در پنل تنظیم می‌شوند.
        """);

    public static string InviteAccepted(string botUsername) =>
        Say($"✅ Done: you're an uploader of @{H(botUsername)} now.",
            $"✅ انجام شد: شما حالا آپلودکنندهٔ @{H(botUsername)} هستید.") +
        "\n\n" + UploaderHelp(botUsername);

    public static string InviteInvalid => Say(
        "This invite has expired or was already used. Ask for a new one in the panel.",
        "این دعوت منقضی شده یا قبلاً استفاده شده است. یک دعوت تازه در پنل بخواهید.");

    public static string TextNeedsPack => Say(
        "To save text as content, send /pack first, then the text, then /done. Files and albums are saved straight away.",
        "برای ذخیرهٔ متن به عنوان محتوا، اول /pack را بفرستید، بعد متن را، بعد /done. فایل‌ها و آلبوم‌ها همان لحظه ذخیره می‌شوند.");

    public static string NotContent => Say(
        "That can't be content. Send a file, a photo, a video, an album or (inside /pack) text.",
        "این نمی‌تواند محتوا باشد. یک فایل، عکس، ویدیو، آلبوم یا (داخل /pack) متن بفرستید.");
}
