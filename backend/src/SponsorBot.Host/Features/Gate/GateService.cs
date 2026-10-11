using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Gating;
using SponsorBot.Core.Library;
using SponsorBot.Core.Queue;
using SponsorBot.Core.Statistics;
using SponsorBot.Data;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Host.Features.Campaigns;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Host.Features.Statistics;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;
using SponsorBot.Telegram;

namespace SponsorBot.Host.Features.Gate;

/// <summary>
/// The forced-join gate. Before content goes out, the visitor's channels are checked; if any are missing, one message
/// lists just those with a Join button each and an "I've joined" button. Tapping it checks again: the message shrinks
/// to what's still missing, or disappears and the content follows. People who leave soon after can be re-gated.
/// </summary>
public sealed class GateService(SponsorBotDbContext db, Outbox outbox, Membership membership, BotDirectory directory,
    BotProfiles profiles, StatsLog stats, TimeProvider clock, ILogger<GateService> logger)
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

        var (channels, weights) = await GateChannelsAsync(botId, null, content.Category, ct);
        if (channels.Count == 0) return false;
        var required = GateRules.Pick(channels, profile.Settings.PerVisit, profile.Settings.Order, user.Id, Random.Shared,
            c => weights[c.Id]);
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
        stats.Add(StatKind.Gate, botId, user.Id, content.Id, source: source);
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
            Answer(botId, query, BotTexts.Say("This button has expired. Open the post’s link again.",
                "این دکمه منقضی شده است. لینک پست را دوباره باز کنید."), alert: true);
            return null;
        }
        if (gate.PassedAt is not null)
        {
            Answer(botId, query);
            return null;
        }

        var profile = await profiles.GetAsync(botId, ct);
        var category = await db.Contents.Where(c => c.Id == gate.ContentId).Select(c => c.Category).SingleOrDefaultAsync(ct);
        var (channels, _) = await GateChannelsAsync(botId, gate.ChannelIds, category, ct);
        var checks = await CheckAsync(botId, channels, query.From.Id, ct);
        var missing = checks.Where(c => c.State == MemberState.Missing).Select(c => c.Channel).ToList();
        gate.Checks++;

        if (missing.Count > 0)
        {
            Answer(botId, query, profile.Text(MessageTexts.NotJoined,
                ("missing", Words.List(profile.Lang, missing.Select(c => c.Title))), ("count", missing.Count)), alert: true);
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
        stats.Add(StatKind.Pass, botId, gate.UserId, gate.ContentId, source: gate.Source);
        var today = await TodayAsync(now, ct);
        foreach (var check in checks.Where(c => c.State == MemberState.Joined && gate.MissingAtStart.Contains(c.Channel.Id)))
        {
            db.ChannelJoins.Add(new ChannelJoin
            {
                BotId = botId, ChannelId = check.Channel.Id, UserId = gate.UserId, GateId = gate.Id, At = now,
            });
            stats.Add(StatKind.Join, botId, gate.UserId, gate.ContentId, check.Channel.Id, gate.Source);
            // Joined while the gate asked: the campaign gets it even if Telegram didn't say which link they used.
            if (check.Channel.CampaignId is { } campaignId)
                await CampaignLedger.CreditAsync(db, campaignId, botId, gate.UserId, "gate", now, today, ct);
        }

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
            if (change.InviteLink?.InviteLink is { } link) await CreditLinkAsync(botId, chatId, user.Id, link, "link", ct);
            return;
        }
        membership.Forget(chatId, user.Id);
        if (!GateRules.IsMember(change.OldChatMember.Status, change.OldChatMember.IsMember)) return;
        await CampaignLedger.LeaveAsync(db, chatId, user.Id, clock.GetUtcNow(), ct);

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

    /// <summary>
    /// Someone asked to join a channel that takes requests. Where the channel counts requests, that's as good as
    /// joining: the gate lets them through, and a request through a campaign's link is credited to it.
    /// </summary>
    public async Task OnJoinRequestAsync(Guid botId, TgChatJoinRequest request, CancellationToken ct)
    {
        if (request.From.IsBot) return;
        var now = clock.GetUtcNow();
        var link = request.InviteLink?.InviteLink;
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO join_requests (bot_id, chat_id, user_id, invite_link, at)
            VALUES ({botId}, {request.Chat.Id}, {request.From.Id}, {link}, {now})
            ON CONFLICT (bot_id, chat_id, user_id) DO UPDATE SET invite_link = excluded.invite_link, at = excluded.at
            """, ct);

        var channel = await db.Channels.AsNoTracking()
            .SingleOrDefaultAsync(c => c.BotId == botId && c.ChatId == request.Chat.Id, ct);
        if (channel is not { CountRequests: true }) return;
        membership.Remember(request.Chat.Id, request.From.Id);
        if (link is not null) await CreditLinkAsync(botId, request.Chat.Id, request.From.Id, link, "request", ct);
    }

    /// <summary>A join through a campaign's own link counts for that campaign, while it runs.</summary>
    private async Task CreditLinkAsync(Guid botId, long chatId, long userId, string link, string via, CancellationToken ct)
    {
        var campaignId = await db.Channels.AsNoTracking()
            .Where(c => c.BotId == botId && c.ChatId == chatId && c.CampaignLink == link)
            .Select(c => c.CampaignId).SingleOrDefaultAsync(ct);
        if (campaignId is not { } id) return;
        var now = clock.GetUtcNow();
        await CampaignLedger.CreditAsync(db, id, botId, userId, via, now, await TodayAsync(now, ct), ct);
    }

    private async Task<DateOnly> TodayAsync(DateTimeOffset now, CancellationToken ct) =>
        WorkspaceClock.Today((await WorkspaceStore.GetAsync(db, ct)).TimeZone, now);

    /// <summary>
    /// The bot's channels that take part in the gate right now, in gate order, with their weight: its own channels
    /// always, a sponsor's while its campaign runs, hasn't hit today's cap, and is meant for this content's category.
    /// </summary>
    private async Task<(List<Channel> Channels, Dictionary<Guid, int> Weights)> GateChannelsAsync(Guid botId, Guid[]? only,
        string? category, CancellationToken ct)
    {
        var today = await TodayAsync(clock.GetUtcNow(), ct);
        var query =
            from c in db.Channels.AsNoTracking()
            where c.BotId == botId && c.InGate && c.Health == ChannelHealth.Ready
            join k in db.Campaigns on c.CampaignId equals k.Id into ks
            from k in ks.DefaultIfEmpty()
            where c.CampaignId == null ||
                  (k.Status == CampaignStatus.Running &&
                   (k.DailyCap == null || k.JoinsDay != today || k.JoinsToday < k.DailyCap) &&
                   (k.Categories.Length == 0 || (category != null && k.Categories.Contains(category))))
            orderby c.Position, c.AddedAt
            select new { Channel = c, Priority = k == null ? (CampaignPriority?)null : k.Priority };
        if (only is not null) query = query.Where(x => only.Contains(x.Channel.Id));
        var rows = await query.ToListAsync(ct);
        return (rows.Select(r => r.Channel).ToList(),
            rows.ToDictionary(r => r.Channel.Id, r => (int)(r.Priority ?? CampaignPriority.Normal)));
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

        // Channels that take join requests: a request counts as joined.
        var requestChats = checks.Where(c => c.State == MemberState.Missing && c.Channel.CountRequests)
            .Select(c => c.Channel.ChatId).ToList();
        if (requestChats.Count > 0)
        {
            var asked = await db.JoinRequests.AsNoTracking()
                .Where(r => r.UserId == userId && requestChats.Contains(r.ChatId))
                .Select(r => r.ChatId).ToListAsync(ct);
            checks = checks.Select(c => c.State == MemberState.Missing && asked.Contains(c.Channel.ChatId)
                ? c with { State = MemberState.Joined }
                : c).ToList();
        }

        foreach (var unknown in checks.Where(c => c.State == MemberState.Unknown))
        {
            var problem = unknown.Problem ?? Stored.TelegramSilent.Write();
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
