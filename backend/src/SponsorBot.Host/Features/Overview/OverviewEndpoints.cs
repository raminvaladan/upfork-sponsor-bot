using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Bots;
using SponsorBot.Data;
using SponsorBot.Host.Features.Workspace;

namespace SponsorBot.Host.Features.Overview;

public sealed record DayCount(DateOnly Day, int Count);

public sealed record OverviewResponse(int Bots, int ActiveBots, int BotUsers, int NewToday, int Blocked,
    IReadOnlyList<DayCount> NewUsersByDay);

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

            var perDay = bot is { } id
                ? await db.Database.SqlQuery<DayCount>($"""
                    SELECT (first_seen_at AT TIME ZONE {zone})::date AS "Day", count(*)::int AS "Count"
                    FROM bot_users WHERE first_seen_at >= {from} AND bot_id = {id} GROUP BY 1
                    """).ToListAsync(ct)
                : await db.Database.SqlQuery<DayCount>($"""
                    SELECT (first_seen_at AT TIME ZONE {zone})::date AS "Day", count(*)::int AS "Count"
                    FROM bot_users WHERE first_seen_at >= {from} GROUP BY 1
                    """).ToListAsync(ct);

            var lastDay = WorkspaceClock.Today(zone, now);
            var byDay = perDay.ToDictionary(d => d.Day, d => d.Count);
            var series = Enumerable.Range(0, Days)
                .Select(i => lastDay.AddDays(i - (Days - 1)))
                .Select(day => new DayCount(day, byDay.GetValueOrDefault(day)))
                .ToList();

            return Results.Ok(new OverviewResponse(
                await db.Bots.CountAsync(ct),
                await db.Bots.CountAsync(b => b.Status == BotStatus.Active, ct),
                totals?.Total ?? 0, totals?.New ?? 0, totals?.Blocked ?? 0, series));
        });
    }
}
