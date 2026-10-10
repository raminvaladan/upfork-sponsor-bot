using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SponsorBot.Core.Library;
using SponsorBot.Host.Features.Broadcasts;
using SponsorBot.Telegram.Fake;

namespace SponsorBot.Tests.Integration;

/// <summary>Phase 10, channel posts: a post with a Watch button in one of the owner's channels, now or later, pinned or not.</summary>
public class ChannelPostTests : IAsyncLifetime
{
    private readonly ApiFactory _api = new();
    private HttpClient _owner = null!;
    private Guid _botId;
    private string _token = null!;
    private Content _content = null!;
    private Guid _films;
    private Guid _trailers;
    private const long Uploader = 500;
    private const long Films = -1001000000001;    // @night_owl_films: the bot posts and pins
    private const long Trailers = -1001000000003; // @daily_trailers: the bot is a member, no more

    public async Task InitializeAsync()
    {
        await _api.InitializeAsync();
        _owner = await _api.SetUpAsync();
        _token = _api.Telegram.AddBot("night_owl_bot", "Night Owl Films");
        var response = await _owner.PostAsJsonAsync("/api/bots", new { token = _token, mode = "polling" });
        _botId = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();

        _api.Telegram.AddChat(Films, "Night Owl Films", "night_owl_films", members: 52000);
        _api.Telegram.AddChat(Trailers, "Daily Trailers", "daily_trailers");
        _api.Telegram.MakeAdmin(_token, Films, canEdit: true);
        _api.Telegram.MakeAdmin(_token, Trailers, canPost: false);
        _films = await AddChannelAsync("@night_owl_films");
        _trailers = await AddChannelAsync("@daily_trailers");

        var invite = await (await _owner.PostAsync($"/api/bots/{_botId}/uploaders/invite", null)).Content.ReadFromJsonAsync<JsonElement>();
        _api.Telegram.QueueUpdate(_token, Updates.Start(Uploader, "Ramin", payload: $"up_{invite.GetProperty("code").GetString()}"));
        await ApiFactory.Eventually(async () => await _api.DbAsync(db => db.Uploaders.AnyAsync()), "the uploader");
        _api.Telegram.QueueUpdate(_token, Updates.File(Uploader, "Ramin", "video", "VID1", "Interstellar (2014)"));
        await ApiFactory.Eventually(async () => await _api.DbAsync(db => db.Contents.AnyAsync()), "the upload");
        _content = await _api.DbAsync(db => db.Contents.AsNoTracking().SingleAsync());
    }

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    private FakeBot Bot => _api.Telegram.Bot(_token);

    private async Task<Guid> AddChannelAsync(string query)
    {
        var response = await _owner.PostAsJsonAsync("/api/channels", new { query, bots = new[] { _botId } });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement>())[0].GetProperty("id").GetGuid();
    }

    private Task<int> TickAsync() => _api.Services.GetRequiredService<BroadcastRunner>().TickAsync(CancellationToken.None);

    private async Task<HttpResponseMessage> PostAsync(object data, byte[]? cover = null)
    {
        var form = new MultipartFormDataContent { { new StringContent(JsonSerializer.Serialize(data)), "data" } };
        if (cover is not null)
            form.Add(new ByteArrayContent(cover) { Headers = { ContentType = new MediaTypeHeaderValue("image/jpeg") } }, "cover", "cover.jpg");
        return await _owner.PostAsync("/api/channel-posts", form);
    }

    private static async Task<JsonElement> OkAsync(HttpResponseMessage response)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private async Task<JsonElement> RowAsync(Guid id) =>
        (await _owner.GetFromJsonAsync<JsonElement>("/api/channel-posts")).EnumerateArray().Single(p => p.GetProperty("id").GetGuid() == id);

    private IEnumerable<FakeSent> InChannel(long chat) => Bot.Sent.Where(s => s.Payload["chat_id"]?.GetValue<long>() == chat);

    [Fact]
    public async Task The_channels_a_bot_can_post_in_are_offered_with_what_stops_the_others()
    {
        var targets = (await _owner.GetFromJsonAsync<JsonElement>($"/api/channel-posts/targets?bot={_botId}")).EnumerateArray().ToList();
        var films = targets.Single(t => t.GetProperty("id").GetGuid() == _films);
        films.GetProperty("canPost").GetBoolean().ShouldBeTrue();
        films.GetProperty("canPin").GetBoolean().ShouldBeTrue();
        var trailers = targets.Single(t => t.GetProperty("id").GetGuid() == _trailers);
        trailers.GetProperty("canPost").GetBoolean().ShouldBeFalse();
        trailers.GetProperty("problem").GetString()!.ShouldContain("can't post in Daily Trailers");
    }

    [Fact]
    public async Task A_post_goes_up_now_with_its_watch_button_and_is_pinned()
    {
        var bad = await PostAsync(new { contentId = _content.Id, channelId = _films, text = "<b>Tonight", buttonText = "▶️ Watch" });
        (await bad.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("fields").GetProperty("text").GetString()!.ShouldContain("never closed");

        var post = await OkAsync(await PostAsync(new
        {
            contentId = _content.Id, channelId = _films, text = "<b>Interstellar</b> is here.\n\nTap Watch.",
            buttonText = "▶️ Watch", source = "night_owl_films", pin = true,
        }));
        post.GetProperty("status").GetString().ShouldBe("scheduled");
        post.GetProperty("watchLink").GetString().ShouldBe($"https://t.me/night_owl_bot?start={_content.Code}-night_owl_films");

        await TickAsync();
        await ApiFactory.Eventually(() => Task.FromResult(InChannel(Films).Any(s => s.Method == "sendMessage")), "the post");
        var sent = InChannel(Films).Single(s => s.Method == "sendMessage");
        sent.Payload["text"]!.GetValue<string>().ShouldBe("<b>Interstellar</b> is here.\n\nTap Watch.");
        var button = sent.Payload["reply_markup"]!["inline_keyboard"]![0]![0]!;
        button["text"]!.GetValue<string>().ShouldBe("▶️ Watch");
        button["url"]!.GetValue<string>().ShouldBe($"https://t.me/night_owl_bot?start={_content.Code}-night_owl_films");

        await TickAsync();
        var posted = await RowAsync(post.GetProperty("id").GetGuid());
        posted.GetProperty("status").GetString().ShouldBe("posted");
        posted.GetProperty("link").GetString().ShouldBe($"https://t.me/night_owl_films/{sent.MessageId}");
        await ApiFactory.Eventually(() => Task.FromResult(InChannel(Films).Any(s => s.Method == "pinChatMessage")), "the pin");
        InChannel(Films).Single(s => s.Method == "pinChatMessage").Payload["message_id"]!.GetValue<long>().ShouldBe(sent.MessageId);
    }

    [Fact]
    public async Task A_scheduled_post_waits_and_can_be_changed_or_cancelled_before_its_time()
    {
        var at = _api.Clock.GetUtcNow().AddHours(3);
        var post = await OkAsync(await PostAsync(new
        {
            contentId = _content.Id, channelId = _films, text = "Tonight at nine", buttonText = "▶️ Watch", postAt = at,
        }));
        var id = post.GetProperty("id").GetGuid();
        await TickAsync();
        InChannel(Films).ShouldBeEmpty();

        var changed = await OkAsync(await _owner.PutAsJsonAsync($"/api/channel-posts/{id}", new
        {
            contentId = _content.Id, channelId = _films, text = "Tonight at ten", buttonText = "Watch now", postAt = at.AddHours(1),
        }));
        changed.GetProperty("text").GetString().ShouldBe("Tonight at ten");

        var cancelled = await OkAsync(await _owner.PostAsync($"/api/channel-posts/{id}/cancel", null));
        cancelled.GetProperty("status").GetString().ShouldBe("cancelled");
        _api.Clock.Advance(TimeSpan.FromHours(5));
        await TickAsync();
        await Task.Delay(300);
        InChannel(Films).ShouldBeEmpty();
        (await _owner.DeleteAsync($"/api/channel-posts/{id}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
    }

    [Fact]
    public async Task A_post_the_bot_cant_make_keeps_trying_then_fails_with_the_reason()
    {
        var post = await OkAsync(await PostAsync(new
        {
            contentId = _content.Id, channelId = _trailers, text = "New trailer", buttonText = "▶️ Watch",
        }));
        var id = post.GetProperty("id").GetGuid();
        await TickAsync();
        var waiting = await RowAsync(id);
        waiting.GetProperty("status").GetString().ShouldBe("scheduled");
        waiting.GetProperty("problem").GetString()!.ShouldContain("can't post in Daily Trailers");

        _api.Clock.Advance(ChannelPostService.GiveUpAfter);
        await TickAsync();
        (await RowAsync(id)).GetProperty("status").GetString().ShouldBe("failed");
        InChannel(Trailers).ShouldBeEmpty();
    }

    [Fact]
    public async Task A_cover_picture_goes_up_with_the_post()
    {
        var notPicture = new MultipartFormDataContent
        {
            { new StringContent(JsonSerializer.Serialize(new { contentId = _content.Id, channelId = _films, text = "Hi", buttonText = "Watch" })), "data" },
            { new ByteArrayContent(new byte[100]) { Headers = { ContentType = new MediaTypeHeaderValue("video/mp4") } }, "cover", "clip.mp4" },
        };
        (await _owner.PostAsync("/api/channel-posts", notPicture)).StatusCode.ShouldBe(HttpStatusCode.BadRequest);

        var post = await OkAsync(await PostAsync(new { contentId = _content.Id, channelId = _films, text = "Poster night", buttonText = "▶️ Watch" },
            cover: new byte[4096]));
        post.GetProperty("hasCover").GetBoolean().ShouldBeTrue();
        await TickAsync();
        await ApiFactory.Eventually(() => Task.FromResult(InChannel(Films).Any(s => s.Method == "sendPhoto")), "the post");
        var sent = InChannel(Films).Single(s => s.Method == "sendPhoto");
        sent.Payload["photo"]!["uploaded"]!.GetValue<string>().ShouldBe("cover.jpg");
        sent.Payload["caption"]!.GetValue<string>().ShouldBe("Poster night");
    }
}
