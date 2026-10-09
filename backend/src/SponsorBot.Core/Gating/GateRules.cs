using System.Text.RegularExpressions;

namespace SponsorBot.Core.Gating;

/// <summary>Which channels a visitor gets when there are more than "channels per visit".</summary>
public enum GateOrder
{
    /// <summary>The first ones in the list, always.</summary>
    InOrder,

    /// <summary>Each visitor gets their own steady share, spread evenly: every channel is shown to as many people.</summary>
    Spread,

    /// <summary>A fresh random pick on every visit.</summary>
    Random,
}

/// <summary>What happens when someone who took content leaves a gate channel soon after.</summary>
public enum RegateMode
{
    Off,

    /// <summary>The bot asks them to join again.</summary>
    Remind,

    /// <summary>The bot also deletes the files it sent them (possible for 48 hours after sending).</summary>
    Remove,
}

/// <summary>A bot's gate settings and its texts. One row per bot, created the first time something is changed.</summary>
public sealed class BotSettings
{
    public Guid BotId { get; set; }

    public bool GateOn { get; set; } = true;

    /// <summary>How many of the unpinned channels a visitor must join. Null: all of them.</summary>
    public int? PerVisit { get; set; }

    public GateOrder Order { get; set; } = GateOrder.InOrder;

    public RegateMode Regate { get; set; } = RegateMode.Off;

    /// <summary>Leaving within this many hours of taking content counts.</summary>
    public int RegateHours { get; set; } = 24;

    /// <summary>The texts the owner changed, as a JSON object of key → template. Missing keys use the defaults.</summary>
    public string Texts { get; set; } = "{}";

    public DateTimeOffset UpdatedAt { get; set; }
}

public static class GateRules
{
    public const int MaxPerVisit = 10;

    public const int MaxRegateHours = 47;

    public const int MaxChannelsPerBot = 50;

    public const int MaxButtonText = 64;

    /// <summary>
    /// The channels one visitor must be in: every pinned one, then up to <paramref name="perVisit"/> of the rest, in the
    /// order the owner chose. <paramref name="channels"/> come in gate order; so does the result.
    /// </summary>
    public static List<Channel> Pick(IReadOnlyList<Channel> channels, int? perVisit, GateOrder order, long userId,
        Random random)
    {
        var pinned = channels.Where(c => c.Pinned).ToList();
        var rest = channels.Where(c => !c.Pinned).ToList();
        if (perVisit is not { } n || n >= rest.Count) return [.. pinned, .. rest];
        if (n <= 0) return pinned;

        IEnumerable<Channel> chosen = order switch
        {
            // A window of n channels starting at the visitor's own place in the list: over many visitors each channel
            // sits in exactly n of every rest.Count windows, so they're all shown equally often.
            GateOrder.Spread => Enumerable.Range(0, n).Select(i => rest[(int)((Spot(userId, rest.Count) + i) % rest.Count)]),
            GateOrder.Random => rest.OrderBy(_ => random.Next()).Take(n),
            _ => rest.Take(n),
        };
        return [.. pinned, .. chosen.OrderBy(c => c.Position)];
    }

    /// <summary>A steady, well-mixed place for a visitor in a list (ids that are close together land far apart).</summary>
    public static int Spot(long userId, int count)
    {
        var mixed = (ulong)userId * 0x9E3779B97F4A7C15UL;
        mixed ^= mixed >> 29;
        return (int)(mixed % (ulong)count);
    }

    /// <summary>Telegram counts these as members of a chat.</summary>
    public static bool IsMember(string status, bool? isMember) =>
        status is "creator" or "administrator" or "member" || (status == "restricted" && isMember == true);
}

/// <summary>What the owner typed to name a channel: a public username or a numeric chat id.</summary>
public readonly record struct ChannelRef(string? Username, long? ChatId)
{
    /// <summary>The value for getChat's chat_id.</summary>
    public string ForApi => Username is { } name ? "@" + name : ChatId!.Value.ToString(global::System.Globalization.CultureInfo.InvariantCulture);
}

public static partial class ChannelRefs
{
    [GeneratedRegex(@"^(?:https?://)?(?:www\.)?(?:t\.me|telegram\.me|telegram\.dog)/(?<rest>[^?#]+)", RegexOptions.IgnoreCase)]
    private static partial Regex Link();

    [GeneratedRegex(@"^[A-Za-z][A-Za-z0-9_]{3,31}$")]
    private static partial Regex Username();

    /// <summary>
    /// Reads "@name", "name", "t.me/name", "https://t.me/name/123", a private post link "t.me/c/1234567890/5", or
    /// "-1001234567890". Private invite links (t.me/+…, t.me/joinchat/…) can't be looked up by a bot: they get their
    /// own error.
    /// </summary>
    public static bool TryParse(string? text, out ChannelRef reference, out string? error)
    {
        reference = default;
        error = null;
        var value = text?.Trim() ?? "";
        if (value.Length == 0)
        {
            error = "Type the channel's @username or link.";
            return false;
        }

        if (long.TryParse(value, out var id))
        {
            if (id >= 0)
            {
                error = "Channel ids are negative, like -1001234567890.";
                return false;
            }
            reference = new ChannelRef(null, id);
            return true;
        }

        if (Link().Match(value) is { Success: true } link)
        {
            var rest = link.Groups["rest"].Value.Trim('/');
            if (rest.StartsWith('+') || rest.StartsWith("joinchat", StringComparison.OrdinalIgnoreCase))
            {
                error = "Bots can't open private invite links. Paste a post's link from the channel (Copy post link), or use “Forward a post”.";
                return false;
            }
            // A private channel's post link (t.me/c/1234567890/42) names the channel by its id without the -100.
            if (rest.StartsWith("c/", StringComparison.OrdinalIgnoreCase))
            {
                var digits = rest[2..].Split('/')[0];
                if (digits.Length is > 0 and <= 13 && digits.All(char.IsAsciiDigit) &&
                    long.TryParse("-100" + digits, out var privateId))
                {
                    reference = new ChannelRef(null, privateId);
                    return true;
                }
                error = "That post link is incomplete. Copy it again from the channel.";
                return false;
            }
            if (rest.StartsWith("s/", StringComparison.OrdinalIgnoreCase)) rest = rest[2..];
            value = rest.Split('/')[0];
        }

        value = value.TrimStart('@');
        if (!Username().IsMatch(value))
        {
            error = "That isn't a channel username. It looks like @channel or t.me/channel.";
            return false;
        }
        reference = new ChannelRef(value, null);
        return true;
    }
}
