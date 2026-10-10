using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Queue;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Telegram.Fake;

namespace SponsorBot.Tests.Integration;

/// <summary>Phase 12: a bot sends to several chats at once, each chat's messages still in order.</summary>
public class SendingTests : IAsyncLifetime
{
    private readonly ApiFactory _api = new() { Settings = { ["Telegram:SendConcurrency"] = "4" } };
    private HttpClient _owner = null!;
    private string _token = null!;
    private Guid _botId;

    public async Task InitializeAsync()
    {
        await _api.InitializeAsync();
        _owner = await _api.SetUpAsync();
        _token = _api.Telegram.AddBot("night_owl_bot", "Night Owl Films");
        var bot = await (await _owner.PostAsJsonAsync("/api/bots", new { token = _token, mode = "polling" }))
            .Content.ReadFromJsonAsync<JsonElement>();
        _botId = bot.GetProperty("id").GetGuid();
    }

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    [Fact]
    public async Task Chats_are_sent_to_side_by_side_and_each_chat_in_order()
    {
        // Telegram 100 ms away: one at a time, 12 messages would take over a second.
        _api.Telegram.Latency = TimeSpan.FromMilliseconds(100);
        var chats = Enumerable.Range(0, 6).Select(i => 7000L + i).ToArray();
        await _api.DbAsync(async db =>
        {
            var now = _api.Clock.GetUtcNow();
            foreach (var step in new[] { "first", "second" })
                foreach (var chat in chats)
                    db.Outbox.Add(new OutboxMessage
                    {
                        BotId = _botId, ChatId = chat, Method = "sendMessage", Purpose = "test", Priority = OutboxPriority.Interactive,
                        Payload = new JsonObject { ["chat_id"] = chat, ["text"] = step }.ToJsonString(),
                        Status = OutboxStatus.Pending, CreatedAt = now, NotBefore = now,
                    });
            return await db.SaveChangesAsync();
        });

        var bot = _api.Telegram.Bot(_token);
        await ApiFactory.Eventually(() => Task.FromResult(
            bot.Sent.Count(s => s.Payload["text"]?.GetValue<string>() is "first" or "second") == 12), "all twelve");

        _api.Telegram.MaxInFlight.ShouldBeInRange(2, 4);
        foreach (var chat in chats)
            bot.Sent.Where(s => s.Payload["chat_id"]?.GetValue<long>() == chat)
                .Select(s => s.Payload["text"]!.GetValue<string>()).ShouldBe(["first", "second"]);
        (await _api.DbAsync(db => db.Outbox.CountAsync(o => o.BotId == _botId && o.Status == OutboxStatus.Sent && o.Purpose == "test")))
            .ShouldBe(12);
    }
}
