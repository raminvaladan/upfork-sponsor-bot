using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Accounts;
using SponsorBot.Data;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.Auth;

/// <summary>
/// The panel's session: an HttpOnly, SameSite=Strict cookie. The panel and the API share one origin, so there is no
/// CORS and no cross-site request can carry it.
/// </summary>
public static class SessionCookie
{
    public const string Name = "sb_session";

    public static readonly TimeSpan RememberFor = TimeSpan.FromDays(30);
    public static readonly TimeSpan SessionFor = TimeSpan.FromHours(12);

    public static void Configure(CookieAuthenticationOptions o)
    {
        o.Cookie.Name = Name;
        o.Cookie.HttpOnly = true;
        o.Cookie.SameSite = SameSiteMode.Strict;
        o.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
        o.Cookie.Path = "/";
        o.SlidingExpiration = true;
        o.ExpireTimeSpan = RememberFor;

        // An API answers with status codes, never with redirects to a sign-in page.
        o.Events.OnRedirectToLogin = ctx =>
        {
            ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return ctx.Response.WriteAsJsonAsync(new ApiError("unauthenticated", "Sign in to continue."));
        };
        o.Events.OnRedirectToAccessDenied = ctx =>
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            return ctx.Response.WriteAsJsonAsync(new ApiError("forbidden", "Your role can't do this."));
        };

        // A password change rotates the user's stamp; sessions carrying the old one end here.
        o.Events.OnValidatePrincipal = async ctx =>
        {
            var id = ctx.Principal?.UserId();
            var stamp = ctx.Principal?.FindFirstValue(ClaimsExtensions.StampClaim);
            if (id is null || stamp is null)
            {
                ctx.RejectPrincipal();
                return;
            }

            var db = ctx.HttpContext.RequestServices.GetRequiredService<SponsorBotDbContext>();
            var current = await db.PanelUsers.AsNoTracking()
                .Where(u => u.Id == id)
                .Select(u => u.SecurityStamp)
                .SingleOrDefaultAsync(ctx.HttpContext.RequestAborted);

            if (current is null || current != stamp)
            {
                ctx.RejectPrincipal();
                await ctx.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            }
        };
    }

    public static Task SignInAsync(HttpContext http, PanelUser user, bool remember, DateTimeOffset now)
    {
        var identity = new ClaimsIdentity(
        [
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim(ClaimTypes.Role, user.Role.ToString()),
            new Claim(ClaimsExtensions.StampClaim, user.SecurityStamp),
        ], CookieAuthenticationDefaults.AuthenticationScheme);

        var properties = new AuthenticationProperties
        {
            IsPersistent = remember,
            IssuedUtc = now,
            ExpiresUtc = now + (remember ? RememberFor : SessionFor),
            AllowRefresh = true,
        };

        return http.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identity),
            properties);
    }
}
