using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Queue;
using SponsorBot.Telegram.Fake;

namespace SponsorBot.Tests.Integration;

/// <summary>Phase 10, the Users pages: search, a person's profile, bans (here or everywhere) and a message from the owner.</summary>
public class UsersTests : IAsyncLifetime
{
    private readonly ApiFactory _api = new();
    private HttpClient _owner = null!;
    private Guid _botId;
    private Guid _otherId;
    private string _token = null!;
    private string _otherToken = null!;
    private const long Uploader = 500;
    private const long Sara = 900;
    private const long Omid = 901;
    private const long Lina = 902;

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

    private async Task SendAsync(JsonObject update, string? token = null)
    {
        var botId = token is null || token == _token ? _botId : _otherId;
        var id = _api.Telegram.QueueUpdate(token ?? _token, update);
        await ApiFactory.Eventually(() => _api.DbAsync(db =>
            db.Inbox.AnyAsync(i => i.BotId == botId && i.UpdateId == id && i.Status == InboxStatus.Done)), $"update {id} to be handled");
    }

    private IEnumerable<string> TextsTo(long chat) => Bot.Sent
        .Where(s => s.Payload["chat_id"]?.GetValue<long>() == chat && s.Payload["text"] is not null)
        .Select(s => s.Payload["text"]!.GetValue<string>());

    private static async Task<JsonElement> OkAsync(HttpResponseMessage response)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    [Fact]
    public async Task People_are_found_by_name_username_or_telegram_id()
    {
        await SendAsync(Updates.Start(Sara, "Sara", "Karimi", "sara_k", payload: "Ab3dEf7h-post1"));
        await SendAsync(Updates.Start(Omid, "Omid", username: "omid_films"));
        await SendAsync(Updates.Start(Lina, "Lina"));

        var all = await OkAsync(await _owner.GetAsync($"/api/users?bot={_botId}"));
        all.GetProperty("total").GetInt32().ShouldBe(3);
        all.GetProperty("counts").GetProperty("all").GetInt32().ShouldBe(3);
        var sara = all.GetProperty("users").EnumerateArray().Single(u => u.GetProperty("userId").GetInt64() == Sara);
        sara.GetProperty("source").GetString().ShouldBe("post1");
        sara.GetProperty("botUsername").GetString().ShouldBe("night_owl_bot");

        async Task<long[]> Find(string q) => (await OkAsync(await _owner.GetAsync($"/api/users?bot={_botId}&q={Uri.EscapeDataString(q)}")))
            .GetProperty("users").EnumerateArray().Select(u => u.GetProperty("userId").GetInt64()).ToArray();
        (await Find("kari")).ShouldBe([Sara]);
        (await Find("@omid")).ShouldBe([Omid]);
        (await Find("902")).ShouldBe([Lina]);
        (await Find("100%")).ShouldBeEmpty();

        await SendAsync(Updates.MyChatMember(Lina, "private", Bot.Id, "member", "kicked", Lina));
        var blocked = await OkAsync(await _owner.GetAsync($"/api/users?bot={_botId}&filter=blocked"));
        blocked.GetProperty("users").EnumerateArray().Single().GetProperty("userId").GetInt64().ShouldBe(Lina);
        blocked.GetProperty("counts").GetProperty("blocked").GetInt32().ShouldBe(1);
    }

    [Fact]
    public async Task A_profile_shows_where_someone_came_from_what_they_took_and_their_other_bots()
    {
        var invite = await (await _owner.PostAsync($"/api/bots/{_botId}/uploaders/invite", null)).Content.ReadFromJsonAsync<JsonElement>();
        await SendAsync(Updates.Start(Uploader, "Ramin", payload: $"up_{invite.GetProperty("code").GetString()}"));
        await SendAsync(Updates.File(Uploader, "Ramin", "video", "VID1", "Interstellar (2014)"));
        await ApiFactory.Eventually(async () => await _api.DbAsync(db => db.Contents.AnyAsync()), "the upload");
        var code = await _api.DbAsync(db => db.Contents.Select(c => c.Code).SingleAsync());

        await SendAsync(Updates.Start(Sara, "Sara", payload: $"{code}-post1"));
        await SendAsync(Updates.Start(Sara, "Sara"), _otherToken);

        var profile = await OkAsync(await _owner.GetAsync($"/api/users/{_botId}/{Sara}"));
        profile.GetProperty("user").GetProperty("firstName").GetString().ShouldBe("Sara");
        profile.GetProperty("user").GetProperty("source").GetString().ShouldBe("post1");
        profile.GetProperty("numbers").GetProperty("deliveries").GetInt32().ShouldBe(1);
        var taken = profile.GetProperty("content").EnumerateArray().Single();
        taken.GetProperty("title").GetString().ShouldBe("Interstellar (2014)");
        taken.GetProperty("source").GetString().ShouldBe("post1");
        profile.GetProperty("otherBots").EnumerateArray().Single().GetProperty("username").GetString().ShouldBe("late_show_bot");
        profile.GetProperty("activity").GetArrayLength().ShouldBe(30);
        profile.GetProperty("activity")[29].GetProperty("count").GetInt32().ShouldBe(1);

        (await _owner.GetAsync($"/api/users/{_botId}/123456")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task A_banned_person_gets_only_the_banned_text_until_unbanned()
    {
        await SendAsync(Updates.Start(Sara, "Sara"));
        await SendAsync(Updates.Start(Sara, "Sara"), _otherToken);
        var welcomes = TextsTo(Sara).Count();

        (await _owner.PostAsJsonAsync($"/api/users/{_botId}/{Sara}/ban", new { reason = "Spam in the comments", everywhere = false }))
            .StatusCode.ShouldBe(HttpStatusCode.NoContent);
        await SendAsync(Updates.Start(Sara, "Sara"));
        await ApiFactory.Eventually(() => Task.FromResult(TextsTo(Sara).Count() > welcomes), "the banned text");
        TextsTo(Sara).Last().ShouldBe("Sorry, you can’t use this bot.");

        // Anything else gets nothing; a button tap is answered without a word.
        var before = Bot.Sent.Count;
        await SendAsync(Updates.PrivateText(Sara, "Sara", "hello?"));
        await SendAsync(Updates.Callback(Sara, "Sara", 1, "gate:1"));
        await ApiFactory.Eventually(() => Task.FromResult(Bot.Sent.Any(s => s.Method == "answerCallbackQuery")), "the answer");
        Bot.Sent.Skip(before).Where(s => s.Method != "answerCallbackQuery").ShouldBeEmpty();
        Bot.Sent.Last(s => s.Method == "answerCallbackQuery").Payload["text"].ShouldBeNull();

        var profile = await OkAsync(await _owner.GetAsync($"/api/users/{_botId}/{Sara}"));
        profile.GetProperty("banReason").GetString().ShouldBe("Spam in the comments");
        profile.GetProperty("bannedBy").GetString().ShouldBe("Ramin");
        // Only this bot: the other one still talks to her.
        profile.GetProperty("otherBots")[0].GetProperty("bannedAt").ValueKind.ShouldBe(JsonValueKind.Null);

        (await _owner.PostAsJsonAsync($"/api/users/{_botId}/{Sara}/ban", new { everywhere = true })).EnsureSuccessStatusCode();
        (await _api.DbAsync(db => db.BotUsers.CountAsync(u => u.UserId == Sara && u.BannedAt != null))).ShouldBe(2);

        (await _owner.PostAsJsonAsync($"/api/users/{_botId}/{Sara}/unban", new { everywhere = true })).EnsureSuccessStatusCode();
        var count = TextsTo(Sara).Count();
        await SendAsync(Updates.Start(Sara, "Sara"));
        await ApiFactory.Eventually(() => Task.FromResult(TextsTo(Sara).Count() > count), "the welcome");
        TextsTo(Sara).Last().ShouldStartWith("Hi Sara!");

        var audited = await _api.DbAsync(db => db.AuditLog.Where(a => a.Action.StartsWith("user.")).Select(a => a.Action).ToListAsync());
        audited.ShouldBe(["user.ban", "user.ban", "user.unban"], ignoreOrder: true);
    }

    [Fact]
    public async Task The_owner_can_write_to_one_person()
    {
        await SendAsync(Updates.Start(Sara, "Sara"));
        var count = TextsTo(Sara).Count();

        var bad = await _owner.PostAsJsonAsync($"/api/users/{_botId}/{Sara}/message", new { text = "<b>Hi" });
        bad.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await bad.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("fields").GetProperty("text").GetString()!.ShouldContain("never closed");

        (await _owner.PostAsJsonAsync($"/api/users/{_botId}/{Sara}/message", new { text = "Hi <b>{first_name}</b>, your request is in." }))
            .StatusCode.ShouldBe(HttpStatusCode.NoContent);
        await ApiFactory.Eventually(() => Task.FromResult(TextsTo(Sara).Count() > count), "the message");
        TextsTo(Sara).Last().ShouldBe("Hi <b>Sara</b>, your request is in.");

        await SendAsync(Updates.MyChatMember(Sara, "private", Bot.Id, "member", "kicked", Sara));
        var blocked = await _owner.PostAsJsonAsync($"/api/users/{_botId}/{Sara}/message", new { text = "Still there?" });
        blocked.StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }
}
