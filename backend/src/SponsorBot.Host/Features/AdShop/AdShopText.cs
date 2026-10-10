using System.Globalization;
using SponsorBot.Core.AdShop;

namespace SponsorBot.Host.Features.AdShop;

/// <summary>How the shop writes prices, times and what a card sells in the bot's messages.</summary>
public static class AdShopText
{
    private static readonly CultureInfo En = CultureInfo.GetCultureInfo("en-US");

    /// <summary>"15", "12.50", "1,200".</summary>
    public static string Usdt(decimal amount) =>
        amount == decimal.Truncate(amount) ? amount.ToString("#,0", En) : amount.ToString("#,0.00", En);

    public static string Count(int n) => n.ToString("#,0", En);

    /// <summary>
    /// An amount to pay, to the last unit that counts: "45", "12.50", "0.123456". Unlike <see cref="Usdt"/>, never rounded,
    /// since a payment a cent short would be short.
    /// </summary>
    public static string Exact(decimal amount)
    {
        var value = decimal.Round(amount, 6);
        if (value == decimal.Truncate(value)) return value.ToString("#,0", En);
        var text = value.ToString("#,0.######", En);
        return text.Length - text.IndexOf('.') - 1 < 2 ? value.ToString("#,0.00", En) : text;
    }

    /// <summary>"15 minutes", "2 hours", "1 day 6 hours": how long is left, rounded down, never below a minute.</summary>
    public static string Left(TimeSpan span)
    {
        if (span < TimeSpan.FromMinutes(1)) return "1 minute";
        if (span < TimeSpan.FromHours(1)) return Plural((int)span.TotalMinutes, "minute");
        if (span < TimeSpan.FromDays(1))
        {
            var minutes = span.Minutes;
            return Plural((int)span.TotalHours, "hour") + (span < TimeSpan.FromHours(3) && minutes > 0 ? " " + Plural(minutes, "minute") : "");
        }
        return Plural(span.Days, "day") + (span.Hours > 0 ? " " + Plural(span.Hours, "hour") : "");
    }

    private static string Plural(int n, string word) => n == 1 ? $"1 {word}" : $"{n} {word}s";

    /// <summary>How the bot names the network to pay on.</summary>
    public static string Network(string network) => network == PaymentSettings.Nile ? "the TRON Nile testnet (TRC-20)" : "TRON (TRC-20)";

    /// <summary>"Wed, Oct 14 · 10:00" in the workspace's zone.</summary>
    public static string When(DateTimeOffset at, TimeZoneInfo zone)
    {
        var local = TimeZoneInfo.ConvertTime(at, zone);
        return local.ToString("ddd, MMM d · HH:mm", En);
    }

    /// <summary>One line per time, sorted: "• Wed, Oct 14 · 10:00".</summary>
    public static string Lines(IEnumerable<DateTimeOffset> times, TimeZoneInfo zone) =>
        string.Join("\n", times.Order().Select(t => "• " + When(t, zone)));

    /// <summary>A calendar day's button: "Wed 14 Oct".</summary>
    public static string DayButton(DateOnly day) => day.ToString("ddd d MMM", En);

    public static string Clock(DateTimeOffset at, TimeZoneInfo zone) => TimeZoneInfo.ConvertTime(at, zone).ToString("HH:mm", En);

    public static string Hours(int h) => h >= 48 && h % 24 == 0 ? $"{h / 24} days" : $"{h} h";

    /// <summary>"photo or video", "photo" or "video": what the card takes.</summary>
    public static string MediaWord(RateCard card) =>
        card.AllowPhoto && card.AllowVideo ? "photo or video" : card.AllowVideo ? "video" : "photo";

    /// <summary>What a card sells, a line each, as the bot shows it (the panel's preview says the same).</summary>
    public static string Terms(RateCard card)
    {
        IEnumerable<string> lines = card.Kind switch
        {
            AdKind.ChannelPost =>
            [
                card.ChatUsername is { } u ? $"Posted in @{u}" : card.ChatTitle is { } t ? $"Posted in {t}" : "Posted in our channel",
                card.StaysHours is { } stays ? $"Up for {Hours(stays)}, then deleted" : "Stays up for good",
                card.PinHours is { } pin ? $"Pinned for {Hours(pin)}" : "Not pinned",
            ],
            AdKind.GateSponsorship =>
            [
                "Your channel in our gate",
                card.Days is { } days ? (days == 1 ? "For a day" : $"For {days} days")
                    : card.Joins is { } joins ? $"Until {Count(joins)} people join" : "For a set time",
                "Every join counted, with a report page",
            ],
            _ => ["Sent to everyone who started the bot", "At the time you book"],
        };
        return string.Join("\n", lines.Select(l => "• " + l));
    }
}
