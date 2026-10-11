using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Library;
using SponsorBot.Data;
using SponsorBot.Host.Features.Overview;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.Library;

public sealed record ContentRow(Guid Id, Guid BotId, string BotUsername, string Code, string Link, string Title,
    string? Category, string Kind, int ItemCount, long TotalBytes, ViewMode ViewMode, int? ViewSeconds, bool Protect,
    bool Gated, bool Active, DateTimeOffset? ExpiresAt, bool Available, DateTimeOffset CreatedAt, int Deliveries,
    DateTimeOffset? LastDeliveredAt);

public sealed record ContentPage(IReadOnlyList<ContentRow> Items, int Total, int Page, int PageSize,
    IReadOnlyList<string> Categories);

public sealed record ItemRow(int Position, string Kind, string? FileName, string? MimeType, long? FileSize,
    int? Duration, string? Text, bool InAlbum);

public sealed record ContentDetail(ContentRow Content, IReadOnlyList<ItemRow> Items, string? UploadedByName,
    string? UploadedByUsername, int DeliveriesToday, int TimedPending, IReadOnlyList<DayCount> DeliveriesByDay,
    IReadOnlyList<SourceCount> Sources);

public sealed record SourceCount(string Source, int Count);

public sealed record ContentUpdate(string? Title, string? Category, ViewMode? ViewMode, int? ViewSeconds, bool? Protect,
    bool? Gated, bool? Active, DateTimeOffset? ExpiresAt, bool ClearExpiry);

public sealed record UploaderRow(long UserId, string Name, string? Username, DateTimeOffset AddedAt);

public static class LibraryEndpoints
{
    public const int PageSize = 25;

    public static void MapLibrary(this RouteGroupBuilder api)
    {
        var content = api.MapGroup("/content");
        // Content is an operator's work too.
        var manage = WorkspaceEndpoints.OperatePolicy;

        content.MapGet("/", ListAsync);
        content.MapGet("/{id:guid}", DetailAsync);
        content.MapPut("/{id:guid}", UpdateAsync).RequireAuthorization(manage);
        content.MapDelete("/{id:guid}", async (Guid id, SponsorBotDbContext db, HttpContext http, TimeProvider clock,
            CancellationToken ct) =>
        {
            var item = await db.Contents.SingleOrDefaultAsync(c => c.Id == id, ct);
            if (item is null) return NotFound();
            db.Contents.Remove(item);
            Audit.Add(db, http, clock, "content.delete", target: id.ToString(), data: new { item.Title, item.Code });
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }).RequireAuthorization(manage);

        var uploaders = api.MapGroup("/bots/{botId:guid}/uploaders");
        uploaders.MapGet("/", async (Guid botId, SponsorBotDbContext db, CancellationToken ct) =>
            Results.Ok(await db.Uploaders.AsNoTracking().Where(u => u.BotId == botId).OrderBy(u => u.AddedAt)
                .Select(u => new UploaderRow(u.UserId, u.Name, u.Username, u.AddedAt)).ToListAsync(ct)));

        uploaders.MapPost("/invite", async (Guid botId, SponsorBotDbContext db, HttpContext http, TimeProvider clock,
            CancellationToken ct) =>
        {
            var bot = await db.Bots.AsNoTracking().SingleOrDefaultAsync(b => b.Id == botId, ct);
            if (bot is null) return ApiResults.Error(404, "not_found", Words.T("That bot isn't connected any more.",
                "این ربات دیگر وصل نیست."));
            var invite = new UploaderInvite
            {
                Code = ContentRules.NewInviteCode(),
                BotId = botId,
                ExpiresAt = clock.GetUtcNow().AddMinutes(30),
            };
            db.UploaderInvites.Add(invite);
            Audit.Add(db, http, clock, "uploader.invite", target: botId.ToString());
            await db.SaveChangesAsync(ct);
            return Results.Ok(new
            {
                invite.Code,
                Link = $"https://t.me/{bot.Username}?start={ContentRules.InvitePrefix}{invite.Code}",
                invite.ExpiresAt,
            });
        }).RequireAuthorization(manage);

        uploaders.MapGet("/invite/{code}", async (Guid botId, string code, SponsorBotDbContext db, CancellationToken ct) =>
        {
            var invite = await db.UploaderInvites.AsNoTracking().SingleOrDefaultAsync(i => i.Code == code && i.BotId == botId, ct);
            if (invite is null) return ApiResults.Error(404, "not_found", Words.T("That invite doesn't exist.",
                "این دعوت وجود ندارد."));
            var name = invite.UsedBy is { } user
                ? await db.Uploaders.Where(u => u.BotId == botId && u.UserId == user).Select(u => u.Name).SingleOrDefaultAsync(ct)
                : null;
            return Results.Ok(new { used = invite.UsedBy is not null, usedBy = name, invite.ExpiresAt });
        }).RequireAuthorization(manage);

        uploaders.MapDelete("/{userId:long}", async (Guid botId, long userId, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) =>
        {
            var removed = await db.Uploaders.Where(u => u.BotId == botId && u.UserId == userId).ExecuteDeleteAsync(ct);
            await db.UploadDrafts.Where(d => d.BotId == botId && d.UserId == userId).ExecuteDeleteAsync(ct);
            Audit.Add(db, http, clock, "uploader.remove", target: botId.ToString(), data: new { userId });
            await db.SaveChangesAsync(ct);
            return removed > 0 ? Results.NoContent() : ApiResults.Error(404, "not_found", Words.T("That uploader is already gone.",
                "این آپلودکننده قبلاً حذف شده است."));
        }).RequireAuthorization(manage);
    }

    private static async Task<IResult> ListAsync(Guid? bot, string? q, string? category, string? state, int? page,
        SponsorBotDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var query = db.Contents.AsNoTracking();
        if (bot is { } botId) query = query.Where(c => c.BotId == botId);
        if (!string.IsNullOrWhiteSpace(category)) query = query.Where(c => c.Category == category);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = $"%{q.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_")}%";
            query = query.Where(c => EF.Functions.ILike(c.Title, term) || EF.Functions.ILike(c.Code, term));
        }
        query = state switch
        {
            "on" => query.Where(c => c.Active && (c.ExpiresAt == null || c.ExpiresAt > now)),
            "off" => query.Where(c => !c.Active || (c.ExpiresAt != null && c.ExpiresAt <= now)),
            "timed" => query.Where(c => c.ViewMode == ViewMode.Timed),
            _ => query,
        };

        var total = await query.CountAsync(ct);
        var current = Math.Max(1, page ?? 1);
        var contents = await query.OrderByDescending(c => c.CreatedAt)
            .Skip((current - 1) * PageSize).Take(PageSize).ToListAsync(ct);
        var rows = await RowsAsync(db, contents, now, ct);

        var categories = await db.Contents.AsNoTracking()
            .Where(c => c.Category != null && (bot == null || c.BotId == bot))
            .Select(c => c.Category!).Distinct().OrderBy(c => c).ToListAsync(ct);

        return Results.Ok(new ContentPage(rows, total, current, PageSize, categories));
    }

    private static async Task<IResult> DetailAsync(Guid id, SponsorBotDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var content = await db.Contents.AsNoTracking().Include(c => c.Items).SingleOrDefaultAsync(c => c.Id == id, ct);
        if (content is null) return NotFound();
        var now = clock.GetUtcNow();
        var row = (await RowsAsync(db, [content], now, ct))[0];

        var workspace = await WorkspaceStore.GetAsync(db, ct);
        var zone = workspace.TimeZone;
        var today = WorkspaceClock.StartOfDay(zone, now);
        var from = WorkspaceClock.StartOfDay(zone, now, OverviewEndpoints.Days - 1);

        var deliveriesToday = await db.Deliveries.CountAsync(d => d.ContentId == id && d.CreatedAt >= today, ct);
        var timedPending = await db.Deliveries.CountAsync(d => d.ContentId == id && d.DeleteAt != null && d.DeletedAt == null, ct);
        var perDay = await db.Database.SqlQuery<DayCount>($"""
            SELECT (created_at AT TIME ZONE {zone})::date AS "Day", count(*)::int AS "Count"
            FROM deliveries WHERE content_id = {id} AND created_at >= {from} GROUP BY 1
            """).ToListAsync(ct);
        var sources = (await db.Deliveries.Where(d => d.ContentId == id)
                .GroupBy(d => d.Source ?? "")
                .Select(g => new { Source = g.Key, Count = g.Count() })
                .OrderByDescending(s => s.Count).Take(8).ToListAsync(ct))
            .Select(s => new SourceCount(s.Source, s.Count)).ToList();

        var uploader = await db.Uploaders.AsNoTracking()
            .Where(u => u.BotId == content.BotId && u.UserId == content.UploadedBy)
            .Select(u => new { u.Name, u.Username }).SingleOrDefaultAsync(ct);

        var items = content.Items.OrderBy(i => i.Position)
            .Select(i => new ItemRow(i.Position, i.Kind, i.FileName, i.MimeType, i.FileSize, i.Duration,
                i.Text is { Length: > 300 } t ? t[..300] + "…" : i.Text, i.MediaGroupId is not null))
            .ToList();

        return Results.Ok(new ContentDetail(row, items, uploader?.Name, uploader?.Username, deliveriesToday, timedPending,
            OverviewEndpoints.FillDays(perDay, zone, now), sources));
    }

    private static async Task<IResult> UpdateAsync(Guid id, ContentUpdate request, SponsorBotDbContext db,
        HttpContext http, TimeProvider clock, CancellationToken ct)
    {
        var content = await db.Contents.SingleOrDefaultAsync(c => c.Id == id, ct);
        if (content is null) return NotFound();

        var title = request.Title ?? content.Title;
        var mode = request.ViewMode ?? content.ViewMode;
        var seconds = mode == ViewMode.Timed ? request.ViewSeconds ?? content.ViewSeconds : null;
        var category = request.Category is null ? content.Category : request.Category.Trim() is { Length: > 0 } c ? c : null;
        var errors = new FieldErrors()
            .Check("title", ContentRules.CheckTitle(title))
            .Check("viewSeconds", ContentRules.CheckViewSeconds(mode, seconds))
            .Check("category", category is { Length: > ContentRules.MaxCategoryLength }
                ? Words.T($"Keep it under {ContentRules.MaxCategoryLength} characters.",
                    $"کمتر از {ContentRules.MaxCategoryLength} کاراکتر باشد.") : null);
        if (errors.Any) return errors.ToResult();

        var before = new { content.Title, content.Category, content.ViewMode, content.ViewSeconds, content.Protect, content.Gated, content.Active, content.ExpiresAt };
        content.Title = title.Trim();
        content.Category = category;
        content.ViewMode = mode;
        content.ViewSeconds = seconds;
        content.Protect = request.Protect ?? content.Protect;
        content.Gated = request.Gated ?? content.Gated;
        content.Active = request.Active ?? content.Active;
        if (request.ClearExpiry) content.ExpiresAt = null;
        else if (request.ExpiresAt is { } expires) content.ExpiresAt = expires.ToUniversalTime();
        content.UpdatedAt = clock.GetUtcNow();
        Audit.Add(db, http, clock, "content.update", target: id.ToString(), data: new
        {
            before,
            after = new { content.Title, content.Category, content.ViewMode, content.ViewSeconds, content.Protect, content.Gated, content.Active, content.ExpiresAt },
        });
        await db.SaveChangesAsync(ct);
        return Results.Ok((await RowsAsync(db, [content], clock.GetUtcNow(), ct))[0]);
    }

    private static async Task<List<ContentRow>> RowsAsync(SponsorBotDbContext db, List<Content> contents,
        DateTimeOffset now, CancellationToken ct)
    {
        var ids = contents.Select(c => c.Id).ToList();
        var botIds = contents.Select(c => c.BotId).Distinct().ToList();
        var usernames = await db.Bots.Where(b => botIds.Contains(b.Id)).ToDictionaryAsync(b => b.Id, b => b.Username, ct);
        var stats = await db.Deliveries.Where(d => ids.Contains(d.ContentId)).GroupBy(d => d.ContentId)
            .Select(g => new { Id = g.Key, Count = g.Count(), Last = g.Max(d => d.CreatedAt) })
            .ToDictionaryAsync(x => x.Id, ct);

        return contents.Select(c =>
        {
            var username = usernames.GetValueOrDefault(c.BotId, "");
            stats.TryGetValue(c.Id, out var s);
            return new ContentRow(c.Id, c.BotId, username, c.Code, UploadDesk.LinkFor(username, c.Code), c.Title,
                c.Category, c.Kind, c.ItemCount, c.TotalBytes, c.ViewMode, c.ViewSeconds, c.Protect, c.Gated, c.Active,
                c.ExpiresAt, c.IsAvailable(now), c.CreatedAt, s?.Count ?? 0, s?.Last);
        }).ToList();
    }

    private static IResult NotFound() =>
        ApiResults.Error(StatusCodes.Status404NotFound, "not_found", Words.T("That content doesn't exist any more.",
            "این محتوا دیگر وجود ندارد."));
}
