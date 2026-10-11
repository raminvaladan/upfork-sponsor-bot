using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Accounts;
using SponsorBot.Data;
using SponsorBot.Host.Features.Account;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.Auth;

public sealed record SignInRequest(string? Email, string? Password, bool Remember);

public sealed record TwoStepSignInRequest(string? Challenge, string? Code);

/// <summary>The password was right and the account has two-step sign-in: the code comes next, with this challenge.</summary>
public sealed record TwoStepNeeded(bool TwoStep, string Challenge);

public static class AuthEndpoints
{
    public const string SignInLimit = "sign-in";

    // Hashing a password for unknown e-mails too keeps both answers equally slow, so timing can't reveal accounts.
    private static readonly PanelUser Nobody = new()
    {
        Email = "nobody@invalid", NormalizedEmail = "NOBODY@INVALID", Name = "", PasswordHash = "",
    };

    public static void MapAuth(this RouteGroupBuilder api)
    {
        var auth = api.MapGroup("/auth");

        auth.MapPost("/sign-in", SignInAsync).AllowAnonymous().RequireRateLimiting(SignInLimit);
        auth.MapPost("/sign-in/two-step", TwoStepAsync).AllowAnonymous().RequireRateLimiting(SignInLimit);

        auth.MapPost("/sign-out", async (HttpContext http, SponsorBotDbContext db, TimeProvider clock) =>
        {
            if (http.User.UserId() is { } id)
            {
                var now = clock.GetUtcNow();
                if (http.User.SessionId() is { } session)
                    await db.PanelSessions.Where(s => s.Id == session && s.UserId == id)
                        .ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAt, now), http.RequestAborted);
                Audit.Add(db, http, clock, "auth.sign-out", id);
                await db.SaveChangesAsync(http.RequestAborted);
            }
            await http.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return Results.NoContent();
        }).AllowAnonymous();

        // Answers null rather than 401 when nobody is signed in: the panel asks on every page load, and "not signed
        // in" is a normal answer there, not an error for the browser console.
        auth.MapGet("/me", async (HttpContext http, SponsorBotDbContext db) =>
            await MeResponse.LoadAsync(db, http.User.UserId(), http.RequestAborted) is { } me
                ? Results.Ok(me)
                : Results.Text("null", "application/json"))
            .AllowAnonymous();
    }

    private static async Task<IResult> SignInAsync(SignInRequest request, HttpContext http, SponsorBotDbContext db,
        IPasswordHasher<PanelUser> hasher, TwoStep twoStep, TimeProvider clock)
    {
        var errors = new FieldErrors()
            .Check("email", string.IsNullOrWhiteSpace(request.Email) ? Words.T("Enter your e-mail address.",
                "آدرس ایمیلتان را وارد کنید.") : null)
            .Check("password", string.IsNullOrEmpty(request.Password) ? Words.T("Enter your password.",
                "رمز عبورتان را وارد کنید.") : null);
        if (errors.Any) return errors.ToResult();

        var ct = http.RequestAborted;
        if (!await db.PanelUsers.AnyAsync(ct))
            return ApiResults.Error(StatusCodes.Status409Conflict, "setup_required", Words.T("This workspace isn't set up yet.",
                "این فضای کاری هنوز راه‌اندازی نشده است."));

        var now = clock.GetUtcNow();
        var normalized = PanelUser.Normalize(request.Email!);
        var user = await db.PanelUsers.SingleOrDefaultAsync(u => u.NormalizedEmail == normalized, ct);

        if (user is null)
        {
            hasher.HashPassword(Nobody, request.Password!);
            return WrongPassword();
        }

        if (SignInPolicy.IsLocked(user, now)) return Locked(user);

        var check = hasher.VerifyHashedPassword(user, user.PasswordHash, request.Password!);
        if (check == PasswordVerificationResult.Failed)
        {
            var lockedNow = SignInPolicy.RegisterFailure(user, now);
            Audit.Add(db, http, clock, lockedNow ? "auth.locked" : "auth.sign-in-failed", user.Id);
            await db.SaveChangesAsync(ct);
            return lockedNow ? Locked(user) : WrongPassword();
        }

        if (check == PasswordVerificationResult.SuccessRehashNeeded)
            user.PasswordHash = hasher.HashPassword(user, request.Password!);

        if (user.TotpEnabledAt is not null)
        {
            // The password was right; the code comes next. Wrong passwords stop counting from here.
            user.FailedSignIns = 0;
            Audit.Add(db, http, clock, "auth.password-ok", user.Id);
            await db.SaveChangesAsync(ct);
            return Results.Ok(new TwoStepNeeded(true, twoStep.NewChallenge(user, request.Remember)));
        }

        SignInPolicy.RegisterSuccess(user, now);
        Audit.Add(db, http, clock, "auth.sign-in", user.Id);
        await db.SaveChangesAsync(ct);

        await SessionCookie.SignInAsync(http, db, user, request.Remember, now);
        return Results.Ok(await MeResponse.LoadAsync(db, user.Id, ct));
    }

    /// <summary>The second step: a code from the authenticator app, or a recovery code, with the challenge from the first.</summary>
    private static async Task<IResult> TwoStepAsync(TwoStepSignInRequest request, HttpContext http, SponsorBotDbContext db,
        TwoStep twoStep, TimeProvider clock)
    {
        var ct = http.RequestAborted;
        if (await twoStep.ReadChallengeAsync(request.Challenge, ct) is not { } found)
            return ApiResults.Error(StatusCodes.Status401Unauthorized, "challenge_expired", Words.T("That took too long. Sign in again.",
                "خیلی طول کشید. دوباره وارد شوید."));
        var (user, remember) = found;
        if (await twoStep.TooManyFailuresAsync(user.Id, ct))
            return ApiResults.Error(StatusCodes.Status429TooManyRequests, "too_many_codes", TwoStep.TooManyMessage);

        var result = await twoStep.UseAsync(user, request.Code, ct);
        if (result is not (TwoStepCode.App or TwoStepCode.Recovery))
        {
            Audit.Add(db, http, clock, TwoStep.FailedAction, user.Id);
            await db.SaveChangesAsync(ct);
            return ApiResults.Invalid(new Dictionary<string, string> { ["code"] = TwoStep.WrongMessage(result) });
        }

        var now = clock.GetUtcNow();
        SignInPolicy.RegisterSuccess(user, now);
        Audit.Add(db, http, clock, result == TwoStepCode.Recovery ? "auth.sign-in-recovery-code" : "auth.sign-in", user.Id);
        await db.SaveChangesAsync(ct);
        await SessionCookie.SignInAsync(http, db, user, remember, now);
        return Results.Ok(await MeResponse.LoadAsync(db, user.Id, ct));
    }

    private static IResult WrongPassword() =>
        ApiResults.Error(StatusCodes.Status401Unauthorized, "wrong_credentials",
            Words.T("That e-mail and password don't match an account.", "این ایمیل و رمز عبور با هیچ حسابی جور نیست."));

    private static IResult Locked(PanelUser user) =>
        Results.Json(new
        {
            code = "locked",
            message = Words.T("Too many wrong passwords. Try again in a few minutes.",
                "رمزهای اشتباه زیاد شد. چند دقیقهٔ دیگر دوباره امتحان کنید."),
            lockedUntil = user.LockedUntil,
        }, statusCode: StatusCodes.Status423Locked);
}
