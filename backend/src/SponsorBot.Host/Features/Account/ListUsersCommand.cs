using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Accounts;
using SponsorBot.Data;

namespace SponsorBot.Host.Features.Account;

/// <summary>
/// For whoever runs the server: <c>SponsorBot.Host list-users</c> prints every panel account, owner first, so it's
/// clear which e-mail to give <c>reset-password</c> or <c>make-owner</c>.
/// </summary>
public static class ListUsersCommand
{
    public static async Task<int> RunAsync(IServiceProvider services, TextWriter output)
    {
        var db = services.GetRequiredService<SponsorBotDbContext>();
        var now = services.GetRequiredService<TimeProvider>().GetUtcNow();
        // Sorted here: the role is stored as its name, and "Owner" doesn't come first alphabetically.
        var users = (await db.PanelUsers.AsNoTracking().ToListAsync()).OrderBy(u => u.Role).ThenBy(u => u.CreatedAt).ToList();
        if (users.Count == 0)
        {
            await output.WriteLineAsync("No panel accounts yet: open the panel to set it up (sudo ./manage.sh setup-code shows");
            await output.WriteLineAsync("the code it asks for), or make one here with make-owner <e-mail>.");
            return 0;
        }

        var rows = users.Select(u => new[]
        {
            u.Email,
            u.Name,
            u.Role.ToString().ToLowerInvariant() + (u.BotIds.Length > 0 ? $" ({u.BotIds.Length} bots)" : ""),
            u.TotpEnabledAt is null ? "off" : "on",
            u.LastSignInAt?.ToString("yyyy-MM-dd HH:mm 'UTC'") ?? "never",
            u.LockedUntil > now ? "locked" : "",
        }).ToList();
        string[] head = ["E-MAIL", "NAME", "ROLE", "TWO-STEP", "LAST SIGN-IN", ""];
        var widths = head.Select((h, i) => Math.Max(h.Length, rows.Max(r => r[i].Length))).ToArray();
        await output.WriteLineAsync(Line(head, widths));
        foreach (var row in rows) await output.WriteLineAsync(Line(row, widths));
        return 0;
    }

    private static string Line(string[] cells, int[] widths) =>
        string.Join("  ", cells.Select((c, i) => c.PadRight(widths[i]))).TrimEnd();

    /// <summary>True when the process was started to run this command rather than to serve.</summary>
    public static bool IsRequested(string[] args) => args is ["list-users", ..];
}
