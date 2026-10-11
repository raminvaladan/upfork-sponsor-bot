using SponsorBot.Core.Workspace;
using SponsorBot.Data;
using SponsorBot.Host.Features.AdShop;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.Workspace;

public sealed record WorkspaceRequest(string? Name, string? TimeZone);

public static class WorkspaceEndpoints
{
    /// <summary>Owners and admins (limited to some bots or not): runs what's theirs.</summary>
    public const string ManagePolicy = "manage-workspace";

    /// <summary>Owners, admins and operators: content, ad orders and channel posts.</summary>
    public const string OperatePolicy = "operate";

    /// <summary>Everyone but viewers: the pages beyond the Overview and Statistics.</summary>
    public const string StaffPolicy = "staff";

    /// <summary>Owners and admins without bot limits: workspace-wide settings, bots, the shop, payments, the team, the audit log.</summary>
    public const string FullPolicy = "manage-everything";

    public static void MapWorkspace(this RouteGroupBuilder api)
    {
        var workspace = api.MapGroup("/workspace");

        workspace.MapGet("/", async (SponsorBotDbContext db, CancellationToken ct) =>
            Results.Ok(await WorkspaceStore.GetAsync(db, ct)));

        workspace.MapPut("/", async (WorkspaceRequest request, HttpContext http, SponsorBotDbContext db,
            AdCalendar calendar, TimeProvider clock) =>
        {
            var errors = new FieldErrors()
                .Check("name", WorkspaceSettings.CheckName(request.Name))
                .Check("timeZone", TimeZones.IsValid(request.TimeZone) ? null : Words.T("Pick a time zone from the list.",
                    "یک منطقهٔ زمانی از فهرست انتخاب کنید."));
            if (errors.Any) return errors.ToResult();

            var ct = http.RequestAborted;
            var before = await WorkspaceStore.GetAsync(db, ct);
            var after = new WorkspaceSettings(request.Name!.Trim(), request.TimeZone!);
            await WorkspaceStore.SetAsync(db, after, clock.GetUtcNow(), ct);
            Audit.Add(db, http, clock, "workspace.update", data: new { before, after });
            await db.SaveChangesAsync(ct);
            // Ad slots are wall-clock times: "10:00" means 10:00 in the new zone from now on.
            if (before.TimeZone != after.TimeZone) await calendar.SyncAsync(null, ct);
            return Results.Ok(after);
        }).RequireAuthorization(FullPolicy);
    }
}
