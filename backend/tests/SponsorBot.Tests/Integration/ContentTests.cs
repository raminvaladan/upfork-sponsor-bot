using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Library;
using SponsorBot.Telegram.Fake;

namespace SponsorBot.Tests.Integration;

/// <summary>Phase 3 end to end: uploading through the bot, links, protected and timed delivery, the library API.</summary>
public class ContentTests : IAsyncLifetime
{
    private readonly ApiFactory _api = new();
    private HttpClient _owner = null!;
    private Guid _botId;
    private string _token = null!;
    private const long Uploader = 500;
    private const long Visitor = 900;

    public async Task InitializeAsync()
    {
        await _api.InitializeAsync();
        _owner = await _api.SetUpAsync();
        _token = _api.Telegram.AddBot("night_owl_bot", "Night Owl Films");
        var response = await _owner.PostAsJsonAsync("/api/bots", new { token = _token, mode = "polling" });
        _botId = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
    }

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    private FakeBot Bot => _api.Telegram.Bot(_token);

    private IEnumerable<FakeSent> SentTo(long chat) =>
        Bot.Sent.Where(s => s.Payload["chat_id"]?.GetValue<long>() == chat);

    private async Task<string> InviteAsync()
    {
        var invite = await (await _owner.PostAsync($"/api/bots/{_botId}/uploaders/invite", null))
            .Content.ReadFromJsonAsync<JsonElement>();
        invite.GetProperty("link").GetString().ShouldEndWith(invite.GetProperty("code").GetString()!);
        return invite.GetProperty("code").GetString()!;
    }

    private async Task BecomeUploaderAsync()
    {
        var code = await InviteAsync();
        _api.Telegram.QueueUpdate(_token, Updates.Start(Uploader, "Ramin", payload: $"up_{code}"));
        await ApiFactory.Eventually(async () => await _api.DbAsync(db => db.Uploaders.AnyAsync(u => u.UserId == Uploader)),
            "the uploader invite to be used");
    }

    private Task<Content?> LatestContentAsync() =>
        _api.DbAsync(db => db.Contents.AsNoTracking().Include(c => c.Items).OrderByDescending(c => c.CreatedAt)
            .FirstOrDefaultAsync());

    private async Task<Content> UploadVideoAsync(string fileId = "VID1", string caption = "Interstellar (2014)")
    {
        var before = await _api.DbAsync(db => db.Contents.CountAsync());
        _api.Telegram.QueueUpdate(_token, Updates.File(Uploader, "Ramin", "video", fileId, caption, fileName: "i.mp4"));
        await ApiFactory.Eventually(async () => await _api.DbAsync(db => db.Contents.CountAsync()) > before, "the upload");
        return (await LatestContentAsync())!;
    }

    [Fact]
    public async Task An_invite_works_once_and_expires()
    {
        await BecomeUploaderAsync();
        var uploaders = await _owner.GetFromJsonAsync<JsonElement>($"/api/bots/{_botId}/uploaders");
        uploaders[0].GetProperty("name").GetString().ShouldBe("Ramin");

        var code = await InviteAsync();
        _api.Telegram.QueueUpdate(_token, Updates.Start(501, "Leo", payload: $"up_{code}"));
        await ApiFactory.Eventually(async () => await _api.DbAsync(db => db.Uploaders.CountAsync()) == 2, "Leo");
        var status = await _owner.GetFromJsonAsync<JsonElement>($"/api/bots/{_botId}/uploaders/invite/{code}");
        status.GetProperty("used").GetBoolean().ShouldBeTrue();
        status.GetProperty("usedBy").GetString().ShouldBe("Leo");

        _api.Telegram.QueueUpdate(_token, Updates.Start(502, "Mallory", payload: $"up_{code}"));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(502).Any()), "the refusal");
        SentTo(502).Last().Payload["text"]!.GetValue<string>().ShouldContain("expired or was already used");

        var late = await InviteAsync();
        _api.Clock.Advance(TimeSpan.FromMinutes(31));
        _api.Telegram.QueueUpdate(_token, Updates.Start(503, "Late", payload: $"up_{late}"));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(503).Any()), "the late refusal");
        (await _api.DbAsync(db => db.Uploaders.CountAsync())).ShouldBe(2);
    }

    [Fact]
    public async Task An_upload_gets_a_link_and_a_post_and_visitors_get_it_protected()
    {
        await BecomeUploaderAsync();
        var content = await UploadVideoAsync();
        content.Title.ShouldBe("Interstellar (2014)");
        content.Protect.ShouldBeTrue();
        content.Items.Single().FileId.ShouldBe("VID1");

        await ApiFactory.Eventually(() => Task.FromResult(SentTo(Uploader).Any(s => s.Payload["reply_markup"] is not null)),
            "the post preview");
        var saved = SentTo(Uploader).First(s => s.Payload["text"]!.GetValue<string>().Contains("Saved"));
        saved.Payload["text"]!.GetValue<string>().ShouldContain($"https://t.me/night_owl_bot?start={content.Code}");
        var post = SentTo(Uploader).First(s => s.Payload["reply_markup"] is not null);
        post.Payload["reply_markup"]!["inline_keyboard"]![0]![0]!["url"]!.GetValue<string>()
            .ShouldBe($"https://t.me/night_owl_bot?start={content.Code}");

        _api.Telegram.QueueUpdate(_token, Updates.Start(Visitor, "Sara", payload: $"{content.Code}-channel1"));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(Visitor).Any(s => s.Method == "sendVideo")), "the delivery");
        var video = SentTo(Visitor).Single(s => s.Method == "sendVideo");
        video.Payload["video"]!.GetValue<string>().ShouldBe("VID1");
        video.Payload["protect_content"]!.GetValue<bool>().ShouldBeTrue();

        await ApiFactory.Eventually(async () =>
            (await _api.DbAsync(db => db.Deliveries.AsNoTracking().SingleAsync())).MessageIds.Length == 1,
            "the delivery to record its message");
        var delivery = await _api.DbAsync(db => db.Deliveries.AsNoTracking().SingleAsync());
        delivery.Source.ShouldBe("channel1");
        delivery.DeleteAt.ShouldBeNull();

        var detail = await _owner.GetFromJsonAsync<JsonElement>($"/api/content/{content.Id}");
        detail.GetProperty("content").GetProperty("deliveries").GetInt32().ShouldBe(1);
        detail.GetProperty("sources")[0].GetProperty("source").GetString().ShouldBe("channel1");
        detail.GetProperty("uploadedByName").GetString().ShouldBe("Ramin");
    }

    [Fact]
    public async Task A_timed_view_is_deleted_when_its_time_is_up()
    {
        await BecomeUploaderAsync();
        var content = await UploadVideoAsync();
        var update = await _owner.PutAsJsonAsync($"/api/content/{content.Id}", new { viewMode = "timed", viewSeconds = 120 });
        update.StatusCode.ShouldBe(HttpStatusCode.OK);

        _api.Telegram.QueueUpdate(_token, Updates.Start(Visitor, "Sara", payload: content.Code));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(Visitor).Count() >= 2), "the video and the note");
        SentTo(Visitor).Last().Payload["text"]!.GetValue<string>().ShouldContain("2 minutes");
        await ApiFactory.Eventually(async () =>
            (await _api.DbAsync(db => db.Deliveries.AsNoTracking().SingleAsync())).MessageIds.Length == 2, "both ids");

        await Task.Delay(3500);
        SentTo(Visitor).Any(s => s.Method == "deleteMessages").ShouldBeFalse(); // not before its time

        _api.Clock.Advance(TimeSpan.FromMinutes(3));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(Visitor).Any(s => s.Method == "deleteMessages")),
            "the deletion");
        var ids = (await _api.DbAsync(db => db.Deliveries.AsNoTracking().SingleAsync())).MessageIds;
        var deleted = SentTo(Visitor).Single(s => s.Method == "deleteMessages").Payload["message_ids"]!.AsArray()
            .Select(n => n!.GetValue<long>());
        deleted.ShouldBe(ids, ignoreOrder: true);
    }

    [Fact]
    public async Task An_album_becomes_one_content_and_goes_out_as_an_album()
    {
        await BecomeUploaderAsync();
        for (var i = 1; i <= 3; i++)
            _api.Telegram.QueueUpdate(_token, Updates.Photo(Uploader, "Ramin", $"P{i}", i == 1 ? "Stills" : null, "album-7"));
        await ApiFactory.Eventually(async () =>
            (await LatestContentAsync())?.Items.Count == 3, "the album's three photos in one content");
        (await _api.DbAsync(db => db.Contents.CountAsync())).ShouldBe(1);
        var content = (await LatestContentAsync())!;
        content.Kind.ShouldBe("photo");

        _api.Telegram.QueueUpdate(_token, Updates.Start(Visitor, "Sara", payload: content.Code));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(Visitor).Any()), "the album");
        var album = SentTo(Visitor).First();
        album.Method.ShouldBe("sendMediaGroup");
        album.Payload["media"]!.AsArray().Select(m => m!["media"]!.GetValue<string>()).ShouldBe(["P1", "P2", "P3"]);
    }

    [Fact]
    public async Task A_pack_keeps_its_order_and_text_needs_a_pack()
    {
        await BecomeUploaderAsync();
        _api.Telegram.QueueUpdate(_token, Updates.PrivateText(Uploader, "Ramin", "Just some text"));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(Uploader).Any(s =>
            s.Payload["text"]?.GetValue<string>().Contains("/pack first") == true)), "the hint about packs");

        foreach (var update in new[]
                 {
                     Updates.PrivateText(Uploader, "Ramin", "/pack"),
                     Updates.PrivateText(Uploader, "Ramin", "Season 1, in order"),
                     Updates.File(Uploader, "Ramin", "video", "E1"),
                     Updates.File(Uploader, "Ramin", "document", "SUBS", fileName: "subs.srt"),
                     Updates.PrivateText(Uploader, "Ramin", "/done"),
                 })
            _api.Telegram.QueueUpdate(_token, update);

        await ApiFactory.Eventually(async () => await LatestContentAsync() is not null, "the pack");
        var content = (await LatestContentAsync())!;
        content.Kind.ShouldBe("mixed");
        content.Title.ShouldBe("Season 1, in order");
        content.Items.OrderBy(i => i.Position).Select(i => i.Kind).ShouldBe(["text", "video", "document"]);
        (await _api.DbAsync(db => db.UploadDrafts.CountAsync())).ShouldBe(0);

        _api.Telegram.QueueUpdate(_token, Updates.Start(Visitor, "Sara", payload: content.Code));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(Visitor).Count() == 3), "all three");
        SentTo(Visitor).Select(s => s.Method).ShouldBe(["sendMessage", "sendVideo", "sendDocument"]);
    }

    [Fact]
    public async Task Switched_off_and_unknown_links_say_so_and_strangers_cannot_upload()
    {
        await BecomeUploaderAsync();
        var content = await UploadVideoAsync();
        (await _owner.PutAsJsonAsync($"/api/content/{content.Id}", new { active = false })).StatusCode.ShouldBe(HttpStatusCode.OK);

        _api.Telegram.QueueUpdate(_token, Updates.Start(Visitor, "Sara", payload: content.Code));
        _api.Telegram.QueueUpdate(_token, Updates.Start(901, "Leo", payload: "Ab3dEf7h"));
        _api.Telegram.QueueUpdate(_token, Updates.Start(903, "Kian", payload: "summerpromo"));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(Visitor).Any() && SentTo(901).Any()), "two refusals");
        SentTo(Visitor).Single().Payload["text"]!.GetValue<string>().ShouldContain("active any more");
        SentTo(901).Single().Payload["text"]!.GetValue<string>().ShouldContain("active any more");
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(903).Any()), "the promo visitor's welcome");
        SentTo(903).Single().Payload["text"]!.GetValue<string>().ShouldStartWith("Hi Kian!");

        _api.Telegram.QueueUpdate(_token, Updates.Start(902, "Stranger"));
        _api.Telegram.QueueUpdate(_token, Updates.File(902, "Stranger", "video", "NOPE"));
        await ApiFactory.Eventually(() => Task.FromResult(SentTo(902).Any()), "the stranger's welcome");
        await Task.Delay(1000);
        (await _api.DbAsync(db => db.Contents.CountAsync())).ShouldBe(1);
    }

    [Fact]
    public async Task The_library_lists_filters_edits_and_deletes()
    {
        await BecomeUploaderAsync();
        var dune = await UploadVideoAsync("D1", "Dune Part Two");
        await UploadVideoAsync("O1", "Oppenheimer");

        var all = await _owner.GetFromJsonAsync<JsonElement>("/api/content");
        all.GetProperty("total").GetInt32().ShouldBe(2);
        var search = await _owner.GetFromJsonAsync<JsonElement>("/api/content?q=dune");
        search.GetProperty("items")[0].GetProperty("title").GetString().ShouldBe("Dune Part Two");

        var bad = await _owner.PutAsJsonAsync($"/api/content/{dune.Id}", new { viewMode = "timed", viewSeconds = 48 * 3600 });
        bad.StatusCode.ShouldBe(HttpStatusCode.BadRequest);

        var ok = await _owner.PutAsJsonAsync($"/api/content/{dune.Id}",
            new { title = "Dune: Part Two", category = "Films", viewMode = "timed", viewSeconds = 1800, protect = false });
        ok.StatusCode.ShouldBe(HttpStatusCode.OK);
        var row = await ok.Content.ReadFromJsonAsync<JsonElement>();
        row.GetProperty("title").GetString().ShouldBe("Dune: Part Two");
        row.GetProperty("protect").GetBoolean().ShouldBeFalse();

        var films = await _owner.GetFromJsonAsync<JsonElement>("/api/content?category=Films");
        films.GetProperty("total").GetInt32().ShouldBe(1);
        films.GetProperty("categories")[0].GetString().ShouldBe("Films");
        var timed = await _owner.GetFromJsonAsync<JsonElement>("/api/content?state=timed");
        timed.GetProperty("total").GetInt32().ShouldBe(1);

        (await _owner.DeleteAsync($"/api/content/{dune.Id}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await _owner.GetFromJsonAsync<JsonElement>("/api/content")).GetProperty("total").GetInt32().ShouldBe(1);

        var overview = await _owner.GetFromJsonAsync<JsonElement>("/api/overview");
        overview.GetProperty("contents").GetInt32().ShouldBe(1);
        overview.GetProperty("deliveriesByDay").GetArrayLength().ShouldBe(14);
    }
}
