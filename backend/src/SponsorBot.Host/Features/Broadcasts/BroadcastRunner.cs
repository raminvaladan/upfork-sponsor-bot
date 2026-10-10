using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Broadcasts;
using SponsorBot.Data;
using SponsorBot.Host.Features.Queue;

namespace SponsorBot.Host.Features.Broadcasts;

/// <summary>
/// Once a second, on one worker (by lease): starts broadcasts whose time came, feeds the ones sending (each bot gets
/// up to its broadcast's rate a second), reads back the paused and just-cancelled ones, and posts and follows channel
/// posts. Tests switch it off (<c>Broadcasts:Runner=false</c>) and call <see cref="TickAsync"/>, where each call
/// stands for one second.
/// </summary>
public sealed class BroadcastRunner(IServiceScopeFactory scopes, LeaseStore leases, IConfiguration config, TimeProvider clock,
    ILogger<BroadcastRunner> logger) : BackgroundService
{
    public static readonly TimeSpan Every = TimeSpan.FromSeconds(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!config.GetValue("Broadcasts:Runner", true)) return;
        try
        {
            await Task.Delay(TimeSpan.FromSeconds(3), stoppingToken);
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    if (await leases.TryAcquireAsync("broadcasts:runner", TimeSpan.FromMinutes(1), stoppingToken))
                        await TickAsync(stoppingToken);
                }
                catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
                {
                    logger.LogWarning(ex, "The broadcast runner failed; trying again shortly");
                }
                await Task.Delay(Every, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    public async Task<int> TickAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SponsorBotDbContext>();
        var broadcasts = scope.ServiceProvider.GetRequiredService<BroadcastService>();
        var now = clock.GetUtcNow();
        var touched = 0;

        var due = await db.Broadcasts.Where(b => b.Status == BroadcastStatus.Scheduled && b.ScheduledAt <= now)
            .OrderBy(b => b.ScheduledAt).Take(10).ToListAsync(ct);
        foreach (var broadcast in due)
        {
            // A broadcast whose bots aren't running waits, paused, with the reason, for the owner to resume it.
            if (await broadcasts.StartAsync(broadcast, ct) is { } problem) await broadcasts.PauseAsync(broadcast, problem, ct);
            touched++;
        }

        var recent = now.AddHours(-1);
        var going = await db.Broadcasts
            .Where(b => b.Status == BroadcastStatus.Sending || b.Status == BroadcastStatus.Paused ||
                        (b.Status == BroadcastStatus.Cancelled && b.FinishedAt > recent && b.StartedAt != null))
            .OrderBy(b => b.StartedAt).Take(50).ToListAsync(ct);
        foreach (var broadcast in going)
        {
            await broadcasts.TickAsync(broadcast, ct);
            touched++;
        }

        touched += await scope.ServiceProvider.GetRequiredService<ChannelPostService>().TickAsync(ct);
        return touched;
    }
}
