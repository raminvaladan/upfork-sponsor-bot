using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using SponsorBot.Data;

namespace SponsorBot.Host.Infrastructure;

/// <summary>
/// Rate limits and response headers for the whole API. Every /api request counts towards its caller's budget (the
/// signed-in user, or the address for anyone else); sensitive actions (messages that reach Telegram users, exports,
/// joining the team) have smaller ones of their own. Telegram's webhooks aren't limited here: a busy bot is not an
/// attack.
/// </summary>
public static class Policies
{
    /// <summary>Things that reach people or take a lot out: test sends, one-off messages, CSV exports.</summary>
    public const string SensitiveLimit = "sensitive";

    public static string Caller(HttpContext http) =>
        http.User.UserId() is { } user ? $"user:{user}" : $"ip:{http.Connection.RemoteIpAddress}";

    public static void AddApiLimits(this RateLimiterOptions o, IConfiguration config)
    {
        var perMinute = config.GetValue("RateLimits:ApiPerMinute", 600);
        o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(http =>
            http.Request.Path.StartsWithSegments("/api")
                ? RateLimitPartition.GetTokenBucketLimiter(Caller(http), _ => new TokenBucketRateLimiterOptions
                {
                    TokenLimit = perMinute,
                    TokensPerPeriod = Math.Max(1, perMinute / 6),
                    ReplenishmentPeriod = TimeSpan.FromSeconds(10),
                    QueueLimit = 0,
                })
                : RateLimitPartition.GetNoLimiter("other"));

        o.AddPolicy(SensitiveLimit, http => RateLimitPartition.GetFixedWindowLimiter(Caller(http), _ =>
            new FixedWindowRateLimiterOptions
            {
                PermitLimit = config.GetValue("RateLimits:SensitivePerMinute", 20),
                Window = TimeSpan.FromMinutes(1),
            }));

        o.AddPolicy(Features.Team.TeamEndpoints.JoinLimit, http => RateLimitPartition.GetFixedWindowLimiter(
            http.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = config.GetValue("RateLimits:JoinPerMinute", 10),
                Window = TimeSpan.FromMinutes(1),
            }));
    }

    /// <summary>
    /// Headers on every response of the host: no sniffing, no framing, no referrer, nothing shared across origins, and
    /// a policy that lets an API answer do nothing if it's ever opened as a page. API answers aren't cached.
    /// </summary>
    public static IApplicationBuilder UseSecurityHeaders(this IApplicationBuilder app) => app.Use(async (http, next) =>
    {
        http.Response.OnStarting(() =>
        {
            var headers = http.Response.Headers;
            headers.XContentTypeOptions = "nosniff";
            headers.XFrameOptions = "DENY";
            headers["Referrer-Policy"] = "no-referrer";
            headers["Cross-Origin-Opener-Policy"] = "same-origin";
            headers["Cross-Origin-Resource-Policy"] = "same-origin";
            headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=()";
            headers.ContentSecurityPolicy = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
            if (http.Request.Path.StartsWithSegments("/api") && !headers.ContainsKey("Cache-Control"))
                headers.CacheControl = "no-store";
            return Task.CompletedTask;
        });
        await next();
    });

    /// <summary>
    /// A member limited to some bots works inside them for the whole request: <see cref="BotScope"/> narrows every query of
    /// the model (and the raw SQL that reads it). Runs after authentication, which fills in the user's limits.
    /// </summary>
    public static IApplicationBuilder UseBotScope(this IApplicationBuilder app) => app.Use(async (http, next) =>
    {
        BotScope.Current = http.User.Identity?.IsAuthenticated == true ? http.User.LimitedTo() : null;
        try
        {
            await next();
        }
        finally
        {
            BotScope.Current = null;
        }
    });
}
