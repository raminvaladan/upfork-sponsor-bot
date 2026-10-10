using SponsorBot.Core.AdShop;
using SponsorBot.Core.Bots;

namespace SponsorBot.Tests.Unit;

public class OrderRulesTests
{
    private static RateCard Card(AdKind kind = AdKind.ChannelPost, Need text = Need.Required, Need media = Need.Optional,
        Need link = Need.Optional, params AdQuestion[] questions) => new()
    {
        Name = "Card",
        Kind = kind,
        TextNeed = text,
        MediaNeed = media,
        LinkNeed = link,
        Questions = AdShopRules.SerializeQuestions(questions),
    };

    [Fact]
    public void A_card_s_order_goes_through_only_the_steps_it_asks_for()
    {
        var q = new AdQuestion("q1", "Which product?", true, false);
        OrderRules.Steps(Card(questions: q)).ShouldBe(["text", "media", "link", "q:q1", "slots", "preview"]);
        OrderRules.Steps(Card(text: Need.None, link: Need.None)).ShouldBe(["media", "slots", "preview"]);
        OrderRules.Steps(Card(AdKind.GateSponsorship, Need.None, Need.None, Need.None, q)).ShouldBe(["channel", "q:q1", "slots", "preview"]);
        var card = Card(questions: q);
        OrderRules.Next(card, null).ShouldBe("text");
        OrderRules.Next(card, "link").ShouldBe("q:q1");
        OrderRules.Previous(card, "text").ShouldBeNull();
        OrderRules.Previous(card, "slots").ShouldBe("q:q1");
    }

    [Fact]
    public void Only_optional_steps_can_be_skipped()
    {
        var card = Card(text: Need.Required, media: Need.Optional, questions: [new("q1", "Must", true, false), new("q2", "May", false, true)]);
        OrderRules.CanSkip(card, "text").ShouldBeFalse();
        OrderRules.CanSkip(card, "media").ShouldBeTrue();
        OrderRules.CanSkip(card, "q:q1").ShouldBeFalse();
        OrderRules.CanSkip(card, "q:q2").ShouldBeTrue();
        OrderRules.CanSkip(card, "slots").ShouldBeFalse();
    }

    [Theory]
    [InlineData("https://example.com/a?b=c", "https://example.com/a?b=c")]
    [InlineData("example.com", "https://example.com/")]
    [InlineData("t.me/night_owl", "https://t.me/night_owl")]
    [InlineData("tg://resolve?domain=night_owl", "tg://resolve?domain=night_owl")]
    [InlineData("hello", null)]
    [InlineData("ftp://example.com", null)]
    [InlineData("two words.com", null)]
    [InlineData("", null)]
    public void Links_are_read_or_refused(string text, string? link) => OrderRules.ReadLink(text).ShouldBe(link);

    [Fact]
    public void Answers_keep_the_card_s_order()
    {
        var card = Card(questions: [new("q1", "First", true, false), new("q2", "Second", true, false)]);
        var json = OrderRules.SetAnswer("[]", card, new AdQuestion("q2", "Second", true, false), "b");
        json = OrderRules.SetAnswer(json, card, new AdQuestion("q1", "First", true, false), "a");
        OrderRules.ReadAnswers(json).Select(a => a.Answer).ShouldBe(["a", "b"]);
        OrderRules.CheckReason(" ").ShouldNotBeNull();
        OrderRules.CheckReason("Not a fit").ShouldBeNull();
        OrderRules.CheckReviewHours(0).ShouldNotBeNull();
        OrderRules.CheckReviewHours(24).ShouldBeNull();
    }

    [Fact]
    public void Telegram_formatting_becomes_html()
    {
        const string text = "Fresh popcorn <every> night & day";
        var entities = """[{"type":"bold","offset":0,"length":5},{"type":"italic","offset":6,"length":7},{"type":"text_link","offset":28,"length":5,"url":"https://e.com/?a=1&b=\"2\""}]""";
        TelegramEntities.ToHtml(text, entities)
            .ShouldBe("<b>Fresh</b> <i>popcorn</i> &lt;every&gt; night <a href=\"https://e.com/?a=1&amp;b=&quot;2&quot;\">&amp; day</a>");
    }

    [Fact]
    public void Nested_and_crossing_entities_stay_well_formed()
    {
        // "bold italic": bold over both words, italic over the second; then a crossing pair.
        TelegramEntities.ToHtml("bold italic", """[{"type":"bold","offset":0,"length":11},{"type":"italic","offset":5,"length":6}]""")
            .ShouldBe("<b>bold <i>italic</i></b>");
        TelegramEntities.ToHtml("abcdef", """[{"type":"bold","offset":0,"length":4},{"type":"italic","offset":2,"length":4}]""")
            .ShouldBe("<b>ab<i>cd</i></b><i>ef</i>");
    }

    [Fact]
    public void Offsets_count_utf16_units_so_emoji_line_up()
    {
        // 🍿 is two UTF-16 units: Telegram's offsets count them that way, and so do C# strings.
        TelegramEntities.ToHtml("🍿 Popcorn", """[{"type":"bold","offset":3,"length":7}]""").ShouldBe("🍿 <b>Popcorn</b>");
        TelegramEntities.ToHtml("x = 1", """[{"type":"pre","offset":0,"length":5,"language":"python"}]""")
            .ShouldBe("<pre><code class=\"language-python\">x = 1</code></pre>");
        TelegramEntities.ToHtml("@someone #tag", """[{"type":"mention","offset":0,"length":8}]""").ShouldBe("@someone #tag");
        TelegramEntities.ToHtml("plain", "not json").ShouldBe("plain");
    }
}
