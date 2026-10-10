using System.Text.Json.Nodes;
using SponsorBot.Core.Broadcasts;
using SponsorBot.Host.Features.Broadcasts;

namespace SponsorBot.Tests.Unit;

public class BroadcastRulesTests
{
    [Fact]
    public void A_broadcast_needs_words_or_a_picture_and_a_caption_is_shorter()
    {
        BroadcastRules.CheckText(null, hasMedia: false).ShouldBe("Write the message, or add a picture or video.");
        BroadcastRules.CheckText(null, hasMedia: true).ShouldBeNull();
        BroadcastRules.CheckText("Hi {first_name}", hasMedia: false).ShouldBeNull();
        BroadcastRules.CheckText("Hi {name}", hasMedia: false)!.ShouldContain("{first_name}");
        BroadcastRules.CheckText(new string('a', 2000), hasMedia: false).ShouldBeNull();
        BroadcastRules.CheckText(new string('a', 2000), hasMedia: true).ShouldBe("Too long: Telegram takes up to 1024 characters here.");
    }

    [Fact]
    public void Buttons_are_a_few_links_with_short_texts()
    {
        BroadcastRules.CheckButtons([new("Open", "https://t.me/cinema_club")]).ShouldBeNull();
        BroadcastRules.CheckButtons([new("Open", "tg://resolve?domain=cinema_club")]).ShouldBeNull();
        BroadcastRules.CheckButtons([new("", "https://x.io")]).ShouldBe("Every button needs its text.");
        BroadcastRules.CheckButtons([new("Open", "javascript:alert(1)")]).ShouldBe("Links start with https://, http:// or tg://.");
        BroadcastRules.CheckButtons(Enumerable.Range(0, 7).Select(i => new BroadcastButton($"B{i}", "https://x.io")).ToList())
            .ShouldBe("At most 6 buttons.");
    }

    [Fact]
    public void A_segment_makes_sense_or_says_why_not()
    {
        BroadcastRules.CheckSegment(Segment.Everyone).ShouldBeNull();
        Segment.Everyone.IsEveryone.ShouldBeTrue();
        new Segment(Sources: ["post1"]).IsEveryone.ShouldBeFalse();
        BroadcastRules.CheckSegment(new Segment(ActiveWithinDays: 7, InactiveForDays: 30))
            .ShouldBe("Nobody can be active in the last days and away for longer at once.");
        BroadcastRules.CheckSegment(new Segment(JoinedWithinDays: 0)).ShouldBe("Days run from 1 to 3650.");
        BroadcastRules.CheckSegment(new Segment(Sources: ["post 1"])).ShouldBe("Source tags are letters, digits and _, as in the links.");
        BroadcastRules.CheckSegment(new Segment(Sources: [""])).ShouldBeNull(); // people who came without a tag
        BroadcastRules.CheckSegment(new Segment(Languages: ["english"])).ShouldBe("Languages are two- or three-letter codes, like en or fa.");
    }

    [Theory]
    [InlineData("image/png", 1000, "photo", null)]
    [InlineData("video/mp4", 1000, "video", null)]
    [InlineData("image/gif", 1000, "animation", null)]
    [InlineData("application/pdf", 1000, null, "Use a JPEG, PNG or WebP picture, an MP4 video or a GIF.")]
    [InlineData("image/jpeg", 11 * 1024 * 1024, null, "Keep it under 10 MB.")]
    [InlineData("video/mp4", 21 * 1024 * 1024, null, "Keep it under 20 MB.")]
    public void Media_is_a_picture_video_or_gif_of_a_sensible_size(string type, long length, string? kind, string? problem)
    {
        BroadcastRules.CheckMedia(type, length).ShouldBe((kind, problem));
    }

    [Fact]
    public void A_cover_is_only_ever_a_picture()
    {
        BroadcastRules.CheckCover("image/webp", 100).ShouldBe(("photo", (string?)null));
        BroadcastRules.CheckCover("video/mp4", 100).ShouldBe(((string?)null, "A cover is a picture: JPEG, PNG or WebP."));
    }

    [Theory]
    [InlineData("night_owl_films", "Night Owl Films", "night_owl_films")]
    [InlineData(null, "Film Facts!", "Film_Facts")]
    [InlineData(null, "فیلم", "post")]
    public void A_channel_gives_its_posts_a_source_tag(string? username, string title, string tag)
    {
        BroadcastRules.TagFor(username, title).ShouldBe(tag);
    }

    [Fact]
    public void The_file_id_comes_from_the_message_telegram_sent()
    {
        var photo = JsonNode.Parse("""{"photo":[{"file_id":"small"},{"file_id":"large"}]}""");
        BroadcastService.FileIdIn(photo, "photo").ShouldBe("large");
        BroadcastService.FileIdIn(JsonNode.Parse("""{"video":{"file_id":"v1"}}"""), "video").ShouldBe("v1");
        BroadcastService.FileIdIn(JsonNode.Parse("""{"document":{"file_id":"g1"}}"""), "animation").ShouldBe("g1");
        BroadcastService.FileIdIn(JsonNode.Parse("{}"), "photo").ShouldBeNull();
    }

    [Theory]
    [InlineData("poster.png", "photo", "poster.png")]
    [InlineData("پوستر فیلم.JPG", "photo", "photo.jpg")]
    [InlineData("../../etc/passwd", "photo", "passwd.jpg")]
    [InlineData("clip", "video", "clip.mp4")]
    public void Uploaded_files_get_safe_names(string name, string kind, string safe)
    {
        BroadcastEndpoints.SafeName(name, kind).ShouldBe(safe);
    }

    [Fact]
    public void The_watch_link_carries_the_posts_source_tag()
    {
        ChannelPostService.WatchLink("night_owl_bot", "Ab3dEf7h", "night_owl_films").ShouldBe("https://t.me/night_owl_bot?start=Ab3dEf7h-night_owl_films");
        ChannelPostService.WatchLink("night_owl_bot", "Ab3dEf7h", null).ShouldBe("https://t.me/night_owl_bot?start=Ab3dEf7h");
    }
}
