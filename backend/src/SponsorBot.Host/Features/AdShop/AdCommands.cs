using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Queue;
using SponsorBot.Data;
using SponsorBot.Host.Features.Gate;
using SponsorBot.Host.Features.Queue;

namespace SponsorBot.Host.Features.AdShop;

/// <summary>
/// The bot's menu: /ads and /orders are in it while the bot sells something, and gone when it sells nothing. The menu
/// is the bot's own: a bot with nothing on sale has its commands cleared (any set in @BotFather included).
/// </summary>
public sealed class AdCommands(SponsorBotDbContext db, Outbox outbox, BotProfiles profiles)
{
    /// <summary>
    /// Sets the menu of each bot. <paramref name="clearIdle"/> false leaves the menu of bots that sell nothing alone
    /// (a text edit shouldn't wipe commands set elsewhere).
    /// </summary>
    public async Task SyncAsync(IEnumerable<Guid> botIds, CancellationToken ct, bool clearIdle = true)
    {
        foreach (var botId in botIds.Distinct())
        {
            if (!await db.Bots.AnyAsync(b => b.Id == botId, ct)) continue;
            var sells = await db.RateCards.AnyAsync(c => c.Active && c.BotIds.Contains(botId), ct);
            if (!sells)
            {
                if (!clearIdle) continue;
                outbox.Enqueue(botId, 0, "deleteMyCommands", new JsonObject(), OutboxPriority.Shop, "commands");
                continue;
            }
            var profile = await profiles.GetAsync(botId, ct);
            outbox.Enqueue(botId, 0, "setMyCommands", new JsonObject
            {
                ["commands"] = new JsonArray(
                    new JsonObject { ["command"] = "ads", ["description"] = profile.Text(MessageTexts.AdsCommand) },
                    new JsonObject { ["command"] = "orders", ["description"] = profile.Text(MessageTexts.AdsOrdersButton) }),
            }, OutboxPriority.Shop, "commands");
        }
    }
}
