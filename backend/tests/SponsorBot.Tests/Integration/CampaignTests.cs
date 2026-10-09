using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SponsorBot.Core.Gating;
using SponsorBot.Core.Library;
using SponsorBot.Host.Features.Campaigns;
using SponsorBot.Telegram.Fake;

namespace SponsorBot.Tests.Integration;

/// <summary>Phase 5 end to end: campaigns in the gate, credited joins and leaves, the clock, the watchdog, the report.</summary>
public class CampaignTests : IAsyncLifetime
{
    private readonly ApiFactory _api = new();
    private HttpClient _owner = null!;
    private Guid _botId;
    private string _token = null!;
    private const long Uploader = 500;
    private const long Visitor = 900;
    private const long Sponsor = -1002000000001; // public, @sponsor_one

    public async Task InitializeAsync()
    {
        await _api.InitializeAsync();
        _owner = await _api.SetUpAsync();
        _token = _api.Telegram.AddBot("night_owl_bot", "Night Owl Films");
        var response = await _owner.PostAsJsonAsync("/api/bots", new { token = _token, mode = "polling" });
        _botId = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        _api.Telegram.AddChat(Sponsor, "Sponsor One", "sponsor_one", members: 900);
        _api.Telegram.MakeAdmin(_token, Sponsor);
    }

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    private FakeBot Bot => _api.Telegram.Bot(_token);

    private IEnumerable<FakeSent> SentTo(long chat) => Bot.Sent.Where(s => s.Payload["chat_id"]?.GetValue<long>() == chat);

    private static JsonArray Keyboard(FakeSent sent) => sent.Payload["reply_markup"]!["inline_keyboard"]!.AsArray();

    private Task<int> TickAsync() => _api.Services.GetRequiredService<CampaignClock>().TickAsync(CancellationToken.None);

    private async Task<Content> UploadAsync(string fileId = "VID1", string? category = null)
    {
        if (!await _api.DbAsync(db => db.Uploaders.AnyAsync()))
        {
            var invite = await (await _owner.PostAsync($"/api/bots/{_botId}/uploaders/invite", null)).Content.ReadFromJsonAsync<JsonElement>();
            _api.Telegram.QueueUpdate(_token, Updates.Start(Uploader, "Ramin", payload: $"up_{invite.GetProperty("code").GetString()}"));
            await ApiFactory.Eventually(async () => await _api.DbAsync(db => db.Uploaders.AnyAsync()), "the uploader");
        }
        var before = await _api.DbAsync(db => db.Contents.CountAsync());
        _api.Telegram.QueueUpdate(_token, Updates.File(Uploader, "Ramin", "video", fileId, "A film"));
        await ApiFactory.Eventually(async () => await _api.DbAsync(db => db.Contents.CountAsync()) > before, "the upload");
        var content = await _api.DbAsync(db => db.Contents.AsNoTracking().FirstAsync(c => c.Items.Any(i => i.FileId == fileId)));
        if (category is not null)
            (await _owner.PutAsJsonAsync($"/api/content/{content.Id}", new { category })).EnsureSuccessStatusCode();
        return content;
    }

    private async Task<JsonElement> CreateAsync(object body)
    {
        var response = await _owner.PostAsJsonAsync("/api/campaigns", body);
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private Task<JsonElement> CampaignAsync(Guid id) => _owner.GetFromJsonAsync<JsonElement>($"/api/campaigns/{id}");

    private static Guid Id(JsonElement row) => row.GetProperty("id").GetGuid();

    /// <summary>Opens the link; returns the gate message, or null when the content came straight away.</summary>
    private async Task<FakeSent?> OpenAsync(string code, long visitor)
    {
        var before = SentTo(visitor).Count();
        _api.Telegram.QueueUpdate(_token, Updates.Start(visitor, "Someone", payload: code));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(visitor).Count() > before), $"an answer to {visitor}");
        await Task.Delay(150);
        return SentTo(visitor).Skip(before).FirstOrDefault(s => s.Payload["reply_markup"] is not null);
    }

    private async Task WaitForAsync(Guid id, Func<JsonElement, bool> condition, string what) =>
        await ApiFactory.Eventually(async () => condition((await CampaignAsync(id)).GetProperty("campaign")), what);

    [Fact]
    public async Task A_campaign_puts_the_sponsor_in_the_gate_and_counts_each_person_once()
    {
        var content = await UploadAsync();
        var row = await CreateAsync(new { name = "Sponsor One · October", query = "@sponsor_one", bots = new[] { _botId }, target = 3, price = 120m, currency = "USDT" });
        row.GetProperty("status").GetString().ShouldBe("running");
        var link = row.GetProperty("bots")[0].GetProperty("link").GetString()!;
        link.ShouldStartWith("https://t.me/+");
        Bot.Calls.Last(c => c.Method == "createChatInviteLink").Payload["name"]!.GetValue<string>().ShouldBe("Sponsor One · October");

        var gate = (await OpenAsync(content.Code, Visitor)).ShouldNotBeNull();
        Keyboard(gate)[0]![0]!["url"]!.GetValue<string>().ShouldBe(link);

        // Joined through the campaign's link, then got through the gate: one join, not two.
        _api.Telegram.SetMember(Sponsor, Visitor, "member");
        _api.Telegram.QueueUpdate(_token, Updates.ChatMember(Sponsor, Visitor, "left", "member", inviteLink: link));
        await WaitForAsync(Id(row), c => c.GetProperty("joins").GetInt32() == 1, "the join");
        var data = Keyboard(gate)[^1]![0]!["callback_data"]!.GetValue<string>();
        _api.Telegram.QueueUpdate(_token, Updates.Callback(Visitor, "Someone", gate.MessageId, data));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(Visitor).Any(s => s.Method == "sendVideo")), "the delivery");
        (await CampaignAsync(Id(row))).GetProperty("campaign").GetProperty("joins").GetInt32().ShouldBe(1);

        // Leaving and coming back.
        _api.Telegram.QueueUpdate(_token, Updates.ChatMember(Sponsor, Visitor, "member", "left"));
        await WaitForAsync(Id(row), c => c.GetProperty("left").GetInt32() == 1, "the leave");
        _api.Telegram.QueueUpdate(_token, Updates.ChatMember(Sponsor, Visitor, "left", "member", inviteLink: link));
        await WaitForAsync(Id(row), c => c.GetProperty("left").GetInt32() == 0, "the return");

        // A join through another link isn't the campaign's.
        _api.Telegram.QueueUpdate(_token, Updates.ChatMember(Sponsor, 950, "left", "member", inviteLink: "https://t.me/+someoneelse"));
        _api.Telegram.QueueUpdate(_token, Updates.ChatMember(Sponsor, 901, "left", "member", inviteLink: link));
        _api.Telegram.QueueUpdate(_token, Updates.ChatMember(Sponsor, 902, "left", "member", inviteLink: link));
        await WaitForAsync(Id(row), c => c.GetProperty("status").GetString() == "finished", "the target");
        var done = (await CampaignAsync(Id(row))).GetProperty("campaign");
        done.GetProperty("joins").GetInt32().ShouldBe(3);
        done.GetProperty("finishedFor").GetString().ShouldBe("target");

        // The clock revokes its link, and the sponsor leaves the gate.
        await TickAsync();
        Bot.Calls.Any(c => c.Method == "revokeChatInviteLink" && c.Payload["invite_link"]!.GetValue<string>() == link).ShouldBeTrue();
        (await OpenAsync(content.Code, 903)).ShouldBeNull();
        SentTo(903).Any(s => s.Method == "sendVideo").ShouldBeTrue();

        var list = await _owner.GetFromJsonAsync<JsonElement>("/api/campaigns?state=all");
        list.GetProperty("summary").GetProperty("booked")[0].GetProperty("amount").GetDecimal().ShouldBe(120m);
        var detail = await CampaignAsync(Id(row));
        detail.GetProperty("via").EnumerateArray().Single().GetProperty("via").GetString().ShouldBe("link");
        detail.GetProperty("retention").GetProperty("stillIn").GetInt32().ShouldBe(3);
    }

    [Fact]
    public async Task Scheduled_campaigns_start_and_end_on_time()
    {
        var content = await UploadAsync();
        var now = _api.Clock.GetUtcNow();
        var row = await CreateAsync(new { name = "Next week", query = "@sponsor_one", bots = new[] { _botId }, startsAt = now.AddHours(1), endsAt = now.AddDays(2) });
        row.GetProperty("status").GetString().ShouldBe("scheduled");
        row.GetProperty("bots")[0].GetProperty("link").ValueKind.ShouldBe(JsonValueKind.Null);

        (await OpenAsync(content.Code, Visitor)).ShouldBeNull(); // not in the gate before it starts

        _api.Clock.Advance(TimeSpan.FromHours(1));
        (await TickAsync()).ShouldBe(1);
        var running = (await CampaignAsync(Id(row))).GetProperty("campaign");
        running.GetProperty("status").GetString().ShouldBe("running");
        running.GetProperty("expected").ValueKind.ShouldBe(JsonValueKind.Null); // no target: nothing to pace against
        (await OpenAsync(content.Code, 901)).ShouldNotBeNull();

        _api.Clock.Advance(TimeSpan.FromDays(2));
        await TickAsync();
        var over = (await CampaignAsync(Id(row))).GetProperty("campaign");
        over.GetProperty("status").GetString().ShouldBe("finished");
        over.GetProperty("finishedFor").GetString().ShouldBe("endDate");
    }

    [Fact]
    public async Task Losing_admin_rights_pauses_it_and_getting_them_back_resumes_it()
    {
        var row = await CreateAsync(new { name = "Watchdog", query = "@sponsor_one", bots = new[] { _botId }, target = 100 });

        _api.Telegram.RemoveAdmin(_token, Sponsor);
        _api.Telegram.QueueUpdate(_token, Updates.MyChatMember(Sponsor, "channel", Bot.Id, "administrator", "left", Uploader, "Sponsor One"));
        await ApiFactory.Eventually(async () =>
            await _api.DbAsync(db => db.Channels.AnyAsync(c => c.Health == ChannelHealth.NotAdmin)), "the lost rights");
        await TickAsync();
        var paused = (await CampaignAsync(Id(row))).GetProperty("campaign");
        paused.GetProperty("status").GetString().ShouldBe("paused");
        paused.GetProperty("pausedFor").GetString().ShouldBe("lostRights");
        (await _owner.GetFromJsonAsync<JsonElement>("/api/campaigns/attention")).GetProperty("count").GetInt32().ShouldBe(1);
        (await _owner.PostAsync($"/api/campaigns/{Id(row)}/resume", null)).StatusCode.ShouldBe(HttpStatusCode.BadRequest);

        _api.Telegram.MakeAdmin(_token, Sponsor);
        _api.Telegram.QueueUpdate(_token, Updates.MyChatMember(Sponsor, "channel", Bot.Id, "left", "administrator", Uploader, "Sponsor One",
            new JsonObject { ["can_invite_users"] = true, ["can_post_messages"] = true, ["can_delete_messages"] = true }));
        await ApiFactory.Eventually(async () =>
            await _api.DbAsync(db => db.Channels.AnyAsync(c => c.Health == ChannelHealth.Ready)), "the rights back");
        await TickAsync();
        (await CampaignAsync(Id(row))).GetProperty("campaign").GetProperty("status").GetString().ShouldBe("running");
        (await _owner.GetFromJsonAsync<JsonElement>("/api/campaigns/attention")).GetProperty("count").GetInt32().ShouldBe(0);
    }

    [Fact]
    public async Task The_owner_pauses_resumes_stops_and_frees_the_channel()
    {
        var content = await UploadAsync();
        var bad = await _owner.PostAsJsonAsync("/api/campaigns", new { name = "", query = "@sponsor_one", bots = new[] { _botId }, target = 0, currency = "BTC" });
        bad.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var fields = (await bad.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("fields");
        fields.GetProperty("name").GetString().ShouldNotBeNull();
        fields.GetProperty("target").GetString().ShouldNotBeNull();
        fields.GetProperty("price").GetString().ShouldNotBeNull();
        var endless = await _owner.PostAsJsonAsync("/api/campaigns", new { name = "x", query = "@sponsor_one", bots = new[] { _botId } });
        (await endless.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("fields").GetProperty("endsAt").GetString()!
            .ShouldContain("end date, a join target");

        var row = await CreateAsync(new { name = "Manual", query = "@sponsor_one", bots = new[] { _botId }, target = 50 });
        var twice = await _owner.PostAsJsonAsync("/api/campaigns", new { name = "Again", query = "@sponsor_one", bots = new[] { _botId }, target = 10 });
        twice.StatusCode.ShouldBe(HttpStatusCode.Conflict);

        (await _owner.PostAsync($"/api/campaigns/{Id(row)}/pause", null)).EnsureSuccessStatusCode();
        (await OpenAsync(content.Code, Visitor)).ShouldBeNull();
        (await _owner.PostAsync($"/api/campaigns/{Id(row)}/resume", null)).EnsureSuccessStatusCode();
        (await OpenAsync(content.Code, 901)).ShouldNotBeNull();

        var stopped = await (await _owner.PostAsync($"/api/campaigns/{Id(row)}/stop", null)).Content.ReadFromJsonAsync<JsonElement>();
        stopped.GetProperty("finishedFor").GetString().ShouldBe("stopped");
        (await OpenAsync(content.Code, 902)).ShouldBeNull();

        // Over, the channel stays listed but out of the gate, until the owner keeps it for good.
        var channels = await _owner.GetFromJsonAsync<JsonElement>($"/api/channels?bot={_botId}");
        var channel = channels.GetProperty("channels")[0];
        channel.GetProperty("campaign").GetProperty("status").GetString().ShouldBe("finished");
        (await _owner.PutAsJsonAsync($"/api/channels/{Id(channel)}", new { detach = true })).EnsureSuccessStatusCode();
        (await OpenAsync(content.Code, 904)).ShouldNotBeNull();

        // And a new campaign can take it again.
        await CreateAsync(new { name = "Round two", query = "@sponsor_one", bots = new[] { _botId }, target = 10 });
    }

    [Fact]
    public async Task Daily_caps_and_categories_decide_where_it_shows()
    {
        var series = await UploadAsync("VID1", "Series");
        var movie = await UploadAsync("VID2", "Movies");
        var row = await CreateAsync(new { name = "Movies only", query = "@sponsor_one", bots = new[] { _botId }, target = 100, dailyCap = 1, categories = new[] { "Movies" } });
        var link = row.GetProperty("bots")[0].GetProperty("link").GetString()!;

        (await OpenAsync(series.Code, Visitor)).ShouldBeNull();
        (await OpenAsync(movie.Code, 901)).ShouldNotBeNull();

        _api.Telegram.QueueUpdate(_token, Updates.ChatMember(Sponsor, 901, "left", "member", inviteLink: link));
        await WaitForAsync(Id(row), c => c.GetProperty("joinsToday").GetInt32() == 1, "today's join");
        (await OpenAsync(movie.Code, 902)).ShouldBeNull(); // today's cap is reached

        _api.Clock.Advance(TimeSpan.FromDays(1));
        (await OpenAsync(movie.Code, 903)).ShouldNotBeNull();
    }

    [Fact]
    public async Task The_sponsor_report_is_public_private_and_shows_retention()
    {
        var row = await CreateAsync(new { name = "Report me", query = "@sponsor_one", bots = new[] { _botId }, target = 10, endsAt = _api.Clock.GetUtcNow().AddDays(10) });
        var link = row.GetProperty("bots")[0].GetProperty("link").GetString()!;
        foreach (var user in new long[] { 901, 902, 903 })
            _api.Telegram.QueueUpdate(_token, Updates.ChatMember(Sponsor, user, "left", "member", inviteLink: link));
        await WaitForAsync(Id(row), c => c.GetProperty("joins").GetInt32() == 3, "three joins");

        // One of them leaves after half a day; the report is read a day and a half in.
        _api.Clock.Advance(TimeSpan.FromHours(12));
        _api.Telegram.QueueUpdate(_token, Updates.ChatMember(Sponsor, 903, "member", "left"));
        await WaitForAsync(Id(row), c => c.GetProperty("left").GetInt32() == 1, "the leave");
        _api.Clock.Advance(TimeSpan.FromDays(1));

        var stranger = _api.CreateClient();
        var path = row.GetProperty("reportPath").GetString()!;
        var token = path["/r/".Length..];
        var report = await stranger.GetFromJsonAsync<JsonElement>($"/api/reports/{token}");
        report.GetProperty("workspace").GetString().ShouldBe("Night Owl Media");
        report.GetProperty("channelTitle").GetString().ShouldBe("Sponsor One");
        report.GetProperty("joins").GetInt32().ShouldBe(3);
        report.GetProperty("target").GetInt32().ShouldBe(10);
        report.GetProperty("expected").GetInt32().ShouldBe(2); // 1.5 of 10 days gone, of a 10-join target
        report.GetProperty("retention").GetProperty("joined1").GetInt32().ShouldBe(3);
        report.GetProperty("retention").GetProperty("stayed1").GetInt32().ShouldBe(2);
        report.GetProperty("joinsByDay").EnumerateArray().Sum(d => d.GetProperty("count").GetInt32()).ShouldBe(3);
        report.TryGetProperty("price", out _).ShouldBeFalse();
        report.TryGetProperty("bots", out _).ShouldBeFalse();
        (await stranger.GetAsync("/api/reports/nottherighttoken000000000")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await stranger.GetAsync("/api/campaigns")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);

        var fresh = await (await _owner.PostAsync($"/api/campaigns/{Id(row)}/report-link", null)).Content.ReadFromJsonAsync<JsonElement>();
        fresh.GetProperty("reportPath").GetString().ShouldNotBe(path);
        (await stranger.GetAsync($"/api/reports/{token}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Join_requests_count_as_joined_where_the_channel_takes_them()
    {
        var content = await UploadAsync();
        var row = await CreateAsync(new { name = "Requests", query = "@sponsor_one", bots = new[] { _botId }, target = 10 });
        var channelId = row.GetProperty("bots")[0].GetProperty("channelId").GetGuid();

        var switched = await _owner.PutAsJsonAsync($"/api/channels/{channelId}", new { countRequests = true });
        switched.StatusCode.ShouldBe(HttpStatusCode.OK, await switched.Content.ReadAsStringAsync());
        Bot.Calls.Where(c => c.Method == "createChatInviteLink").TakeLast(2)
            .ShouldAllBe(c => c.Payload["creates_join_request"]!.GetValue<bool>());
        var link = (await CampaignAsync(Id(row))).GetProperty("campaign").GetProperty("bots")[0].GetProperty("link").GetString()!;

        var gate = (await OpenAsync(content.Code, Visitor)).ShouldNotBeNull();
        Keyboard(gate)[0]![0]!["url"]!.GetValue<string>().ShouldBe(link);
        _api.Telegram.QueueUpdate(_token, Updates.JoinRequest(Sponsor, Visitor, "Sara", link));
        await WaitForAsync(Id(row), c => c.GetProperty("joins").GetInt32() == 1, "the request to count");

        var data = Keyboard(gate)[^1]![0]!["callback_data"]!.GetValue<string>();
        _api.Telegram.QueueUpdate(_token, Updates.Callback(Visitor, "Sara", gate.MessageId, data));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(Visitor).Any(s => s.Method == "sendVideo")), "the delivery");
        (await CampaignAsync(Id(row))).GetProperty("via")[0].GetProperty("via").GetString().ShouldBe("request");
    }
}
