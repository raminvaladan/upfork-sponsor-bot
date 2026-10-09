using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Queue;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Telegram.Fake;

namespace SponsorBot.Tests.Integration;

/// <summary>Phase 2 end to end: the real host and its workers, against the fake Telegram.</summary>
public class BotsTests : IAsyncLifetime
{
    private readonly ApiFactory _api = new();
    private HttpClient _owner = null!;

    public async Task InitializeAsync()
    {
        await _api.InitializeAsync();
        _owner = await _api.SetUpAsync();
    }

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    private async Task<(Guid Id, string Token)> ConnectAsync(string mode, string username = "night_owl_bot",
        bool withPhoto = false)
    {
        var token = _api.Telegram.AddBot(username, "Night Owl Films", withPhoto: withPhoto);
        var response = await _owner.PostAsJsonAsync("/api/bots", new { token, mode });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        return (body.GetProperty("id").GetGuid(), token);
    }

    private Task<HttpResponseMessage> PostWebhookAsync(Guid botId, JsonObject update, string secret)
    {
        update["update_id"] ??= Random.Shared.Next(1, 1_000_000);
        var request = new HttpRequestMessage(HttpMethod.Post, $"/tg/{botId:N}")
        {
            Content = new StringContent(update.ToJsonString(), Encoding.UTF8, "application/json"),
        };
        request.Headers.Add(WebhookEndpoint.SecretHeader, secret);
        return _api.CreateClient().SendAsync(request);
    }

    private Task<BotUser?> UserAsync(Guid botId, long userId) =>
        _api.DbAsync(db => db.BotUsers.AsNoTracking().SingleOrDefaultAsync(u => u.BotId == botId && u.UserId == userId));

    [Fact]
    public async Task Connecting_a_webhook_bot_sets_the_webhook_and_keeps_the_token_secret()
    {
        var (id, token) = await ConnectAsync("webhook", withPhoto: true);

        var fake = _api.Telegram.Bot(token);
        fake.WebhookUrl.ShouldBe($"{ApiFactory.PublicUrl}/tg/{id:N}");
        fake.WebhookSecret.ShouldNotBeNullOrEmpty();
        fake.AllowedUpdates.ShouldContain("chat_member");
        fake.AllowedUpdates.ShouldContain("my_chat_member");

        var list = await _owner.GetFromJsonAsync<JsonElement>("/api/bots");
        list.GetProperty("webhookAvailable").GetBoolean().ShouldBeTrue();
        var bot = list.GetProperty("bots")[0];
        bot.GetProperty("username").GetString().ShouldBe("night_owl_bot");
        bot.GetProperty("tokenHint").GetString().ShouldBe(token[^4..]);
        bot.GetProperty("hasPhoto").GetBoolean().ShouldBeTrue();
        list.GetRawText().ShouldNotContain(token);

        var photo = await _owner.GetAsync($"/api/bots/{id}/photo");
        photo.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await photo.Content.ReadAsByteArrayAsync()).ShouldBe(FakeTelegram.Png);

        var stored = await _api.DbAsync(db => db.Bots.AsNoTracking().SingleAsync());
        stored.TokenProtected.ShouldNotContain(token.Split(':')[1]);
        stored.TokenHint.ShouldBe(token[^4..]);
    }

    [Fact]
    public async Task Connecting_explains_what_is_wrong_with_a_token()
    {
        var malformed = await _owner.PostAsJsonAsync("/api/bots", new { token = "not-a-token", mode = "polling" });
        malformed.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await malformed.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("fields").TryGetProperty("token", out _)
            .ShouldBeTrue();

        var unknown = await _owner.PostAsJsonAsync("/api/bots",
            new { token = "1234567890:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw", mode = "polling" });
        unknown.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await SetupTests.Code(unknown)).ShouldBe("token_refused");

        var (_, token) = await ConnectAsync("polling");
        var again = await _owner.PostAsJsonAsync("/api/bots", new { token, mode = "polling" });
        again.StatusCode.ShouldBe(HttpStatusCode.Conflict);

        var inspect = await _owner.PostAsJsonAsync("/api/bots/inspect", new { token });
        (await inspect.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("alreadyConnected").GetBoolean().ShouldBeTrue();
    }

    [Fact]
    public async Task Webhook_updates_are_checked_deduplicated_handled_and_answered()
    {
        var (id, token) = await ConnectAsync("webhook");
        var secret = _api.Telegram.Bot(token).WebhookSecret!;
        var start = Updates.Start(4242, "Sara", "Ahmadi", "sara_a", "interstellar");
        start["update_id"] = 100;

        (await PostWebhookAsync(id, start, "wrong")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await PostWebhookAsync(id, start, secret)).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await PostWebhookAsync(id, start, secret)).StatusCode.ShouldBe(HttpStatusCode.OK); // Telegram retrying
        (await _api.DbAsync(db => db.Inbox.CountAsync())).ShouldBe(1);

        await ApiFactory.Eventually(async () => await UserAsync(id, 4242) is not null, "Sara to be remembered");
        var sara = await UserAsync(id, 4242);
        sara!.FirstSource.ShouldBe("interstellar");
        sara.Username.ShouldBe("sara_a");
        sara.Starts.ShouldBe(1);

        await ApiFactory.Eventually(() => Task.FromResult(_api.Telegram.Bot(token).Sent.Any(s => s.Method == "sendMessage")),
            "the welcome to be sent");
        var welcome = _api.Telegram.Bot(token).Sent.First(s => s.Method == "sendMessage");
        welcome.Payload["chat_id"]!.GetValue<long>().ShouldBe(4242);
        welcome.Payload["text"]!.GetValue<string>().ShouldStartWith("Hi Sara!");

        await ApiFactory.Eventually(async () =>
            await _api.DbAsync(db => db.Outbox.AnyAsync(o => o.Status == OutboxStatus.Sent && o.Result != null)),
            "the outbox to record what Telegram answered");
    }

    [Fact]
    public async Task Polling_bots_are_polled_and_a_second_start_keeps_the_first_source()
    {
        var (id, token) = await ConnectAsync("polling");
        _api.Telegram.Bot(token).WebhookUrl.ShouldBeNull();

        _api.Telegram.QueueUpdate(token, Updates.Start(7, "Leo", payload: "dune-2"));
        await ApiFactory.Eventually(async () => await UserAsync(id, 7) is not null, "Leo to arrive by polling");

        _api.Telegram.QueueUpdate(token, Updates.Start(7, "Leo", payload: "oppenheimer"));
        await ApiFactory.Eventually(async () => (await UserAsync(id, 7))!.Starts == 2, "Leo's second start");
        (await UserAsync(id, 7))!.FirstSource.ShouldBe("dune-2");
    }

    [Fact]
    public async Task Blocking_and_channel_admin_rights_are_recorded()
    {
        var (id, token) = await ConnectAsync("polling");
        var botId = _api.Telegram.Bot(token).Id;

        _api.Telegram.QueueUpdate(token, Updates.Start(9, "Mina"));
        await ApiFactory.Eventually(async () => await UserAsync(id, 9) is not null, "Mina to start");

        _api.Telegram.QueueUpdate(token, Updates.MyChatMember(9, "private", botId, "member", "kicked", 9));
        await ApiFactory.Eventually(async () => (await UserAsync(id, 9))!.BlockedAt is not null, "Mina's block");

        _api.Telegram.QueueUpdate(token, Updates.MyChatMember(-100500, "channel", botId, "left", "administrator", 1,
            "Cinema Club", new JsonObject { ["can_invite_users"] = true, ["can_post_messages"] = true }));
        await ApiFactory.Eventually(async () =>
            await _api.DbAsync(db => db.BotChats.AnyAsync(c => c.ChatId == -100500)), "the channel to be recorded");
        var channel = await _api.DbAsync(db => db.BotChats.AsNoTracking().SingleAsync(c => c.ChatId == -100500));
        channel.Title.ShouldBe("Cinema Club");
        channel.BotStatus.ShouldBe("administrator");
        channel.CanInviteUsers.ShouldBeTrue();

        var detail = await _owner.GetFromJsonAsync<JsonElement>($"/api/bots/{id}");
        detail.GetProperty("bot").GetProperty("blocked").GetInt32().ShouldBe(1);
        detail.GetProperty("chats")[0].GetProperty("title").GetString().ShouldBe("Cinema Club");
    }

    [Fact]
    public async Task A_paused_bot_holds_its_updates_until_resumed()
    {
        var (id, token) = await ConnectAsync("webhook");
        var secret = _api.Telegram.Bot(token).WebhookSecret!;

        var paused = await _owner.PostAsync($"/api/bots/{id}/pause", null);
        paused.StatusCode.ShouldBe(HttpStatusCode.OK);
        _api.Telegram.Bot(token).WebhookUrl.ShouldBeNull();

        (await PostWebhookAsync(id, Updates.Start(11, "Kian"), secret)).StatusCode.ShouldBe(HttpStatusCode.OK);
        await Task.Delay(1500);
        (await UserAsync(id, 11)).ShouldBeNull();

        (await _owner.PostAsync($"/api/bots/{id}/resume", null)).StatusCode.ShouldBe(HttpStatusCode.OK);
        _api.Telegram.Bot(token).WebhookUrl.ShouldNotBeNull();
        await ApiFactory.Eventually(async () => await UserAsync(id, 11) is not null, "Kian after resuming");
    }

    [Fact]
    public async Task A_revoked_token_stops_the_bot_until_it_is_replaced()
    {
        var (id, token) = await ConnectAsync("polling");
        var telegramId = _api.Telegram.Bot(token).Id;
        _api.Telegram.Revoke(token);

        await ApiFactory.Eventually(async () =>
            await _api.DbAsync(db => db.Bots.AnyAsync(b => b.Id == id && b.Status == BotStatus.TokenInvalid)),
            "the poller to notice the revoked token");

        var other = _api.Telegram.AddBot("someone_else_bot", "Someone else");
        var wrong = await _owner.PutAsJsonAsync($"/api/bots/{id}/token", new { token = other });
        wrong.StatusCode.ShouldBe(HttpStatusCode.BadRequest);

        var fresh = _api.Telegram.AddBot("night_owl_bot", "Night Owl Films", telegramId);
        var replaced = await _owner.PutAsJsonAsync($"/api/bots/{id}/token", new { token = fresh });
        replaced.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await replaced.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("status").GetString().ShouldBe("active");

        _api.Telegram.QueueUpdate(fresh, Updates.Start(12, "Omid"));
        await ApiFactory.Eventually(async () => await UserAsync(id, 12) is not null, "Omid with the new token");
    }

    [Fact]
    public async Task Switching_modes_moves_the_webhook()
    {
        var (id, token) = await ConnectAsync("polling");
        (await _owner.PutAsJsonAsync($"/api/bots/{id}/mode", new { mode = "webhook" })).StatusCode.ShouldBe(HttpStatusCode.OK);
        _api.Telegram.Bot(token).WebhookUrl.ShouldBe($"{ApiFactory.PublicUrl}/tg/{id:N}");
        (await _owner.PutAsJsonAsync($"/api/bots/{id}/mode", new { mode = "polling" })).StatusCode.ShouldBe(HttpStatusCode.OK);
        _api.Telegram.Bot(token).WebhookUrl.ShouldBeNull();
    }

    [Fact]
    public async Task Sending_waits_out_rate_limits()
    {
        var (id, token) = await ConnectAsync("polling");
        _api.Telegram.FailNext("sendMessage", 429, "Too Many Requests: retry after 1", 1);
        _api.Telegram.QueueUpdate(token, Updates.Start(13, "Nora"));
        await ApiFactory.Eventually(() => Task.FromResult(_api.Telegram.Bot(token).Sent.Any(s => s.Method == "sendMessage")),
            "the welcome after the slowdown");
        (await _api.DbAsync(db => db.Outbox.SingleAsync(o => o.BotId == id))).Status.ShouldBe(OutboxStatus.Sent);
    }

    [Fact]
    public async Task Removing_a_bot_removes_its_people_and_webhook()
    {
        var (id, token) = await ConnectAsync("webhook");
        var secret = _api.Telegram.Bot(token).WebhookSecret!;
        await PostWebhookAsync(id, Updates.Start(14, "Elham"), secret);
        await ApiFactory.Eventually(async () => await UserAsync(id, 14) is not null, "Elham");

        (await _owner.DeleteAsync($"/api/bots/{id}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        _api.Telegram.Bot(token).WebhookUrl.ShouldBeNull();
        (await _api.DbAsync(db => db.BotUsers.CountAsync())).ShouldBe(0);
        (await _owner.GetAsync($"/api/bots/{id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await PostWebhookAsync(id, Updates.Start(15, "Late"), secret)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task The_overview_counts_people_per_day_in_the_workspace_time_zone()
    {
        var (_, token) = await ConnectAsync("polling");
        var now = _api.Clock.GetUtcNow();
        _api.Telegram.QueueUpdate(token, Updates.Start(21, "Arash", at: now));
        _api.Telegram.QueueUpdate(token, Updates.Start(22, "Parisa", at: now.AddDays(-2)));

        await ApiFactory.Eventually(async () => await _api.DbAsync(db => db.BotUsers.CountAsync()) == 2, "two people");
        var overview = await _owner.GetFromJsonAsync<JsonElement>("/api/overview");
        overview.GetProperty("bots").GetInt32().ShouldBe(1);
        overview.GetProperty("botUsers").GetInt32().ShouldBe(2);
        overview.GetProperty("newToday").GetInt32().ShouldBe(1);
        var days = overview.GetProperty("newUsersByDay").EnumerateArray().ToList();
        days.Count.ShouldBe(14);
        days[^1].GetProperty("count").GetInt32().ShouldBe(1);
        days[^3].GetProperty("count").GetInt32().ShouldBe(1);
        days[^1].GetProperty("day").GetString().ShouldBe("2026-10-09");
    }

    [Fact]
    public async Task A_reply_goes_out_quickly_because_workers_are_woken_not_polling()
    {
        var (id, token) = await ConnectAsync("webhook");
        var secret = _api.Telegram.Bot(token).WebhookSecret!;
        // Let the runner start the bot's sender, then let everything fall idle.
        await ApiFactory.Eventually(async () =>
            (await _owner.GetFromJsonAsync<JsonElement>($"/api/bots/{id}/health")).GetProperty("sender").ValueKind == JsonValueKind.Object,
            "the sender to start");
        await Task.Delay(2500);

        // Three round trips in a row: without LISTEN/NOTIFY the inbox (1 s) and outbox (2 s) fallback timers would make
        // at least one of them slow, so a broken wake-up can't pass by luck.
        for (var i = 1; i <= 3; i++)
        {
            var watch = System.Diagnostics.Stopwatch.StartNew();
            await PostWebhookAsync(id, Updates.Start(40 + i, "Yasmin"), secret);
            await ApiFactory.Eventually(() => Task.FromResult(_api.Telegram.Bot(token).Sent.Count >= i), $"welcome {i}");
            watch.Stop();
            watch.Elapsed.ShouldBeLessThan(TimeSpan.FromMilliseconds(900), $"round trip {i}");
            await Task.Delay(700);
        }
    }

    [Fact]
    public async Task Tokens_never_reach_the_logs_even_at_trace_level()
    {
        var (id, token) = await ConnectAsync("polling", withPhoto: true);
        _api.Telegram.QueueUpdate(token, Updates.Start(31, "Kian", payload: "dune-2"));
        await ApiFactory.Eventually(async () => await UserAsync(id, 31) is not null, "a polled update");
        await ApiFactory.Eventually(() => Task.FromResult(_api.Telegram.Bot(token).Sent.Any()), "a sent message");
        await _owner.GetAsync($"/api/bots/{id}/health");

        _api.Logs.ShouldNotBeEmpty();
        var secret = token.Split(':')[1];
        _api.Logs.Where(line => line.Contains(secret)).ShouldBeEmpty();
    }

    [Fact]
    public async Task Viewers_of_other_roles_cannot_connect_bots_without_signing_in()
    {
        var anonymous = _api.CreateClient();
        (await anonymous.GetAsync("/api/bots")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await anonymous.PostAsJsonAsync("/api/bots", new { token = "x" })).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }
}
