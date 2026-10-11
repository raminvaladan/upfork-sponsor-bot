using System.Globalization;
using SponsorBot.Core.AdShop;

namespace SponsorBot.Host.Features.AdShop;

/// <summary>
/// How the shop writes prices, times and what a card sells in the bot's messages, in the bot's language. Numbers keep
/// Western digits in Persian too, as the panel does; dates are Gregorian with Persian names (<see cref="PersianDates"/>).
/// </summary>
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

    /// <summary>
    /// "15 minutes", "2 hours", "1 day 6 hours" ("15 دقیقه", "1 روز و 6 ساعت"): how long is left, rounded down, never
    /// below a minute.
    /// </summary>
    public static string Left(TimeSpan span, Lang lang = Lang.En)
    {
        var fa = lang == Lang.Fa;
        string Part(int n, string unit, string persian) => fa ? $"{n} {persian}" : Plural(n, unit);
        var and = fa ? " و " : " ";
        if (span < TimeSpan.FromMinutes(1)) return Part(1, "minute", "دقیقه");
        if (span < TimeSpan.FromHours(1)) return Part((int)span.TotalMinutes, "minute", "دقیقه");
        if (span < TimeSpan.FromDays(1))
        {
            var minutes = span.Minutes;
            return Part((int)span.TotalHours, "hour", "ساعت") +
                   (span < TimeSpan.FromHours(3) && minutes > 0 ? and + Part(minutes, "minute", "دقیقه") : "");
        }
        return Part(span.Days, "day", "روز") + (span.Hours > 0 ? and + Part(span.Hours, "hour", "ساعت") : "");
    }

    private static string Plural(int n, string word) => n == 1 ? $"1 {word}" : $"{n} {word}s";

    /// <summary>
    /// How the bot names the network to pay on: "TRON (TRC-20)" for USDT alone, plain "TRON" when TRX (the network's own
    /// coin, no token) is taken too.
    /// </summary>
    public static string Network(string network, Lang lang = Lang.En, bool trx = false) => network == PaymentSettings.Nile
        ? trx ? Words.In(lang, "the TRON Nile testnet", "شبکهٔ آزمایشی Nile ترون")
            : Words.In(lang, "the TRON Nile testnet (TRC-20)", "شبکهٔ آزمایشی Nile ترون (TRC-20)")
        : trx ? Words.In(lang, "TRON", "شبکهٔ ترون") : Words.In(lang, "TRON (TRC-20)", "ترون (TRC-20)");

    /// <summary>
    /// What's still to pay in the other coin, after the amount in the order's own ("45 USDT or 150.51 TRX",
    /// "30 TRX or 9.91 USDT"): " or 150.51 TRX", or nothing when the order takes just its own coin.
    /// </summary>
    public static string OrOther(AdOrder order, Lang lang = Lang.En) =>
        order.DueOther is { } amount and > 0
            ? Words.In(lang, $" or {Exact(amount)} {PaymentRules.Name(order.OtherCoin)}", $" یا {Exact(amount)} {PaymentRules.Name(order.OtherCoin)}")
            : "";

    /// <summary>What a card's price is for: "a slot", or "per 1,000 joins" for one sold by the block.</summary>
    public static string Unit(RateCard card, Lang lang = Lang.En) => card.ByBlock
        ? Words.In(lang, $"per {Count(card.Joins!.Value)} joins", $"هر {Count(card.Joins!.Value)} عضو")
        : Words.In(lang, "a slot", "هر جایگاه");

    /// <summary>The order's card as the advertiser reads it: its name, and the joins it bought when sold by the block.</summary>
    public static string CardLabel(AdOrder order, Lang lang = Lang.En) =>
        order.Blocks > 1 && order.Joins is { } joins
            ? Words.In(lang, $"{order.CardName} · {Count(joins)} joins", $"{order.CardName} · {Count(joins)} عضو")
            : order.CardName;

    /// <summary>The block choices a card sold by the block offers: 1, 2, 3, 5, 10… blocks, up to its most.</summary>
    public static IReadOnlyList<int> BlockChoices(int max) =>
        new[] { 1, 2, 3, 5, 10, 20, 50, 100 }.Where(n => n < max).Append(max).Distinct().Take(8).ToList();

    /// <summary>The coins an order takes, as a phrase: "USDT or TRX", or "USDT".</summary>
    public static string Coins(bool trx, Lang lang = Lang.En) => trx ? Words.In(lang, "USDT or TRX", "USDT یا TRX") : "USDT";

    /// <summary>"Wed, Oct 14 · 10:00" ("چهارشنبه 14 اکتبر · 10:00") in the workspace's zone.</summary>
    public static string When(DateTimeOffset at, TimeZoneInfo zone, Lang lang = Lang.En)
    {
        var local = TimeZoneInfo.ConvertTime(at, zone);
        return lang == Lang.Fa
            ? $"{PersianDates.Day(local.DateTime)} · {local.ToString("HH:mm", En)}"
            : local.ToString("ddd, MMM d · HH:mm", En);
    }

    /// <summary>One line per time, sorted: "• Wed, Oct 14 · 10:00".</summary>
    public static string Lines(IEnumerable<DateTimeOffset> times, TimeZoneInfo zone, Lang lang = Lang.En) =>
        string.Join("\n", times.Order().Select(t => "• " + When(t, zone, lang)));

    /// <summary>A calendar day's button: "Wed 14 Oct" ("چهارشنبه 14 اکتبر").</summary>
    public static string DayButton(DateOnly day, Lang lang = Lang.En) =>
        lang == Lang.Fa ? PersianDates.Day(day.ToDateTime(TimeOnly.MinValue)) : day.ToString("ddd d MMM", En);

    /// <summary>Day buttons in a row: three in English, two of the longer Persian ones.</summary>
    public static int DaysPerRow(Lang lang) => lang == Lang.Fa ? 2 : 3;

    public static string Clock(DateTimeOffset at, TimeZoneInfo zone) => TimeZoneInfo.ConvertTime(at, zone).ToString("HH:mm", En);

    public static string Hours(int h, Lang lang = Lang.En) => h >= 48 && h % 24 == 0
        ? Words.In(lang, $"{h / 24} days", $"{h / 24} روز")
        : Words.In(lang, $"{h} h", $"{h} ساعت");

    /// <summary>"photo or video", "photo" or "video": what the card takes.</summary>
    public static string MediaWord(RateCard card, Lang lang = Lang.En) =>
        card.AllowPhoto && card.AllowVideo ? Words.In(lang, "photo or video", "عکس یا ویدیو")
        : card.AllowVideo ? Words.In(lang, "video", "ویدیو")
        : Words.In(lang, "photo", "عکس");

    /// <summary>What a card sells, a line each, as the bot shows it (the panel's preview says the same).</summary>
    public static string Terms(RateCard card, Lang lang = Lang.En)
    {
        string T(string en, string fa) => Words.In(lang, en, fa);
        IEnumerable<string> lines = card.Kind switch
        {
            AdKind.ChannelPost =>
            [
                card.ChatUsername is { } u ? T($"Posted in @{u}", $"پست در @{u}")
                    : card.ChatTitle is { } t ? T($"Posted in {t}", $"پست در {t}")
                    : T("Posted in our channel", "پست در کانال ما"),
                card.StaysHours is { } stays
                    ? T($"Up for {Hours(stays)}, then deleted", $"{Hours(stays, lang)} می‌ماند، بعد پاک می‌شود")
                    : T("Stays up for good", "برای همیشه می‌ماند"),
                card.PinHours is { } pin ? T($"Pinned for {Hours(pin)}", $"{Hours(pin, lang)} سنجاق می‌شود") : T("Not pinned", "سنجاق نمی‌شود"),
            ],
            AdKind.GateSponsorship =>
            [
                T("Your channel in our gate", "کانال شما در قفل عضویت ما"),
                card.Days is { } days ? (days == 1 ? T("For a day", "به مدت یک روز") : T($"For {days} days", $"به مدت {days} روز"))
                    : card.ByBlock ? T($"Priced per {Count(card.Joins!.Value)} joins, up to {Count(card.Joins.Value * card.MaxBlocks!.Value)}: until they’ve all joined",
                        $"به ازای هر {Count(card.Joins!.Value)} عضو، تا {Count(card.Joins.Value * card.MaxBlocks!.Value)} عضو: تا همه عضو شوند")
                    : card.Joins is { } joins ? T($"Until {Count(joins)} people join", $"تا وقتی {Count(joins)} نفر عضو شوند")
                    : T("For a set time", "برای مدتی مشخص"),
                T("Every join counted, with a report page", "همهٔ عضویت‌ها شمرده می‌شود، با صفحهٔ گزارش"),
            ],
            _ =>
            [
                T("Sent to everyone who started the bot", "ارسال برای همهٔ کسانی که ربات را استارت کرده‌اند"),
                T("At the time you book", "در زمانی که رزرو می‌کنید"),
            ],
        };
        return string.Join("\n", lines.Select(l => "• " + l));
    }
}
