using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Audit;
using SponsorBot.Data;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.Team;

public sealed record AuditRow(long Id, DateTimeOffset At, Guid? UserId, string? UserName, string? UserEmail, string Action,
    string? Target, string? Data, string? Ip);

public sealed record AuditPage(IReadOnlyList<AuditRow> Entries, int Total, int Page, int PageSize, IReadOnlyList<AuditGroup> Groups);

/// <summary>The first part of the actions ("auth", "broadcast", "team"…) and how many entries each has.</summary>
public sealed record AuditGroup(string Group, int Count);

/// <summary>
/// The audit log: who changed what, from where, newest first; searchable by words, the kind of action, who did it and
/// when, and downloadable as CSV. For owners and admins without bot limits: it covers every bot.
/// </summary>
public static class AuditEndpoints
{
    public const int PageSize = 50;

    public static void MapAudit(this RouteGroupBuilder api)
    {
        var audit = api.MapGroup("/audit").RequireAuthorization(WorkspaceEndpoints.FullPolicy);

        audit.MapGet("/", async (string? q, string? group, Guid? user, DateTimeOffset? from, DateTimeOffset? to, int? page,
            SponsorBotDbContext db, CancellationToken ct) =>
        {
            var query = Filter(db, q, group, user, from, to);
            var total = await query.CountAsync(ct);
            var current = Math.Max(1, page ?? 1);
            var rows = await RowsAsync(db, query.OrderByDescending(a => a.Id).Skip((current - 1) * PageSize).Take(PageSize), ct);
            var groups = await db.Database.SqlQuery<AuditGroup>($"""
                SELECT split_part(action, '.', 1) AS "Group", count(*)::int AS "Count" FROM audit_log GROUP BY 1 ORDER BY 1
                """).ToListAsync(ct);
            return Results.Ok(new AuditPage(rows, total, current, PageSize, groups));
        });

        audit.MapGet("/export", async (string? q, string? group, Guid? user, DateTimeOffset? from, DateTimeOffset? to,
            SponsorBotDbContext db, HttpContext http, TimeProvider clock, CancellationToken ct) =>
        {
            var rows = await RowsAsync(db, Filter(db, q, group, user, from, to).OrderByDescending(a => a.Id).Take(100_000), ct);
            var workspace = await WorkspaceStore.GetAsync(db, ct);
            var csv = new Csv(WorkspaceClock.Zone(workspace.TimeZone)).Row("When", "Who", "E-mail", "Action", "Target", "Details", "IP");
            foreach (var r in rows) csv.Row(r.At, r.UserName, r.UserEmail, r.Action, r.Target, r.Data, r.Ip);
            Audit.Add(db, http, clock, "export.audit", data: new { rows = rows.Count });
            await db.SaveChangesAsync(ct);
            return csv.ToResult($"audit-{WorkspaceClock.Today(workspace.TimeZone, clock.GetUtcNow()):yyyy-MM-dd}.csv");
        }).RequireRateLimiting(Policies.SensitiveLimit);
    }

    private static IQueryable<AuditEntry> Filter(SponsorBotDbContext db, string? q, string? group, Guid? user, DateTimeOffset? from,
        DateTimeOffset? to)
    {
        var query = db.AuditLog.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(group)) query = query.Where(a => a.Action.StartsWith(group + "."));
        if (user is { } who) query = query.Where(a => a.UserId == who);
        if (from is { } start) query = query.Where(a => a.At >= start);
        if (to is { } end) query = query.Where(a => a.At < end);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var like = "%" + q.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
            query = query.Where(a => EF.Functions.ILike(a.Action, like) || (a.Target != null && EF.Functions.ILike(a.Target, like)) ||
                                     (a.Ip != null && EF.Functions.ILike(a.Ip, like)));
        }
        return query;
    }

    private static async Task<List<AuditRow>> RowsAsync(SponsorBotDbContext db, IQueryable<AuditEntry> entries, CancellationToken ct) =>
        await (from a in entries
               join u in db.PanelUsers.AsNoTracking() on a.UserId equals u.Id into who
               from u in who.DefaultIfEmpty()
               select new AuditRow(a.Id, a.At, a.UserId, u != null ? u.Name : null, u != null ? u.Email : null, a.Action, a.Target,
                   a.Data, a.Ip)).ToListAsync(ct);
}
