using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Accounts;
using SponsorBot.Data;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.Auth;

/// <summary>
/// The panel's session: an HttpOnly, SameSite=Strict cookie that names a server-side session. The panel and the API share
/// one origin, so there is no CORS and no cross-site request can carry it. Every request checks the session is still
/// open and reads the user's role and bot limits afresh, so signing out elsewhere, a password change, a new role or
/// being removed from the team counts at once.
/// </summary>
public static class SessionCookie
{
    public const string Name = "sb_session";

    public static readonly TimeSpan RememberFor = TimeSpan.FromDays(30);
    public static readonly TimeSpan SessionFor = TimeSpan.FromHours(12);

    /// <summary>How often a session's "last seen" is written: not on every request.</summary>
    public static readonly TimeSpan TouchEvery = TimeSpan.FromMinutes(5);

    private sealed record Check(string Stamp, PanelRole Role, Guid[] BotIds, DateTimeOffset ExpiresAt, DateTimeOffset LastSeenAt,
        bool Persistent);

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
            return ctx.Response.WriteAsJsonAsync(new ApiError("unauthenticated", Words.T("Sign in to continue.",
                "برای ادامه وارد شوید.")));
        };
        o.Events.OnRedirectToAccessDenied = ctx =>
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            return ctx.Response.WriteAsJsonAsync(new ApiError("forbidden", Words.T("Your role can't do this.",
                "نقش شما اجازهٔ این کار را ندارد.")));
        };

        o.Events.OnValidatePrincipal = async ctx =>
        {
            var userId = ctx.Principal?.UserId();
            var sessionId = ctx.Principal?.SessionId();
            var stamp = ctx.Principal?.FindFirstValue(ClaimsExtensions.StampClaim);
            var http = ctx.HttpContext;
            if (userId is null || sessionId is null || stamp is null)
            {
                await RejectAsync(ctx);
                return;
            }

            var db = http.RequestServices.GetRequiredService<SponsorBotDbContext>();
            var clock = http.RequestServices.GetRequiredService<TimeProvider>();
            var now = clock.GetUtcNow();
            var current = await (from s in db.PanelSessions.AsNoTracking()
                                 join u in db.PanelUsers.AsNoTracking() on s.UserId equals u.Id
                                 where s.Id == sessionId && s.UserId == userId && s.RevokedAt == null
                                 select new Check(u.SecurityStamp, u.Role, u.BotIds, s.ExpiresAt, s.LastSeenAt, s.Persistent))
                .SingleOrDefaultAsync(http.RequestAborted);
            if (current is null || current.Stamp != stamp || current.ExpiresAt <= now)
            {
                await RejectAsync(ctx);
                return;
            }

            if (now - current.LastSeenAt >= TouchEvery)
            {
                var expires = now + (current.Persistent ? RememberFor : SessionFor);
                var ip = http.Connection.RemoteIpAddress?.ToString();
                await db.PanelSessions.Where(s => s.Id == sessionId)
                    .ExecuteUpdateAsync(s => s.SetProperty(x => x.LastSeenAt, now).SetProperty(x => x.ExpiresAt, expires)
                        .SetProperty(x => x.Ip, ip), http.RequestAborted);
            }

            // The request runs with the role and limits as they are now, whatever the cookie was issued with.
            ctx.ReplacePrincipal(Principal(userId.Value, sessionId.Value, stamp, current.Role, current.BotIds));
        };
    }

    private static async Task RejectAsync(CookieValidatePrincipalContext ctx)
    {
        ctx.RejectPrincipal();
        await ctx.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
    }

    private static ClaimsPrincipal Principal(Guid userId, Guid sessionId, string stamp, PanelRole role, Guid[] bots)
    {
        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, userId.ToString()),
            new(ClaimsExtensions.SessionClaim, sessionId.ToString()),
            new(ClaimsExtensions.StampClaim, stamp),
            new(ClaimTypes.Role, role.ToString()),
        };
        claims.AddRange(bots.Select(b => new Claim(ClaimsExtensions.BotClaim, b.ToString())));
        return new ClaimsPrincipal(new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme));
    }

    /// <summary>Opens a session for the user in this browser and sets its cookie.</summary>
    public static async Task SignInAsync(HttpContext http, SponsorBotDbContext db, PanelUser user, bool remember,
        DateTimeOffset now)
    {
        var agent = http.Request.Headers.UserAgent.ToString();
        var session = new PanelSession
        {
            UserId = user.Id,
            CreatedAt = now,
            LastSeenAt = now,
            ExpiresAt = now + (remember ? RememberFor : SessionFor),
            Persistent = remember,
            Ip = http.Connection.RemoteIpAddress?.ToString(),
            UserAgent = agent.Length > 256 ? agent[..256] : agent,
        };
        db.PanelSessions.Add(session);
        await db.SaveChangesAsync(http.RequestAborted);

        var properties = new AuthenticationProperties
        {
            IsPersistent = remember,
            IssuedUtc = now,
            ExpiresUtc = session.ExpiresAt,
            AllowRefresh = true,
        };
        await http.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme,
            Principal(user.Id, session.Id, user.SecurityStamp, user.Role, user.BotIds), properties);
    }

    /// <summary>Ends sessions of a user: all of them, or all but <paramref name="keep"/>. Returns how many.</summary>
    public static Task<int> RevokeAsync(SponsorBotDbContext db, Guid userId, DateTimeOffset now, Guid? keep = null,
        CancellationToken ct = default) =>
        db.PanelSessions.Where(s => s.UserId == userId && s.RevokedAt == null && s.Id != keep)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAt, now), ct);
}
