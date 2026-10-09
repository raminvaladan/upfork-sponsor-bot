namespace SponsorBot.Host.Features.Bots;

/// <summary>
/// What a bot says by default. Phase 4 makes every text editable per bot, in any language; these stay as the
/// starting point.
/// </summary>
public static class BotTexts
{
    public const string Welcome =
        "Hi {first_name}!\n\nThis bot hands out the files posted in its channels. Tap a post's Watch button and the file arrives right here.";

    public static string Fill(string template, string firstName) =>
        template.Replace("{first_name}", firstName, StringComparison.Ordinal);
}
