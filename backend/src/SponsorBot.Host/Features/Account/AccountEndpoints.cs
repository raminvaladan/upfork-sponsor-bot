using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Accounts;
using SponsorBot.Data;
using SponsorBot.Host.Features.Auth;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.Account;

public sealed record ProfileRequest(string? Name, string? Email, string? CurrentPassword);

public sealed record PasswordRequest(string? CurrentPassword, string? NewPassword);

public sealed record PasswordCheckRequest(string? Password);

public sealed record CodeRequest(string? Code);

public sealed record DisableTwoStepRequest(string? Password, string? Code);

public sealed record SessionRow(Guid Id, DateTimeOffset CreatedAt, DateTimeOffset LastSeenAt, DateTimeOffset ExpiresAt,
    bool Persistent, string? Ip, string? UserAgent, bool Current);

public sealed record TwoStepStatus(bool Enabled, DateTimeOffset? EnabledAt, int RecoveryLeft);

public sealed record TwoStepSetup(string Key, string Uri);

public sealed record RecoveryCodesResponse(IReadOnlyList<string> Codes);

/// <summary>
/// The signed-in user's own account: name, e-mail and password, the browsers they're signed in on, and two-step sign-in
/// with an authenticator app. Anything that changes how they sign in asks for the password again, so a session left
/// open somewhere can't lock its owner out or take the second step away.
/// </summary>
public static class AccountEndpoints
{
    public static void MapAccount(this RouteGroupBuilder api)
    {
        var account = api.MapGroup("/account");
        account.MapPut("/profile", UpdateProfileAsync);
        account.MapPut("/password", ChangePasswordAsync).RequireRateLimiting(AuthEndpoints.SignInLimit);

        account.MapGet("/sessions", async (HttpContext http, SponsorBotDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            var now = clock.GetUtcNow();
            var current = http.User.SessionId();
            var sessions = await db.PanelSessions.AsNoTracking()
                .Where(s => s.UserId == http.User.UserId() && s.RevokedAt == null && s.ExpiresAt > now)
                .OrderByDescending(s => s.LastSeenAt).ToListAsync(ct);
            return Results.Ok(sessions.Select(s => new SessionRow(s.Id, s.CreatedAt, s.LastSeenAt, s.ExpiresAt, s.Persistent, s.Ip,
                s.UserAgent, s.Id == current)).OrderByDescending(s => s.Current).ToList());
        });

        account.MapDelete("/sessions/{id:guid}", async (Guid id, HttpContext http, SponsorBotDbContext db, TimeProvider clock,
            CancellationToken ct) =>
        {
            var now = clock.GetUtcNow();
            var ended = await db.PanelSessions.Where(s => s.Id == id && s.UserId == http.User.UserId() && s.RevokedAt == null)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAt, now), ct);
            if (ended == 0) return ApiResults.Error(StatusCodes.Status404NotFound, "not_found", Words.T("That session has ended already.",
                "این نشست قبلاً تمام شده است."));
            Audit.Add(db, http, clock, "account.session-ended", target: id.ToString());
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });

        account.MapPost("/sessions/sign-out-others", async (HttpContext http, SponsorBotDbContext db, TimeProvider clock,
            CancellationToken ct) =>
        {
            var ended = await SessionCookie.RevokeAsync(db, http.User.UserId()!.Value, clock.GetUtcNow(), http.User.SessionId(), ct);
            Audit.Add(db, http, clock, "account.signed-out-elsewhere", data: new { sessions = ended });
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { ended });
        });

        account.MapGet("/two-step", async (HttpContext http, SponsorBotDbContext db, CancellationToken ct) =>
        {
            var userId = http.User.UserId();
            var enabledAt = await db.PanelUsers.Where(u => u.Id == userId).Select(u => u.TotpEnabledAt).SingleAsync(ct);
            var left = enabledAt is null ? 0 : await db.RecoveryCodes.CountAsync(r => r.UserId == userId && r.UsedAt == null, ct);
            return Results.Ok(new TwoStepStatus(enabledAt is not null, enabledAt, left));
        });

        // Starting: a new key to scan. Nothing changes at sign-in until a first code turns it on.
        account.MapPost("/two-step/setup", async (PasswordCheckRequest request, HttpContext http, SponsorBotDbContext db,
            IPasswordHasher<PanelUser> hasher, TwoStep twoStep, CancellationToken ct) =>
        {
            if (await WithPasswordAsync(http, db, hasher, request.Password, ct) is not { } user) return WrongPassword();
            if (user.TotpEnabledAt is not null)
                return ApiResults.Error(StatusCodes.Status409Conflict, "already_on", Words.T("Two-step sign-in is already on.",
                    "ورود دومرحله‌ای از قبل روشن است."));
            var key = Totp.NewKey();
            user.TotpSecret = twoStep.Protect(key);
            user.TotpLastStep = null;
            await db.SaveChangesAsync(ct);
            return Results.Ok(new TwoStepSetup(Totp.Base32(key), Totp.KeyUri(TwoStep.Issuer, user.Email, key)));
        }).RequireRateLimiting(AuthEndpoints.SignInLimit);

        // Turning it on with a first code: recovery codes, shown once, and every other browser signed out.
        account.MapPost("/two-step/enable", async (CodeRequest request, HttpContext http, SponsorBotDbContext db,
            TwoStep twoStep, TimeProvider clock, CancellationToken ct) =>
        {
            var user = await db.PanelUsers.SingleAsync(u => u.Id == http.User.UserId(), ct);
            if (user.TotpEnabledAt is not null)
                return ApiResults.Error(StatusCodes.Status409Conflict, "already_on", Words.T("Two-step sign-in is already on.",
                    "ورود دومرحله‌ای از قبل روشن است."));
            if (user.TotpSecret is null || twoStep.Unprotect(user.TotpSecret) is not { } key)
                return ApiResults.Error(StatusCodes.Status409Conflict, "no_key", Words.T("Start again: enter your password for a new key.",
                    "از اول شروع کنید: برای کلید تازه رمز عبورتان را وارد کنید."));
            var now = clock.GetUtcNow();
            if (Totp.Match(key, request.Code, now, null) is not { } step)
                return ApiResults.Invalid(new Dictionary<string, string>
                {
                    ["code"] = Words.T("That code isn't right. Enter the 6-digit code the app shows now for Sponsor Bot.",
                        "این کد درست نیست. کد 6 رقمی‌ای را که برنامه همین الان برای Sponsor Bot نشان می‌دهد وارد کنید."),
                });

            user.TotpEnabledAt = now;
            user.TotpLastStep = step;
            await db.RecoveryCodes.Where(r => r.UserId == user.Id).ExecuteDeleteAsync(ct);
            var codes = twoStep.AddRecoveryCodes(user.Id);
            Audit.Add(db, http, clock, "account.two-step-on");
            await db.SaveChangesAsync(ct);
            await SessionCookie.RevokeAsync(db, user.Id, now, http.User.SessionId(), ct);
            return Results.Ok(new RecoveryCodesResponse(codes));
        }).RequireRateLimiting(AuthEndpoints.SignInLimit);

        account.MapPost("/two-step/disable", async (DisableTwoStepRequest request, HttpContext http, SponsorBotDbContext db,
            IPasswordHasher<PanelUser> hasher, TwoStep twoStep, TimeProvider clock, CancellationToken ct) =>
        {
            if (await WithPasswordAsync(http, db, hasher, request.Password, ct) is not { } user) return WrongPassword();
            if (user.TotpEnabledAt is null)
                return ApiResults.Error(StatusCodes.Status409Conflict, "already_off", Words.T("Two-step sign-in is already off.",
                    "ورود دومرحله‌ای از قبل خاموش است."));
            if (await twoStep.TooManyFailuresAsync(user.Id, ct))
                return ApiResults.Error(StatusCodes.Status429TooManyRequests, "too_many_codes", TwoStep.TooManyMessage);
            var result = await twoStep.UseAsync(user, request.Code, ct);
            if (result is not (TwoStepCode.App or TwoStepCode.Recovery))
            {
                Audit.Add(db, http, clock, TwoStep.FailedAction);
                await db.SaveChangesAsync(ct);
                return ApiResults.Invalid(new Dictionary<string, string> { ["code"] = TwoStep.WrongMessage(result) });
            }
            await twoStep.TurnOffAsync(user.Id, ct);
            Audit.Add(db, http, clock, "account.two-step-off");
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }).RequireRateLimiting(AuthEndpoints.SignInLimit);

        account.MapPost("/two-step/recovery-codes", async (PasswordCheckRequest request, HttpContext http, SponsorBotDbContext db,
            IPasswordHasher<PanelUser> hasher, TwoStep twoStep, TimeProvider clock, CancellationToken ct) =>
        {
            if (await WithPasswordAsync(http, db, hasher, request.Password, ct) is not { } user) return WrongPassword();
            if (user.TotpEnabledAt is null)
                return ApiResults.Error(StatusCodes.Status409Conflict, "already_off", Words.T("Turn on two-step sign-in first.",
                    "اول ورود دومرحله‌ای را روشن کنید."));
            await db.RecoveryCodes.Where(r => r.UserId == user.Id).ExecuteDeleteAsync(ct);
            var codes = twoStep.AddRecoveryCodes(user.Id);
            Audit.Add(db, http, clock, "account.recovery-codes");
            await db.SaveChangesAsync(ct);
            return Results.Ok(new RecoveryCodesResponse(codes));
        }).RequireRateLimiting(AuthEndpoints.SignInLimit);
    }

    /// <summary>The signed-in user, once their password is checked again; null when it's wrong.</summary>
    private static async Task<PanelUser?> WithPasswordAsync(HttpContext http, SponsorBotDbContext db,
        IPasswordHasher<PanelUser> hasher, string? password, CancellationToken ct)
    {
        var user = await db.PanelUsers.SingleOrDefaultAsync(u => u.Id == http.User.UserId(), ct);
        return user is not null && !string.IsNullOrEmpty(password) &&
               hasher.VerifyHashedPassword(user, user.PasswordHash, password) != PasswordVerificationResult.Failed
            ? user
            : null;
    }

    private static IResult WrongPassword() =>
        ApiResults.Invalid(new Dictionary<string, string> { ["password"] = Words.T("That isn't your password.",
            "این رمز عبور شما نیست.") });

    private static async Task<IResult> UpdateProfileAsync(ProfileRequest request, HttpContext http,
        SponsorBotDbContext db, IPasswordHasher<PanelUser> hasher, TimeProvider clock)
    {
        var ct = http.RequestAborted;
        var user = await db.PanelUsers.SingleOrDefaultAsync(u => u.Id == http.User.UserId(), ct);
        if (user is null) return ApiResults.Error(StatusCodes.Status401Unauthorized, "unauthenticated", Words.T("Sign in to continue.",
            "برای ادامه وارد شوید."));

        var errors = new FieldErrors()
            .Check("name", string.IsNullOrWhiteSpace(request.Name) ? Words.T("Enter your name.", "نامتان را وارد کنید.") :
                request.Name.Trim().Length > 80 ? Words.T("Keep it under 80 characters.", "کمتر از 80 کاراکتر باشد.") : null)
            .Check("email", EmailRules.Check(request.Email));
        if (errors.Any) return errors.ToResult();

        var normalized = PanelUser.Normalize(request.Email!);
        var emailChanged = normalized != user.NormalizedEmail;
        if (emailChanged)
        {
            // Changing the sign-in address is as sensitive as changing the password.
            if (string.IsNullOrEmpty(request.CurrentPassword) ||
                hasher.VerifyHashedPassword(user, user.PasswordHash, request.CurrentPassword) ==
                PasswordVerificationResult.Failed)
                return ApiResults.Invalid(new Dictionary<string, string>
                {
                    ["currentPassword"] = Words.T("Enter your current password to change your e-mail.",
                        "برای تغییر ایمیل، رمز عبور فعلی‌تان را وارد کنید."),
                });

            if (await db.PanelUsers.AnyAsync(u => u.NormalizedEmail == normalized && u.Id != user.Id, ct))
                return ApiResults.Invalid(new Dictionary<string, string>
                {
                    ["email"] = Words.T("Another account already uses this address.", "حساب دیگری از این آدرس استفاده می‌کند."),
                });
        }

        var before = new { user.Name, user.Email };
        user.Name = request.Name!.Trim();
        user.Email = request.Email!.Trim();
        user.NormalizedEmail = normalized;
        Audit.Add(db, http, clock, "account.profile", user.Id, data: new { before, after = new { user.Name, user.Email } });
        await db.SaveChangesAsync(ct);

        return Results.Ok(await MeResponse.LoadAsync(db, user.Id, ct));
    }

    private static async Task<IResult> ChangePasswordAsync(PasswordRequest request, HttpContext http,
        SponsorBotDbContext db, IPasswordHasher<PanelUser> hasher, TimeProvider clock)
    {
        var ct = http.RequestAborted;
        var user = await db.PanelUsers.SingleOrDefaultAsync(u => u.Id == http.User.UserId(), ct);
        if (user is null) return ApiResults.Error(StatusCodes.Status401Unauthorized, "unauthenticated", Words.T("Sign in to continue.",
            "برای ادامه وارد شوید."));

        if (string.IsNullOrEmpty(request.CurrentPassword) ||
            hasher.VerifyHashedPassword(user, user.PasswordHash, request.CurrentPassword) ==
            PasswordVerificationResult.Failed)
            return ApiResults.Invalid(new Dictionary<string, string>
            {
                ["currentPassword"] = Words.T("That isn't your current password.", "این رمز عبور فعلی شما نیست."),
            });

        var problem = PasswordRules.Check(request.NewPassword, user.Email);
        if (problem is null && request.NewPassword == request.CurrentPassword)
            problem = Words.T("Choose a password you haven't been using.",
                "رمز عبوری انتخاب کنید که تا حالا از آن استفاده نکرده‌اید.");
        if (problem is not null)
            return ApiResults.Invalid(new Dictionary<string, string> { ["newPassword"] = problem });

        var now = clock.GetUtcNow();
        user.PasswordHash = hasher.HashPassword(user, request.NewPassword!);
        user.SecurityStamp = PanelUser.NewStamp();
        Audit.Add(db, http, clock, "account.password", user.Id);
        await db.SaveChangesAsync(ct);

        // Every session ends, this one included; this browser carries on in a new one.
        var current = await http.AuthenticateAsync();
        await SessionCookie.RevokeAsync(db, user.Id, now, ct: ct);
        await SessionCookie.SignInAsync(http, db, user, current.Properties?.IsPersistent ?? false, now);
        return Results.NoContent();
    }
}
