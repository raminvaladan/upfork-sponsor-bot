using SponsorBot.Host.Features.Queue;

namespace SponsorBot.Host.Features.AdShop;

/// <summary>
/// Runs the ad shop's chores on one worker (by lease): every half minute orders nobody reviewed in time expire and holds
/// that ran out are released, and every ten minutes every weekly pattern is filled up to the booking horizon, so the
/// horizon moves forward with the days.
/// </summary>
public sealed class AdShopClock(IServiceScopeFactory scopes, LeaseStore leases, IConfiguration config, TimeProvider time,
    ILogger<AdShopClock> logger) : BackgroundService
{
    public static readonly TimeSpan Every = TimeSpan.FromSeconds(30);

    public static readonly TimeSpan SyncEvery = TimeSpan.FromMinutes(10);

    private DateTimeOffset _lastSync = DateTimeOffset.MinValue;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Tests tick it by hand, so a background tick never races them.
        if (!config.GetValue("AdShop:Clock", true)) return;
        try
        {
            await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    if (await leases.TryAcquireAsync("adshop:clock", TimeSpan.FromMinutes(2), stoppingToken))
                    {
                        var sync = time.GetUtcNow() - _lastSync >= SyncEvery;
                        await TickAsync(sync, stoppingToken);
                        if (sync) _lastSync = time.GetUtcNow();
                    }
                }
                catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
                {
                    logger.LogWarning(ex, "The ad shop clock failed; trying again shortly");
                }
                await Task.Delay(Every, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    public async Task<int> TickAsync(bool sync, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var expired = await scope.ServiceProvider.GetRequiredService<AdOrderService>().TickAsync(ct);
        return expired + await scope.ServiceProvider.GetRequiredService<AdCalendar>().TickAsync(sync, ct);
    }
}
