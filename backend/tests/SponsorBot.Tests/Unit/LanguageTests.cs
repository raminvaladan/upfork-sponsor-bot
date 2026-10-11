using SponsorBot.Core;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Library;
using SponsorBot.Host.Features.AdShop;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Tests.Unit;

/// <summary>Phase 8 of the languages plan: the server's words in Persian, and Persian bots.</summary>
public class LanguageTests
{
    private const char Lrm = (char)0x200E;

    /// <summary>Runs something with the server's words in Persian, then puts them back to English.</summary>
    private static T InPersian<T>(Func<T> run)
    {
        Words.Current = Lang.Fa;
        try
        {
            return run();
        }
        finally
        {
            Words.Current = Lang.En;
        }
    }

    [Fact]
    public void Every_text_has_a_Persian_default_that_passes_its_checks()
    {
        foreach (var spec in MessageTexts.All)
        {
            MessageTexts.PersianDefaults.ShouldContainKey(spec.Key);
            MessageTexts.Check(spec, MessageTexts.DefaultIn(spec, Lang.Fa), Lang.Fa).ShouldBeNull(spec.Key);
        }
        MessageTexts.PersianDefaults.Keys.ShouldBeSubsetOf(MessageTexts.All.Select(s => s.Key));
        MessageTexts.PersianSamples.Keys.ShouldBe(MessageTexts.Samples.Keys, ignoreOrder: true);
    }

    [Fact]
    public void Persian_defaults_use_Western_digits()
    {
        foreach (var (key, text) in MessageTexts.PersianDefaults)
            text.Any(c => c is >= '\u06F0' and <= '\u06F9').ShouldBeFalse(key);
    }

    [Fact]
    public void Checks_answer_in_the_panels_language()
    {
        var gate = MessageTexts.Spec(MessageTexts.Gate);
        MessageTexts.Check(gate, "<b>never closed").ShouldBe("<b> is never closed. Add </b>.");
        InPersian(() => MessageTexts.Check(gate, "<b>never closed")).ShouldBe("<b> هیچ‌وقت بسته نشده است. </b> را اضافه کنید.");
        InPersian(() => MessageTexts.Check(gate, "   ")).ShouldBe("چیزی بنویسید، یا آن را به متن پیش‌فرض برگردانید.");
    }

    [Theory]
    [InlineData("از @night_owl_bot فایل بگیرید", "از {0}@night_owl_bot فایل بگیرید")]
    [InlineData("/ads را بفرستید", "{0}/ads را بفرستید")]
    [InlineData("<b>bold</b> and </i>", "<b>bold</b> and </i>")]
    [InlineData("https://t.me/cinema_club/1842", "https://t.me/cinema_club/1842")]
    [InlineData("sara@example.com", "sara@example.com")]
    public void Mentions_and_commands_keep_their_sign_in_Persian(string text, string expected) =>
        MessageTexts.SettleText(text).ShouldBe(string.Format(expected, Lrm));

    [Theory]
    [InlineData("Interstellar (2014)", "Interstellar (2014){0}")]
    [InlineData("(Remastered) Film", "{0}(Remastered) Film")]
    [InlineData("Film Facts", "Film Facts")]
    [InlineData("باشگاه سینما", "باشگاه سینما")]
    [InlineData("ترون (TRC-20)", "ترون (TRC-20)")]
    public void Latin_values_in_Persian_texts_keep_their_signs(string value, string expected) =>
        MessageTexts.SettleValue(value).ShouldBe(string.Format(expected, Lrm));

    [Fact]
    public void A_Persian_bot_renders_its_defaults_with_the_marks_and_an_English_one_without()
    {
        var spec = MessageTexts.Spec(MessageTexts.Regate);
        var values = new Dictionary<string, string?> { ["channel"] = "Cinema Club", ["bot"] = "night_owl_bot" };
        MessageTexts.Render(spec, MessageTexts.TemplateFor(spec.Key, new Dictionary<string, string>(), Lang.Fa), values, Lang.Fa)
            .ShouldBe($"شما از <b>Cinema Club</b> بیرون رفتید. برای اینکه باز هم از {Lrm}@night_owl_bot فایل بگیرید، دوباره عضو شوید.");
        MessageTexts.Render(spec, MessageTexts.TemplateFor(spec.Key, new Dictionary<string, string>()), values)
            .ShouldBe("You left <b>Cinema Club</b>. Join again to keep getting files from @night_owl_bot.");
        // The owner's own words win in any language.
        MessageTexts.TemplateFor(spec.Key, new Dictionary<string, string> { [spec.Key] = "Mine" }, Lang.Fa).ShouldBe("Mine");
    }

    [Fact]
    public void A_Persian_bot_writes_dates_and_durations_in_Persian()
    {
        var at = new DateTimeOffset(2026, 10, 14, 10, 0, 0, TimeSpan.Zero);
        AdShopText.When(at, TimeZoneInfo.Utc, Lang.Fa).ShouldBe("چهارشنبه 14 اکتبر · 10:00");
        AdShopText.When(at, TimeZoneInfo.Utc).ShouldBe("Wed, Oct 14 · 10:00");
        AdShopText.DayButton(new DateOnly(2026, 10, 16), Lang.Fa).ShouldBe("جمعه 16 اکتبر");
        AdShopText.Left(TimeSpan.FromMinutes(15), Lang.Fa).ShouldBe("15 دقیقه");
        AdShopText.Left(TimeSpan.FromMinutes(90), Lang.Fa).ShouldBe("1 ساعت و 30 دقیقه");
        AdShopText.Left(TimeSpan.FromHours(30), Lang.Fa).ShouldBe("1 روز و 6 ساعت");
        AdShopText.Left(TimeSpan.FromHours(30)).ShouldBe("1 day 6 hours");
        AdShopText.Network(PaymentSettings.Mainnet, Lang.Fa).ShouldBe("ترون (TRC-20)");
        ContentRules.Describe(1800, Lang.Fa).ShouldBe("30 دقیقه");
        ContentRules.Describe(5400).ShouldBe("1 hour 30 minutes");
        Words.List(Lang.Fa, ["Cinema Club", "Film Facts"]).ShouldBe("Cinema Club، Film Facts");
    }

    [Fact]
    public void Stored_sentences_stay_English_and_show_in_the_readers_language()
    {
        var stored = Stored.CantPost.Write("night_owl_bot", "Cinema Club");
        stored.ShouldBe("@night_owl_bot can't post in Cinema Club. Make it an admin there with “Post messages”.");
        Stored.Show(stored).ShouldBe(stored);
        InPersian(() => Stored.Show(stored))
            .ShouldBe("ربات @night_owl_bot نمی‌تواند در Cinema Club پست بگذارد. آن را با دسترسی «ارسال پیام» آنجا ادمین کنید.");
        InPersian(() => Stored.Show(Stored.PostRefused.Write("Bad Request: chat not found")))
            .ShouldBe("تلگرام پست را نپذیرفت: Bad Request: chat not found");
        // The fixed sentences come before the ones with values: "Its channel" isn't a channel's name.
        InPersian(() => Stored.Show(Stored.ChannelGone.Write())).ShouldBe("کانالش دیگر در پنل نیست.");
        InPersian(() => Stored.Show(Stored.ChannelGoneNamed.Write("Film Facts"))).ShouldBe("Film Facts دیگر در پنل نیست.");
        // Telegram's own words, or an owner's note, stay as they are.
        InPersian(() => Stored.Show("Forbidden: bot was kicked")).ShouldBe("Forbidden: bot was kicked");
        InPersian(() => Stored.Show(null)).ShouldBeNull();
    }
}
