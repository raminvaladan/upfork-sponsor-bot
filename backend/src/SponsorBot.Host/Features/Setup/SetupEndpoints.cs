using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Accounts;
using SponsorBot.Core.Workspace;
using SponsorBot.Data;
using SponsorBot.Host.Features.Auth;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.Setup;

public sealed record SetupRequest(string? WorkspaceName, string? TimeZone, string? Name, string? Email, string? Password);

/// <summary>First run: while there are no panel users, anyone who reaches the panel creates the owner's account.</summary>
public static class SetupEndpoints
{
    private const long SetupLockKey = 0x53_65_74_75_70; // "Setup"

    public static void MapSetup(this RouteGroupBuilder api)
    {
        var setup = api.MapGroup("/setup").AllowAnonymous();

        setup.MapGet("/", async (SponsorBotDbContext db, CancellationToken ct) =>
            Results.Ok(new { needsSetup = !await db.PanelUsers.AnyAsync(ct) }));

        setup.MapPost("/", CompleteAsync).RequireRateLimiting(AuthEndpoints.SignInLimit);
    }

    private static async Task<IResult> CompleteAsync(SetupRequest request, HttpContext http, SponsorBotDbContext db,
        IPasswordHasher<PanelUser> hasher, TimeProvider clock)
    {
        var errors = new FieldErrors()
            .Check("workspaceName", WorkspaceSettings.CheckName(request.WorkspaceName))
            .Check("timeZone", TimeZones.IsValid(request.TimeZone) ? null : Words.T("Pick a time zone from the list.",
                "یک منطقهٔ زمانی از فهرست انتخاب کنید."))
            .Check("name", string.IsNullOrWhiteSpace(request.Name) ? Words.T("Enter your name.", "نامتان را وارد کنید.") :
                request.Name.Trim().Length > 80 ? Words.T("Keep it under 80 characters.", "کمتر از 80 کاراکتر باشد.") : null)
            .Check("email", EmailRules.Check(request.Email))
            .Check("password", PasswordRules.Check(request.Password, request.Email));
        if (errors.Any) return errors.ToResult();

        var ct = http.RequestAborted;
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        // Two browsers finishing setup at the same moment: the second waits here, then finds the owner exists.
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({SetupLockKey})", ct);
        if (await db.PanelUsers.AnyAsync(ct))
            return ApiResults.Error(StatusCodes.Status409Conflict, "already_set_up",
                Words.T("This workspace is already set up. Sign in instead.",
                    "این فضای کاری قبلاً راه‌اندازی شده است. به جای آن وارد شوید."));

        var now = clock.GetUtcNow();
        var owner = new PanelUser
        {
            Email = request.Email!.Trim(),
            NormalizedEmail = PanelUser.Normalize(request.Email),
            Name = request.Name!.Trim(),
            PasswordHash = "",
            Role = PanelRole.Owner,
            CreatedAt = now,
            LastSignInAt = now,
        };
        owner.PasswordHash = hasher.HashPassword(owner, request.Password!);
        db.PanelUsers.Add(owner);

        await WorkspaceStore.SetAsync(db, new WorkspaceSettings(request.WorkspaceName!.Trim(), request.TimeZone!), now, ct);
        Audit.Add(db, http, clock, "setup.complete", owner.Id, data: new { workspace = request.WorkspaceName.Trim() });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        await SessionCookie.SignInAsync(http, db, owner, remember: true, now);
        return Results.Ok(await MeResponse.LoadAsync(db, owner.Id, ct));
    }
}
