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
    /// order the owner chose. <paramref name="channels"/> come in gate order; so does the result. A channel's
    /// <paramref name="weight"/> (its campaign's priority) makes it come first in order, and shows it more often when
    /// spread or random.
    /// </summary>
    public static List<Channel> Pick(IReadOnlyList<Channel> channels, int? perVisit, GateOrder order, long userId,
        Random random, Func<Channel, int>? weight = null)
    {
        var pinned = channels.Where(c => c.Pinned).ToList();
        var rest = channels.Where(c => !c.Pinned).ToList();
        if (perVisit is not { } n || n >= rest.Count) return [.. pinned, .. rest];
        if (n <= 0) return pinned;
        var w = weight ?? (_ => 1);

        IEnumerable<Channel> chosen;
        switch (order)
        {
            case GateOrder.Spread:
                // Windows of n over a ring where each channel appears as often as its weight: with equal weights every
                // channel sits in exactly n of every rest.Count windows, so they're all shown equally often.
                var ring = Ring(rest, w);
                var start = Spot(userId, ring.Count);
                var window = new List<Channel>(n);
                for (var i = 0; i < ring.Count && window.Count < n; i++)
                {
                    var next = ring[(start + i) % ring.Count];
                    if (!window.Contains(next)) window.Add(next);
                }
                chosen = window;
                break;
            case GateOrder.Random:
                // Weighted sampling without replacement (Efraimidis–Spirakis).
                chosen = rest.OrderByDescending(c => Math.Pow(random.NextDouble(), 1.0 / Math.Max(1, w(c)))).Take(n);
                break;
            default:
                chosen = rest.OrderByDescending(w).Take(n); // stable: equal weights keep the gate order
                break;
        }
        return [.. pinned, .. chosen.OrderBy(c => c.Position)];
    }

    /// <summary>Each channel as many times as its weight, spread out evenly (smooth weighted round robin).</summary>
    private static List<Channel> Ring(List<Channel> channels, Func<Channel, int> weight)
    {
        var weights = channels.Select(c => Math.Max(1, weight(c))).ToArray();
        var total = weights.Sum();
        var current = new int[channels.Count];
        var ring = new List<Channel>(total);
        for (var step = 0; step < total; step++)
        {
            var best = 0;
            for (var i = 0; i < channels.Count; i++)
            {
                current[i] += weights[i];
                if (current[i] > current[best]) best = i;
            }
            current[best] -= total;
            ring.Add(channels[best]);
        }
        return ring;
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
            error = Words.T("Type the channel's @username or link.", "آیدی (@username) یا لینک کانال را بنویسید.");
            return false;
        }

        if (long.TryParse(value, out var id))
        {
            if (id >= 0)
            {
                error = Words.T("Channel ids are negative, like -1001234567890.",
                    "شناسهٔ کانال منفی است، مثل \u200E-1001234567890.");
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
                error = Words.T("Bots can't open private invite links. Paste a post's link from the channel (Copy post link), or use “Forward a post”.",
                    "ربات‌ها نمی‌توانند لینک‌های دعوت خصوصی را باز کنند. لینک یک پست از کانال را بچسبانید (Copy post link)، یا از «فوروارد یک پست» استفاده کنید.");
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
                error = Words.T("That post link is incomplete. Copy it again from the channel.",
                    "این لینک پست ناقص است. دوباره آن را از کانال کپی کنید.");
                return false;
            }
            if (rest.StartsWith("s/", StringComparison.OrdinalIgnoreCase)) rest = rest[2..];
            value = rest.Split('/')[0];
        }

        value = value.TrimStart('@');
        if (!Username().IsMatch(value))
        {
            error = Words.T("That isn't a channel username. It looks like @channel or t.me/channel.",
                "این آیدی کانال نیست. شکلش مثل \u200E@channel یا t.me/channel است.");
            return false;
        }
        reference = new ChannelRef(value, null);
        return true;
    }
}
