using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Nodes;
using SponsorBot.Core.Queue;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Telegram;
using SponsorBot.Telegram.Fake;

namespace SponsorBot.Tests.Unit;

public class UpdateEnvelopeTests
{
    private static UpdateEnvelope Read(JsonObject update)
    {
        update["update_id"] ??= 7;
        UpdateEnvelope.TryRead(JsonDocument.Parse(update.ToJsonString()).RootElement, out var envelope).ShouldBeTrue();
        return envelope;
    }

    [Fact]
    public void A_start_message_is_keyed_by_its_sender()
    {
        var envelope = Read(Updates.Start(42, "Sara", payload: "dune"));
        envelope.Kind.ShouldBe("message");
        envelope.ChatKey.ShouldBe(42);
        envelope.UpdateId.ShouldBe(7);
    }

    [Fact]
    public void A_channel_join_is_keyed_by_the_member_not_the_channel()
    {
        var update = new JsonObject
        {
            ["chat_member"] = new JsonObject
            {
                ["chat"] = new JsonObject { ["id"] = -1001, ["type"] = "channel" },
                ["from"] = new JsonObject { ["id"] = 555, ["is_bot"] = false, ["first_name"] = "Admin" },
                ["date"] = 1,
                ["old_chat_member"] = new JsonObject { ["status"] = "left", ["user"] = new JsonObject { ["id"] = 99 } },
                ["new_chat_member"] = new JsonObject { ["status"] = "member", ["user"] = new JsonObject { ["id"] = 99 } },
            },
        };
        var envelope = Read(update);
        envelope.Kind.ShouldBe("chat_member");
        envelope.ChatKey.ShouldBe(99);
    }

    [Fact]
    public void Refuses_things_that_are_not_updates()
    {
        UpdateEnvelope.TryRead(JsonDocument.Parse("""{"hello":1}""").RootElement, out _).ShouldBeFalse();
        UpdateEnvelope.TryRead(JsonDocument.Parse("[]").RootElement, out _).ShouldBeFalse();
    }

    [Fact]
    public void Unknown_update_types_are_kept_as_other()
    {
        UpdateEnvelope.TryRead(JsonDocument.Parse("""{"update_id":3,"poll":{}}""").RootElement, out var envelope)
            .ShouldBeTrue();
        envelope.Kind.ShouldBe("other");
    }
}

public class StartCommandTests
{
    [Theory]
    [InlineData("/start", true, null)]
    [InlineData("/start interstellar", true, "interstellar")]
    [InlineData("  /start   dune-2_part1  ", true, "dune-2_part1")]
    [InlineData("/start@NightOwlBot oppenheimer", true, "oppenheimer")]
    [InlineData("/start@NightOwlBot", true, null)]
    [InlineData("/start has spaces", true, null)]
    [InlineData("/starter", false, null)]
    [InlineData("hello", false, null)]
    [InlineData(null, false, null)]
    public void Reads_start_and_its_payload(string? text, bool isStart, string? payload)
    {
        StartCommand.TryParse(text, out var parsed).ShouldBe(isStart);
        parsed.ShouldBe(payload);
    }

    [Fact]
    public void A_payload_longer_than_telegram_allows_is_ignored() =>
        StartCommand.TryParse("/start " + new string('a', 65), out var payload).ShouldBeTrue();

    [Fact]
    public void Backoff_grows_and_then_gives_up()
    {
        Backoff.After(1).ShouldBe(TimeSpan.FromSeconds(5));
        Backoff.After(2).ShouldBeGreaterThan(Backoff.After(1));
        Backoff.After(99).ShouldBe(TimeSpan.FromHours(1));
        Backoff.MaxAttempts.ShouldBe(6);
    }
}

public class TelegramClientTests
{
    private static (FakeTelegram Fake, TelegramApi Api) Make()
    {
        var fake = new FakeTelegram();
        return (fake, new TelegramApi(new HttpClient(fake), new TelegramOptions()));
    }

    [Theory]
    [InlineData("123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw", true)]
    [InlineData(" 123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw ", true)]
    [InlineData("123456789:short", false)]
    [InlineData("bot123:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw", false)]
    [InlineData("", false)]
    public void Recognises_token_shapes(string token, bool valid) => TelegramApi.IsWellFormedToken(token).ShouldBe(valid);

    [Fact]
    public async Task Reads_the_bot_and_reports_refused_tokens()
    {
        var (fake, api) = Make();
        var token = fake.AddBot("night_owl_bot", "Night Owl");

        var me = await api.GetMeAsync(token, CancellationToken.None);
        me.Username.ShouldBe("night_owl_bot");
        me.IsBot.ShouldBeTrue();
        TelegramApi.BotIdFromToken(token).ShouldBe(me.Id);

        fake.Revoke(token);
        var error = await Should.ThrowAsync<TelegramException>(() => api.GetMeAsync(token, CancellationToken.None));
        error.IsUnauthorized.ShouldBeTrue();
    }

    [Fact]
    public async Task Carries_retry_after_and_blocked_users()
    {
        var (fake, api) = Make();
        var token = fake.AddBot("night_owl_bot", "Night Owl");

        fake.FailNext("sendMessage", 429, "Too Many Requests: retry after 7", 7);
        var slow = await Should.ThrowAsync<TelegramException>(() =>
            api.CallRawAsync(token, "sendMessage", new JsonObject { ["chat_id"] = 1, ["text"] = "hi" }, CancellationToken.None));
        slow.IsTooManyRequests.ShouldBeTrue();
        slow.RetryAfter.ShouldBe(7);

        fake.FailNext("sendMessage", 403, "Forbidden: bot was blocked by the user");
        var blocked = await Should.ThrowAsync<TelegramException>(() =>
            api.CallRawAsync(token, "sendMessage", new JsonObject { ["chat_id"] = 1, ["text"] = "hi" }, CancellationToken.None));
        blocked.IsBlockedByUser.ShouldBeTrue();
    }
}

public class SendLimiterTests
{
    [Fact]
    public async Task Holds_back_a_burst_to_one_chat_but_not_other_chats()
    {
        var limiter = new SendLimiter(perSecond: 100, perChatPerSecond: 2);
        var watch = Stopwatch.StartNew();
        await limiter.WaitAsync(1, CancellationToken.None);
        await limiter.WaitAsync(1, CancellationToken.None);
        await limiter.WaitAsync(2, CancellationToken.None);
        watch.Elapsed.ShouldBeLessThan(TimeSpan.FromMilliseconds(300));

        await limiter.WaitAsync(1, CancellationToken.None); // the third to chat 1 within a second waits
        watch.Elapsed.ShouldBeGreaterThan(TimeSpan.FromMilliseconds(850));
    }
}

public class WorkspaceClockTests
{
    [Fact]
    public void Today_starts_at_local_midnight()
    {
        var now = new DateTimeOffset(2026, 10, 9, 12, 0, 0, TimeSpan.Zero); // 15:30 in Tehran
        WorkspaceClock.StartOfDay("Asia/Tehran", now).ShouldBe(new DateTimeOffset(2026, 10, 8, 20, 30, 0, TimeSpan.Zero));
        WorkspaceClock.StartOfDay("UTC", now, daysBack: 1).ShouldBe(new DateTimeOffset(2026, 10, 8, 0, 0, 0, TimeSpan.Zero));
        WorkspaceClock.Today("Asia/Tehran", new DateTimeOffset(2026, 10, 9, 21, 0, 0, TimeSpan.Zero))
            .ShouldBe(new DateOnly(2026, 10, 10));
    }
}
