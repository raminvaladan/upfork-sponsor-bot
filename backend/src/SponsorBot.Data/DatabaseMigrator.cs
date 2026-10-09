using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Logging;

namespace SponsorBot.Data;

/// <summary>
/// Brings the schema up to date at startup. A PostgreSQL advisory lock makes sure that when an api and several
/// workers start together, exactly one of them migrates and the rest wait for it.
/// </summary>
public static class DatabaseMigrator
{
    private const long LockKey = 0x53_70_6F_6E_42_6F_74; // "SponBot"

    public static async Task MigrateAsync(SponsorBotDbContext db, ILogger logger, CancellationToken ct = default)
    {
        await db.Database.OpenConnectionAsync(ct);
        try
        {
            await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_lock({LockKey})", ct);
            try
            {
                // Creating the history table up front keeps a brand-new install's first log free of EF's
                // "relation __EFMigrationsHistory does not exist" errors, which look alarming and mean nothing.
                await db.GetService<IHistoryRepository>().CreateIfNotExistsAsync(ct);
                var pending = (await db.Database.GetPendingMigrationsAsync(ct)).ToList();
                if (pending.Count == 0) return;
                logger.LogInformation("Applying {Count} migration(s): {Names}", pending.Count, string.Join(", ", pending));
                await db.Database.MigrateAsync(ct);
            }
            finally
            {
                await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_unlock({LockKey})", CancellationToken.None);
            }
        }
        finally
        {
            await db.Database.CloseConnectionAsync();
        }
    }
}
