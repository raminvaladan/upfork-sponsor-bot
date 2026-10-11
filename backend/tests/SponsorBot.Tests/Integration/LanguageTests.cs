using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Telegram.Fake;

namespace SponsorBot.Tests.Integration;

/// <summary>Phase 8 of the languages plan: the API answers in the panel's language; a bot speaks its own.</summary>
public class LanguageTests : IAsyncLifetime
{
    private readonly ApiFactory _api = new();
    private HttpClient _owner = null!;
    private const char Lrm = (char)0x200E;
    private const long Uploader = 500;
    private const long Visitor = 900;
    private const long Cinema = -1001000000001;

    public async Task InitializeAsync()
    {
        await _api.InitializeAsync();
        _owner = await _api.SetUpAsync();
        _api.Telegram.AddChat(Cinema, "Cinema Club", "cinema_club", members: 5400);
    }

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    private HttpClient Reader(string? lang)
    {
        var client = _api.CreateClient();
        if (lang is not null) client.DefaultRequestHeaders.Add("Cookie", $"sb_lang={lang}");
        return client;
    }

    [Fact]
    public async Task The_api_answers_in_the_panels_language_and_in_English_without_a_choice()
    {
        async Task<JsonElement> SignInEmpty(HttpClient client)
        {
            var response = await client.PostAsJsonAsync("/api/auth/sign-in", new { email = "", password = "" });
            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            return await response.Content.ReadFromJsonAsync<JsonElement>();
        }

        var persian = await SignInEmpty(Reader("fa"));
        persian.GetProperty("message").GetString().ShouldBe("فیلدهای مشخص‌شده را بررسی کنید.");
        persian.GetProperty("fields").GetProperty("email").GetString().ShouldBe("آدرس ایمیلتان را وارد کنید.");

        var english = await SignInEmpty(Reader(null));
        english.GetProperty("message").GetString().ShouldBe("Check the highlighted fields.");
        english.GetProperty("fields").GetProperty("password").GetString().ShouldBe("Enter your password.");

        (await SignInEmpty(Reader("de"))).GetProperty("message").GetString().ShouldBe("Check the highlighted fields.");
    }

    [Fact]
    public async Task A_Persian_bot_greets_gates_and_answers_in_Persian_until_it_is_switched_back()
    {
        var token = _api.Telegram.AddBot("night_owl_bot", "Night Owl Films");
        var connected = await _owner.PostAsJsonAsync("/api/bots", new { token, mode = "polling", language = "fa" });
        connected.StatusCode.ShouldBe(HttpStatusCode.OK);
        var botId = (await connected.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        var bot = _api.Telegram.Bot(token);
        IEnumerable<FakeSent> SentTo(long chat) => bot.Sent.Where(s => s.Payload["chat_id"]?.GetValue<long>() == chat);

        var list = await _owner.GetFromJsonAsync<JsonElement>("/api/bots");
        list.GetProperty("bots")[0].GetProperty("language").GetString().ShouldBe("fa");

        // Its texts start from the Persian defaults.
        var texts = await _owner.GetFromJsonAsync<JsonElement>($"/api/bots/{botId}/texts");
        var welcome = texts.EnumerateArray().Single(t => t.GetProperty("key").GetString() == "welcome");
        welcome.GetProperty("value").GetString()!.ShouldStartWith("سلام {first_name}!");
        welcome.GetProperty("custom").GetBoolean().ShouldBeFalse();

        _api.Telegram.QueueUpdate(token, Updates.Start(Visitor, "Sara"));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(Visitor).Any()), "the welcome");
        SentTo(Visitor).First().Payload["text"]!.GetValue<string>().ShouldStartWith("سلام Sara!");

        // Uploads: the uploader hears Persian too, and the gate is Persian with the English title kept whole.
        _api.Telegram.MakeAdmin(token, Cinema);
        (await _owner.PostAsJsonAsync("/api/channels", new { query = "@cinema_club", bots = new[] { botId } })).EnsureSuccessStatusCode();
        var invite = await (await _owner.PostAsync($"/api/bots/{botId}/uploaders/invite", null)).Content.ReadFromJsonAsync<JsonElement>();
        _api.Telegram.QueueUpdate(token, Updates.Start(Uploader, "Ramin", payload: $"up_{invite.GetProperty("code").GetString()}"));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(Uploader).Any()), "the uploader's welcome");
        SentTo(Uploader).First().Payload["text"]!.GetValue<string>().ShouldStartWith("✅ انجام شد");
        _api.Telegram.QueueUpdate(token, Updates.File(Uploader, "Ramin", "video", "VID1", "Interstellar (2014)"));
        await ApiFactory.Eventually(async () => await _api.DbAsync(db => db.Contents.AnyAsync()), "the upload");
        var code = await _api.DbAsync(db => db.Contents.Select(c => c.Code).SingleAsync());

        _api.Telegram.QueueUpdate(token, Updates.Start(Visitor, "Sara", payload: code));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(Visitor).Any(s => s.Payload["reply_markup"] is not null)), "the gate");
        var gate = SentTo(Visitor).Last(s => s.Payload["reply_markup"] is not null);
        gate.Payload["text"]!.GetValue<string>().ShouldContain($"برای گرفتن <b>Interstellar (2014){Lrm}</b>");
        gate.Payload["reply_markup"]!["inline_keyboard"]![0]![0]!["text"]!.GetValue<string>().ShouldBe("عضویت در Cinema Club");

        // Back to English: the defaults follow, the menu is set again.
        var english = await _owner.PutAsJsonAsync($"/api/bots/{botId}/language", new { language = "en" });
        english.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await english.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("language").GetString().ShouldBe("en");
        texts = await _owner.GetFromJsonAsync<JsonElement>($"/api/bots/{botId}/texts");
        texts.EnumerateArray().Single(t => t.GetProperty("key").GetString() == "welcome").GetProperty("value").GetString()!
            .ShouldStartWith("Hi {first_name}!");
        var before = SentTo(902).Count();
        _api.Telegram.QueueUpdate(token, Updates.Start(902, "Ali"));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(902).Count() > before), "the English welcome");
        SentTo(902).Last().Payload["text"]!.GetValue<string>().ShouldStartWith("Hi Ali!");

        var audit = await _api.DbAsync(db => db.AuditLog.AnyAsync(a => a.Action == "bot.language"));
        audit.ShouldBeTrue();
    }

    [Fact]
    public async Task Saving_a_persian_bots_default_text_keeps_it_a_default()
    {
        var token = _api.Telegram.AddBot("night_owl_bot", "Night Owl Films");
        var connected = await _owner.PostAsJsonAsync("/api/bots", new { token, mode = "polling", language = "fa" });
        var botId = (await connected.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        var texts = await _owner.GetFromJsonAsync<JsonElement>($"/api/bots/{botId}/texts");
        var welcome = texts.EnumerateArray().Single(t => t.GetProperty("key").GetString() == "welcome").GetProperty("default").GetString();

        var saved = await _owner.PutAsJsonAsync($"/api/bots/{botId}/texts", new { texts = new Dictionary<string, string?> { ["welcome"] = welcome } });
        saved.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await saved.Content.ReadFromJsonAsync<JsonElement>()).EnumerateArray()
            .Single(t => t.GetProperty("key").GetString() == "welcome").GetProperty("custom").GetBoolean().ShouldBeFalse();

        var wrong = await _owner.PutAsJsonAsync($"/api/bots/{botId}/language", new { language = (string?)null });
        wrong.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }
}
