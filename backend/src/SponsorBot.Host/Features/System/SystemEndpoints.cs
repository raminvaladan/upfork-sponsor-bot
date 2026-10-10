using System.Diagnostics;
using System.Reflection;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Data;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.System;

public static class SystemEndpoints
{
    public static readonly string Version =
        typeof(SystemEndpoints).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()
            ?.InformationalVersion.Split('+')[0] ?? "0.0.0";

    /// <summary>The bare health check containers and load balancers use; it says nothing about the install.</summary>
    public static void MapHealth(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/health", async (SponsorBotDbContext db, CancellationToken ct) =>
        {
            var database = await PingAsync(db, ct);
            return database.Ok
                ? Results.Ok(new { status = "ok" })
                : Results.Json(new { status = "unavailable" }, statusCode: StatusCodes.Status503ServiceUnavailable);
        }).AllowAnonymous();
    }

    /// <summary>What the Overview page shows: is the API, the database and a worker up, and which version runs.</summary>
    public static void MapSystem(this RouteGroupBuilder api, HostRole role)
    {
        api.MapGet("/system/status", async (SponsorBotDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            var database = await PingAsync(db, ct);
            Heartbeat? heartbeat = null;
            if (database.Ok)
            {
                var row = await db.AppSettings.AsNoTracking()
                    .SingleOrDefaultAsync(s => s.Key == WorkerHeartbeat.Key, ct);
                if (row is not null) heartbeat = JsonSerializer.Deserialize<Heartbeat>(row.Value, JsonSerializerOptions.Web);
            }

            var now = clock.GetUtcNow();
            return Results.Ok(new
            {
                version = Version,
                role = role.ToString().ToLowerInvariant(),
                serverTime = now,
                database = new { ok = database.Ok, latencyMs = database.LatencyMs },
                worker = new
                {
                    ok = heartbeat is not null && now - heartbeat.At < WorkerHeartbeat.OnlineWithin,
                    lastSeen = heartbeat?.At,
                    machine = heartbeat?.Machine,
                },
            });
        });
    }

    /// <summary>The key deploy/backup.sh writes its last result under.</summary>
    public const string BackupKey = "backup";

    /// <summary>
    /// How the last nightly backup went (Settings → Backups), as deploy/backup.sh wrote it. Late means the last good one
    /// is more than a day and a bit old, so a night was missed.
    /// </summary>
    public static void MapBackups(this RouteGroupBuilder api)
    {
        api.MapGet("/system/backup", async (SponsorBotDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            var row = await db.AppSettings.AsNoTracking().SingleOrDefaultAsync(s => s.Key == BackupKey, ct);
            if (row is null) return Results.Ok(new BackupStatus(false, null, false));
            var last = JsonSerializer.Deserialize<BackupRun>(row.Value, JsonSerializerOptions.Web);
            var late = last is null || clock.GetUtcNow() - last.At > TimeSpan.FromHours(26);
            return Results.Ok(new BackupStatus(true, last, late));
        }).RequireAuthorization(Workspace.WorkspaceEndpoints.FullPolicy);
    }

    private static async Task<(bool Ok, double? LatencyMs)> PingAsync(SponsorBotDbContext db, CancellationToken ct)
    {
        var watch = Stopwatch.StartNew();
        try
        {
            var ok = await db.Database.CanConnectAsync(ct);
            return (ok, ok ? Math.Round(watch.Elapsed.TotalMilliseconds, 1) : null);
        }
        catch (Exception) when (!ct.IsCancellationRequested)
        {
            return (false, null);
        }
    }
}

public sealed record BackupRun(DateTimeOffset At, bool Ok, string? File, long? Bytes, int? Kept, int? KeepDaily, int? KeepWeekly,
    string? Time, string? Error);

/// <summary>Configured: the backup service has run at least once.</summary>
public sealed record BackupStatus(bool Configured, BackupRun? Last, bool Late);
