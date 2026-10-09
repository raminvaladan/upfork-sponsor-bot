using System.Text.Json;
using System.Text.Json.Nodes;
using SponsorBot.Core.Library;
using SponsorBot.Telegram.Fake;

namespace SponsorBot.Tests.Unit;

public class ContentRulesTests
{
    [Theory]
    [InlineData("Ab3dEf7h", true, "Ab3dEf7h", null)]
    [InlineData("Ab3dEf7h-channel_2", true, "Ab3dEf7h", "channel_2")]
    [InlineData("Ab3dEf7h-", true, "Ab3dEf7h", null)]
    [InlineData("Ab3dEf7h-bad!tag", true, "Ab3dEf7h", null)]
    [InlineData("up_K7Q2XFAB", false, "", null)]
    [InlineData("short", false, "", null)]
    [InlineData("has_underscore", false, "", null)]
    [InlineData(null, false, "", null)]
    public void Reads_content_links(string? payload, bool ok, string code, string? source)
    {
        ContentRules.TryParseLink(payload, out var parsedCode, out var parsedSource).ShouldBe(ok);
        parsedCode.ShouldBe(code);
        parsedSource.ShouldBe(source);
    }

    [Fact]
    public void New_codes_are_link_safe_and_unambiguous()
    {
        for (var i = 0; i < 200; i++)
        {
            var code = ContentRules.NewCode();
            code.Length.ShouldBe(8);
            code.ShouldAllBe(c => char.IsAsciiLetterOrDigit(c));
            code.IndexOfAny(['0', 'O', '1', 'l', 'I']).ShouldBe(-1);
            ContentRules.TryParseLink(code, out _, out _).ShouldBeTrue();
        }
    }

    [Fact]
    public void Only_generated_codes_count_as_content_links_when_unknown()
    {
        ContentRules.LooksGenerated(ContentRules.NewCode()).ShouldBeTrue();
        ContentRules.LooksGenerated("interstellar").ShouldBeFalse();
        ContentRules.LooksGenerated("promo123").ShouldBeFalse(); // 1 is not in the alphabet
    }

    [Theory]
    [InlineData(45, "45 seconds")]
    [InlineData(60, "1 minute")]
    [InlineData(1800, "30 minutes")]
    [InlineData(3600, "1 hour")]
    [InlineData(5400, "1 hour 30 minutes")]
    [InlineData(90000, "1 day 1 hour")]
    public void Describes_durations(int seconds, string text) => ContentRules.Describe(seconds).ShouldBe(text);

    [Fact]
    public void Timed_views_stay_within_what_telegram_can_delete()
    {
        ContentRules.CheckViewSeconds(ViewMode.Stays, null).ShouldBeNull();
        ContentRules.CheckViewSeconds(ViewMode.Timed, null).ShouldNotBeNull();
        ContentRules.CheckViewSeconds(ViewMode.Timed, 30).ShouldNotBeNull();
        ContentRules.CheckViewSeconds(ViewMode.Timed, 1800).ShouldBeNull();
        ContentRules.CheckViewSeconds(ViewMode.Timed, 48 * 3600).ShouldNotBeNull();
    }

    [Fact]
    public void Titles_come_from_captions_then_file_names()
    {
        ContentRules.TitleFor([new ContentItem { Kind = "video", Text = "\n Interstellar (2014) \nPart 1" }], "x")
            .ShouldBe("Interstellar (2014)");
        ContentRules.TitleFor([new ContentItem { Kind = "document", FileName = "dune.mkv" }], "x").ShouldBe("dune.mkv");
        ContentRules.TitleFor([new ContentItem { Kind = "photo" }], "Photo · Oct 9").ShouldBe("Photo · Oct 9");
        ContentRules.KindOf([new ContentItem { Kind = "video" }, new ContentItem { Kind = "video" }]).ShouldBe("video");
        ContentRules.KindOf([new ContentItem { Kind = "video" }, new ContentItem { Kind = "text" }]).ShouldBe("mixed");
    }
}

public class ItemReaderTests
{
    private static ContentItem? Read(JsonObject update) =>
        ItemReader.Read(JsonDocument.Parse(update["message"]!.ToJsonString()).RootElement);

    [Fact]
    public void Reads_a_video_with_its_caption_and_album()
    {
        var item = Read(Updates.File(1, "A", "video", "VID1", caption: "Dune", mediaGroupId: "g1", fileName: "dune.mp4"))!;
        item.Kind.ShouldBe("video");
        item.FileId.ShouldBe("VID1");
        item.Text.ShouldBe("Dune");
        item.MediaGroupId.ShouldBe("g1");
        item.FileName.ShouldBe("dune.mp4");
        item.Duration.ShouldBe(90);
    }

    [Fact]
    public void Picks_the_largest_photo()
    {
        var item = Read(Updates.Photo(1, "A", "PHOTO1"))!;
        item.Kind.ShouldBe("photo");
        item.FileId.ShouldBe("PHOTO1");
    }

    [Fact]
    public void A_gif_is_an_animation_not_a_document()
    {
        var update = Updates.File(1, "A", "animation", "GIF1");
        update["message"]!["document"] = new JsonObject { ["file_id"] = "GIF1", ["file_unique_id"] = "u" };
        Read(update)!.Kind.ShouldBe("animation");
    }

    [Fact]
    public void Reads_text_with_formatting_and_refuses_polls()
    {
        var text = Updates.PrivateText(1, "A", "Episode list");
        text["message"]!["entities"] = new JsonArray(new JsonObject { ["type"] = "bold", ["offset"] = 0, ["length"] = 7 });
        var item = Read(text)!;
        item.Kind.ShouldBe("text");
        item.Entities!.ShouldContain("bold");

        var poll = Updates.PrivateText(1, "A", "");
        poll["message"]!.AsObject().Remove("text");
        poll["message"]!["poll"] = new JsonObject { ["id"] = "1" };
        Read(poll).ShouldBeNull();
    }
}

public class SendPlanTests
{
    private static ContentItem Item(int position, string kind, string? group = null, string? text = null) =>
        new() { Position = position, Kind = kind, FileId = kind == "text" ? null : $"F{position}", MediaGroupId = group, Text = text };

    [Fact]
    public void Sends_each_kind_by_file_id_protected()
    {
        var calls = SendPlan.For([Item(0, "video", text: "Dune")], 42, protect: true);
        calls.Count.ShouldBe(1);
        calls[0].Method.ShouldBe("sendVideo");
        calls[0].Payload["video"]!.GetValue<string>().ShouldBe("F0");
        calls[0].Payload["caption"]!.GetValue<string>().ShouldBe("Dune");
        calls[0].Payload["protect_content"]!.GetValue<bool>().ShouldBeTrue();
        calls[0].Payload["chat_id"]!.GetValue<long>().ShouldBe(42);
    }

    [Fact]
    public void Albums_go_out_as_albums_ten_at_a_time_and_order_is_kept()
    {
        var items = new List<ContentItem> { Item(0, "text", text: "Read me") };
        items.AddRange(Enumerable.Range(1, 12).Select(i => Item(i, "photo", "g")));
        items.Add(Item(13, "document"));

        var calls = SendPlan.For(items, 1, protect: false);
        calls.Select(c => c.Method).ShouldBe(["sendMessage", "sendMediaGroup", "sendMediaGroup", "sendDocument"]);
        calls[1].Payload["media"]!.AsArray().Count.ShouldBe(10);
        calls[2].Payload["media"]!.AsArray().Count.ShouldBe(2);
        calls[3].Payload["protect_content"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Fact]
    public void Video_notes_and_stickers_carry_no_caption()
    {
        var call = SendPlan.For([Item(0, "video_note", text: "ignored")], 1, true)[0];
        call.Method.ShouldBe("sendVideoNote");
        call.Payload.ContainsKey("caption").ShouldBeFalse();
    }
}
