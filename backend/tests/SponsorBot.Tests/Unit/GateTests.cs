using SponsorBot.Core.Bots;
using SponsorBot.Core.Gating;

namespace SponsorBot.Tests.Unit;

public class MessageTextsTests
{
    private static readonly TextSpec Gate = MessageTexts.Spec(MessageTexts.Gate);
    private static readonly TextSpec Button = MessageTexts.Spec(MessageTexts.JoinButton);

    [Fact]
    public void Every_default_passes_its_own_checks()
    {
        foreach (var spec in MessageTexts.All) MessageTexts.Check(spec, spec.Default).ShouldBeNull(spec.Key);
    }

    [Theory]
    [InlineData("Join <b>{title}</b>", null)]
    [InlineData("<b>bold <i>both</i></b> and <a href=\"https://t.me/{bot}\">a link</a>", null)]
    [InlineData("<blockquote expandable>quote</blockquote> <tg-spoiler>x</tg-spoiler> <span class=\"tg-spoiler\">y</span>", null)]
    [InlineData("Tom & Jerry <3 > all", null)]
    [InlineData("<b>never closed", "<b> is never closed. Add </b>.")]
    [InlineData("<b><i>crossed</b></i>", "Close <i> before </b>.")]
    [InlineData("</b>", "</b> closes something that was never opened.")]
    [InlineData("<div>no</div>", "Telegram can't show <div>.")]
    [InlineData("<a>where</a>", "Links need an address")]
    [InlineData("<a href=\"javascript:alert(1)\">x</a>", "Link addresses start with")]
    [InlineData("<span>x</span>", "Telegram only takes <span class=\"tg-spoiler\">.")]
    [InlineData("Hi {name}", "There's no {name} here. You can use {first_name}, {title}, {count}, {bot}.")]
    [InlineData("   ", "Write something")]
    public void Checks_html_texts(string template, string? error)
    {
        var result = MessageTexts.Check(Gate, template);
        if (error is null) result.ShouldBeNull();
        else result.ShouldNotBeNull().ShouldStartWith(error);
    }

    [Fact]
    public void Plain_texts_take_no_tags_and_fit_their_limit()
    {
        MessageTexts.Check(Button, "Join {channel} <now>").ShouldBeNull(); // shown as typed
        MessageTexts.Check(Button, "two\nlines").ShouldBe("Buttons fit on one line.");
        MessageTexts.Check(Button, new string('x', 65)).ShouldNotBeNull().ShouldStartWith("Too long");
        MessageTexts.Check(MessageTexts.Spec(MessageTexts.JoinedButton), "Done {channel}").ShouldNotBeNull()
            .ShouldStartWith("This text takes no variables");
    }

    [Fact]
    public void Rendering_escapes_values_and_stray_characters_but_keeps_tags_and_entities()
    {
        var html = MessageTexts.Render(Gate, "<b>{title}</b> & more &amp; <3 by {bot}",
            new Dictionary<string, string?> { ["title"] = "<script>Tom & Jerry</script>", ["bot"] = "night_owl_bot" });
        html.ShouldBe("<b>&lt;script&gt;Tom &amp; Jerry&lt;/script&gt;</b> &amp; more &amp; &lt;3 by night_owl_bot");

        var plain = MessageTexts.Render(Button, "Join {channel} <now>", new Dictionary<string, string?> { ["channel"] = "A & B" });
        plain.ShouldBe("Join A & B <now>");
    }

    [Fact]
    public void Links_carry_variables_escaped()
    {
        var html = MessageTexts.Render(Gate, "<a href=\"https://t.me/{bot}\">bot</a>",
            new Dictionary<string, string?> { ["bot"] = "a b\"c" });
        html.ShouldBe("<a href=\"https://t.me/a%20b%22c\">bot</a>");
    }

    [Fact]
    public void Visible_length_ignores_tags_and_counts_entities_once()
    {
        MessageTexts.VisibleLength(Gate, "<b>a&amp;b</b>").ShouldBe(3);
    }

    [Fact]
    public void Owner_texts_replace_defaults_only_when_set()
    {
        var custom = new Dictionary<string, string> { [MessageTexts.Gate] = "Mine" };
        MessageTexts.TemplateFor(MessageTexts.Gate, custom).ShouldBe("Mine");
        MessageTexts.TemplateFor(MessageTexts.Welcome, custom).ShouldBe(MessageTexts.Spec(MessageTexts.Welcome).Default);
    }
}

public class GateRulesTests
{
    private static List<Channel> Channels(int count, params int[] pinned) =>
        Enumerable.Range(0, count).Select(i => new Channel
        {
            Type = "channel", Title = $"C{i}", BotStatus = "administrator", Position = i, Pinned = pinned.Contains(i),
        }).ToList();

    [Fact]
    public void Without_a_limit_everyone_gets_every_channel()
    {
        var all = Channels(4);
        GateRules.Pick(all, null, GateOrder.InOrder, 1, new Random(1)).ShouldBe(all);
        GateRules.Pick(all, 9, GateOrder.Random, 1, new Random(1)).ShouldBe(all);
    }

    [Fact]
    public void Pinned_channels_always_come_first_and_dont_count()
    {
        var all = Channels(5, pinned: 3);
        var picked = GateRules.Pick(all, 2, GateOrder.InOrder, 1, new Random(1));
        picked.Select(c => c.Title).ShouldBe(["C3", "C0", "C1"]);
    }

    [Fact]
    public void Spread_gives_each_visitor_a_steady_share_and_every_channel_its_fair_turn()
    {
        var all = Channels(5);
        GateRules.Pick(all, 2, GateOrder.Spread, 42, new Random(1)).Select(c => c.Title)
            .ShouldBe(GateRules.Pick(all, 2, GateOrder.Spread, 42, new Random(99)).Select(c => c.Title));

        var shown = all.ToDictionary(c => c.Title, _ => 0);
        for (long visitor = 100_000; visitor < 110_000; visitor++)
            foreach (var channel in GateRules.Pick(all, 2, GateOrder.Spread, visitor, Random.Shared))
                shown[channel.Title]++;
        // 10,000 visitors × 2 channels over 5 channels: about 4,000 each.
        shown.Values.ShouldAllBe(n => n > 3_600 && n < 4_400);
    }

    [Fact]
    public void Picks_keep_the_gate_order()
    {
        var all = Channels(6);
        for (var seed = 0; seed < 20; seed++)
        {
            var picked = GateRules.Pick(all, 3, GateOrder.Random, seed, new Random(seed));
            picked.Count.ShouldBe(3);
            picked.Select(c => c.Position).ShouldBe(picked.Select(c => c.Position).Order());
        }
    }

    [Theory]
    [InlineData("member", null, true)]
    [InlineData("administrator", null, true)]
    [InlineData("creator", null, true)]
    [InlineData("restricted", true, true)]
    [InlineData("restricted", false, false)]
    [InlineData("left", null, false)]
    [InlineData("kicked", null, false)]
    public void Knows_who_counts_as_a_member(string status, bool? isMember, bool expected) =>
        GateRules.IsMember(status, isMember).ShouldBe(expected);

    [Fact]
    public void A_channel_is_ready_only_with_admin_rights_and_a_way_in()
    {
        var channel = new Channel { Type = "channel", Title = "x", BotStatus = "left", Username = "cinema" };
        channel.Assess();
        channel.Health.ShouldBe(ChannelHealth.NotAdmin);

        channel.BotStatus = "administrator";
        channel.Assess();
        channel.Health.ShouldBe(ChannelHealth.Ready);
        channel.JoinUrl.ShouldBe("https://t.me/cinema");

        channel.Username = null;
        channel.Assess();
        channel.Health.ShouldBe(ChannelHealth.NoJoinLink);

        channel.InviteLink = "https://t.me/+abc";
        channel.Assess();
        channel.Health.ShouldBe(ChannelHealth.Ready);
        channel.CustomJoinUrl = "https://t.me/+mine";
        channel.JoinUrl.ShouldBe("https://t.me/+mine");
    }
}

public class ChannelRefsTests
{
    [Theory]
    [InlineData("@cinema_club", "cinema_club", null)]
    [InlineData("cinema_club", "cinema_club", null)]
    [InlineData("t.me/cinema_club", "cinema_club", null)]
    [InlineData("https://t.me/cinema_club/123", "cinema_club", null)]
    [InlineData("https://t.me/s/cinema_club", "cinema_club", null)]
    [InlineData("https://telegram.me/cinema_club?x=1", "cinema_club", null)]
    [InlineData("-1004469119378", null, -1004469119378L)]
    [InlineData("https://t.me/c/4469119378/12", null, -1004469119378L)]
    public void Reads_what_owners_paste(string text, string? username, long? chatId)
    {
        ChannelRefs.TryParse(text, out var reference, out var error).ShouldBeTrue(error);
        reference.Username.ShouldBe(username);
        reference.ChatId.ShouldBe(chatId);
    }

    [Theory]
    [InlineData("", "Type the channel's @username or link.")]
    [InlineData("https://t.me/+AbCdEf123", "Bots can't open private invite links")]
    [InlineData("t.me/joinchat/AbCdEf", "Bots can't open private invite links")]
    [InlineData("12345", "Channel ids are negative")]
    [InlineData("@ab", "That isn't a channel username")]
    [InlineData("not a channel!", "That isn't a channel username")]
    public void Explains_what_it_cant_read(string text, string error)
    {
        ChannelRefs.TryParse(text, out _, out var message).ShouldBeFalse();
        message.ShouldNotBeNull().ShouldStartWith(error);
    }

    [Fact]
    public void Names_the_channel_for_the_api()
    {
        new ChannelRef("cinema", null).ForApi.ShouldBe("@cinema");
        new ChannelRef(null, -100123).ForApi.ShouldBe("-100123");
    }
}
