using System.Text;
using System.Text.RegularExpressions;

namespace SponsorBot.Core.Bots;

/// <summary>
/// A bot's texts in Persian: the defaults a Persian bot starts from, the stand-ins its previews use, and the marks that
/// keep left-to-right bits (a @username, a /command, an English title) in their place inside a right-to-left message.
/// Each Persian line starts with a Persian word where it can, since Telegram sets each paragraph's direction by its
/// first letter; a line opening with "45 USDT" would read left to right.
/// </summary>
public static partial class MessageTexts
{
    public static readonly IReadOnlyDictionary<string, string> PersianDefaults = new Dictionary<string, string>
    {
        [Welcome] = "سلام {first_name}!\n\nاین ربات فایل‌هایی را که در کانال‌هایش پست می‌شوند تحویل می‌دهد. روی دکمهٔ «مشاهده» زیر هر پست بزنید تا فایل همین‌جا برایتان بیاید.",
        [Gate] = "🔒 <b>فقط یک قدم مانده</b>\n\nبرای گرفتن <b>{title}</b> در کانال‌های زیر عضو شوید، بعد روی «عضو شدم» بزنید.",
        [JoinButton] = "عضویت در {channel}",
        [JoinedButton] = "✅ عضو شدم",
        [NotJoined] = "اول در {missing} عضو شوید، بعد دوباره «عضو شدم» را بزنید.",
        [NotAvailable] = "این لینک دیگر فعال نیست. پست تازه‌تر را در کانال ببینید.",
        [TimedNote] = "⏳ این تا <b>{duration}</b> دیگر پاک می‌شود. همین حالا ببینیدش.",
        [Regate] = "شما از <b>{channel}</b> بیرون رفتید. برای اینکه باز هم از @{bot} فایل بگیرید، دوباره عضو شوید.",
        [RegateRemoved] = "شما از <b>{channel}</b> بیرون رفتید، برای همین فایل‌هایی که از @{bot} گرفته بودید پاک شد. دوباره عضو شوید، بعد لینک پست را یک بار دیگر باز کنید.",
        [Banned] = "متأسفیم، شما نمی‌توانید از این ربات استفاده کنید.",

        [AdsIntro] = "📣 <b>تبلیغ در @{bot}</b>\n\nاین‌ها را می‌توانید رزرو کنید: زیر هر کدام که می‌خواهید «رزرو» را بزنید.",
        [AdsEmpty] = "فعلاً چیزی برای رزرو نیست. کمی بعد دوباره سر بزنید.",
        [AdsCard] = "<b>{card}</b>\nقیمت {unit}: <b>{price} {coin}</b>\n\n{terms}\n\n{description}",
        [AdsAskBlocks] = "<b>چند عضو؟</b>\n\nهر {block} عضو <b>{price} {coin}</b>:\n\n{choices}\n\nتعداد را از دکمه‌های زیر انتخاب کنید.",
        [AdsAskChannel] = "<b>کانال شما</b>\n\n{bots} را با دسترسی «دعوت کاربران با لینک» ادمین کانالتان کنید، بعد آیدی یا لینک کانال را همین‌جا بفرستید.",
        [AdsAskText] = "<b>متن تبلیغ</b>\n\nمتن را همان‌طور که باید منتشر شود بفرستید، تا {limit} کاراکتر. پررنگ، کج و لینک‌ها حفظ می‌شوند.",
        [AdsAskMedia] = "<b>رسانهٔ تبلیغ</b>\n\nیک {media} بفرستید که همراه تبلیغ منتشر شود.",
        [AdsAskLink] = "<b>لینک</b>\n\nآدرسی را بفرستید که مردم با زدن دکمهٔ تبلیغ به آن می‌روند، مثل https://example.com",
        [AdsAskQuestion] = "<b>{question}</b>\n\nدر یک پیام جواب دهید.",
        [AdsAskSlots] = "<b>زمان</b>\n\nیک روز را انتخاب کنید، بعد ساعت‌ها را: در این سفارش تا {max} زمان. ساعت‌ها به وقت {zone} است.\n\n{picked}",
        [AdsNoSlots] = "فعلاً برای این تعرفه زمان خالی نمانده است. کمی بعد دوباره سر بزنید.",
        [AdsPreview] = "<b>سفارش شما</b>\n\n{card} × {count} = <b>{total} {coin}</b>\n{slots}\n\nتبلیغ بالا همان شکلی است که منتشر می‌شود. اگر درست است، آن را برای بررسی بفرستید.",
        [AdsSent] = "✅ <b>سفارش #{order} در حال بررسی است.</b>\n\nزمان‌هایتان {hours} ساعت برایتان نگه داشته می‌شود تا سفارش را بررسی کنیم. جواب را همین‌جا می‌گیرید.",
        [AdsCancelled] = "لغو شد. چیزی رزرو نشد.",
        [AdsTooLong] = "این {length} کاراکتر است و اینجا تا {limit} کاراکتر جا دارد. کوتاه‌ترش کنید و دوباره بفرستید.",
        [AdsNeedText] = "متن را به صورت یک پیام بفرستید.",
        [AdsNeedMedia] = "یک {media} همین‌جا بفرستید.",
        [AdsBadLink] = "این لینک به نظر نمی‌رسد. لینکی بفرستید که با https شروع شود.",
        [AdsBadChannel] = "این کانال هنوز نمی‌تواند شرکت کند. {problem}",
        [AdsSlotsTaken] = "کسی همین الان یکی از زمان‌های شما را رزرو کرد. دوباره انتخاب کنید: تقویم زمان‌هایی را که هنوز خالی است نشان می‌دهد.",
        [AdsTooMany] = "هر سفارش حداکثر {max} زمان دارد.",
        [AdsApproved] = "✅ <b>سفارش #{order} تأیید شد.</b>\n\n{card} × {count}\n{slots}\n\nمبلغ کل: <b>{total} {coin}</b>. جزئیات پرداخت همین‌جا می‌آید.",
        [AdsRejected] = "<b>سفارش #{order} تأیید نشد.</b>\n\n{reason}\n\nزمان‌هایی که انتخاب کرده بودید دوباره آزاد شد. برای سفارش دیگری /ads را بفرستید.",
        [AdsExpired] = "سفارش #{order} به‌موقع بررسی نشد، برای همین زمان‌هایش دوباره آزاد شد. برای سفارش دوباره /ads را بفرستید.",
        [AdsOrders] = "<b>سفارش‌های شما</b>\n\n{orders}",
        [AdsNoOrders] = "هنوز سفارشی نداده‌اید. /ads را بفرستید تا ببینید چه چیزهایی را می‌شود رزرو کرد.",
        [AdsWithdrawn] = "سفارش #{order} پس گرفته شد و زمان‌هایش دوباره آزاد است.",

        [AdsPayment] = "💳 <b>پرداخت سفارش #{order}</b>\n\nدقیقاً <b>{amount} {coin}{or_coin}</b> روی {network} به این آدرس بفرستید:\n<code>{address}</code>\n\nتا <b>{deadline}</b> ({left} دیگر) پرداخت کنید، بعد هش تراکنش (TXID) را همین‌جا برایم بفرستید.",
        [AdsPayChecking] = "🔎 پرداخت سفارش #{order} در حال استعلام روی ترون است. تا یک دقیقه طول می‌کشد.",
        [AdsPayPartial] = "برای سفارش #{order}، <b>{paid} {coin}</b> از {total} رسید.\n\nمبلغ باقی‌مانده، <b>{due} {coin}{or_coin}</b>، را تا <b>{deadline}</b> به همان آدرس بفرستید، بعد هش تراکنشش را همین‌جا بفرستید.",
        [AdsPayPaid] = "💚 <b>سفارش #{order} پرداخت شد.</b>\n\nتبلیغ شما برای این زمان‌ها رزرو شد:\n{slots}\n\nوقتی منتشر شود، همین‌جا خبرتان می‌کنم.",
        [AdsPayNotFound] = "این تراکنش را روی ترون پیدا نمی‌کنم. ببینید هش را کامل کپی کرده‌اید و روی شبکهٔ ترون پرداخت کرده‌اید، بعد دوباره بفرستید.",
        [AdsPayFailed] = "این تراکنش روی ترون ناموفق بود و چیزی جابه‌جا نشد. کیف پولتان را بررسی کنید، بعد دوباره پرداخت کنید.",
        [AdsPayNoUsdt] = "این تراکنش {coins} روی ترون نفرستاده است. با توکن‌های دیگر نمی‌شود هزینهٔ سفارش را پرداخت کرد.",
        [AdsPayWrongAddress] = "این پرداخت به <code>{to}</code> رفته، نه به آدرس سفارش #{order}، برای همین برای آن حساب نمی‌شود.",
        [AdsPayTooEarly] = "این پرداخت پیش از تأیید سفارش #{order} انجام شده، برای همین خودبه‌خود حساب نمی‌شود. اگر برای همین سفارش بوده، فروشگاه می‌تواند آن را دستی حساب کند.",
        [AdsPayUsed] = "با این تراکنش قبلاً هزینهٔ یک سفارش پرداخت شده است.",
        [AdsPayWhich] = "این پرداخت برای کدام سفارش است؟",
        [AdsPayHint] = "برای پرداخت سفارش #{order}، <b>{due} {coin}{or_coin}</b> را تا <b>{deadline}</b> به <code>{address}</code> بفرستید، بعد هش تراکنش (TXID) را برایم بفرستید: 64 حرف و رقم.",
        [AdsPayReminder] = "⏰ سفارش #{order}: <b>{due} {coin}{or_coin}</b> هنوز مانده، تا <b>{deadline}</b> ({left} دیگر). آن را به <code>{address}</code> بفرستید، بعد هشش را همین‌جا.",
        [AdsPayExpired] = "سفارش #{order} به‌موقع پرداخت نشد، برای همین زمان‌هایش دوباره آزاد شد. برای سفارش دوباره /ads را بفرستید.",
        [AdsRefundDue] = "مبلغ {amount} {coin} که برای سفارش #{order} پرداخت کرده بودید به شما برگردانده می‌شود.",
        [AdsRefunded] = "↩ مبلغ {amount} {coin} سفارش #{order} به شما برگردانده شد.\n\n{note}",
        [AdsRunPost] = "📣 <b>تبلیغ سفارش #{order} در {channel} منتشر شد:</b>\n{link}",
        [AdsRunSponsor] = "📣 <b>کانال {channel} حالا در قفل عضویت است</b>، برای سفارش #{order}. همهٔ عضویت‌ها شمرده می‌شود.\n\n{report}",
        [AdsRunSponsorDone] = "📊 سفارش #{order}: <b>{joins}</b> نفر از طریق قفل عضویت در {channel} عضو شدند.",
        [AdsRunBroadcastDone] = "📊 سفارش #{order}: تبلیغ شما به <b>{sent}</b> نفر رسید.",
        [AdsRunFailed] = "تبلیغ سفارش #{order} در زمان {time} اجرا نشد. سهم آن، {amount} {coin}، به شما برگردانده می‌شود.",
        [AdsDone] = "✔ <b>سفارش #{order} کامل اجرا شد.</b> ممنونیم! برای رزرو دوباره /ads را بفرستید.",
        [AdsStatusPartial] = "💳 بخشی پرداخت‌شده",
        [AdsStatusDone] = "✔ اجرا شد",
        [AdsPayButton] = "پرداخت #{order}",
        [AdsPayForButton] = "#{order} · {amount} {coin}",
        [AdsStatusReview] = "⏳ در حال بررسی",
        [AdsStatusPayment] = "✅ تأیید شد، در انتظار پرداخت",
        [AdsStatusPaid] = "💚 پرداخت‌شده، رزرو شد",
        [AdsStatusRejected] = "✖ تأیید نشد",
        [AdsStatusCancelled] = "↩ پس گرفته شد",
        [AdsStatusExpired] = "⌛ منقضی شد",
        [AdsBookButton] = "رزرو",
        [AdsSkipButton] = "رد کردن",
        [AdsBackButton] = "‹ بازگشت",
        [AdsCancelButton] = "✖ لغو",
        [AdsDoneButton] = "تمام · {count}",
        [AdsDaysButton] = "‹ روزها",
        [AdsSendButton] = "✅ ارسال برای بررسی",
        [AdsAgainButton] = "✏️ از اول",
        [AdsOrdersButton] = "سفارش‌های من",
        [AdsWithdrawButton] = "پس گرفتن #{order}",
        [AdsLinkButton] = "بیشتر بدانید",
        [AdsCommand] = "سفارش تبلیغ",
    };

    /// <summary>The Persian stand-ins, for a Persian bot's length checks.</summary>
    public static readonly IReadOnlyDictionary<string, string?> PersianSamples = new Dictionary<string, string?>
    {
        ["first_name"] = "سارا",
        ["last_name"] = "احمدی",
        ["username"] = "sara_a",
        ["bot"] = "night_owl_bot",
        ["title"] = "میان‌ستاره‌ای (2014)",
        ["count"] = "2",
        ["channel"] = "باشگاه سینما",
        ["missing"] = "باشگاه سینما، دانستنی‌های فیلم",
        ["duration"] = "30 دقیقه",
        ["card"] = "پست کانال سینما، 24 ساعت",
        ["price"] = "15",
        ["coin"] = "USDT",
        ["unit"] = "هر جایگاه",
        ["block"] = "1,000",
        ["terms"] = "• پست در @cinema_club\n• 24 ساعت می‌ماند، بعد پاک می‌شود\n• 6 ساعت سنجاق می‌شود",
        ["description"] = "تبلیغ شما یک روز کامل جلوی چشم 52,000 علاقه‌مند به فیلم.",
        ["limit"] = "1,024",
        ["media"] = "عکس یا ویدیو",
        ["question"] = "این تبلیغ برای کدام محصول است؟",
        ["number"] = "1",
        ["max"] = "3",
        ["most"] = "10,000",
        ["choices"] = "• 1,000 عضو: 30 TRX\n• 2,000 عضو: 60 TRX\n• 5,000 عضو: 150 TRX",
        ["bots"] = "@night_owl_bot",
        ["zone"] = "Asia/Tehran",
        ["picked"] = "• چهارشنبه 14 اکتبر · 10:00\n• پنجشنبه 15 اکتبر · 21:00",
        ["total"] = "45",
        ["slots"] = "• چهارشنبه 14 اکتبر · 10:00\n• پنجشنبه 15 اکتبر · 21:00\n• جمعه 16 اکتبر · 14:00",
        ["order"] = "1042",
        ["hours"] = "24",
        ["reason"] = "این تاریخ‌ها برای معرفی محصول خودمان گرفته شده است. هر هفته‌ای در نوامبر مشکلی ندارد.",
        ["orders"] = "#1042 · پست کانال سینما، 24 ساعت\n⏳ در حال بررسی",
        ["problem"] = "ربات @night_owl_bot هنوز آنجا ادمین نیست.",
        ["length"] = "1,180",
        ["amount"] = "45",
        ["address"] = "TQ5cJ7Xq3fTmRvB2pW8nLk4sYzH6dGa9eU",
        ["network"] = "شبکهٔ ترون",
        ["or_coin"] = " یا 150.51 TRX",
        ["coins"] = "USDT یا TRX",
        ["deadline"] = "چهارشنبه 14 اکتبر · 10:15",
        ["left"] = "15 دقیقه",
        ["paid"] = "20",
        ["due"] = "25",
        ["txid"] = "7c1f0e9a5b3d2c4e6f8a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e",
        ["to"] = "TGzz8gjYiYRqpfmDwnLxfgPuLVNmpCswVp",
        ["note"] = "در تراکنش 9f2c…41ab برگردانده شد.",
        ["link"] = "https://t.me/cinema_club/1842",
        ["report"] = "https://panel.example.com/r/k3Jd9fQ2",
        ["joins"] = "1,240",
        ["sent"] = "18,412",
        ["time"] = "چهارشنبه 14 اکتبر · 10:00",
    };

    /// <summary>A text's default in a bot's language.</summary>
    public static string DefaultIn(TextSpec spec, Lang lang) =>
        lang == Lang.Fa && PersianDefaults.TryGetValue(spec.Key, out var persian) ? persian : spec.Default;

    /// <summary>The stand-ins in a bot's language.</summary>
    public static IReadOnlyDictionary<string, string?> SamplesIn(Lang lang) => lang == Lang.Fa ? PersianSamples : Samples;

    // ── Right to left ───────────────────────────────────────────────────────────────────────────────────────────

    private const char Lrm = '\u200E';

    /// <summary>
    /// A @username or a /command written after a Persian word would show its @ or / on the wrong side ("bot@"): a
    /// left-to-right mark before it keeps the two together. Not inside a word, an address or a link.
    /// </summary>
    [GeneratedRegex(@"(?<![A-Za-z0-9_/:.@<\u200E])([@/])(?=[A-Za-z0-9_])")]
    private static partial Regex MentionOrCommand();

    [GeneratedRegex(@"\p{L}")]
    private static partial Regex Letter();

    /// <summary>Marks for words in a Persian message (a template's text): mentions and commands keep their sign.</summary>
    public static string SettleText(string text) => MentionOrCommand().Replace(text, $"{Lrm}$1");

    /// <summary>
    /// Marks for a value put into a Persian message. A value that starts in Latin letters ("Interstellar (2014)") reads
    /// left to right as a whole: its leading and trailing signs get a mark so they stay with it instead of drifting to
    /// the far side of the sentence.
    /// </summary>
    public static string SettleValue(string? value)
    {
        if (string.IsNullOrEmpty(value)) return value ?? "";
        var settled = SettleText(value);
        var first = Letter().Match(settled);
        if (!first.Success || !IsLatin(first.Value[0])) return settled;
        var output = new StringBuilder(settled.Length + 2);
        if (!char.IsLetterOrDigit(settled[0]) && settled[0] != Lrm) output.Append(Lrm);
        output.Append(settled);
        if (!char.IsLetterOrDigit(settled[^1])) output.Append(Lrm);
        return output.ToString();
    }

    private static bool IsLatin(char c) => c is >= 'A' and <= 'Z' or >= 'a' and <= 'z' or >= 'À' and <= 'ɏ';
}
