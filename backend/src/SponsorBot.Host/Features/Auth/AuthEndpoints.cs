using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Accounts;
using SponsorBot.Data;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.Auth;

public sealed record SignInRequest(string? Email, string? Password, bool Remember);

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

        auth.MapPost("/sign-out", async (HttpContext http, SponsorBotDbContext db, TimeProvider clock) =>
        {
            if (http.User.UserId() is { } id)
            {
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
        IPasswordHasher<PanelUser> hasher, TimeProvider clock)
    {
        var errors = new FieldErrors()
            .Check("email", string.IsNullOrWhiteSpace(request.Email) ? "Enter your e-mail address." : null)
            .Check("password", string.IsNullOrEmpty(request.Password) ? "Enter your password." : null);
        if (errors.Any) return errors.ToResult();

        var ct = http.RequestAborted;
        if (!await db.PanelUsers.AnyAsync(ct))
            return ApiResults.Error(StatusCodes.Status409Conflict, "setup_required", "This workspace isn't set up yet.");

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

        SignInPolicy.RegisterSuccess(user, now);
        Audit.Add(db, http, clock, "auth.sign-in", user.Id);
        await db.SaveChangesAsync(ct);

        await SessionCookie.SignInAsync(http, user, request.Remember, now);
        return Results.Ok(await MeResponse.LoadAsync(db, user.Id, ct));
    }

    private static IResult WrongPassword() =>
        ApiResults.Error(StatusCodes.Status401Unauthorized, "wrong_credentials",
            "That e-mail and password don't match an account.");

    private static IResult Locked(PanelUser user) =>
        Results.Json(new
        {
            code = "locked",
            message = "Too many wrong passwords. Try again in a few minutes.",
            lockedUntil = user.LockedUntil,
        }, statusCode: StatusCodes.Status423Locked);
}
