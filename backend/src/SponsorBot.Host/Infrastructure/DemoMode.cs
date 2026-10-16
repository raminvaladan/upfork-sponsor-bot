namespace SponsorBot.Host.Infrastructure;

/// <summary>
/// A public demo (<c>Demo:Enabled</c>): the fake Telegram runs in production, the sign-in page offers a shared account,
/// and the few things that would lock other visitors out or keep their files are closed. The data itself goes back to
/// the start from a template outside the app, every <see cref="ResetMinutes"/>.
/// </summary>
public sealed class DemoOptions
{
    public bool Enabled { get; set; }

    /// <summary>The shared account the sign-in page offers.</summary>
    public string? Email { get; set; }

    public string? Password { get; set; }

    /// <summary>How often the data goes back to the start, for the panel to say.</summary>
    public int ResetMinutes { get; set; } = 60;
}

public static class DemoGuard
{
    public static IApplicationBuilder UseDemoGuard(this IApplicationBuilder app) => app.Use(async (http, next) =>
    {
        if (IsClosed(http.Request.Method, http.Request.Path))
        {
            http.Response.StatusCode = StatusCodes.Status403Forbidden;
            await http.Response.WriteAsJsonAsync(new ApiError("demo", Words.T(
                "Not in the demo: everyone shares this account, so this part stays as it is.",
                "در دمو ممکن نیست: همه از این حساب استفاده می‌کنند، پس این بخش همان‌طور می‌ماند.")));
            return;
        }
        await next();
    });

    /// <summary>
    /// Closed in a demo: the shared account's own settings (profile, password, two-step sign-in, other sessions), the
    /// team and its invites, first-run setup, the database backup, and uploading pictures or videos.
    /// </summary>
    public static bool IsClosed(string method, PathString path)
    {
        if (path.StartsWithSegments("/api/system/backup", StringComparison.OrdinalIgnoreCase)) return true;
        if (HttpMethods.IsGet(method) || HttpMethods.IsHead(method) || HttpMethods.IsOptions(method)) return false;
        string[] closed = ["/api/account", "/api/team", "/api/join", "/api/setup"];
        if (closed.Any(p => path.StartsWithSegments(p, StringComparison.OrdinalIgnoreCase))) return true;
        return path.Value?.EndsWith("/media", StringComparison.OrdinalIgnoreCase) == true;
    }
}
