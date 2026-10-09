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

/// <summary>The signed-in user's own name, e-mail and password.</summary>
public static class AccountEndpoints
{
    public static void MapAccount(this RouteGroupBuilder api)
    {
        var account = api.MapGroup("/account");
        account.MapPut("/profile", UpdateProfileAsync);
        account.MapPut("/password", ChangePasswordAsync).RequireRateLimiting(AuthEndpoints.SignInLimit);
    }

    private static async Task<IResult> UpdateProfileAsync(ProfileRequest request, HttpContext http,
        SponsorBotDbContext db, IPasswordHasher<PanelUser> hasher, TimeProvider clock)
    {
        var ct = http.RequestAborted;
        var user = await db.PanelUsers.SingleOrDefaultAsync(u => u.Id == http.User.UserId(), ct);
        if (user is null) return ApiResults.Error(StatusCodes.Status401Unauthorized, "unauthenticated", "Sign in to continue.");

        var errors = new FieldErrors()
            .Check("name", string.IsNullOrWhiteSpace(request.Name) ? "Enter your name." :
                request.Name.Trim().Length > 80 ? "Keep it under 80 characters." : null)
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
                    ["currentPassword"] = "Enter your current password to change your e-mail.",
                });

            if (await db.PanelUsers.AnyAsync(u => u.NormalizedEmail == normalized && u.Id != user.Id, ct))
                return ApiResults.Invalid(new Dictionary<string, string>
                {
                    ["email"] = "Another account already uses this address.",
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
        if (user is null) return ApiResults.Error(StatusCodes.Status401Unauthorized, "unauthenticated", "Sign in to continue.");

        if (string.IsNullOrEmpty(request.CurrentPassword) ||
            hasher.VerifyHashedPassword(user, user.PasswordHash, request.CurrentPassword) ==
            PasswordVerificationResult.Failed)
            return ApiResults.Invalid(new Dictionary<string, string>
            {
                ["currentPassword"] = "That isn't your current password.",
            });

        var problem = PasswordRules.Check(request.NewPassword, user.Email);
        if (problem is null && request.NewPassword == request.CurrentPassword)
            problem = "Choose a password you haven't been using.";
        if (problem is not null)
            return ApiResults.Invalid(new Dictionary<string, string> { ["newPassword"] = problem });

        var now = clock.GetUtcNow();
        user.PasswordHash = hasher.HashPassword(user, request.NewPassword!);
        user.SecurityStamp = PanelUser.NewStamp();
        Audit.Add(db, http, clock, "account.password", user.Id);
        await db.SaveChangesAsync(ct);

        // Every other session ends with the old stamp; this one carries on with the new one.
        var current = await http.AuthenticateAsync();
        await SessionCookie.SignInAsync(http, user, current.Properties?.IsPersistent ?? false, now);
        return Results.NoContent();
    }
}
