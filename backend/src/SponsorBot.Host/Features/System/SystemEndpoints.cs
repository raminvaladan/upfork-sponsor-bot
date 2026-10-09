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
