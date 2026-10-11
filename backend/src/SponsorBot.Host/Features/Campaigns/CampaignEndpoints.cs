using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Gating;
using SponsorBot.Data;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Host.Features.Overview;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.Campaigns;

public sealed record CampaignBotRow(Guid BotId, string BotUsername, Guid? ChannelId, ChannelHealth? Health, string? Link,
    bool CountRequests);

public sealed record CampaignRow(Guid Id, string Name, long ChatId, string ChatTitle, string? ChatUsername,
    Guid? PhotoChannelId, IReadOnlyList<CampaignBotRow> Bots, CampaignStatus Status, PauseReason? PausedFor,
    FinishReason? FinishedFor, DateTimeOffset StartsAt, DateTimeOffset? EndsAt, int? Target, bool CountNet, int? DailyCap,
    decimal? Price, string Currency, CampaignPriority Priority, string[] Categories, int Joins, int Left, int Progress,
    int JoinsToday, int? Expected, DateTimeOffset CreatedAt, DateTimeOffset? StartedAt, DateTimeOffset? FinishedAt,
    string ReportPath);

public sealed record Money(string Currency, decimal Amount);

public sealed record CampaignSummary(int Running, int Scheduled, int Attention, int JoinsToday, IReadOnlyList<Money> Booked);

public sealed record CampaignList(IReadOnlyList<CampaignRow> Campaigns, CampaignSummary Summary);

public sealed record Retention(int Joined1, int Stayed1, int Joined7, int Stayed7, int StillIn);

public sealed record ViaCount(string Via, int Count);

public sealed record CampaignDetail(CampaignRow Campaign, IReadOnlyList<DayCount> JoinsByDay,
    IReadOnlyList<DayCount> LeavesByDay, Retention Retention, IReadOnlyList<ViaCount> Via);

/// <summary>What the sponsor sees on their report page: no bot names, no price, nothing about other sponsors.</summary>
public sealed record SponsorReport(string Workspace, string Name, string ChannelTitle, string? ChannelUsername,
    bool HasPhoto, CampaignStatus Status, FinishReason? FinishedFor, DateTimeOffset StartsAt, DateTimeOffset? EndsAt,
    DateTimeOffset? StartedAt, DateTimeOffset? FinishedAt, int? Target, bool CountNet, int Joins, int Left, int Progress,
    int JoinsToday, int? Expected, IReadOnlyList<DayCount> JoinsByDay, Retention Retention, string TimeZone,
    DateTimeOffset UpdatedAt);

public static class CampaignEndpoints
{
    public const string ReportLimit = "reports";

    public static void MapCampaigns(this RouteGroupBuilder api)
    {
        var manage = WorkspaceEndpoints.ManagePolicy;
        var campaigns = api.MapGroup("/campaigns");

        campaigns.MapGet("/", ListAsync);
        campaigns.MapGet("/attention", async (SponsorBotDbContext db, CancellationToken ct) => Results.Ok(new
        {
            count = await db.Campaigns.CountAsync(c => c.Status == CampaignStatus.Paused && c.PausedFor == PauseReason.LostRights, ct),
        }));
        campaigns.MapGet("/{id:guid}", DetailAsync);

        campaigns.MapPost("/", (CampaignInput input, CampaignService service, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) => BotsEndpoints.Run(async () =>
        {
            var errors = service.Check(input, null);
            if (errors.Any) return errors.ToResult();
            var campaign = await service.CreateAsync(input, ct);
            Audit.Add(db, http, clock, "campaign.create", target: campaign.Id.ToString(),
                data: new { campaign.Name, campaign.ChatTitle, campaign.Target, campaign.EndsAt, campaign.Price, campaign.Currency });
            await db.SaveChangesAsync(ct);
            return Results.Ok((await RowsAsync(db, clock, [campaign], ct))[0]);
        })).RequireAuthorization(manage);

        campaigns.MapPut("/{id:guid}", (Guid id, CampaignInput input, CampaignService service, SponsorBotDbContext db,
            HttpContext http, TimeProvider clock, CancellationToken ct) => Act(id, db, http, clock, "campaign.update",
            async campaign =>
            {
                var errors = service.Check(input, campaign);
                if (errors.Any) return errors.ToResult();
                await service.UpdateAsync(campaign, input, ct);
                return null;
            }, ct)).RequireAuthorization(manage);

        campaigns.MapPost("/{id:guid}/pause", (Guid id, CampaignService service, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) =>
            Act(id, db, http, clock, "campaign.pause", async c => { await service.PauseAsync(c, ct); return null; }, ct))
            .RequireAuthorization(manage);

        campaigns.MapPost("/{id:guid}/resume", (Guid id, CampaignService service, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) =>
            Act(id, db, http, clock, "campaign.resume", async c => { await service.ResumeAsync(c, ct); return null; }, ct))
            .RequireAuthorization(manage);

        campaigns.MapPost("/{id:guid}/stop", (Guid id, CampaignService service, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) =>
            Act(id, db, http, clock, "campaign.stop", async c =>
            {
                await service.FinishAsync(c, FinishReason.Stopped, ct);
                return null;
            }, ct)).RequireAuthorization(manage);

        campaigns.MapPost("/{id:guid}/report-link", (Guid id, SponsorBotDbContext db, HttpContext http, TimeProvider clock,
            CancellationToken ct) => Act(id, db, http, clock, "campaign.report-link", c =>
        {
            c.ReportToken = CampaignRules.NewReportToken();
            return Task.FromResult<IResult?>(null);
        }, ct)).RequireAuthorization(manage);

        campaigns.MapDelete("/{id:guid}", async (Guid id, CampaignService service, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) =>
        {
            var campaign = await db.Campaigns.SingleOrDefaultAsync(c => c.Id == id, ct);
            if (campaign is null) return NotFound();
            await service.DeleteAsync(campaign, ct);
            Audit.Add(db, http, clock, "campaign.delete", target: id.ToString(), data: new { campaign.Name, campaign.Joins });
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }).RequireAuthorization(manage);

        var reports = api.MapGroup("/reports").AllowAnonymous().RequireRateLimiting(ReportLimit);
        reports.MapGet("/{token}", ReportAsync);
        reports.MapGet("/{token}/photo", async (string token, SponsorBotDbContext db, HttpContext http, CancellationToken ct) =>
        {
            var chatId = await db.Campaigns.Where(c => c.ReportToken == token).Select(c => (long?)c.ChatId).SingleOrDefaultAsync(ct);
            if (chatId is null) return Results.NotFound();
            var photo = await (from p in db.ChannelPhotos
                               join c in db.Channels on p.ChannelId equals c.Id
                               where c.ChatId == chatId
                               orderby p.UpdatedAt descending
                               select p).AsNoTracking().FirstOrDefaultAsync(ct);
            if (photo is null) return Results.NotFound();
            http.Response.Headers.CacheControl = "public, max-age=600";
            return Results.File(photo.Data, photo.ContentType, lastModified: photo.UpdatedAt);
        });
    }

    private static async Task<IResult> ListAsync(string? state, Guid? bot, SponsorBotDbContext db, TimeProvider clock,
        CancellationToken ct)
    {
        var query = db.Campaigns.AsNoTracking();
        if (bot is { } botId) query = query.Where(c => c.BotIds.Contains(botId));
        var all = await query.ToListAsync(ct);
        var shown = state switch
        {
            "finished" => all.Where(c => c.Status == CampaignStatus.Finished),
            "all" => all,
            _ => all.Where(c => c.Status != CampaignStatus.Finished),
        };
        var ordered = shown
            .OrderBy(c => c.Status switch
            {
                CampaignStatus.Paused when c.PausedFor == PauseReason.LostRights => 0,
                CampaignStatus.Running => 1,
                CampaignStatus.Paused => 2,
                CampaignStatus.Scheduled => 3,
                _ => 4,
            })
            .ThenByDescending(c => c.FinishedAt ?? c.StartsAt)
            .ToList();
        var rows = await RowsAsync(db, clock, ordered, ct);

        var now = clock.GetUtcNow();
        var today = WorkspaceClock.Today((await WorkspaceStore.GetAsync(db, ct)).TimeZone, now);
        var month = now.AddDays(-30);
        var summary = new CampaignSummary(
            all.Count(c => c.Status == CampaignStatus.Running),
            all.Count(c => c.Status == CampaignStatus.Scheduled),
            all.Count(c => c is { Status: CampaignStatus.Paused, PausedFor: PauseReason.LostRights }),
            all.Where(c => c.JoinsDay == today).Sum(c => c.JoinsToday),
            all.Where(c => c.Price is > 0 && c.StartedAt >= month)
                .GroupBy(c => c.Currency)
                .Select(g => new Money(g.Key, g.Sum(c => c.Price!.Value)))
                .OrderByDescending(m => m.Amount).ToList());
        return Results.Ok(new CampaignList(rows, summary));
    }

    private static async Task<IResult> DetailAsync(Guid id, SponsorBotDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var campaign = await db.Campaigns.AsNoTracking().SingleOrDefaultAsync(c => c.Id == id, ct);
        if (campaign is null) return NotFound();
        var row = (await RowsAsync(db, clock, [campaign], ct))[0];
        var zone = (await WorkspaceStore.GetAsync(db, ct)).TimeZone;
        var (joins, leaves) = await SeriesAsync(db, campaign, zone, clock.GetUtcNow(), ct);
        var via = (await db.CampaignJoins.Where(j => j.CampaignId == id).GroupBy(j => j.Via)
                .Select(g => new { Via = g.Key, Count = g.Count() }).ToListAsync(ct))
            .Select(v => new ViaCount(v.Via, v.Count)).OrderByDescending(v => v.Count).ToList();
        return Results.Ok(new CampaignDetail(row, joins, leaves, await RetentionAsync(db, id, clock.GetUtcNow(), ct), via));
    }

    private static async Task<IResult> ReportAsync(string token, SponsorBotDbContext db, TimeProvider clock,
        CancellationToken ct)
    {
        var campaign = await db.Campaigns.AsNoTracking().SingleOrDefaultAsync(c => c.ReportToken == token, ct);
        if (campaign is null)
            return ApiResults.Error(StatusCodes.Status404NotFound, "not_found", Words.T("This report link isn't valid any more.",
                "این لینک گزارش دیگر معتبر نیست."));
        var workspace = await WorkspaceStore.GetAsync(db, ct);
        var now = clock.GetUtcNow();
        var (joins, _) = await SeriesAsync(db, campaign, workspace.TimeZone, now, ct);
        var hasPhoto = await db.Channels.AnyAsync(c => c.ChatId == campaign.ChatId && c.HasPhoto, ct);
        var today = WorkspaceClock.Today(workspace.TimeZone, now);
        return Results.Ok(new SponsorReport(workspace.Name, campaign.Name, campaign.ChatTitle, campaign.ChatUsername, hasPhoto,
            campaign.Status, campaign.FinishedFor, campaign.StartsAt, campaign.EndsAt, campaign.StartedAt, campaign.FinishedAt,
            campaign.Target, campaign.CountNet, campaign.Joins, campaign.LeftCount, campaign.Progress,
            campaign.JoinsDay == today ? campaign.JoinsToday : 0, CampaignRules.ExpectedBy(campaign, now), joins,
            await RetentionAsync(db, campaign.Id, now, ct), workspace.TimeZone, now));
    }

    internal static async Task<List<CampaignRow>> RowsAsync(SponsorBotDbContext db, TimeProvider clock,
        IReadOnlyList<Campaign> campaigns, CancellationToken ct)
    {
        if (campaigns.Count == 0) return [];
        var ids = campaigns.Select(c => (Guid?)c.Id).ToList();
        var channels = await db.Channels.AsNoTracking().Where(c => ids.Contains(c.CampaignId)).ToListAsync(ct);
        var usernames = await db.Bots.AsNoTracking().ToDictionaryAsync(b => b.Id, b => b.Username, ct);
        var now = clock.GetUtcNow();
        var today = WorkspaceClock.Today((await WorkspaceStore.GetAsync(db, ct)).TimeZone, now);

        return campaigns.Select(c =>
        {
            var own = channels.Where(ch => ch.CampaignId == c.Id).ToList();
            var bots = c.BotIds.Select(botId =>
            {
                var row = own.FirstOrDefault(ch => ch.BotId == botId);
                return new CampaignBotRow(botId, usernames.GetValueOrDefault(botId, Words.T("removed bot",
                    "ربات حذف‌شده")), row?.Id, row?.Health,
                    row?.CampaignLink, row?.CountRequests ?? false);
            }).ToList();
            return new CampaignRow(c.Id, c.Name, c.ChatId, c.ChatTitle, c.ChatUsername,
                own.FirstOrDefault(ch => ch.HasPhoto)?.Id, bots, c.Status, c.PausedFor, c.FinishedFor, c.StartsAt, c.EndsAt,
                c.Target, c.CountNet, c.DailyCap, c.Price, c.Currency, c.Priority, c.Categories, c.Joins, c.LeftCount,
                c.Progress, c.JoinsDay == today ? c.JoinsToday : 0, CampaignRules.ExpectedBy(c, now), c.CreatedAt,
                c.StartedAt, c.FinishedAt, $"/r/{c.ReportToken}");
        }).ToList();
    }

    /// <summary>Joins and leaves per day in the workspace's time zone, from the start to today (or the end), 90 days at most.</summary>
    private static async Task<(List<DayCount> Joins, List<DayCount> Leaves)> SeriesAsync(SponsorBotDbContext db,
        Campaign campaign, string zone, DateTimeOffset now, CancellationToken ct)
    {
        var last = WorkspaceClock.Today(zone, campaign.FinishedAt ?? now);
        var first = WorkspaceClock.Today(zone, campaign.StartedAt ?? campaign.StartsAt);
        if (first > last) first = last;
        if (last.DayNumber - first.DayNumber > 89) first = last.AddDays(-89);
        var span = last.DayNumber - first.DayNumber + 1;
        if (span < 7) first = last.AddDays(-6);

        var joins = await db.Database.SqlQuery<DayCount>($"""
            SELECT (joined_at AT TIME ZONE {zone})::date AS "Day", count(*)::int AS "Count"
            FROM campaign_joins WHERE campaign_id = {campaign.Id} GROUP BY 1
            """).ToListAsync(ct);
        var leaves = await db.Database.SqlQuery<DayCount>($"""
            SELECT (left_at AT TIME ZONE {zone})::date AS "Day", count(*)::int AS "Count"
            FROM campaign_joins WHERE campaign_id = {campaign.Id} AND left_at IS NOT NULL GROUP BY 1
            """).ToListAsync(ct);
        return (Fill(joins, first, last), Fill(leaves, first, last));
    }

    private static List<DayCount> Fill(List<DayCount> counts, DateOnly first, DateOnly last)
    {
        var byDay = counts.ToDictionary(d => d.Day, d => d.Count);
        return Enumerable.Range(0, last.DayNumber - first.DayNumber + 1)
            .Select(i => first.AddDays(i))
            .Select(day => new DayCount(day, byDay.GetValueOrDefault(day)))
            .ToList();
    }

    /// <summary>Of those who joined at least a day (a week) ago, how many were still there a day (a week) later.</summary>
    private static async Task<Retention> RetentionAsync(SponsorBotDbContext db, Guid id, DateTimeOffset now, CancellationToken ct)
    {
        var dayAgo = now.AddDays(-1);
        var weekAgo = now.AddDays(-7);
        return (await db.Database.SqlQuery<Retention>($"""
            SELECT
                count(*) FILTER (WHERE joined_at <= {dayAgo})::int AS "Joined1",
                count(*) FILTER (WHERE joined_at <= {dayAgo} AND (left_at IS NULL OR left_at >= joined_at + interval '1 day'))::int AS "Stayed1",
                count(*) FILTER (WHERE joined_at <= {weekAgo})::int AS "Joined7",
                count(*) FILTER (WHERE joined_at <= {weekAgo} AND (left_at IS NULL OR left_at >= joined_at + interval '7 days'))::int AS "Stayed7",
                count(*) FILTER (WHERE left_at IS NULL)::int AS "StillIn"
            FROM campaign_joins WHERE campaign_id = {id}
            """).ToListAsync(ct)).Single();
    }

    /// <summary>Loads the campaign, runs an action (which may answer itself), audits, and answers with the fresh row.</summary>
    private static async Task<IResult> Act(Guid id, SponsorBotDbContext db, HttpContext http, TimeProvider clock,
        string action, Func<Campaign, Task<IResult?>> run, CancellationToken ct) => await BotsEndpoints.Run(async () =>
    {
        var campaign = await db.Campaigns.SingleOrDefaultAsync(c => c.Id == id, ct);
        if (campaign is null) return NotFound();
        if (await run(campaign) is { } early) return early;
        Audit.Add(db, http, clock, action, target: id.ToString(), data: new { campaign.Name, campaign.Status });
        await db.SaveChangesAsync(ct);
        return Results.Ok((await RowsAsync(db, clock, [campaign], ct))[0]);
    });

    private static IResult NotFound() =>
        ApiResults.Error(StatusCodes.Status404NotFound, "not_found", Words.T("That campaign doesn't exist any more.",
            "این کمپین دیگر وجود ندارد."));
}
