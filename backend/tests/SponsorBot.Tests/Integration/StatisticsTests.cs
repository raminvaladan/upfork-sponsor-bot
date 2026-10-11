using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Gating;
using SponsorBot.Core.Library;
using SponsorBot.Core.Queue;
using SponsorBot.Core.Statistics;
using SponsorBot.Host.Features.Statistics;
using SponsorBot.Telegram.Fake;

namespace SponsorBot.Tests.Integration;

/// <summary>
/// Phase 9 end to end: what a bot does writes events, the hourly roll-up counts them, and the dashboard and its CSV files
/// read the same numbers before and after the roll-up. The workspace is in Tehran (UTC+3:30), so hours start at :30 UTC.
/// </summary>
public class StatisticsTests : IAsyncLifetime
{
    private readonly ApiFactory _api = new();
    private HttpClient _owner = null!;
    private Guid _botId;
    private string _token = null!;
    private Content _content = null!;
    private const long Uploader = 500;
    private const long Sara = 900;  // joins through the gate
    private const long Omid = 901;  // already in the channel
    private const long Lina = 902;  // sees the gate, never joins
    private const long Kian = 903;  // just /start
    private const long Cinema = -1001000000001;

    public async Task InitializeAsync()
    {
        await _api.InitializeAsync();
        _owner = await _api.SetUpAsync();
        _token = _api.Telegram.AddBot("night_owl_bot", "Night Owl Films");
        var response = await _owner.PostAsJsonAsync("/api/bots", new { token = _token, mode = "polling" });
        _botId = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        _api.Telegram.AddChat(Cinema, "Cinema Club", "cinema_club", members: 5400);
        _api.Telegram.MakeAdmin(_token, Cinema);
        (await _owner.PostAsJsonAsync("/api/channels", new { query = "@cinema_club", bots = new[] { _botId } }))
            .EnsureSuccessStatusCode();

        var invite = await (await _owner.PostAsync($"/api/bots/{_botId}/uploaders/invite", null)).Content.ReadFromJsonAsync<JsonElement>();
        await SendAsync(Updates.Start(Uploader, "Ramin", payload: $"up_{invite.GetProperty("code").GetString()}"));
        await SendAsync(Updates.File(Uploader, "Ramin", "video", "VID1", "Interstellar (2014)"));
        await ApiFactory.Eventually(async () => await _api.DbAsync(db => db.Contents.AnyAsync()), "the upload");
        _content = await _api.DbAsync(db => db.Contents.AsNoTracking().SingleAsync());
    }

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    private FakeBot Bot => _api.Telegram.Bot(_token);

    private async Task SendAsync(JsonObject update)
    {
        var id = _api.Telegram.QueueUpdate(_token, update);
        await ApiFactory.Eventually(() => _api.DbAsync(db =>
            db.Inbox.AnyAsync(i => i.BotId == _botId && i.UpdateId == id && i.Status == InboxStatus.Done)), $"update {id} to be handled");
    }

    /// <summary>Sara joins through the gate, Omid is already in, Lina sees the gate and leaves it, Kian just starts.</summary>
    private async Task VisitAsync()
    {
        await SendAsync(Updates.Start(Sara, "Sara", payload: $"{_content.Code}-post1"));
        var gate = Bot.Sent.Last(s => s.Payload["chat_id"]?.GetValue<long>() == Sara && s.Payload["reply_markup"] is not null);
        _api.Telegram.SetMember(Cinema, Sara, "member");
        var data = gate.Payload["reply_markup"]!["inline_keyboard"]!.AsArray()[^1]![0]!["callback_data"]!.GetValue<string>();
        await SendAsync(Updates.Callback(Sara, "Sara", gate.MessageId, data));

        _api.Telegram.SetMember(Cinema, Omid, "member");
        await SendAsync(Updates.Start(Omid, "Omid", payload: $"{_content.Code}-post1"));
        await SendAsync(Updates.Start(Lina, "Lina", payload: _content.Code));
        await SendAsync(Updates.Start(Kian, "Kian"));
    }

    private async Task<JsonElement> StatsAsync(string query = "")
    {
        var response = await _owner.GetAsync($"/api/statistics?bot={_botId}{query}");
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private Task<int> RollUpAsync() => _api.Services.GetRequiredService<StatsRollup>().RollUpAsync(CancellationToken.None);

    private static int Total(JsonElement stats, string name) => stats.GetProperty("totals").GetProperty(name).GetInt32();

    private static JsonElement Today(JsonElement stats) => stats.GetProperty("days").EnumerateArray().Last();

    private static void ShouldShowTheVisits(JsonElement stats)
    {
        Total(stats, "newUsers").ShouldBe(5); // the uploader too
        Total(stats, "starts").ShouldBe(5);
        Total(stats, "active").ShouldBe(5);
        Total(stats, "opens").ShouldBe(3);
        Total(stats, "gates").ShouldBe(2);
        Total(stats, "passes").ShouldBe(1);
        Total(stats, "deliveries").ShouldBe(2);
        Total(stats, "joins").ShouldBe(1);
        stats.GetProperty("audience").GetProperty("total").GetInt32().ShouldBe(5);

        var today = Today(stats);
        today.GetProperty("day").GetString().ShouldBe("2026-10-09");
        today.GetProperty("deliveries").GetInt32().ShouldBe(2);
        today.GetProperty("active").GetInt32().ShouldBe(5);

        var sources = stats.GetProperty("sources").EnumerateArray().ToDictionary(s => s.GetProperty("source").GetString()!);
        sources["post1"].GetProperty("newUsers").GetInt32().ShouldBe(2);
        sources["post1"].GetProperty("opens").GetInt32().ShouldBe(2);
        sources["post1"].GetProperty("passes").GetInt32().ShouldBe(1);
        sources["post1"].GetProperty("deliveries").GetInt32().ShouldBe(2);
        sources[""].GetProperty("newUsers").GetInt32().ShouldBe(3);
        sources[""].GetProperty("gates").GetInt32().ShouldBe(1);
        sources[""].GetProperty("deliveries").GetInt32().ShouldBe(0);

        var content = stats.GetProperty("content").EnumerateArray().Single();
        content.GetProperty("title").GetString().ShouldBe("Interstellar (2014)");
        content.GetProperty("opens").GetInt32().ShouldBe(3);
        content.GetProperty("gates").GetInt32().ShouldBe(2);
        content.GetProperty("deliveries").GetInt32().ShouldBe(2);
        var channel = stats.GetProperty("channels").EnumerateArray().Single();
        channel.GetProperty("title").GetString().ShouldBe("Cinema Club");
        channel.GetProperty("joins").GetInt32().ShouldBe(1);

        // Friday 15:30 in Tehran: everyone was active in the 15:00 hour.
        var active = stats.GetProperty("heatmap").GetProperty("active").EnumerateArray().Select(v => v.GetInt32()).ToArray();
        active[4 * 24 + 15].ShouldBe(5);
        active.Sum().ShouldBe(5);
    }

    [Fact]
    public async Task The_funnel_people_sources_and_content_read_the_same_before_and_after_the_rollup()
    {
        await VisitAsync();

        // Nothing is rolled up yet: everything comes from the events.
        var live = await StatsAsync();
        live.GetProperty("rolledUpThrough").ValueKind.ShouldBe(JsonValueKind.Null);
        ShouldShowTheVisits(live);

        // The hour isn't over: the roll-up only notes where it stands.
        (await RollUpAsync()).ShouldBe(0);
        _api.Clock.Advance(TimeSpan.FromHours(3));
        (await RollUpAsync()).ShouldBe(4); // the hour before 11:30 UTC once more, then 11:30, 12:30 and 13:30
        var hours = await _api.DbAsync(db => db.StatHours.AsNoTracking().Where(h => h.Key == "").ToListAsync());
        hours.Single(h => h.Metric == StatKind.Deliver).ShouldSatisfyAllConditions(
            h => h.Hour.ShouldBe(DateTimeOffset.Parse("2026-10-09T11:30:00Z")),
            h => h.Value.ShouldBe(2));
        (await _api.DbAsync(db => db.UserDays.CountAsync())).ShouldBe(5);

        var rolled = await StatsAsync();
        rolled.GetProperty("rolledUpThrough").GetDateTimeOffset().ShouldBe(DateTimeOffset.Parse("2026-10-09T14:30:00Z"));
        ShouldShowTheVisits(rolled);

        // Later the same day: Omid comes back. Live events add to the rolled-up hours, and rolling up again counts
        // nothing twice.
        await SendAsync(Updates.Start(Omid, "Omid", payload: $"{_content.Code}-post1"));
        var later = await StatsAsync();
        Total(later, "deliveries").ShouldBe(3);
        Total(later, "active").ShouldBe(5); // still five different people
        later.GetProperty("heatmap").GetProperty("active").EnumerateArray().Sum(v => v.GetInt32()).ShouldBe(6);
        _api.Clock.Advance(TimeSpan.FromHours(2));
        await RollUpAsync();
        var again = await StatsAsync();
        Total(again, "deliveries").ShouldBe(3);
        Total(again, "opens").ShouldBe(4);
        Today(again).GetProperty("active").GetInt32().ShouldBe(5);

        // The same range for all bots reads the same here, and the range before it is empty.
        var all = await _owner.GetFromJsonAsync<JsonElement>("/api/statistics");
        Total(all, "deliveries").ShouldBe(3);
        all.GetProperty("previous").GetProperty("deliveries").GetInt32().ShouldBe(0);
        all.GetProperty("previousFrom").GetString().ShouldBe("2026-08-11");
    }

    [Fact]
    public async Task Someone_counts_as_active_once_an_hour_on_the_workspace_clock()
    {
        await SendAsync(Updates.Start(Kian, "Kian"));                  // 15:30 Tehran
        _api.Clock.Advance(TimeSpan.FromMinutes(20));
        await SendAsync(Updates.PrivateText(Kian, "Kian", "hello"));   // 15:50: the same hour
        _api.Clock.Advance(TimeSpan.FromMinutes(15));
        await SendAsync(Updates.PrivateText(Kian, "Kian", "again"));   // 16:05: the next one
        _api.Clock.Advance(TimeSpan.FromDays(1));
        await SendAsync(Updates.Start(Kian, "Kian"));                  // the next day

        var events = await _api.DbAsync(db => db.StatEvents.AsNoTracking()
            .Where(e => e.UserId == Kian && e.Kind == StatKind.Active).OrderBy(e => e.Id).Select(e => e.At).ToListAsync());
        events.Count.ShouldBe(3);

        var stats = await StatsAsync();
        Total(stats, "active").ShouldBe(2); // Kian and the uploader, each once
        Total(stats, "starts").ShouldBe(3);
        Total(stats, "newUsers").ShouldBe(2);
        var days = stats.GetProperty("days").EnumerateArray().ToList();
        days[^1].GetProperty("active").GetInt32().ShouldBe(1);
        days[^2].GetProperty("active").GetInt32().ShouldBe(2);
    }

    [Fact]
    public async Task Blocking_and_unblocking_count_once_each()
    {
        await SendAsync(Updates.Start(Kian, "Kian"));
        await SendAsync(Updates.MyChatMember(Kian, "private", Bot.Id, "member", "kicked", Kian));
        await SendAsync(Updates.MyChatMember(Kian, "private", Bot.Id, "member", "kicked", Kian));
        var blocked = await StatsAsync();
        Total(blocked, "blocked").ShouldBe(1);
        blocked.GetProperty("audience").GetProperty("blocked").GetInt32().ShouldBe(1);

        // Writing to the bot again unblocks it; the my_chat_member that follows finds nothing to change.
        await SendAsync(Updates.Start(Kian, "Kian"));
        await SendAsync(Updates.MyChatMember(Kian, "private", Bot.Id, "kicked", "member", Kian));
        var back = await StatsAsync();
        Total(back, "unblocked").ShouldBe(1);
        back.GetProperty("audience").GetProperty("blocked").GetInt32().ShouldBe(0);
    }

    [Fact]
    public async Task A_new_time_zone_rolls_everything_up_again_on_its_own_hours()
    {
        await VisitAsync();
        _api.Clock.Advance(TimeSpan.FromHours(3));
        await RollUpAsync();
        (await _owner.PutAsJsonAsync("/api/workspace", new { name = "Night Owl Media", timeZone = "UTC" })).EnsureSuccessStatusCode();

        await RollUpAsync();
        var hours = await _api.DbAsync(db => db.StatHours.AsNoTracking().Where(h => h.Key == "").ToListAsync());
        hours.ShouldAllBe(h => h.Hour.Minute == 0);
        hours.Single(h => h.Metric == StatKind.Deliver).Hour.ShouldBe(DateTimeOffset.Parse("2026-10-09T12:00:00Z"));

        var stats = await StatsAsync();
        stats.GetProperty("timeZone").GetString().ShouldBe("UTC");
        Total(stats, "deliveries").ShouldBe(2);
        Total(stats, "active").ShouldBe(5);
        var active = stats.GetProperty("heatmap").GetProperty("active").EnumerateArray().Select(v => v.GetInt32()).ToArray();
        active[4 * 24 + 12].ShouldBe(5); // Friday, 12:00 UTC
    }

    [Fact]
    public async Task Campaigns_revenue_and_occupancy_come_from_their_own_records()
    {
        var now = _api.Clock.GetUtcNow();
        var campaign = new Campaign
        {
            Name = "Spring push", ChatId = -1002000000001, ChatTitle = "Sponsor One", ChatUsername = "sponsor_one",
            BotIds = [_botId], Status = CampaignStatus.Running, StartsAt = now.AddDays(-3), StartedAt = now.AddDays(-3),
            Price = 30, ReportToken = "tok", Joins = 3, LeftCount = 1, CreatedAt = now, UpdatedAt = now,
        };
        await _api.DbAsync(async db =>
        {
            db.Campaigns.Add(campaign);
            db.CampaignJoins.AddRange(
                new CampaignJoin { CampaignId = campaign.Id, BotId = _botId, UserId = 1, JoinedAt = now.AddDays(-2), Via = "link" },
                new CampaignJoin
                {
                    CampaignId = campaign.Id, BotId = _botId, UserId = 2, JoinedAt = now.AddDays(-2), LeftAt = now.AddDays(-2).AddHours(2),
                    Via = "gate",
                },
                new CampaignJoin { CampaignId = campaign.Id, BotId = _botId, UserId = 3, JoinedAt = now.AddHours(-1), Via = "link" });
            db.AdPayments.Add(new AdPayment
            {
                BotId = _botId, UserId = 77, Txid = new string('a', 64), Network = "nile", State = PaymentState.Credited,
                Amount = 25.5m, CoinAmount = 25.5m, SubmittedAt = now.AddHours(-1), NextCheckAt = now, DecidedAt = now.AddHours(-1),
            });
            return await db.SaveChangesAsync();
        });

        var stats = await StatsAsync();
        var row = stats.GetProperty("campaigns").EnumerateArray().Single();
        row.GetProperty("name").GetString().ShouldBe("Spring push");
        row.GetProperty("status").GetString().ShouldBe("running");
        row.GetProperty("joins").GetInt32().ShouldBe(3);
        row.GetProperty("left").GetInt32().ShouldBe(1);
        row.GetProperty("stillIn").GetInt32().ShouldBe(2);
        row.GetProperty("joined1").GetInt32().ShouldBe(2); // the newest joined only an hour ago
        row.GetProperty("stayed1").GetInt32().ShouldBe(1);
        row.GetProperty("costPerJoin").GetDecimal().ShouldBe(10m);

        Total(stats, "sponsorJoins").ShouldBe(3);
        stats.GetProperty("totals").GetProperty("revenue").GetProperty("usdt").GetDecimal().ShouldBe(25.5m);
        Today(stats).GetProperty("revenue").GetProperty("usdt").GetDecimal().ShouldBe(25.5m);
        var shop = stats.GetProperty("adShop");
        shop.GetProperty("revenue").GetProperty("usdt").GetDecimal().ShouldBe(25.5m);
        shop.GetProperty("revenue").GetProperty("trx").GetDecimal().ShouldBe(0m);
        shop.GetProperty("payments").GetInt32().ShouldBe(1);
        shop.GetProperty("cards").EnumerateArray().Single().GetProperty("name").GetString().ShouldBe("Removed order");
    }

    [Fact]
    public async Task Every_table_exports_as_csv_and_the_exports_are_audited()
    {
        await VisitAsync();

        var days = await _owner.GetAsync($"/api/statistics/export/days?bot={_botId}");
        days.StatusCode.ShouldBe(HttpStatusCode.OK);
        days.Content.Headers.ContentType!.MediaType.ShouldBe("text/csv");
        var disposition = days.Content.Headers.ContentDisposition!;
        (disposition.FileNameStar ?? disposition.FileName!.Trim('"')).ShouldBe("statistics-days-2026-09-10-to-2026-10-09.csv");
        var bytes = await days.Content.ReadAsByteArrayAsync();
        bytes.Take(3).ShouldBe(Encoding.UTF8.GetPreamble());
        var lines = Encoding.UTF8.GetString(bytes[3..]).Split("\r\n", StringSplitOptions.RemoveEmptyEntries);
        lines.Length.ShouldBe(31);
        lines[0].ShouldStartWith("Day,New people,Active people,Starts,Links opened,Gate shown,Got through,Delivered");
        lines[^1].ShouldBe("2026-10-09,5,5,5,3,2,1,2,1,0,0,0,0,0");

        var sources = await _owner.GetStringAsync($"/api/statistics/export/sources?bot={_botId}");
        sources.ShouldContain("post1,2,2,1,1,2\r\n");
        sources.ShouldContain("(no tag),3,1,1,0,0\r\n");
        foreach (var table in StatisticsEndpoints.Tables)
            (await _owner.GetAsync($"/api/statistics/export/{table}")).StatusCode.ShouldBe(HttpStatusCode.OK, table);
        (await _owner.GetAsync("/api/statistics/export/passwords")).StatusCode.ShouldBe(HttpStatusCode.NotFound);

        var wrong = await _owner.GetAsync("/api/statistics?from=2026-10-05&to=2026-10-01");
        wrong.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await wrong.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("fields").GetProperty("range").GetString()
            .ShouldBe("The start date is after the end date.");

        var content = await _owner.GetStringAsync($"/api/export/content?bot={_botId}");
        content.ShouldContain($"Interstellar (2014),{_content.Code},https://t.me/night_owl_bot?start={_content.Code},night_owl_bot,video");
        var users = await _owner.GetStringAsync("/api/export/users");
        users.ShouldContain("901,Omid,");
        users.ShouldContain($"{_content.Code}-post1");
        foreach (var list in new[] { "campaigns", "orders", "payments" })
            (await _owner.GetAsync($"/api/export/{list}")).StatusCode.ShouldBe(HttpStatusCode.OK, list);

        var audited = await _api.DbAsync(db => db.AuditLog.AsNoTracking().Where(a => a.Action.StartsWith("export.")).Select(a => a.Action).ToListAsync());
        audited.ShouldContain("export.users");
        audited.ShouldContain("export.statistics.days");

        // Signed out, nothing exports.
        var stranger = _api.CreateClient();
        (await stranger.GetAsync("/api/export/users")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await stranger.GetAsync("/api/statistics")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task The_janitor_keeps_events_until_they_are_rolled_up()
    {
        await SendAsync(Updates.Start(Kian, "Kian"));
        _api.Clock.Advance(TimeSpan.FromDays(100));
        var janitor = ActivatorUtilities.CreateInstance<SponsorBot.Host.Features.Queue.Janitor>(_api.Services);

        await janitor.SweepAsync(CancellationToken.None);
        (await _api.DbAsync(db => db.StatEvents.CountAsync())).ShouldBeGreaterThan(0); // not rolled up yet

        await RollUpAsync();
        await janitor.SweepAsync(CancellationToken.None);
        (await _api.DbAsync(db => db.StatEvents.CountAsync())).ShouldBe(0);
        // The counts outlive them. (A hundred days on, the session is long over: sign in again.)
        (await _api.SignInAsync(_owner)).EnsureSuccessStatusCode();
        var stats = await _owner.GetFromJsonAsync<JsonElement>($"/api/statistics?bot={_botId}&from=2026-10-01&to=2026-10-31");
        Total(stats, "newUsers").ShouldBe(2);
        Total(stats, "active").ShouldBe(2);
    }
}
