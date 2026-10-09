using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Gating;
using SponsorBot.Core.Library;
using SponsorBot.Core.Queue;
using SponsorBot.Data;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Telegram;

namespace SponsorBot.Host.Features.Gate;

/// <summary>
/// The forced-join gate. Before content goes out, the visitor's channels are checked; if any are missing, one message
/// lists just those with a Join button each and an "I've joined" button. Tapping it checks again: the message shrinks
/// to what's still missing, or disappears and the content follows. People who leave soon after can be re-gated.
/// </summary>
public sealed class GateService(SponsorBotDbContext db, Outbox outbox, Membership membership, BotDirectory directory,
    BotProfiles profiles, TimeProvider clock, ILogger<GateService> logger)
{
    public const string CallbackPrefix = "gate:";

    /// <summary>
    /// Shows the gate when the visitor still has channels to join, and returns true. False means they may have the
    /// content now: they're in every channel, the content isn't gated, or the bot has no gate.
    /// </summary>
    public async Task<bool> HoldAsync(Guid botId, TgUser user, Content content, string? source, CancellationToken ct)
    {
        if (!content.Gated) return false;
        var profile = await profiles.GetAsync(botId, ct);
        if (!profile.Settings.GateOn) return false;

        var channels = await GateChannelsAsync(botId, null, ct);
        if (channels.Count == 0) return false;
        var required = GateRules.Pick(channels, profile.Settings.PerVisit, profile.Settings.Order, user.Id, Random.Shared);
        var checks = await CheckAsync(botId, required, user.Id, ct);
        var missing = checks.Where(c => c.State == MemberState.Missing).Select(c => c.Channel).ToList();
        if (missing.Count == 0) return false;

        var gate = new GateVisit
        {
            BotId = botId,
            UserId = user.Id,
            ContentId = content.Id,
            Source = source,
            ChannelIds = required.Select(c => c.Id).ToArray(),
            MissingAtStart = missing.Select(c => c.Id).ToArray(),
            Shown = missing.Select(c => c.Id).ToArray(),
            CreatedAt = clock.GetUtcNow(),
        };
        db.Gates.Add(gate);
        await db.SaveChangesAsync(ct); // the button carries its id

        var text = profile.For(user, MessageTexts.Gate, ("title", content.Title), ("count", missing.Count));
        outbox.SendHtml(botId, user.Id, text, OutboxPriority.Interactive, "gate", Keyboard(profile, missing, gate.Id));
        return true;
    }

    /// <summary>
    /// A tap on an inline button. For "I've joined": checks again, and returns the gate once everything is joined so the
    /// caller hands out its content. Every tap is answered, or Telegram keeps the button spinning.
    /// </summary>
    public async Task<GateVisit?> OnCallbackAsync(Guid botId, TgCallbackQuery query, CancellationToken ct)
    {
        if (query.Data?.StartsWith(CallbackPrefix, StringComparison.Ordinal) != true ||
            !long.TryParse(query.Data.AsSpan(CallbackPrefix.Length), out var gateId))
        {
            Answer(botId, query);
            return null;
        }

        var gate = await db.Gates.SingleOrDefaultAsync(g => g.Id == gateId && g.BotId == botId, ct);
        if (gate is null || gate.UserId != query.From.Id)
        {
            Answer(botId, query, "This button has expired. Open the post’s link again.", alert: true);
            return null;
        }
        if (gate.PassedAt is not null)
        {
            Answer(botId, query);
            return null;
        }

        var profile = await profiles.GetAsync(botId, ct);
        var channels = await GateChannelsAsync(botId, gate.ChannelIds, ct);
        var checks = await CheckAsync(botId, channels, query.From.Id, ct);
        var missing = checks.Where(c => c.State == MemberState.Missing).Select(c => c.Channel).ToList();
        gate.Checks++;

        if (missing.Count > 0)
        {
            Answer(botId, query, profile.Text(MessageTexts.NotJoined,
                ("missing", string.Join(", ", missing.Select(c => c.Title))), ("count", missing.Count)), alert: true);
            var shown = missing.Select(c => c.Id).ToArray();
            if (!shown.SequenceEqual(gate.Shown) && query.Message is { } message)
            {
                gate.Shown = shown;
                outbox.Enqueue(botId, query.From.Id, "editMessageReplyMarkup", new JsonObject
                {
                    ["chat_id"] = message.Chat.Id,
                    ["message_id"] = message.MessageId,
                    ["reply_markup"] = new JsonObject { ["inline_keyboard"] = Keyboard(profile, missing, gate.Id) },
                }, OutboxPriority.Interactive, "gate");
            }
            return null;
        }

        var now = clock.GetUtcNow();
        gate.PassedAt = now;
        gate.Shown = [];
        foreach (var check in checks.Where(c => c.State == MemberState.Joined && gate.MissingAtStart.Contains(c.Channel.Id)))
            db.ChannelJoins.Add(new ChannelJoin
            {
                BotId = botId, ChannelId = check.Channel.Id, UserId = gate.UserId, GateId = gate.Id, At = now,
            });

        Answer(botId, query);
        if (query.Message is { } done)
            outbox.Enqueue(botId, query.From.Id, "deleteMessage",
                new JsonObject { ["chat_id"] = done.Chat.Id, ["message_id"] = done.MessageId },
                OutboxPriority.Interactive, "gate");
        return gate;
    }

    /// <summary>
    /// Someone's membership of a channel changed. Joins are remembered at once; leaving a gate channel soon after
    /// taking content brings a reminder, and with "remove" the files they got are deleted too.
    /// </summary>
    public async Task OnChatMemberAsync(Guid botId, TgChatMemberUpdated change, CancellationToken ct)
    {
        var user = change.NewChatMember.User;
        if (user.IsBot) return;
        var chatId = change.Chat.Id;
        var isMember = GateRules.IsMember(change.NewChatMember.Status, change.NewChatMember.IsMember);
        if (isMember)
        {
            membership.Remember(chatId, user.Id);
            return;
        }
        membership.Forget(chatId, user.Id);
        if (!GateRules.IsMember(change.OldChatMember.Status, change.OldChatMember.IsMember)) return;

        var profile = await profiles.GetAsync(botId, ct);
        if (profile.Settings.Regate == RegateMode.Off || !profile.Settings.GateOn) return;
        var channel = await db.Channels.AsNoTracking()
            .SingleOrDefaultAsync(c => c.BotId == botId && c.ChatId == chatId && c.InGate, ct);
        if (channel?.JoinUrl is null) return;

        var now = clock.GetUtcNow();
        var since = now.AddHours(-Math.Clamp(profile.Settings.RegateHours, 1, GateRules.MaxRegateHours));
        var deliveries = await db.Deliveries
            .Where(d => d.BotId == botId && d.UserId == user.Id && d.CreatedAt >= since)
            .ToListAsync(ct);
        if (deliveries.Count == 0) return;

        var removed = false;
        if (profile.Settings.Regate == RegateMode.Remove)
        {
            // Telegram lets a bot delete what it sent for 48 hours.
            var deletable = now.AddHours(-GateRules.MaxRegateHours);
            foreach (var delivery in deliveries.Where(d => d.DeletedAt is null && d.MessageIds.Length > 0 && d.CreatedAt >= deletable))
            {
                delivery.DeletedAt = now;
                foreach (var chunk in delivery.MessageIds.Chunk(100))
                    outbox.Enqueue(botId, user.Id, "deleteMessages", new JsonObject
                    {
                        ["chat_id"] = user.Id,
                        ["message_ids"] = new JsonArray(chunk.Select(id => (JsonNode?)id).ToArray()),
                    }, OutboxPriority.Interactive, "regate");
                removed = true;
            }
        }

        var text = profile.For(user, removed ? MessageTexts.RegateRemoved : MessageTexts.Regate, ("channel", channel.Title));
        outbox.SendHtml(botId, user.Id, text, OutboxPriority.Interactive, "regate",
            new JsonArray(new JsonArray(new JsonObject { ["text"] = profile.JoinButton(channel), ["url"] = channel.JoinUrl })));
        logger.LogInformation("Bot {BotId}: re-gated a visitor who left {Channel}{Removed}", botId, channel.Title,
            removed ? " (files removed)" : "");
    }

    /// <summary>The bot's channels that take part in the gate, in gate order; optionally only some of them.</summary>
    private async Task<List<Channel>> GateChannelsAsync(Guid botId, Guid[]? only, CancellationToken ct)
    {
        var query = db.Channels.AsNoTracking()
            .Where(c => c.BotId == botId && c.InGate && c.Health == ChannelHealth.Ready);
        if (only is not null) query = query.Where(c => only.Contains(c.Id));
        return await query.OrderBy(c => c.Position).ThenBy(c => c.AddedAt).ToListAsync(ct);
    }

    /// <summary>
    /// Checks membership. A channel the bot can no longer check is marked so the panel shows it, and doesn't hold
    /// anyone up meanwhile.
    /// </summary>
    private async Task<IReadOnlyList<MemberCheck>> CheckAsync(Guid botId, IReadOnlyList<Channel> channels, long userId,
        CancellationToken ct)
    {
        if (channels.Count == 0) return [];
        var bot = await directory.GetAsync(botId, ct) ?? throw new InvalidOperationException("The bot is gone.");
        var checks = await membership.CheckAsync(bot.Token, channels, userId, ct);
        foreach (var unknown in checks.Where(c => c.State == MemberState.Unknown))
        {
            var problem = unknown.Problem ?? "Telegram didn't say";
            var health = Membership.HealthAfter(problem);
            var detail = problem.Length > 300 ? problem[..300] : problem;
            await db.Channels.Where(c => c.Id == unknown.Channel.Id).ExecuteUpdateAsync(s => s
                .SetProperty(c => c.Health, health)
                .SetProperty(c => c.HealthDetail, detail)
                .SetProperty(c => c.UpdatedAt, clock.GetUtcNow()), ct);
            logger.LogWarning("Bot {BotId}: can't check members of {Channel} any more: {Problem}", botId,
                unknown.Channel.Title, problem);
        }
        return checks;
    }

    private static JsonArray Keyboard(BotProfile profile, IEnumerable<Channel> missing, long gateId)
    {
        var rows = new JsonArray();
        foreach (var channel in missing)
            rows.Add(new JsonArray(new JsonObject { ["text"] = profile.JoinButton(channel), ["url"] = channel.JoinUrl }));
        rows.Add(new JsonArray(new JsonObject
        {
            ["text"] = profile.Text(MessageTexts.JoinedButton),
            ["callback_data"] = CallbackPrefix + gateId,
        }));
        return rows;
    }

    /// <summary>Stops the button's spinner, optionally with a toast or (alert) a pop-up.</summary>
    public void Answer(Guid botId, TgCallbackQuery query, string? text = null, bool alert = false)
    {
        var payload = new JsonObject { ["callback_query_id"] = query.Id };
        if (text is not null)
        {
            payload["text"] = text.Length <= 200 ? text : text[..199] + "…";
            payload["show_alert"] = alert;
        }
        outbox.Enqueue(botId, query.From.Id, "answerCallbackQuery", payload, OutboxPriority.Interactive, "callback");
    }
}
