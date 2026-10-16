using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Accounts;
using SponsorBot.Core.Workspace;
using SponsorBot.Data;
using SponsorBot.Host.Features.Auth;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.Setup;

public sealed record SetupRequest(string? WorkspaceName, string? TimeZone, string? Name, string? Email, string? Password,
    string? Code = null);

public sealed record SetupCodeRequest(string? Code);

/// <summary>
/// First run: while there are no panel users, whoever reaches the panel with the setup code (<see cref="SetupCode"/>)
/// creates the owner's account. Later on, <c>make-owner</c> on the server hands the workspace to someone else.
/// </summary>
public static class SetupEndpoints
{
    /// <summary>Held while the owner is created or changed, here and by <c>make-owner</c>.</summary>
    internal const long SetupLockKey = 0x53_65_74_75_70; // "Setup"

    public static void MapSetup(this RouteGroupBuilder api)
    {
        var setup = api.MapGroup("/setup").AllowAnonymous();

        // A public demo also says so here, with the shared account the sign-in page offers.
        setup.MapGet("/", async (SponsorBotDbContext db, SetupCode code, DemoOptions demo, CancellationToken ct) =>
        {
            var needsSetup = !await db.PanelUsers.AnyAsync(ct);
            return Results.Ok(new
            {
                needsSetup,
                needsCode = needsSetup && code.Required,
                demo = demo.Enabled ? new { demo.Email, demo.Password, demo.ResetMinutes } : null,
            });
        });

        // The first step checks the code on its own, so a wrong one is caught before the rest is typed.
        setup.MapPost("/code", async (SetupCodeRequest request, SponsorBotDbContext db, SetupCode code, CancellationToken ct) =>
        {
            if (await db.PanelUsers.AnyAsync(ct)) return AlreadySetUp();
            return code.Matches(request.Code) ? Results.NoContent() : new FieldErrors().Check("code", WrongCode(request.Code)).ToResult();
        }).RequireRateLimiting(AuthEndpoints.SignInLimit);

        setup.MapPost("/", CompleteAsync).RequireRateLimiting(AuthEndpoints.SignInLimit);
    }

    private static string WrongCode(string? given) => string.IsNullOrWhiteSpace(given)
        ? Words.T("Enter the setup code the installer printed.", "کد راه‌اندازی را که نصب‌کننده چاپ کرد وارد کنید.")
        : Words.T("That isn't this server's setup code. On the server, sudo ./manage.sh setup-code shows it.",
            "این کد راه‌اندازی این سرور نیست. روی سرور، دستور sudo ./manage.sh setup-code آن را نشان می‌دهد.");

    private static IResult AlreadySetUp() => ApiResults.Error(StatusCodes.Status409Conflict, "already_set_up",
        Words.T("This workspace is already set up. Sign in instead.",
            "این فضای کاری قبلاً راه‌اندازی شده است. به جای آن وارد شوید."));

    private static async Task<IResult> CompleteAsync(SetupRequest request, HttpContext http, SponsorBotDbContext db,
        IPasswordHasher<PanelUser> hasher, SetupCode code, TimeProvider clock)
    {
        // A wrong code says nothing about the other fields: whoever doesn't have it shouldn't learn the rules either.
        if (!code.Matches(request.Code))
            return await db.PanelUsers.AnyAsync(http.RequestAborted)
                ? AlreadySetUp()
                : new FieldErrors().Check("code", WrongCode(request.Code)).ToResult();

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
        if (await db.PanelUsers.AnyAsync(ct)) return AlreadySetUp();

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
