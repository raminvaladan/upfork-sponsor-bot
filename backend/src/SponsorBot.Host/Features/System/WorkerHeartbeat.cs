using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Data;

namespace SponsorBot.Host.Features.System;

public sealed record Heartbeat(DateTimeOffset At, string Machine, string Version);

/// <summary>
/// Each worker stamps the database every few seconds, so the panel can tell the owner whether anything is actually
/// running the bots. Phase 2 hangs the real work next to it.
/// </summary>
public sealed class WorkerHeartbeat(IServiceScopeFactory scopes, TimeProvider clock, ILogger<WorkerHeartbeat> logger)
    : BackgroundService
{
    public const string Key = "worker.heartbeat";
    public static readonly TimeSpan Interval = TimeSpan.FromSeconds(20);
    public static readonly TimeSpan OnlineWithin = TimeSpan.FromSeconds(75);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Interval, clock);
        do
        {
            try
            {
                await BeatAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "Worker heartbeat failed; retrying in {Interval}", Interval);
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task BeatAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SponsorBotDbContext>();
        var now = clock.GetUtcNow();
        var json = JsonSerializer.Serialize(new Heartbeat(now, Environment.MachineName, SystemEndpoints.Version),
            JsonSerializerOptions.Web);

        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO app_settings (key, value, updated_at) VALUES ({Key}, {json}::jsonb, {now})
            ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
            """, ct);
    }
}
