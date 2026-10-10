using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Gating;
using SponsorBot.Core.Library;
using SponsorBot.Telegram.Fake;

namespace SponsorBot.Tests.Integration;

/// <summary>Phase 4 end to end: adding channels, the gate itself, its texts and settings, re-gating, lost rights.</summary>
public class GateFlowTests : IAsyncLifetime
{
    private readonly ApiFactory _api = new();
    private HttpClient _owner = null!;
    private Guid _botId;
    private string _token = null!;
    private const long Uploader = 500;
    private const long Visitor = 900;
    private const long Cinema = -1001000000001; // public, @cinema_club
    private const long Facts = -1001000000002;  // private
    private const long Trailers = -1001000000003; // public, @daily_trailers

    public async Task InitializeAsync()
    {
        await _api.InitializeAsync();
        _owner = await _api.SetUpAsync();
        _token = _api.Telegram.AddBot("night_owl_bot", "Night Owl Films");
        var response = await _owner.PostAsJsonAsync("/api/bots", new { token = _token, mode = "polling" });
        _botId = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();

        _api.Telegram.AddChat(Cinema, "Cinema Club", "cinema_club", members: 5400, withPhoto: true);
        _api.Telegram.AddChat(Facts, "Film Facts");
        _api.Telegram.AddChat(Trailers, "Daily Trailers", "daily_trailers");
    }

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    private FakeBot Bot => _api.Telegram.Bot(_token);

    private IEnumerable<FakeSent> SentTo(long chat) => Bot.Sent.Where(s => s.Payload["chat_id"]?.GetValue<long>() == chat);

    private static string Text(FakeSent sent) => sent.Payload["text"]?.GetValue<string>() ?? "";

    private static JsonArray Keyboard(FakeSent sent) => sent.Payload["reply_markup"]!["inline_keyboard"]!.AsArray();

    private async Task<JsonElement> AddChannelAsync(string query)
    {
        var response = await _owner.PostAsJsonAsync("/api/channels", new { query, bots = new[] { _botId } });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync() + Environment.NewLine +
            string.Join(Environment.NewLine, _api.Logs.Where(l => l.StartsWith("Error", StringComparison.Ordinal))));
        return (await response.Content.ReadFromJsonAsync<JsonElement>())[0];
    }

    private async Task<Content> UploadAsync()
    {
        var invite = await (await _owner.PostAsync($"/api/bots/{_botId}/uploaders/invite", null)).Content.ReadFromJsonAsync<JsonElement>();
        _api.Telegram.QueueUpdate(_token, Updates.Start(Uploader, "Ramin", payload: $"up_{invite.GetProperty("code").GetString()}"));
        await ApiFactory.Eventually(async () => await _api.DbAsync(db => db.Uploaders.AnyAsync()), "the uploader");
        _api.Telegram.QueueUpdate(_token, Updates.File(Uploader, "Ramin", "video", "VID1", "Interstellar (2014)"));
        await ApiFactory.Eventually(async () => await _api.DbAsync(db => db.Contents.AnyAsync()), "the upload");
        return await _api.DbAsync(db => db.Contents.AsNoTracking().SingleAsync());
    }

    /// <summary>The visitor opens the link; returns the gate message once it's there.</summary>
    private async Task<FakeSent> OpenGateAsync(string code, long visitor = Visitor, string name = "Sara")
    {
        var before = SentTo(visitor).Count(s => s.Payload["reply_markup"] is not null);
        _api.Telegram.QueueUpdate(_token, Updates.Start(visitor, name, payload: code));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(visitor).Count(s => s.Payload["reply_markup"] is not null) > before),
            "the gate");
        return SentTo(visitor).Last(s => s.Payload["reply_markup"] is not null);
    }

    private async Task TapJoinedAsync(FakeSent gate, Func<bool> until, string what, long visitor = Visitor)
    {
        var data = Keyboard(gate)[^1]![0]!["callback_data"]!.GetValue<string>();
        _api.Telegram.QueueUpdate(_token, Updates.Callback(visitor, "Sara", gate.MessageId, data));
        await ApiFactory.Eventually(() => Task.FromResult(until()), what);
    }

    private int Answers => Bot.Sent.Count(s => s.Method == "answerCallbackQuery");

    [Fact]
    public async Task Adding_a_channel_checks_the_bots_rights_and_makes_it_an_invite_link()
    {
        _api.Telegram.MakeAdmin(_token, Cinema);

        var inspect = await _owner.PostAsJsonAsync("/api/channels/inspect", new { query = "https://t.me/cinema_club", bots = new[] { _botId } });
        var found = await inspect.Content.ReadFromJsonAsync<JsonElement>();
        found.GetProperty("title").GetString().ShouldBe("Cinema Club");
        found.GetProperty("memberCount").GetInt32().ShouldBe(5400);
        found.GetProperty("bots")[0].GetProperty("health").GetString().ShouldBe("ready");
        found.GetProperty("bots")[0].GetProperty("canInviteUsers").GetBoolean().ShouldBeTrue();

        var notAdmin = await (await _owner.PostAsJsonAsync("/api/channels/inspect", new { query = "@daily_trailers", bots = new[] { _botId } }))
            .Content.ReadFromJsonAsync<JsonElement>();
        notAdmin.GetProperty("bots")[0].GetProperty("health").GetString().ShouldBe("notAdmin");

        var row = await AddChannelAsync("@cinema_club");
        row.GetProperty("health").GetString().ShouldBe("ready");
        row.GetProperty("inviteLink").GetString()!.ShouldStartWith("https://t.me/+");
        row.GetProperty("joinUrl").GetString().ShouldBe(row.GetProperty("inviteLink").GetString());
        row.GetProperty("hasPhoto").GetBoolean().ShouldBeTrue();
        (await _owner.GetAsync($"/api/channels/{row.GetProperty("id").GetGuid()}/photo")).StatusCode.ShouldBe(HttpStatusCode.OK);

        var again = await _owner.PostAsJsonAsync("/api/channels", new { query = "@cinema_club", bots = new[] { _botId } });
        again.StatusCode.ShouldBe(HttpStatusCode.Conflict);

        var invite = await _owner.PostAsJsonAsync("/api/channels/inspect", new { query = "https://t.me/+AbCdEf", bots = new[] { _botId } });
        invite.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await invite.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("fields").GetProperty("query").GetString()!
            .ShouldContain("private invite links");

        var unknown = await _owner.PostAsJsonAsync("/api/channels/inspect", new { query = "@nobody_here", bots = new[] { _botId } });
        unknown.StatusCode.ShouldBe(HttpStatusCode.NotFound);

        // Private channels by id, where the bot is an admin, also get an invite link: that's their only way in.
        _api.Telegram.MakeAdmin(_token, Facts);
        var facts = await AddChannelAsync(Facts.ToString());
        facts.GetProperty("health").GetString().ShouldBe("ready");
        facts.GetProperty("joinUrl").GetString()!.ShouldStartWith("https://t.me/+");

        var list = await _owner.GetFromJsonAsync<JsonElement>($"/api/channels?bot={_botId}");
        list.GetProperty("channels").EnumerateArray().Select(c => c.GetProperty("title").GetString()).ShouldBe(["Cinema Club", "Film Facts"]);
    }

    [Fact]
    public async Task The_gate_shows_only_what_is_missing_and_lets_people_through_once_they_join()
    {
        _api.Telegram.MakeAdmin(_token, Cinema);
        _api.Telegram.MakeAdmin(_token, Facts);
        await AddChannelAsync("@cinema_club");
        var facts = await AddChannelAsync(Facts.ToString());
        var content = await UploadAsync();
        _api.Telegram.SetMember(Cinema, Visitor, "member");

        var gate = await OpenGateAsync($"{content.Code}-post1");
        Text(gate).ShouldContain("Interstellar (2014)");
        var keyboard = Keyboard(gate);
        keyboard.Count.ShouldBe(2); // Film Facts, then "I've joined"
        keyboard[0]![0]!["text"]!.GetValue<string>().ShouldBe("Join Film Facts");
        keyboard[0]![0]!["url"]!.GetValue<string>().ShouldBe(facts.GetProperty("joinUrl").GetString());
        keyboard[1]![0]!["callback_data"]!.GetValue<string>().ShouldStartWith("gate:");
        SentTo(Visitor).Any(s => s.Method == "sendVideo").ShouldBeFalse();

        // Too early: a pop-up names what's missing, and nothing is delivered.
        await TapJoinedAsync(gate, () => Answers >= 1, "the first answer");
        var early = Bot.Sent.Last(s => s.Method == "answerCallbackQuery");
        early.Payload["show_alert"]!.GetValue<bool>().ShouldBeTrue();
        early.Payload["text"]!.GetValue<string>().ShouldContain("Film Facts");
        SentTo(Visitor).Any(s => s.Method is "sendVideo" or "editMessageReplyMarkup").ShouldBeFalse();

        _api.Telegram.SetMember(Facts, Visitor, "member");
        await TapJoinedAsync(gate, () => SentTo(Visitor).Any(s => s.Method == "sendVideo"), "the delivery");
        var closed = SentTo(Visitor).Single(s => s.Method == "deleteMessage");
        closed.Payload["message_id"]!.GetValue<long>().ShouldBe(gate.MessageId);
        SentTo(Visitor).Single(s => s.Method == "sendVideo").Payload["video"]!.GetValue<string>().ShouldBe("VID1");

        var passed = await _api.DbAsync(db => db.Gates.AsNoTracking().SingleAsync());
        passed.PassedAt.ShouldNotBeNull();
        passed.Checks.ShouldBe(2);
        var join = await _api.DbAsync(db => db.ChannelJoins.AsNoTracking().SingleAsync());
        join.ChannelId.ShouldBe(facts.GetProperty("id").GetGuid());
        (await _api.DbAsync(db => db.Deliveries.AsNoTracking().SingleAsync())).Source.ShouldBe("post1");

        // A late extra tap is answered, and doesn't deliver twice.
        var answers = Answers;
        await TapJoinedAsync(gate, () => Answers > answers, "the late answer");
        await Task.Delay(300);
        SentTo(Visitor).Count(s => s.Method == "sendVideo").ShouldBe(1);

        var row = await _owner.GetFromJsonAsync<JsonElement>($"/api/channels/{facts.GetProperty("id").GetGuid()}");
        row.GetProperty("channel").GetProperty("joinsTotal").GetInt32().ShouldBe(1);
        row.GetProperty("channel").GetProperty("shownWeek").GetInt32().ShouldBe(1);
        var overview = await _owner.GetFromJsonAsync<JsonElement>($"/api/overview?bot={_botId}");
        overview.GetProperty("joinsToday").GetInt32().ShouldBe(1);
        overview.GetProperty("gateChannels").GetInt32().ShouldBe(2);
    }

    [Fact]
    public async Task The_gate_message_shrinks_as_channels_are_joined()
    {
        _api.Telegram.MakeAdmin(_token, Cinema);
        _api.Telegram.MakeAdmin(_token, Trailers);
        await AddChannelAsync("@cinema_club");
        await AddChannelAsync("@daily_trailers");
        var content = await UploadAsync();

        var gate = await OpenGateAsync(content.Code);
        Keyboard(gate).Count.ShouldBe(3);

        _api.Telegram.SetMember(Cinema, Visitor, "member");
        await TapJoinedAsync(gate, () => SentTo(Visitor).Any(s => s.Method == "editMessageReplyMarkup"), "the edit");
        var edit = SentTo(Visitor).Single(s => s.Method == "editMessageReplyMarkup");
        edit.Payload["message_id"]!.GetValue<long>().ShouldBe(gate.MessageId);
        var rows = edit.Payload["reply_markup"]!["inline_keyboard"]!.AsArray();
        rows.Count.ShouldBe(2);
        rows[0]![0]!["text"]!.GetValue<string>().ShouldBe("Join Daily Trailers");
    }

    [Fact]
    public async Task People_already_in_every_channel_and_ungated_content_skip_the_gate()
    {
        _api.Telegram.MakeAdmin(_token, Cinema);
        await AddChannelAsync("@cinema_club");
        var content = await UploadAsync();
        _api.Telegram.SetMember(Cinema, Visitor, "member");

        _api.Telegram.QueueUpdate(_token, Updates.Start(Visitor, "Sara", payload: content.Code));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(Visitor).Any(s => s.Method == "sendVideo")), "the straight delivery");
        (await _api.DbAsync(db => db.Gates.CountAsync())).ShouldBe(0);

        // A stranger meets the gate until the content is taken out of it.
        await OpenGateAsync(content.Code, visitor: 901, name: "Leo");
        (await _owner.PutAsJsonAsync($"/api/content/{content.Id}", new { gated = false })).EnsureSuccessStatusCode();
        _api.Telegram.QueueUpdate(_token, Updates.Start(901, "Leo", payload: content.Code));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(901).Any(s => s.Method == "sendVideo")), "the ungated delivery");

        // Same with the bot's gate switched off.
        (await _owner.PutAsJsonAsync($"/api/content/{content.Id}", new { gated = true })).EnsureSuccessStatusCode();
        (await _owner.PutAsJsonAsync($"/api/bots/{_botId}/gate",
            new { gateOn = false, perVisit = (int?)null, order = "inOrder", regate = "off", regateHours = 24 })).EnsureSuccessStatusCode();
        _api.Telegram.QueueUpdate(_token, Updates.Start(902, "Mina", payload: content.Code));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(902).Any(s => s.Method == "sendVideo")), "delivery with the gate off");
    }

    [Fact]
    public async Task Channels_per_visit_rotate_while_pinned_ones_always_show()
    {
        foreach (var chat in new[] { Cinema, Facts, Trailers }) _api.Telegram.MakeAdmin(_token, chat);
        var cinema = await AddChannelAsync("@cinema_club");
        await AddChannelAsync(Facts.ToString());
        await AddChannelAsync("@daily_trailers");
        var content = await UploadAsync();

        (await _owner.PutAsJsonAsync($"/api/channels/{cinema.GetProperty("id").GetGuid()}", new { pinned = true })).EnsureSuccessStatusCode();
        var bad = await _owner.PutAsJsonAsync($"/api/bots/{_botId}/gate", new { gateOn = true, perVisit = 0, order = "spread", regate = "off", regateHours = 24 });
        bad.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await _owner.PutAsJsonAsync($"/api/bots/{_botId}/gate",
            new { gateOn = true, perVisit = 1, order = "spread", regate = "off", regateHours = 24 })).EnsureSuccessStatusCode();

        var seen = new HashSet<string>();
        for (var visitor = 1000L; visitor < 1012; visitor++)
        {
            var gate = await OpenGateAsync(content.Code, visitor, "V");
            var labels = Keyboard(gate).Take(Keyboard(gate).Count - 1).Select(r => r![0]!["text"]!.GetValue<string>()).ToList();
            labels.Count.ShouldBe(2);
            labels[0].ShouldBe("Join Cinema Club");
            seen.Add(labels[1]);
        }
        seen.ShouldBe(["Join Film Facts", "Join Daily Trailers"], ignoreOrder: true);

        // Switched off, a channel stays listed but nobody has to join it.
        (await _owner.PutAsJsonAsync($"/api/channels/{cinema.GetProperty("id").GetGuid()}", new { inGate = false })).EnsureSuccessStatusCode();
        var later = await OpenGateAsync(content.Code, 2000, "W");
        Keyboard(later).Count.ShouldBe(2);
    }

    [Fact]
    public async Task Texts_and_button_labels_are_the_owners()
    {
        _api.Telegram.MakeAdmin(_token, Cinema);
        var cinema = await AddChannelAsync("@cinema_club");
        var content = await UploadAsync();

        var broken = await _owner.PutAsJsonAsync($"/api/bots/{_botId}/texts", new { texts = new Dictionary<string, string> { ["gate"] = "<b>oops" } });
        broken.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await broken.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("fields").GetProperty("gate").GetString()!.ShouldContain("never closed");

        var saved = await _owner.PutAsJsonAsync($"/api/bots/{_botId}/texts", new
        {
            texts = new Dictionary<string, string>
            {
                ["gate"] = "سلام {first_name}! برای <b>{title}</b> عضو شو",
                ["joined_button"] = "عضو شدم ✅",
            },
        });
        saved.StatusCode.ShouldBe(HttpStatusCode.OK);
        var texts = await saved.Content.ReadFromJsonAsync<JsonElement>();
        texts.EnumerateArray().Single(t => t.GetProperty("key").GetString() == "gate").GetProperty("custom").GetBoolean().ShouldBeTrue();

        var label = await _owner.PutAsJsonAsync($"/api/channels/{cinema.GetProperty("id").GetGuid()}", new { buttonText = "📺 {channel}" });
        label.StatusCode.ShouldBe(HttpStatusCode.OK);

        var gate = await OpenGateAsync(content.Code);
        Text(gate).ShouldBe("سلام Sara! برای <b>Interstellar (2014)</b> عضو شو");
        Keyboard(gate)[0]![0]!["text"]!.GetValue<string>().ShouldBe("📺 Cinema Club");
        Keyboard(gate)[1]![0]!["text"]!.GetValue<string>().ShouldBe("عضو شدم ✅");

        // Back to the default by sending it empty.
        await _owner.PutAsJsonAsync($"/api/bots/{_botId}/texts", new { texts = new Dictionary<string, string> { ["gate"] = "" } });
        var reset = await _owner.GetFromJsonAsync<JsonElement>($"/api/bots/{_botId}/texts");
        reset.EnumerateArray().Single(t => t.GetProperty("key").GetString() == "gate").GetProperty("custom").GetBoolean().ShouldBeFalse();
    }

    [Fact]
    public async Task Leaving_soon_after_brings_a_reminder_and_can_take_the_files_back()
    {
        _api.Telegram.MakeAdmin(_token, Cinema);
        await AddChannelAsync("@cinema_club");
        var content = await UploadAsync();
        (await _owner.PutAsJsonAsync($"/api/bots/{_botId}/gate",
            new { gateOn = true, perVisit = (int?)null, order = "inOrder", regate = "remove", regateHours = 24 })).EnsureSuccessStatusCode();
        _api.Telegram.SetMember(Cinema, Visitor, "member");

        _api.Telegram.QueueUpdate(_token, Updates.Start(Visitor, "Sara", payload: content.Code));
        await ApiFactory.Eventually(async () =>
            (await _api.DbAsync(db => db.Deliveries.AsNoTracking().SingleOrDefaultAsync()))?.MessageIds.Length == 1, "the delivery");
        var delivered = SentTo(Visitor).Single(s => s.Method == "sendVideo");

        _api.Telegram.SetMember(Cinema, Visitor, "left");
        _api.Telegram.QueueUpdate(_token, Updates.ChatMember(Cinema, Visitor, "member", "left", "Cinema Club"));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(Visitor).Any(s => s.Method == "deleteMessages")), "the files to go");
        var deletion = SentTo(Visitor).Single(s => s.Method == "deleteMessages");
        deletion.Payload["message_ids"]![0]!.GetValue<long>().ShouldBe(delivered.MessageId);
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(Visitor).Any(s => Text(s).Contains("You left"))), "the reminder");
        var reminder = SentTo(Visitor).Single(s => Text(s).Contains("You left"));
        Text(reminder).ShouldContain("were removed");
        Keyboard(reminder)[0]![0]!["text"]!.GetValue<string>().ShouldBe("Join Cinema Club");
        (await _api.DbAsync(db => db.Deliveries.AsNoTracking().SingleAsync())).DeletedAt.ShouldNotBeNull();

        // Coming back to the link now meets the gate again.
        await OpenGateAsync(content.Code);
    }

    [Fact]
    public async Task A_bot_that_loses_its_rights_stops_gating_that_channel()
    {
        _api.Telegram.MakeAdmin(_token, Cinema);
        _api.Telegram.MakeAdmin(_token, Trailers);
        var cinema = await AddChannelAsync("@cinema_club");
        var trailers = await AddChannelAsync("@daily_trailers");
        var content = await UploadAsync();

        // Telegram says so (my_chat_member): the channel leaves the gate at once.
        _api.Telegram.RemoveAdmin(_token, Cinema);
        _api.Telegram.QueueUpdate(_token, Updates.MyChatMember(Cinema, "channel", Bot.Id, "administrator", "left", Uploader, "Cinema Club"));
        await ApiFactory.Eventually(async () =>
            (await _api.DbAsync(db => db.Channels.AsNoTracking().SingleAsync(c => c.Id == cinema.GetProperty("id").GetGuid()))).Health == ChannelHealth.NotAdmin,
            "the channel to be marked");

        // Nobody said so, but the check fails: the channel is marked and the visitor isn't held up by it.
        _api.Telegram.RemoveAdmin(_token, Trailers);
        _api.Telegram.QueueUpdate(_token, Updates.Start(Visitor, "Sara", payload: content.Code));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(Visitor).Any(s => s.Method == "sendVideo")), "the delivery");
        var marked = await _api.DbAsync(db => db.Channels.AsNoTracking().SingleAsync(c => c.Id == trailers.GetProperty("id").GetGuid()));
        marked.Health.ShouldBe(ChannelHealth.NotAdmin);
        marked.HealthDetail.ShouldNotBeNull().ShouldContain("inaccessible");

        // Made admin again and checked from the panel: back in the gate.
        _api.Telegram.MakeAdmin(_token, Trailers);
        var check = await _owner.PostAsync($"/api/channels/{trailers.GetProperty("id").GetGuid()}/check", null);
        (await check.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("health").GetString().ShouldBe("ready");
    }

    [Fact]
    public async Task A_forwarded_post_names_a_private_channel()
    {
        var invite = await (await _owner.PostAsync($"/api/bots/{_botId}/uploaders/invite", null)).Content.ReadFromJsonAsync<JsonElement>();
        _api.Telegram.QueueUpdate(_token, Updates.Start(Uploader, "Ramin", payload: $"up_{invite.GetProperty("code").GetString()}"));
        await ApiFactory.Eventually(async () => await _api.DbAsync(db => db.Uploaders.AnyAsync()), "the uploader");

        var claim = await (await _owner.PostAsync($"/api/bots/{_botId}/channel-claims", null)).Content.ReadFromJsonAsync<JsonElement>();
        var code = claim.GetProperty("code").GetString()!;
        claim.GetProperty("link").GetString().ShouldBe($"https://t.me/night_owl_bot?start=ch_{code}");

        _api.Telegram.QueueUpdate(_token, Updates.Start(Uploader, "Ramin", payload: $"ch_{code}"));
        await ApiFactory.Eventually(async () =>
            (await _owner.GetFromJsonAsync<JsonElement>($"/api/bots/{_botId}/channel-claims/{code}")).GetProperty("opened").GetBoolean(),
            "the link to be opened");

        _api.Telegram.QueueUpdate(_token, Updates.Forwarded(Uploader, "Ramin", Facts, "Film Facts"));
        await ApiFactory.Eventually(async () =>
            (await _owner.GetFromJsonAsync<JsonElement>($"/api/bots/{_botId}/channel-claims/{code}")).GetProperty("chatId").ValueKind == JsonValueKind.Number,
            "the forwarded post");
        var status = await _owner.GetFromJsonAsync<JsonElement>($"/api/bots/{_botId}/channel-claims/{code}");
        status.GetProperty("chatId").GetInt64().ShouldBe(Facts);
        status.GetProperty("title").GetString().ShouldBe("Film Facts");
        (await _api.DbAsync(db => db.Contents.CountAsync())).ShouldBe(0); // a claim's forward isn't an upload
        // The reply goes through the send queue, a moment after the claim is saved.
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(Uploader).Last().Payload["text"]?.GetValue<string>().Contains("Got it") == true),
            "the reply");

        // Someone else can't use the link afterwards.
        _api.Telegram.QueueUpdate(_token, Updates.Start(777, "Mallory", payload: $"ch_{code}"));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(777).Any()), "the refusal");
        Text(SentTo(777).Single()).ShouldContain("expired or was already used");
    }

    [Fact]
    public async Task The_order_is_the_owners()
    {
        foreach (var chat in new[] { Cinema, Trailers }) _api.Telegram.MakeAdmin(_token, chat);
        var cinema = await AddChannelAsync("@cinema_club");
        var trailers = await AddChannelAsync("@daily_trailers");
        var content = await UploadAsync();

        (await _owner.PutAsJsonAsync($"/api/bots/{_botId}/channel-order",
            new { ids = new[] { trailers.GetProperty("id").GetGuid(), cinema.GetProperty("id").GetGuid() } })).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var gate = await OpenGateAsync(content.Code);
        Keyboard(gate)[0]![0]!["text"]!.GetValue<string>().ShouldBe("Join Daily Trailers");

        (await _owner.DeleteAsync($"/api/channels/{trailers.GetProperty("id").GetGuid()}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        Bot.Calls.Any(c => c.Method == "revokeChatInviteLink").ShouldBeTrue();
        var next = await OpenGateAsync(content.Code, 901, "Leo");
        Keyboard(next).Count.ShouldBe(2);
    }
}
