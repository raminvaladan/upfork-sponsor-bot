using SponsorBot.Core.Gating;

namespace SponsorBot.Tests.Unit;

public class CampaignRulesTests
{
    private static List<Channel> Channels(params int[] weights) =>
        weights.Select((_, i) => new Channel { Type = "channel", Title = $"C{i}", BotStatus = "administrator", Position = i }).ToList();

    [Fact]
    public void Higher_priority_comes_first_in_order()
    {
        var all = Channels(2, 2, 3);
        var weights = new Dictionary<string, int> { ["C0"] = 2, ["C1"] = 2, ["C2"] = 3 };
        var picked = GateRules.Pick(all, 1, GateOrder.InOrder, 1, new Random(1), c => weights[c.Title]);
        picked.Single().Title.ShouldBe("C2");
    }

    [Theory]
    [InlineData(GateOrder.Spread)]
    [InlineData(GateOrder.Random)]
    public void Higher_priority_is_shown_more_often(GateOrder order)
    {
        var all = Channels(1, 2, 3, 2);
        var weights = new Dictionary<string, int> { ["C0"] = 1, ["C1"] = 2, ["C2"] = 3, ["C3"] = 2 };
        var shown = all.ToDictionary(c => c.Title, _ => 0);
        var random = new Random(7);
        for (long visitor = 200_000; visitor < 212_000; visitor++)
            foreach (var channel in GateRules.Pick(all, 1, order, visitor, random, c => weights[c.Title]))
                shown[channel.Title]++;
        shown["C2"].ShouldBeGreaterThan(shown["C1"]);
        shown["C1"].ShouldBeGreaterThan(shown["C0"]);
        // About in proportion to the weights (3 : 2 : 1 of 8 parts).
        shown["C2"].ShouldBeInRange(3_900, 5_100);
        shown["C0"].ShouldBeInRange(1_100, 1_900);
    }

    [Fact]
    public void Equal_weights_keep_the_spread_fair_and_steady()
    {
        var all = Channels(1, 1, 1);
        var first = GateRules.Pick(all, 1, GateOrder.Spread, 4242, new Random(1), _ => 2);
        GateRules.Pick(all, 1, GateOrder.Spread, 4242, new Random(9), _ => 2).ShouldBe(first);
    }

    [Fact]
    public void Terms_are_checked()
    {
        var now = DateTimeOffset.UtcNow;
        CampaignRules.CheckName(" ").ShouldNotBeNull();
        CampaignRules.CheckName(new string('x', 81)).ShouldNotBeNull();
        CampaignRules.CheckTarget(0).ShouldNotBeNull();
        CampaignRules.CheckTarget(null).ShouldBeNull();
        CampaignRules.CheckDailyCap(50, 10).ShouldBe("More than the whole target.");
        CampaignRules.CheckDates(now, null, null).ShouldNotBeNull().ShouldStartWith("Give it an end date");
        CampaignRules.CheckDates(now, now.AddHours(-1), 10).ShouldBe("It has to end after it starts.");
        CampaignRules.CheckDates(now, null, 10).ShouldBeNull();
        CampaignRules.CheckPrice(-1, "USDT").ShouldNotBeNull();
        CampaignRules.CheckPrice(10, "BTC").ShouldNotBeNull();
        CampaignRules.CheckPrice(10, "IRT").ShouldBeNull();
    }

    [Fact]
    public void Pace_is_the_share_of_the_target_due_by_now()
    {
        var start = new DateTimeOffset(2026, 10, 1, 0, 0, 0, TimeSpan.Zero);
        var campaign = new Campaign
        {
            Name = "x", ChatTitle = "x", ReportToken = "t", Target = 1000, StartedAt = start, EndsAt = start.AddDays(10),
        };
        CampaignRules.ExpectedBy(campaign, start.AddDays(2.5)).ShouldBe(250);
        CampaignRules.ExpectedBy(campaign, start.AddDays(20)).ShouldBe(1000);
        campaign.EndsAt = null;
        CampaignRules.ExpectedBy(campaign, start.AddDays(2)).ShouldBeNull();
    }

    [Fact]
    public void Net_counting_takes_leaves_off()
    {
        var campaign = new Campaign { Name = "x", ChatTitle = "x", ReportToken = "t", Joins = 10, LeftCount = 3 };
        campaign.Progress.ShouldBe(10);
        campaign.CountNet = true;
        campaign.Progress.ShouldBe(7);
    }

    [Fact]
    public void Report_tokens_are_long_and_unguessable()
    {
        var tokens = Enumerable.Range(0, 50).Select(_ => CampaignRules.NewReportToken()).ToList();
        tokens.ShouldAllBe(t => t.Length == 24 && t.All(char.IsAsciiLetterOrDigit));
        tokens.Distinct().Count().ShouldBe(50);
    }
}
