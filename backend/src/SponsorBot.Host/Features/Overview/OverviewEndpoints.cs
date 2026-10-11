using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Gating;
using SponsorBot.Data;
using SponsorBot.Host.Features.AdShop;
using SponsorBot.Host.Features.Workspace;

namespace SponsorBot.Host.Features.Overview;

public sealed record DayCount(DateOnly Day, int Count);

/// <summary>One of today's ad slots on the Overview's day track: how full it is, and what its bookings are waiting for.</summary>
public sealed record AdSlotToday(DateTimeOffset StartsAt, int Capacity, int Taken, BookingState[] States, bool Blocked);

public sealed record OverviewResponse(int Bots, int ActiveBots, int BotUsers, int NewToday, int Blocked,
    int Contents, int DeliveriesToday, int GateChannels, int JoinsToday, int CampaignsRunning, int CampaignsAttention,
    IReadOnlyList<DayCount> NewUsersByDay, IReadOnlyList<DayCount> DeliveriesByDay, IReadOnlyList<AdSlotToday> AdToday,
    int RateCards, int OpenPlaces, int OrdersInReview, int RefundsDue, int RunsWaiting, Money Revenue30);

/// <summary>The Overview page's numbers, for all bots or one, with days in the workspace's time zone.</summary>
public static class OverviewEndpoints
{
    public const int Days = 14;

    public static void MapOverview(this RouteGroupBuilder api)
    {
        api.MapGet("/overview", async (Guid? bot, SponsorBotDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            var workspace = await WorkspaceStore.GetAsync(db, ct);
            var zone = workspace.TimeZone;
            var now = clock.GetUtcNow();
            var today = WorkspaceClock.StartOfDay(zone, now);
            var from = WorkspaceClock.StartOfDay(zone, now, Days - 1);
            var from30 = WorkspaceClock.StartOfDay(zone, now, 29);

            var users = db.BotUsers.AsNoTracking();
            if (bot is { } only) users = users.Where(u => u.BotId == only);
            var totals = await users.GroupBy(_ => 1)
                .Select(g => new
                {
                    Total = g.Count(),
                    New = g.Count(u => u.FirstSeenAt >= today),
                    Blocked = g.Count(u => u.BlockedAt != null),
                })
                .SingleOrDefaultAsync(ct);

            var deliveries = db.Deliveries.AsNoTracking();
            var contents = db.Contents.AsNoTracking();
            // In the gate right now: the owner's own channels, and sponsors' whose campaign runs.
            var running = db.Campaigns.Where(k => k.Status == CampaignStatus.Running).Select(k => (Guid?)k.Id);
            var channels = db.Channels.AsNoTracking().Where(c => c.InGate && c.Health == ChannelHealth.Ready &&
                                                                 (c.CampaignId == null || running.Contains(c.CampaignId)));
            var joins = db.ChannelJoins.AsNoTracking();
            var campaigns = db.Campaigns.AsNoTracking();
            var rateCards = db.RateCards.AsNoTracking();
            if (bot is { } b)
            {
                deliveries = deliveries.Where(d => d.BotId == b);
                contents = contents.Where(c => c.BotId == b);
                channels = channels.Where(c => c.BotId == b);
                joins = joins.Where(j => j.BotId == b);
                campaigns = campaigns.Where(k => k.BotIds.Contains(b));
                rateCards = rateCards.Where(c => c.BotIds.Contains(b));
            }

            // Raw SQL: one bot, a limited member's bots, or all.
            var scope = BotScope.Effective(bot);
            var newPerDay = scope is { } ids
                ? await db.Database.SqlQuery<DayCount>($"""
                    SELECT (first_seen_at AT TIME ZONE {zone})::date AS "Day", count(*)::int AS "Count"
                    FROM bot_users WHERE first_seen_at >= {from} AND bot_id = ANY({ids}) GROUP BY 1
                    """).ToListAsync(ct)
                : await db.Database.SqlQuery<DayCount>($"""
                    SELECT (first_seen_at AT TIME ZONE {zone})::date AS "Day", count(*)::int AS "Count"
                    FROM bot_users WHERE first_seen_at >= {from} GROUP BY 1
                    """).ToListAsync(ct);

            var deliveredPerDay = scope is { } botIds
                ? await db.Database.SqlQuery<DayCount>($"""
                    SELECT (created_at AT TIME ZONE {zone})::date AS "Day", count(*)::int AS "Count"
                    FROM deliveries WHERE created_at >= {from} AND bot_id = ANY({botIds}) GROUP BY 1
                    """).ToListAsync(ct)
                : await db.Database.SqlQuery<DayCount>($"""
                    SELECT (created_at AT TIME ZONE {zone})::date AS "Day", count(*)::int AS "Count"
                    FROM deliveries WHERE created_at >= {from} GROUP BY 1
                    """).ToListAsync(ct);

            return Results.Ok(new OverviewResponse(
                await db.Bots.CountAsync(ct),
                await db.Bots.CountAsync(x => x.Status == BotStatus.Active, ct),
                totals?.Total ?? 0, totals?.New ?? 0, totals?.Blocked ?? 0,
                await contents.CountAsync(ct),
                await deliveries.CountAsync(d => d.CreatedAt >= today, ct),
                await channels.CountAsync(ct),
                await joins.CountAsync(j => j.At >= today, ct),
                await campaigns.CountAsync(k => k.Status == CampaignStatus.Running, ct),
                await campaigns.CountAsync(k => k.Status == CampaignStatus.Paused && k.PausedFor == PauseReason.LostRights, ct),
                FillDays(newPerDay, zone, now),
                FillDays(deliveredPerDay, zone, now),
                await AdTodayAsync(db, bot, today, WorkspaceClock.StartOfDay(zone, now, -1), ct),
                await rateCards.CountAsync(c => c.Active, ct),
                await OpenPlacesAsync(db, bot, now, ct),
                await db.AdOrders.CountAsync(o => o.Status == OrderStatus.Review && (bot == null || o.BotId == bot), ct),
                await db.AdOrders.CountAsync(o => o.RefundDue > 0 && o.RefundedAt == null && (bot == null || o.BotId == bot), ct),
                // Paid times whose moment came and that can't run yet (a bot lost its rights, say): they fail after a while.
                await (from r in db.AdRuns
                       join o in db.AdOrders on r.OrderId equals o.Id
                       where r.State == RunState.Scheduled && r.StartsAt <= now && r.Problem != null && (bot == null || o.BotId == bot)
                       select r.Id).CountAsync(ct),
                // What the shop received over the last 30 days (today and the 29 before, workspace time), per coin.
                Money.Sum(await db.AdPayments.Where(p => p.State == PaymentState.Credited && p.DecidedAt >= from30 && (bot == null || p.BotId == bot))
                    .GroupBy(p => p.Coin).Select(g => new { Coin = g.Key, Amount = g.Sum(p => p.CoinAmount) }).ToListAsync(ct),
                    g => g.Coin, g => g.Amount)));
        });
    }

    /// <summary>Today's ad slots (for one bot: the ones its cards sell), with the states of their bookings.</summary>
    private static async Task<List<AdSlotToday>> AdTodayAsync(SponsorBotDbContext db, Guid? bot, DateTimeOffset from,
        DateTimeOffset to, CancellationToken ct)
    {
        var slots = await db.AdSlots.AsNoTracking().Where(s => !s.Removed && s.StartsAt >= from && s.StartsAt < to)
            .OrderBy(s => s.StartsAt).ToListAsync(ct);
        if (bot is { } only)
        {
            var cards = await db.RateCards.Where(c => c.BotIds.Contains(only)).Select(c => c.Id).ToListAsync(ct);
            slots = slots.Where(s => s.RateCardIds.Intersect(cards).Any()).ToList();
        }
        var ids = slots.Select(s => s.Id).ToList();
        var states = (await db.AdBookings.AsNoTracking().Where(b => ids.Contains(b.SlotId) && b.ReleasedAt == null)
            .Select(b => new { b.SlotId, b.State }).ToListAsync(ct)).ToLookup(b => b.SlotId, b => b.State);
        var blocks = await db.AdBlocks.AsNoTracking().Where(b => b.EndsAt > from && b.StartsAt < to).ToListAsync(ct);
        return slots.Select(s => new AdSlotToday(s.StartsAt, s.Capacity, s.Taken, states[s.Id].ToArray(),
            blocks.Any(b => b.Covers(s.StartsAt)))).ToList();
    }

    /// <summary>Places advertisers can still book in the next 30 days, for the active cards (of one bot, or all).</summary>
    private static async Task<int> OpenPlacesAsync(SponsorBotDbContext db, Guid? bot, DateTimeOffset now, CancellationToken ct)
    {
        var settings = await AdShopStore.GetAsync(db, ct);
        var lead = AdShopRules.LeadEnd(settings, now);
        var horizon = AdShopRules.HorizonEnd(settings, now);
        var end = horizon < now.AddDays(30) ? horizon : now.AddDays(30);
        var cards = await db.RateCards.Where(c => c.Active && (bot == null || c.BotIds.Contains(bot.Value)))
            .Select(c => c.Id).ToListAsync(ct);
        if (cards.Count == 0) return 0;
        var slots = await db.AdSlots.AsNoTracking()
            .Where(s => !s.Removed && s.StartsAt >= lead && s.StartsAt <= end && s.Taken < s.Capacity)
            .Select(s => new { s.StartsAt, s.Capacity, s.Taken, s.RateCardIds }).ToListAsync(ct);
        var blocks = await db.AdBlocks.AsNoTracking().Where(b => b.EndsAt > lead && b.StartsAt <= end).ToListAsync(ct);
        return slots.Where(s => s.RateCardIds.Intersect(cards).Any() && !blocks.Any(b => b.Covers(s.StartsAt)))
            .Sum(s => s.Capacity - s.Taken);
    }

    /// <summary>The last <see cref="Days"/> days, oldest first, with zero for days that had nothing.</summary>
    public static List<DayCount> FillDays(IEnumerable<DayCount> counts, string zone, DateTimeOffset now)
    {
        var lastDay = WorkspaceClock.Today(zone, now);
        var byDay = counts.ToDictionary(d => d.Day, d => d.Count);
        return Enumerable.Range(0, Days)
            .Select(i => lastDay.AddDays(i - (Days - 1)))
            .Select(day => new DayCount(day, byDay.GetValueOrDefault(day)))
            .ToList();
    }
}
