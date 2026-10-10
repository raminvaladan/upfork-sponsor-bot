using SponsorBot.Core.Statistics;
using SponsorBot.Host.Features.Statistics;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Tests.Unit;

public class StatisticsRulesTests
{
    private static readonly DateOnly Today = new(2026, 10, 9);

    [Fact]
    public void A_range_defaults_to_the_last_30_days()
    {
        StatsRange.TryParse(null, null, Today, out var first, out var last).ShouldBeNull();
        first.ShouldBe(new DateOnly(2026, 9, 10));
        last.ShouldBe(Today);
    }

    [Fact]
    public void A_range_ending_in_the_future_ends_today_and_bad_ranges_say_why()
    {
        StatsRange.TryParse("2026-10-01", "2026-12-31", Today, out var first, out var last).ShouldBeNull();
        (first, last).ShouldBe((new DateOnly(2026, 10, 1), Today));

        StatsRange.TryParse("2026-10-05", "2026-10-01", Today, out _, out _).ShouldBe("The start date is after the end date.");
        StatsRange.TryParse("yesterday", null, Today, out _, out _).ShouldBe("The start date isn't a date.");
        StatsRange.TryParse("2020-01-01", null, Today, out _, out _).ShouldBe($"Pick at most {StatsRange.MaxDays} days.");
    }

    [Fact]
    public void The_previous_range_is_as_long_and_ends_the_day_before()
    {
        StatsRange.Previous(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 7))
            .ShouldBe((new DateOnly(2026, 9, 24), new DateOnly(2026, 9, 30)));
    }

    [Theory]
    [InlineData("Asia/Tehran", "2026-10-09T12:20:00Z", "2026-10-09T11:30:00Z")] // 15:50 in Tehran: its hour began at 11:30 UTC
    [InlineData("Asia/Tehran", "2026-10-09T12:35:00Z", "2026-10-09T12:30:00Z")]
    [InlineData("Asia/Kathmandu", "2026-10-09T12:20:00Z", "2026-10-09T12:15:00Z")] // UTC+5:45
    [InlineData("UTC", "2026-10-09T12:59:59Z", "2026-10-09T12:00:00Z")]
    [InlineData("Europe/Berlin", "2026-10-25T01:30:00Z", "2026-10-25T01:00:00Z")] // the hour after clocks went back
    public void An_hour_starts_on_the_workspace_clock(string zone, string now, string start)
    {
        StatsLog.HourStart(WorkspaceClock.Zone(zone), DateTimeOffset.Parse(now)).ShouldBe(DateTimeOffset.Parse(start));
    }

    [Fact]
    public void A_day_starts_at_local_midnight()
    {
        WorkspaceClock.StartOf("Asia/Tehran", new DateOnly(2026, 10, 9)).ShouldBe(DateTimeOffset.Parse("2026-10-08T20:30:00Z"));
        WorkspaceClock.StartOf("UTC", new DateOnly(2026, 10, 9)).ShouldBe(DateTimeOffset.Parse("2026-10-09T00:00:00Z"));
    }

    [Fact]
    public void The_rollup_counts_each_kind_and_the_kinds_by_content_source_and_channel()
    {
        var sql = StatsRollup.Buckets("true");
        sql.ShouldContain("date_trunc('hour', e.at, @zone)");
        sql.ShouldContain("'open', 'gate', 'deliver'");
        sql.ShouldContain("'user', 'open', 'gate', 'pass', 'deliver'");
        sql.ShouldContain("e.kind || '.channel'");
    }
}

public class CsvTests
{
    private static readonly Csv Tehran = new(WorkspaceClock.Zone("Asia/Tehran"));

    [Fact]
    public void Cells_that_need_it_are_quoted()
    {
        Tehran.Cell("plain").ShouldBe("plain");
        Tehran.Cell("Night, Owl").ShouldBe("\"Night, Owl\"");
        Tehran.Cell("say \"hi\"").ShouldBe("\"say \"\"hi\"\"\"");
        Tehran.Cell("two\nlines").ShouldBe("\"two\nlines\"");
        Tehran.Cell(" padded").ShouldBe("\" padded\"");
    }

    [Fact]
    public void Text_a_spreadsheet_would_run_as_a_formula_stays_text()
    {
        Tehran.Cell("=HYPERLINK(\"http://evil\")").ShouldBe("\"'=HYPERLINK(\"\"http://evil\"\")\"");
        Tehran.Cell("+1 555").ShouldBe("'+1 555");
        Tehran.Cell("-5").ShouldBe("'-5");
        Tehran.Cell("@channel").ShouldBe("'@channel");
        // Numbers aren't text: a negative number stays a number.
        Tehran.Cell(-5).ShouldBe("-5");
        Tehran.Cell(12.5m).ShouldBe("12.5");
    }

    [Fact]
    public void Times_are_in_the_workspace_zone_and_days_are_iso()
    {
        Tehran.Cell(DateTimeOffset.Parse("2026-10-09T12:00:00Z")).ShouldBe("2026-10-09 15:30");
        Tehran.Cell(new DateOnly(2026, 10, 9)).ShouldBe("2026-10-09");
        Tehran.Cell(true).ShouldBe("yes");
        Tehran.Cell(null).ShouldBe("");
    }

    [Fact]
    public void Rows_end_with_crlf()
    {
        var csv = new Csv(TimeZoneInfo.Utc).Row("Name", "Count").Row("فیلم", 3);
        csv.Text.ShouldBe("Name,Count\r\nفیلم,3\r\n");
    }
}
