using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Accounts;
using SponsorBot.Data;
using SponsorBot.Host.Features.Setup;

namespace SponsorBot.Host.Features.Account;

/// <summary>
/// For whoever runs the server, when the panel's owner has to change hands: someone else finished setup first, the person
/// who installed it set it up for you, or the workspace was sold. <c>SponsorBot.Host make-owner you@example.com</c> makes
/// that e-mail the owner: an existing member is raised to owner (with every bot), and a new e-mail gets an account with a
/// printed one-off password. Whoever was owner before becomes an admin, whom the new owner can remove under Team. Works
/// before setup too: the workspace is then "My workspace" in UTC until Settings changes it.
/// </summary>
public static class MakeOwnerCommand
{
    public static async Task<int> RunAsync(IServiceProvider services, string[] args, TextWriter output)
    {
        var email = args.Length >= 2 && !args[1].StartsWith("--", StringComparison.Ordinal) ? args[1].Trim() : null;
        if (email is null)
        {
            await output.WriteLineAsync("Usage: make-owner <e-mail> [--name \"Your name\"]");
            return 2;
        }
        if (EmailRules.Check(email) is { } problem)
        {
            await output.WriteLineAsync($"{email}: {problem}");
            return 2;
        }
        var nameAt = Array.IndexOf(args, "--name");
        var givenName = nameAt > 0 && nameAt + 1 < args.Length ? args[nameAt + 1].Trim() : null;
        if (givenName is { Length: > 80 })
        {
            await output.WriteLineAsync("Keep the name under 80 characters.");
            return 2;
        }

        var db = services.GetRequiredService<SponsorBotDbContext>();
        var hasher = services.GetRequiredService<IPasswordHasher<PanelUser>>();
        var now = services.GetRequiredService<TimeProvider>().GetUtcNow();

        await using var tx = await db.Database.BeginTransactionAsync();
        // The same lock as first-run setup: a browser finishing setup right now waits, then finds an owner.
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({SetupEndpoints.SetupLockKey})");

        var normalized = PanelUser.Normalize(email);
        var user = await db.PanelUsers.SingleOrDefaultAsync(u => u.NormalizedEmail == normalized);
        string? password = null;
        if (user is null)
        {
            user = new PanelUser
            {
                Email = email,
                NormalizedEmail = normalized,
                Name = string.IsNullOrWhiteSpace(givenName) ? email[..email.IndexOf('@')] : givenName,
                PasswordHash = "",
                Role = PanelRole.Owner,
                CreatedAt = now,
            };
            password = ResetPasswordCommand.NewPassword();
            user.PasswordHash = hasher.HashPassword(user, password);
            db.PanelUsers.Add(user);
        }
        else
        {
            if (user.Role == PanelRole.Owner && user.BotIds.Length == 0 &&
                !await db.PanelUsers.AnyAsync(u => u.Role == PanelRole.Owner && u.Id != user.Id))
            {
                await output.WriteLineAsync($"{user.Email} is already the owner. Forgot the password? Run reset-password {user.Email}");
                return 0;
            }
            user.Role = PanelRole.Owner;
            user.BotIds = [];
            user.FailedSignIns = 0;
            user.LockedUntil = null;
            if (!string.IsNullOrWhiteSpace(givenName)) user.Name = givenName;
        }

        // One owner at a time: the team rules let an owner manage everyone but another owner.
        var previous = await db.PanelUsers.Where(u => u.Role == PanelRole.Owner && u.Id != user.Id).ToListAsync();
        foreach (var old in previous) old.Role = PanelRole.Admin;

        db.AuditLog.Add(new Core.Audit.AuditEntry
        {
            At = now,
            UserId = user.Id,
            Action = "account.owner-set",
            Data = JsonSerializer.Serialize(new
            {
                by = "server command",
                created = password is not null,
                previous = previous.Select(p => p.Email).ToArray(),
            }),
        });
        await db.SaveChangesAsync();
        await tx.CommitAsync();

        await output.WriteLineAsync($"{user.Email} is the owner of this Sponsor Bot now.");
        if (password is not null)
        {
            await output.WriteLineAsync($"A new account was made. Its password: {password}");
            await output.WriteLineAsync("Sign in with it, then choose your own under Settings → Password.");
        }
        else
        {
            await output.WriteLineAsync("They sign in with their own password. Forgot it? Run reset-password " + user.Email);
        }
        foreach (var old in previous)
            await output.WriteLineAsync($"{old.Email} was the owner and is an admin now: remove them under Team if they shouldn't be there.");
        return 0;
    }

    /// <summary>True when the process was started to run this command rather than to serve.</summary>
    public static bool IsRequested(string[] args) => args is ["make-owner", ..];
}
