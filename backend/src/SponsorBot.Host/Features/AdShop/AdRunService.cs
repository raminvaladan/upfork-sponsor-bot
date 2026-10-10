using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Gating;
using SponsorBot.Core.Queue;
using SponsorBot.Data;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Host.Features.Campaigns;
using SponsorBot.Host.Features.Gate;
using SponsorBot.Host.Features.Queue;

namespace SponsorBot.Host.Features.AdShop;

/// <summary>
/// The run queue: every booked time of a paid order runs on its own. A channel post goes out through the posting bot's
/// send queue at its time, is pinned and unpinned on schedule and deleted when its hours are up; a gate sponsorship
/// becomes a campaign (phase 5) from its time; a broadcast is queued, behind everything else, to everyone who started
/// the card's bots. The advertiser hears when it's up and how it went. A time that can't run (a bot lost its rights,
/// say) keeps trying for a while, then fails, and its share of the order is owed back.
/// </summary>
public sealed class AdRunService(SponsorBotDbContext db, Outbox outbox, AdNotices notices, BotProfiles profiles,
    CampaignService campaigns, AdCalendar calendar, IConfiguration config, TimeProvider clock, ILogger<AdRunService> logger)
{
    public const string PostPurpose = "ad-run";

    public const string BroadcastPurpose = "ad-broadcast";

    /// <summary>A paid order's times, each a run waiting for its time, with the card's terms as they are now.</summary>
    public async Task ScheduleAsync(AdOrder order, CancellationToken ct)
    {
        var card = await db.RateCards.AsNoTracking().SingleAsync(c => c.Id == order.RateCardId, ct);
        var slots = await (from b in db.AdBookings
                           join s in db.AdSlots on b.SlotId equals s.Id
                           where b.OrderId == order.Id && b.ReleasedAt == null
                           select new { s.Id, s.StartsAt }).ToListAsync(ct);
        var now = clock.GetUtcNow();
        foreach (var slot in slots.OrderBy(s => s.StartsAt))
            db.AdRuns.Add(new AdRun
            {
                OrderId = order.Id,
                SlotId = slot.Id,
                Kind = order.Kind,
                StartsAt = slot.StartsAt,
                State = RunState.Scheduled,
                StaysHours = card.StaysHours,
                PinHours = card.PinHours,
                Days = card.Days,
                Joins = card.Joins,
                ChatTitle = order.Kind == AdKind.ChannelPost ? card.ChatTitle : order.ChannelTitle,
                ChatUsername = order.Kind == AdKind.ChannelPost ? card.ChatUsername : order.ChannelUsername,
                CreatedAt = now,
                UpdatedAt = now,
            });
    }

    /// <summary>One pass: start what's due, follow what's posting or live, and close orders whose times have all run.</summary>
    public async Task<int> TickAsync(CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var changed = 0;
        var due = await db.AdRuns.Where(r => r.State == RunState.Scheduled && r.StartsAt <= now)
            .OrderBy(r => r.StartsAt).Take(50).ToListAsync(ct);
        foreach (var run in due)
        {
            await StartAsync(run, now, ct);
            await SaveAsync(ct);
            changed++;
        }

        var going = await db.AdRuns.Where(r => r.State == RunState.Posting || r.State == RunState.Live)
            .OrderBy(r => r.StartsAt).Take(200).ToListAsync(ct);
        foreach (var run in going)
        {
            var before = (run.State, run.UnpinnedAt, run.EndedAt);
            if (run.State == RunState.Posting) await FollowPostingAsync(run, now, ct);
            else await FollowLiveAsync(run, now, ct);
            if (before != (run.State, run.UnpinnedAt, run.EndedAt)) changed++;
        }
        await SaveAsync(ct);

        await CloseOrdersAsync(now, ct);
        await SaveAsync(ct);
        return changed;
    }

    private async Task SaveAsync(CancellationToken ct)
    {
        await db.SaveChangesAsync(ct);
        await outbox.FlushAsync(ct);
    }

    // ── Starting ────────────────────────────────────────────────────────────────────────────────────────────────

    private async Task StartAsync(AdRun run, DateTimeOffset now, CancellationToken ct)
    {
        var order = await db.AdOrders.SingleAsync(o => o.Id == run.OrderId, ct);
        var card = await db.RateCards.AsNoTracking().SingleOrDefaultAsync(c => c.Id == order.RateCardId, ct);
        string? problem;
        if (order.Status is not (OrderStatus.Paid or OrderStatus.Done)) problem = "Its order isn't paid.";
        else if (card is null) problem = "Its rate card is gone.";
        else
            problem = run.Kind switch
            {
                AdKind.ChannelPost => await StartPostAsync(run, order, card, now, ct),
                AdKind.GateSponsorship => await StartSponsorshipAsync(run, order, card, now, ct),
                _ => await StartBroadcastAsync(run, order, card, now, ct),
            };
        run.UpdatedAt = now;
        if (problem is null)
        {
            run.Problem = null;
            return;
        }
        run.Problem = Clip(problem);
        if (now - run.StartsAt >= RunRules.GiveUpAfter(run.Kind)) await FailAsync(run, order, now, ct);
        else logger.LogInformation("Order #{Number}'s run at {At} waits: {Problem}", order.Number, run.StartsAt, problem);
    }

    /// <summary>Queues the post in the channel's bot's send queue. Returns what stops it, or null.</summary>
    private async Task<string?> StartPostAsync(AdRun run, AdOrder order, RateCard card, DateTimeOffset now, CancellationToken ct)
    {
        var channel = card.ChannelId is { } id ? await db.Channels.AsNoTracking().SingleOrDefaultAsync(c => c.Id == id, ct) : null;
        if (channel is null) return card.ChatTitle is { } title ? $"{title} isn't in the panel any more." : "Its channel isn't in the panel any more.";
        var bot = await db.Bots.AsNoTracking().SingleAsync(b => b.Id == channel.BotId, ct);
        if (bot.Status != BotStatus.Active) return $"@{bot.Username} isn't running.";
        if (RateCardService.ChannelProblem(channel, bot.Username, run.StaysHours is not null) is { } problem) return problem;

        var profile = await profiles.GetAsync(channel.BotId, ct);
        var (method, payload) = AdDesk.AdMessage(order, profile, channel.ChatId)[0];
        var message = outbox.Enqueue(channel.BotId, channel.ChatId, method, payload, OutboxPriority.Shop, PostPurpose);
        await db.SaveChangesAsync(ct);
        run.OutboxId = message.Id;
        run.BotId = channel.BotId;
        run.ChatId = channel.ChatId;
        run.ChatTitle = channel.Title;
        run.ChatUsername = channel.Username;
        run.State = RunState.Posting;
        logger.LogInformation("Order #{Number}: posting in {Channel}", order.Number, channel.Title);
        return null;
    }

    /// <summary>Puts the advertiser's channel in the card's bots' gates as a campaign, from now.</summary>
    private async Task<string?> StartSponsorshipAsync(AdRun run, AdOrder order, RateCard card, DateTimeOffset now, CancellationToken ct)
    {
        if (order.ChannelChatId is not { } chatId) return "The order has no channel.";
        var name = $"Order #{order.Number} · {order.ChannelTitle}";
        Campaign campaign;
        try
        {
            campaign = await campaigns.CreateAsync(new CampaignInput(
                name.Length <= CampaignRules.MaxNameLength ? name : name[..CampaignRules.MaxNameLength], null, chatId, card.BotIds,
                now, run.Days is { } days ? now.AddDays(days) : null, run.Joins, false, null, order.Price, "USDT",
                CampaignPriority.Normal, null), ct);
        }
        catch (BotProblem problem)
        {
            // The campaign checks everything before it changes anything: the run tries again on the next pass.
            return problem.Message;
        }
        run.CampaignId = campaign.Id;
        run.ChatId = chatId;
        run.StartedAt = now;
        run.State = RunState.Live;
        var report = config["PublicUrl"] is { Length: > 0 } url ? $"{url.TrimEnd('/')}/r/{campaign.ReportToken}" : null;
        await notices.SendAsync(order, MessageTexts.AdsRunSponsor, ct, ("channel", order.ChannelTitle), ("report", report));
        logger.LogInformation("Order #{Number}: {Channel} is in the gate", order.Number, order.ChannelTitle);
        return null;
    }

    /// <summary>
    /// Queues the ad for everyone who started one of the card's bots and hasn't blocked it, once each (a person who uses
    /// two of them hears from the first), behind every other message those bots send.
    /// </summary>
    private async Task<string?> StartBroadcastAsync(AdRun run, AdOrder order, RateCard card, DateTimeOffset now, CancellationToken ct)
    {
        var bots = await db.Bots.AsNoTracking().Where(b => card.BotIds.Contains(b.Id) && b.Status == BotStatus.Active)
            .Select(b => b.Id).ToListAsync(ct);
        if (bots.Count == 0) return "None of its bots is running.";
        var audience = 0;
        var earlier = new List<Guid>();
        foreach (var botId in card.BotIds.Where(bots.Contains))
        {
            var profile = await profiles.GetAsync(botId, ct);
            var (method, payload) = AdDesk.AdMessage(order, profile, 0)[0];
            var template = payload.ToJsonString();
            var before = earlier.ToArray();
            audience += await db.Database.ExecuteSqlAsync($"""
                INSERT INTO outbox (bot_id, chat_id, method, payload, priority, purpose, status, attempts, not_before, created_at, ad_run_id)
                SELECT {botId}, u.user_id, {method}, jsonb_set({template}::jsonb, ARRAY['chat_id'], to_jsonb(u.user_id)),
                       {OutboxPriority.Broadcast}, {BroadcastPurpose}, 'Pending', 0, {now}, {now}, {run.Id}
                FROM bot_users u
                WHERE u.bot_id = {botId} AND u.blocked_at IS NULL
                  AND NOT EXISTS (SELECT 1 FROM bot_users e
                                  WHERE e.bot_id = ANY({before}) AND e.user_id = u.user_id AND e.blocked_at IS NULL)
                """, ct);
            outbox.Touch(botId);
            earlier.Add(botId);
        }
        run.Audience = audience;
        run.StartedAt = now;
        run.State = RunState.Live;
        logger.LogInformation("Order #{Number}: broadcast queued for {Audience} people", order.Number, audience);
        return null;
    }

    // ── Following ───────────────────────────────────────────────────────────────────────────────────────────────

    /// <summary>A post handed to the send queue: once Telegram took it, it's up (pinned if the card says so).</summary>
    private async Task FollowPostingAsync(AdRun run, DateTimeOffset now, CancellationToken ct)
    {
        var sent = await db.Outbox.AsNoTracking().Where(o => o.Id == run.OutboxId)
            .Select(o => new { o.Status, o.Result, o.Error, o.SentAt }).SingleOrDefaultAsync(ct);
        var order = await db.AdOrders.SingleAsync(o => o.Id == run.OrderId, ct);
        if (sent is null || sent.Status == OutboxStatus.Failed)
        {
            run.Problem = Clip(sent?.Error is { } error ? $"Telegram refused the post: {error}" : "The post was lost on its way.");
            await FailAsync(run, order, now, ct);
            return;
        }
        if (sent.Status != OutboxStatus.Sent) return;

        run.MessageId = MessageId(sent.Result);
        run.StartedAt = sent.SentAt ?? now;
        run.State = RunState.Live;
        run.UpdatedAt = now;
        if (run.PinHours is { } pin && run.MessageId is { } messageId)
        {
            run.PinUntil = run.StartedAt.Value.AddHours(pin);
            outbox.Enqueue(run.BotId!.Value, run.ChatId!.Value, "pinChatMessage", new JsonObject
            {
                ["chat_id"] = run.ChatId,
                ["message_id"] = messageId,
                ["disable_notification"] = true,
            }, OutboxPriority.Shop, PostPurpose);
        }
        if (run.StaysHours is { } stays) run.EndsAt = run.StartedAt.Value.AddHours(stays);
        await notices.SendAsync(order, MessageTexts.AdsRunPost, ct, ("channel", run.ChatTitle),
            ("link", RunRules.PostLink(run.ChatId, run.ChatUsername, run.MessageId)));
        logger.LogInformation("Order #{Number}: the post is up in {Channel}", order.Number, run.ChatTitle);
        await FollowLiveAsync(run, now, ct);
    }

    private async Task FollowLiveAsync(AdRun run, DateTimeOffset now, CancellationToken ct)
    {
        switch (run.Kind)
        {
            case AdKind.ChannelPost:
                FollowPost(run, now);
                break;
            case AdKind.GateSponsorship:
                await FollowSponsorshipAsync(run, now, ct);
                break;
            default:
                await FollowBroadcastAsync(run, now, ct);
                break;
        }
    }

    /// <summary>Unpins when the pin's hours are up, and deletes when the post's are; a post that stays is done once unpinned.</summary>
    private void FollowPost(AdRun run, DateTimeOffset now)
    {
        if (run.MessageId is not { } messageId || run.BotId is not { } botId || run.ChatId is not { } chatId)
        {
            Finish(run, now);
            return;
        }
        if (run.PinUntil is { } pinUntil && run.UnpinnedAt is null && pinUntil <= now)
        {
            // Coming down at the same time anyway: deleting it unpins it.
            if (run.EndsAt is not { } ends || ends > pinUntil)
                outbox.Enqueue(botId, chatId, "unpinChatMessage", new JsonObject { ["chat_id"] = chatId, ["message_id"] = messageId },
                    OutboxPriority.Shop, PostPurpose);
            run.UnpinnedAt = now;
            run.UpdatedAt = now;
        }
        if (run.EndsAt is { } endsAt && endsAt <= now)
        {
            outbox.Enqueue(botId, chatId, "deleteMessage", new JsonObject { ["chat_id"] = chatId, ["message_id"] = messageId },
                OutboxPriority.Shop, PostPurpose);
            Finish(run, now);
            return;
        }
        if (run.EndsAt is null && (run.PinUntil is null || run.UnpinnedAt is not null)) Finish(run, now);
    }

    private async Task FollowSponsorshipAsync(AdRun run, DateTimeOffset now, CancellationToken ct)
    {
        var campaign = run.CampaignId is { } id ? await db.Campaigns.AsNoTracking().SingleOrDefaultAsync(c => c.Id == id, ct) : null;
        if (campaign is { Status: not CampaignStatus.Finished }) return;
        Finish(run, campaign?.FinishedAt ?? now);
        var order = await db.AdOrders.SingleAsync(o => o.Id == run.OrderId, ct);
        if (campaign is not null)
            await notices.SendAsync(order, MessageTexts.AdsRunSponsorDone, ct, ("channel", campaign.ChatTitle),
                ("joins", AdShopText.Count(campaign.Joins)));
    }

    private async Task FollowBroadcastAsync(AdRun run, DateTimeOffset now, CancellationToken ct)
    {
        var counts = await db.Outbox.Where(o => o.AdRunId == run.Id).GroupBy(o => o.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() }).ToListAsync(ct);
        var reached = counts.Where(c => c.Status == OutboxStatus.Sent).Sum(c => c.Count);
        run.Reached = Math.Max(run.Reached ?? 0, reached);
        if (counts.Any(c => c.Status == OutboxStatus.Pending)) return;
        Finish(run, now);
        var order = await db.AdOrders.SingleAsync(o => o.Id == run.OrderId, ct);
        await notices.SendAsync(order, MessageTexts.AdsRunBroadcastDone, ct, ("sent", AdShopText.Count(run.Reached ?? 0)));
    }

    private static void Finish(AdRun run, DateTimeOffset now)
    {
        run.State = RunState.Done;
        run.EndedAt = now;
        run.UpdatedAt = now;
    }

    /// <summary>A time that couldn't run, for good: its share of the order is owed back, and the advertiser is told.</summary>
    private async Task FailAsync(AdRun run, AdOrder order, DateTimeOffset now, CancellationToken ct)
    {
        run.State = RunState.Failed;
        run.EndedAt = now;
        run.UpdatedAt = now;
        order.RefundDue = (order.RefundDue ?? 0) + order.Price;
        order.RefundedAt = null;
        order.UpdatedAt = now;
        var zone = (await calendar.ContextAsync(ct)).Zone;
        await notices.SendAsync(order, MessageTexts.AdsRunFailed, ct, ("time", AdShopText.When(run.StartsAt, zone)),
            ("amount", AdShopText.Exact(order.Price)));
        logger.LogWarning("Order #{Number}'s run at {At} failed: {Problem}", order.Number, run.StartsAt, run.Problem);
    }

    /// <summary>Paid orders whose times have all run (or failed) are done; the advertiser hears once, if anything ran.</summary>
    private async Task CloseOrdersAsync(DateTimeOffset now, CancellationToken ct)
    {
        var finished = await db.AdOrders
            .Where(o => o.Status == OrderStatus.Paid && db.AdRuns.Any(r => r.OrderId == o.Id) &&
                        !db.AdRuns.Any(r => r.OrderId == o.Id && r.State != RunState.Done && r.State != RunState.Failed))
            .ToListAsync(ct);
        foreach (var order in finished)
        {
            order.Status = OrderStatus.Done;
            order.DoneAt = now;
            order.UpdatedAt = now;
            if (await db.AdRuns.AnyAsync(r => r.OrderId == order.Id && r.State == RunState.Done, ct))
                await notices.SendAsync(order, MessageTexts.AdsDone, ct);
        }
    }

    // ── For the panel ───────────────────────────────────────────────────────────────────────────────────────────

    /// <summary>The owner tries a waiting run again now (after fixing a bot's rights, say), without waiting for the next pass.</summary>
    public async Task RetryAsync(AdRun run, CancellationToken ct)
    {
        if (run.State != RunState.Scheduled || run.StartsAt > clock.GetUtcNow())
            throw new BotProblem(409, "invalid", "Only a time that's due and waiting can be tried again.");
        await StartAsync(run, clock.GetUtcNow(), ct);
        await SaveAsync(ct);
    }

    private static long? MessageId(string? result)
    {
        if (string.IsNullOrEmpty(result)) return null;
        using var doc = JsonDocument.Parse(result);
        return doc.RootElement.ValueKind == JsonValueKind.Object && doc.RootElement.TryGetProperty("message_id", out var id)
            ? id.GetInt64()
            : null;
    }

    private static string Clip(string text) => text.Length <= RunRules.MaxProblemLength ? text : text[..(RunRules.MaxProblemLength - 1)] + "…";
}
