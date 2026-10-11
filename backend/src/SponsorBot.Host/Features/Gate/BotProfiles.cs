using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Gating;
using SponsorBot.Data;
using SponsorBot.Telegram;

namespace SponsorBot.Host.Features.Gate;

/// <summary>A bot's gate settings and texts, ready to use, in the bot's own language.</summary>
public sealed class BotProfile(BotSettings settings, string botUsername, IReadOnlyDictionary<string, string> custom,
    Lang lang = Lang.En)
{
    public BotSettings Settings => settings;

    public string BotUsername => botUsername;

    /// <summary>The bot's language: what it writes into its texts (dates, durations, lists) goes by it too.</summary>
    public Lang Lang => lang;

    public IReadOnlyDictionary<string, string> Custom => custom;

    /// <summary>A text with its variables filled in. Every text also knows {bot}.</summary>
    public string Text(string key, params (string Name, object? Value)[] values)
    {
        var all = new Dictionary<string, string?>(StringComparer.Ordinal) { ["bot"] = botUsername };
        foreach (var (name, value) in values) all[name] = value?.ToString();
        return MessageTexts.Render(MessageTexts.Spec(key), MessageTexts.TemplateFor(key, custom, lang), all, lang);
    }

    /// <summary>A text addressed to someone: their names are filled in too.</summary>
    public string For(TgUser user, string key, params (string Name, object? Value)[] values) =>
        Text(key, [("first_name", user.FirstName), ("last_name", user.LastName), ("username", user.Username), .. values]);

    /// <summary>A channel's Join button: its own text, or the bot's.</summary>
    public string JoinButton(Channel channel) => channel.ButtonText is { Length: > 0 } own
        ? MessageTexts.Render(MessageTexts.Spec(MessageTexts.JoinButton), own,
            new Dictionary<string, string?> { ["channel"] = channel.Title }, lang)
        : Text(MessageTexts.JoinButton, ("channel", channel.Title));
}

/// <summary>Loads bot profiles, once per bot per unit of work.</summary>
public sealed class BotProfiles(SponsorBotDbContext db)
{
    private readonly Dictionary<Guid, BotProfile> _loaded = [];

    public async Task<BotProfile> GetAsync(Guid botId, CancellationToken ct)
    {
        if (_loaded.TryGetValue(botId, out var cached)) return cached;
        var settings = await db.BotSettings.AsNoTracking().SingleOrDefaultAsync(s => s.BotId == botId, ct)
            ?? new BotSettings { BotId = botId };
        var bot = await db.Bots.Where(b => b.Id == botId).Select(b => new { b.Username, b.Language }).SingleAsync(ct);
        return _loaded[botId] = new BotProfile(settings, bot.Username, ParseTexts(settings.Texts), bot.Language);
    }

    public static Dictionary<string, string> ParseTexts(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return [];
        try
        {
            return JsonSerializer.Deserialize<Dictionary<string, string>>(json) ?? [];
        }
        catch (JsonException)
        {
            return [];
        }
    }
}
