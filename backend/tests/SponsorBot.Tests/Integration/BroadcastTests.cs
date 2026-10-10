using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SponsorBot.Core.Broadcasts;
using SponsorBot.Core.Queue;
using SponsorBot.Host.Features.Broadcasts;
using SponsorBot.Telegram.Fake;

namespace SponsorBot.Tests.Integration;

/// <summary>
/// Phase 10, broadcasts: the audience a segment reaches, each person once across bots, names and buttons, a few a
/// second behind the bot's replies, pausing that holds the queue, cancelling, a picture uploaded once per bot,
/// schedules, and a test to one person.
/// </summary>
public class BroadcastTests : IAsyncLifetime
{
    private readonly ApiFactory _api = new();
    private HttpClient _owner = null!;
    private Guid _botId;
    private Guid _otherId;
    private string _token = null!;
    private string _otherToken = null!;

    public async Task InitializeAsync()
    {
        await _api.InitializeAsync();
        _owner = await _api.SetUpAsync();
        _token = _api.Telegram.AddBot("night_owl_bot", "Night Owl Films");
        _otherToken = _api.Telegram.AddBot("late_show_bot", "Late Show");
        _botId = await ConnectAsync(_token);
        _otherId = await ConnectAsync(_otherToken);
    }

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    private async Task<Guid> ConnectAsync(string token)
    {
        var response = await _owner.PostAsJsonAsync("/api/bots", new { token, mode = "polling" });
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
    }

    private FakeBot Bot => _api.Telegram.Bot(_token);

    private FakeBot Other => _api.Telegram.Bot(_otherToken);

    private async Task StartAsync(long user, string name, string? payload = null, string? token = null)
    {
        var botId = token is null || token == _token ? _botId : _otherId;
        var id = _api.Telegram.QueueUpdate(token ?? _token, Updates.Start(user, name, payload: payload));
        await ApiFactory.Eventually(() => _api.DbAsync(db =>
            db.Inbox.AnyAsync(i => i.BotId == botId && i.UpdateId == id && i.Status == InboxStatus.Done)), $"update {id}");
    }

    private static List<FakeSent> To(FakeBot bot, long chat) =>
        bot.Sent.Where(s => s.Payload["chat_id"]?.GetValue<long>() == chat && s.Method != "answerCallbackQuery").ToList();

    private static string? Words(FakeSent sent) => (sent.Payload["text"] ?? sent.Payload["caption"])?.GetValue<string>();

    private Task<int> TickAsync() => _api.Services.GetRequiredService<BroadcastRunner>().TickAsync(CancellationToken.None);

    private static async Task<JsonElement> OkAsync(HttpResponseMessage response)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private async Task<Guid> DraftAsync(object body) =>
        (await OkAsync(await _owner.PostAsJsonAsync("/api/broadcasts", body))).GetProperty("broadcast").GetProperty("id").GetGuid();

    private Task<JsonElement> DetailAsync(Guid id) => _owner.GetFromJsonAsync<JsonElement>($"/api/broadcasts/{id}");

    private async Task<JsonElement> SendAsync(Guid id, DateTimeOffset? at = null) =>
        await OkAsync(await _owner.PostAsJsonAsync($"/api/broadcasts/{id}/send", new { at }));

    /// <summary>Ticks the runner (each tick is a second) until the broadcast is over.</summary>
    private async Task RunToEndAsync(Guid id)
    {
        for (var i = 0; i < 60; i++)
        {
            await TickAsync();
            var status = (await DetailAsync(id)).GetProperty("broadcast").GetProperty("status").GetString();
            if (status is "done" or "cancelled") return;
            await Task.Delay(100);
        }
        throw new TimeoutException("The broadcast didn't finish.");
    }

    [Fact]
    public async Task A_broadcast_reaches_its_segment_once_each_with_names_and_buttons()
    {
        await StartAsync(900, "Sara", payload: "Ab3dEf7h-post1");
        await StartAsync(901, "Omid");
        await StartAsync(902, "Lina");
        await StartAsync(903, "Kian");
        await StartAsync(900, "Sara", token: _otherToken);
        await StartAsync(904, "Neda", token: _otherToken);
        (await _owner.PostAsJsonAsync($"/api/users/{_botId}/902/ban", new { everywhere = false })).EnsureSuccessStatusCode();
        await _api.DbAsync(db => db.BotUsers.Where(u => u.UserId == 903).ExecuteUpdateAsync(u => u.SetProperty(x => x.BlockedAt, _api.Clock.GetUtcNow())));

        async Task<int> Audience(object segment) => (await OkAsync(await _owner.PostAsJsonAsync("/api/broadcasts/audience",
            new { bots = new[] { _botId, _otherId }, segment }))).GetProperty("count").GetInt32();
        (await Audience(new { })).ShouldBe(3); // Sara once, Omid, Neda; Lina is banned and Kian blocked the bot
        (await Audience(new { sources = new[] { "post1" } })).ShouldBe(1);
        (await Audience(new { sources = new[] { "" } })).ShouldBe(3); // Sara came to the second bot without a tag
        (await Audience(new { activeWithinDays = 7 })).ShouldBe(3);

        var noBots = await _owner.PostAsJsonAsync("/api/broadcasts", new { name = "Oops", bots = Array.Empty<Guid>(), text = "Hi" });
        (await noBots.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("fields").GetProperty("bots").GetString().ShouldBe("Pick at least one bot.");
        var badLink = await _owner.PostAsJsonAsync("/api/broadcasts", new
        {
            name = "Oops", bots = new[] { _botId }, text = "Hi", buttons = new[] { new { text = "Go", url = "ftp://files" } },
        });
        (await badLink.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("fields").GetProperty("buttons").GetString()
            .ShouldBe("Links start with https://, http:// or tg://.");

        var id = await DraftAsync(new
        {
            name = "New this week", bots = new[] { _botId, _otherId }, text = "Hi <b>{first_name}</b>! New films are in.",
            buttons = new[] { new { text = "Open the channel", url = "https://t.me/cinema_club" } }, silent = true,
        });
        var started = await SendAsync(id);
        started.GetProperty("broadcast").GetProperty("status").GetString().ShouldBe("sending");
        started.GetProperty("broadcast").GetProperty("audience").GetInt32().ShouldBe(3);
        await RunToEndAsync(id);

        var sara = To(Bot, 900).Where(s => Words(s)?.Contains("New films") == true).ToList();
        sara.Count.ShouldBe(1);
        Words(sara[0]).ShouldBe("Hi <b>Sara</b>! New films are in.");
        sara[0].Payload["reply_markup"]!["inline_keyboard"]![0]![0]!["url"]!.GetValue<string>().ShouldBe("https://t.me/cinema_club");
        sara[0].Payload["disable_notification"]!.GetValue<bool>().ShouldBeTrue();
        To(Other, 900).ShouldNotContain(s => Words(s) != null && Words(s)!.Contains("New films"));
        Words(To(Other, 904).Last()).ShouldBe("Hi <b>Neda</b>! New films are in.");
        To(Bot, 902).ShouldNotContain(s => Words(s) != null && Words(s)!.Contains("New films"));
        To(Bot, 903).ShouldNotContain(s => Words(s) != null && Words(s)!.Contains("New films"));

        var done = await DetailAsync(id);
        done.GetProperty("broadcast").GetProperty("status").GetString().ShouldBe("done");
        done.GetProperty("broadcast").GetProperty("sent").GetInt32().ShouldBe(3);
        done.GetProperty("progress").GetProperty("sent").GetInt32().ShouldBe(3);
        done.GetProperty("perBot").EnumerateArray().Single(b => b.GetProperty("username").GetString() == "late_show_bot")
            .GetProperty("sent").GetInt32().ShouldBe(1);
        (await _api.DbAsync(db => db.Outbox.Where(o => o.BroadcastId == id).Select(o => o.Priority).Distinct().ToListAsync()))
            .ShouldBe([OutboxPriority.Broadcast]);

        // Once it has gone, it can't change; a copy can.
        (await _owner.PutAsJsonAsync($"/api/broadcasts/{id}", new { name = "Again", bots = new[] { _botId }, text = "Hi" }))
            .StatusCode.ShouldBe(HttpStatusCode.Conflict);
        var copy = await OkAsync(await _owner.PostAsync($"/api/broadcasts/{id}/duplicate", null));
        copy.GetProperty("broadcast").GetProperty("status").GetString().ShouldBe("draft");
        copy.GetProperty("broadcast").GetProperty("name").GetString().ShouldBe("New this week (copy)");
    }

    [Fact]
    public async Task It_goes_a_few_a_second_pausing_holds_the_queue_and_cancelling_drops_the_rest()
    {
        var people = Enumerable.Range(0, 8).Select(i => 5000L + i).ToArray();
        foreach (var user in people) await StartAsync(user, $"Viewer {user}");
        // Every welcome has gone, so the slow-down below hits the broadcast.
        await ApiFactory.Eventually(() => Task.FromResult(people.All(u => To(Bot, u).Count > 0)), "the welcomes");
        var id = await DraftAsync(new { name = "Slow one", bots = new[] { _botId }, text = "Slowly now", rate = 2 });

        // Telegram asks the bot to wait: what's queued stays in the queue for three seconds.
        _api.Telegram.FailNext("sendMessage", 429, "Too Many Requests: retry after 3", retryAfter: 3);
        await SendAsync(id);
        (await _api.DbAsync(db => db.BroadcastRecipients.CountAsync(r => r.BroadcastId == id && r.State == RecipientState.Queued))).ShouldBe(2);
        (await OkAsync(await _owner.PostAsync($"/api/broadcasts/{id}/pause", null)))
            .GetProperty("broadcast").GetProperty("status").GetString().ShouldBe("paused");
        (await _api.DbAsync(db => db.Outbox.CountAsync(o => o.BroadcastId == id && o.Status == OutboxStatus.Held))).ShouldBe(2);

        // Paused, nothing new is queued and nothing held goes out.
        await Task.Delay(3500);
        await TickAsync();
        await TickAsync();
        Bot.Sent.Count(s => Words(s) == "Slowly now").ShouldBe(0);

        // Resuming sends the held two, and that second's two more.
        await OkAsync(await _owner.PostAsync($"/api/broadcasts/{id}/resume", null));
        await ApiFactory.Eventually(() => Task.FromResult(Bot.Sent.Count(s => Words(s) == "Slowly now") == 4), "four");

        var cancelled = await OkAsync(await _owner.PostAsync($"/api/broadcasts/{id}/cancel", null));
        cancelled.GetProperty("broadcast").GetProperty("status").GetString().ShouldBe("cancelled");
        await TickAsync();
        await TickAsync();
        Bot.Sent.Count(s => Words(s) == "Slowly now").ShouldBe(4);
        var progress = (await DetailAsync(id)).GetProperty("progress");
        progress.GetProperty("sent").GetInt32().ShouldBe(4);
        progress.GetProperty("cancelled").GetInt32().ShouldBe(4);
    }

    [Fact]
    public async Task A_picture_is_uploaded_once_per_bot_then_sent_by_its_file_id()
    {
        foreach (var user in new long[] { 6001, 6002, 6003 }) await StartAsync(user, $"Fan {user}");
        var id = await DraftAsync(new { name = "Poster", bots = new[] { _botId }, text = "For you, {first_name}" });

        var wrong = new MultipartFormDataContent { { new ByteArrayContent([1, 2, 3]) { Headers = { ContentType = new MediaTypeHeaderValue("application/pdf") } }, "file", "a.pdf" } };
        (await _owner.PostAsync($"/api/broadcasts/{id}/media", wrong)).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var picture = new MultipartFormDataContent { { new ByteArrayContent(new byte[2048]) { Headers = { ContentType = new MediaTypeHeaderValue("image/png") } }, "file", "poster.png" } };
        var withMedia = await OkAsync(await _owner.PostAsync($"/api/broadcasts/{id}/media", picture));
        withMedia.GetProperty("media").GetProperty("kind").GetString().ShouldBe("photo");
        (await _owner.GetAsync($"/api/broadcasts/{id}/media")).Content.Headers.ContentType!.MediaType.ShouldBe("image/png");

        await SendAsync(id);
        await RunToEndAsync(id);
        var photos = Bot.Sent.Where(s => s.Method == "sendPhoto").OrderBy(s => s.MessageId).ToList();
        photos.Count.ShouldBe(3);
        photos[0].Payload["photo"]!["uploaded"]!.GetValue<string>().ShouldBe("poster.png");
        var fileId = $"photo-{photos[0].MessageId}";
        photos.Skip(1).ShouldAllBe(p => p.Payload["photo"]!.GetValue<string>() == fileId);
        photos.Select(p => p.Payload["caption"]!.GetValue<string>()).Order().ShouldBe(["For you, Fan 6001", "For you, Fan 6002", "For you, Fan 6003"]);
    }

    [Fact]
    public async Task A_scheduled_broadcast_waits_for_its_time_and_one_whose_bot_stopped_waits_paused()
    {
        await StartAsync(7001, "Ali");
        var id = await DraftAsync(new { name = "Friday night", bots = new[] { _botId }, text = "Friday night picks" });
        var scheduled = await SendAsync(id, _api.Clock.GetUtcNow().AddHours(2));
        scheduled.GetProperty("broadcast").GetProperty("status").GetString().ShouldBe("scheduled");
        await TickAsync();
        Bot.Sent.ShouldNotContain(s => Words(s) == "Friday night picks");

        _api.Clock.Advance(TimeSpan.FromHours(2));
        await RunToEndAsync(id);
        await ApiFactory.Eventually(() => Task.FromResult(To(Bot, 7001).Any(s => Words(s) == "Friday night picks")), "the broadcast");

        // Unscheduling puts it back to a draft; a bot that stopped holds it, paused, with the reason.
        var later = await DraftAsync(new { name = "Later", bots = new[] { _botId }, text = "Later" });
        await SendAsync(later, _api.Clock.GetUtcNow().AddHours(1));
        (await OkAsync(await _owner.PostAsync($"/api/broadcasts/{later}/unschedule", null)))
            .GetProperty("broadcast").GetProperty("status").GetString().ShouldBe("draft");
        await SendAsync(later, _api.Clock.GetUtcNow().AddHours(1));
        (await _owner.PostAsync($"/api/bots/{_botId}/pause", null)).EnsureSuccessStatusCode();
        _api.Clock.Advance(TimeSpan.FromHours(1));
        await TickAsync();
        var waiting = (await DetailAsync(later)).GetProperty("broadcast");
        waiting.GetProperty("status").GetString().ShouldBe("paused");
        waiting.GetProperty("problem").GetString().ShouldBe("Its bot isn't running.");
    }

    [Fact]
    public async Task A_test_goes_to_one_person_straight_away()
    {
        await StartAsync(8001, "Ramin");
        await StartAsync(8002, "Sara");
        var id = await DraftAsync(new { name = "Draft", bots = new[] { _botId }, text = "Hello {first_name}" });
        (await _owner.PostAsJsonAsync($"/api/broadcasts/{id}/test", new { botId = _botId, userId = 8001 }))
            .StatusCode.ShouldBe(HttpStatusCode.NoContent);
        await ApiFactory.Eventually(() => Task.FromResult(To(Bot, 8001).Any(s => Words(s) == "Hello Ramin")), "the test");
        To(Bot, 8002).ShouldNotContain(s => Words(s) == "Hello Sara");
        (await DetailAsync(id)).GetProperty("broadcast").GetProperty("status").GetString().ShouldBe("draft");

        var stranger = await _owner.PostAsJsonAsync($"/api/broadcasts/{id}/test", new { botId = _botId, userId = 1 });
        stranger.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }
}
