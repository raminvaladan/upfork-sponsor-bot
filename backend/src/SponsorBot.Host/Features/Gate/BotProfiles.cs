using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Gating;
using SponsorBot.Data;
using SponsorBot.Telegram;

namespace SponsorBot.Host.Features.Gate;

/// <summary>A bot's gate settings and texts, ready to use.</summary>
public sealed class BotProfile(BotSettings settings, string botUsername, IReadOnlyDictionary<string, string> custom)
{
    public BotSettings Settings => settings;

    public string BotUsername => botUsername;

    public IReadOnlyDictionary<string, string> Custom => custom;

    /// <summary>A text with its variables filled in. Every text also knows {bot}.</summary>
    public string Text(string key, params (string Name, object? Value)[] values)
    {
        var all = new Dictionary<string, string?>(StringComparer.Ordinal) { ["bot"] = botUsername };
        foreach (var (name, value) in values) all[name] = value?.ToString();
        return MessageTexts.Render(MessageTexts.Spec(key), MessageTexts.TemplateFor(key, custom), all);
    }

    /// <summary>A text addressed to someone: their names are filled in too.</summary>
    public string For(TgUser user, string key, params (string Name, object? Value)[] values) =>
        Text(key, [("first_name", user.FirstName), ("last_name", user.LastName), ("username", user.Username), .. values]);

    /// <summary>A channel's Join button: its own text, or the bot's.</summary>
    public string JoinButton(Channel channel) => channel.ButtonText is { Length: > 0 } own
        ? MessageTexts.Render(MessageTexts.Spec(MessageTexts.JoinButton), own,
            new Dictionary<string, string?> { ["channel"] = channel.Title })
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
        var username = await db.Bots.Where(b => b.Id == botId).Select(b => b.Username).SingleAsync(ct);
        return _loaded[botId] = new BotProfile(settings, username, ParseTexts(settings.Texts));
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
