using System.Security.Cryptography;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Accounts;
using SponsorBot.Data;

namespace SponsorBot.Host.Features.Account;

/// <summary>
/// For whoever runs the server, when a panel user forgets their password and there is no e-mail to reset it with:
/// <c>SponsorBot.Host reset-password someone@example.com</c> prints a new one-off password, unlocks the account and
/// signs that user out everywhere.
/// </summary>
public static class ResetPasswordCommand
{
    private const string Alphabet = "abcdefghjkmnpqrstuvwxyz23456789";

    public static async Task<int> RunAsync(IServiceProvider services, string[] args, TextWriter output)
    {
        if (args.Length < 2 || string.IsNullOrWhiteSpace(args[1]))
        {
            await output.WriteLineAsync("Usage: reset-password <e-mail>");
            return 2;
        }

        var db = services.GetRequiredService<SponsorBotDbContext>();
        var hasher = services.GetRequiredService<IPasswordHasher<PanelUser>>();
        var clock = services.GetRequiredService<TimeProvider>();

        var normalized = PanelUser.Normalize(args[1]);
        var user = await db.PanelUsers.SingleOrDefaultAsync(u => u.NormalizedEmail == normalized);
        if (user is null)
        {
            await output.WriteLineAsync($"No panel user has the e-mail {args[1].Trim()}.");
            return 1;
        }

        var password = string.Join('-', Enumerable.Range(0, 4).Select(_ => RandomNumberGenerator.GetString(Alphabet, 4)));
        user.PasswordHash = hasher.HashPassword(user, password);
        user.SecurityStamp = PanelUser.NewStamp();
        user.FailedSignIns = 0;
        user.LockedUntil = null;
        db.AuditLog.Add(new Core.Audit.AuditEntry
        {
            At = clock.GetUtcNow(),
            UserId = user.Id,
            Action = "account.password-reset",
            Data = """{"by":"server command"}""",
        });
        await db.SaveChangesAsync();

        await output.WriteLineAsync($"New password for {user.Email}: {password}");
        await output.WriteLineAsync("They are signed out everywhere. Ask them to change it under Settings → Security.");
        return 0;
    }

    /// <summary>True when the process was started to run this command rather than to serve.</summary>
    public static bool IsRequested(string[] args) => args is ["reset-password", ..];
}
