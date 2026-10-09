using System.Net;

namespace SponsorBot.Host.Features.Bots;

/// <summary>
/// What a bot says to its uploaders, who are the owner's own team. What it says to visitors is editable per bot and
/// lives in <see cref="SponsorBot.Core.Bots.MessageTexts"/>. Texts sent as HTML escape whatever came from people with
/// <see cref="H"/>.
/// </summary>
public static class BotTexts
{
    /// <summary>Escapes text for Telegram's HTML parse mode.</summary>
    public static string H(string? text) => WebUtility.HtmlEncode(text ?? "");

    public static string UploaderHelp(string botUsername) => $"""
        <b>You can upload to @{H(botUsername)}.</b>

        Send a file, a video, a photo or an album here and it gets its own link, ready for a channel post.

        /pack — bundle several files (or text) under one link, then /done
        /list — your latest links
        /cancel — drop a pack in progress

        Titles, timed views and protection are set in the panel.
        """;

    public static string InviteAccepted(string botUsername) =>
        $"✅ Done: you're an uploader of @{H(botUsername)} now.\n\n" + UploaderHelp(botUsername);

    public const string InviteInvalid =
        "This invite has expired or was already used. Ask for a new one in the panel.";

    public const string TextNeedsPack =
        "To save text as content, send /pack first, then the text, then /done. Files and albums are saved straight away.";

    public const string NotContent =
        "That can't be content. Send a file, a photo, a video, an album or (inside /pack) text.";
}
