using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Gating;
using SponsorBot.Data;
using SponsorBot.Host.Features.Workspace;

namespace SponsorBot.Host.Features.Overview;

public sealed record DayCount(DateOnly Day, int Count);

public sealed record OverviewResponse(int Bots, int ActiveBots, int BotUsers, int NewToday, int Blocked,
    int Contents, int DeliveriesToday, int GateChannels, int JoinsToday, int CampaignsRunning, int CampaignsAttention,
    IReadOnlyList<DayCount> NewUsersByDay, IReadOnlyList<DayCount> DeliveriesByDay);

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
            if (bot is { } b)
            {
                deliveries = deliveries.Where(d => d.BotId == b);
                contents = contents.Where(c => c.BotId == b);
                channels = channels.Where(c => c.BotId == b);
                joins = joins.Where(j => j.BotId == b);
                campaigns = campaigns.Where(k => k.BotIds.Contains(b));
            }

            var newPerDay = bot is { } id
                ? await db.Database.SqlQuery<DayCount>($"""
                    SELECT (first_seen_at AT TIME ZONE {zone})::date AS "Day", count(*)::int AS "Count"
                    FROM bot_users WHERE first_seen_at >= {from} AND bot_id = {id} GROUP BY 1
                    """).ToListAsync(ct)
                : await db.Database.SqlQuery<DayCount>($"""
                    SELECT (first_seen_at AT TIME ZONE {zone})::date AS "Day", count(*)::int AS "Count"
                    FROM bot_users WHERE first_seen_at >= {from} GROUP BY 1
                    """).ToListAsync(ct);

            var deliveredPerDay = bot is { } botId
                ? await db.Database.SqlQuery<DayCount>($"""
                    SELECT (created_at AT TIME ZONE {zone})::date AS "Day", count(*)::int AS "Count"
                    FROM deliveries WHERE created_at >= {from} AND bot_id = {botId} GROUP BY 1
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
                FillDays(deliveredPerDay, zone, now)));
        });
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
