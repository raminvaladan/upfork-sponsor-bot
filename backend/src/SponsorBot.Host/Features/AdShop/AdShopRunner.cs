using SponsorBot.Host.Features.Queue;

namespace SponsorBot.Host.Features.AdShop;

/// <summary>
/// The ad shop's quick loop, on one worker (by lease): every few seconds it looks up the payments waiting on TRON, and
/// moves the run queue on (posts go out on time, pins come off, timed posts come down, broadcasts are counted). A new
/// payment wakes it at once.
/// </summary>
public sealed class AdShopRunner(IServiceScopeFactory scopes, LeaseStore leases, Signals signals, IConfiguration config,
    ILogger<AdShopRunner> logger) : BackgroundService
{
    public static readonly TimeSpan Every = TimeSpan.FromSeconds(5);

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
                    if (await leases.TryAcquireAsync("adshop:runner", TimeSpan.FromMinutes(1), stoppingToken))
                        await TickAsync(stoppingToken);
                }
                catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
                {
                    logger.LogWarning(ex, "The ad shop's run queue failed; trying again shortly");
                }
                await signals.WaitAsync(Signals.Payments, Every, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    /// <summary>One pass: payments first (one may book an order whose time is now), then the runs.</summary>
    public async Task<int> TickAsync(CancellationToken ct)
    {
        int checkedPayments;
        await using (var scope = scopes.CreateAsyncScope())
            checkedPayments = await scope.ServiceProvider.GetRequiredService<AdPaymentService>().CheckDueAsync(ct);
        await using (var scope = scopes.CreateAsyncScope())
            return checkedPayments + await scope.ServiceProvider.GetRequiredService<AdRunService>().TickAsync(ct);
    }
}
