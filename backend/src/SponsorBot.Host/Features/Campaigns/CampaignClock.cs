using SponsorBot.Host.Features.Queue;

namespace SponsorBot.Host.Features.Campaigns;

/// <summary>
/// Runs <see cref="CampaignService.TickAsync"/> every half minute on one worker (by lease): campaigns start and end on
/// time, and pause within half a minute of a bot losing its admin rights in the sponsor's channel.
/// </summary>
public sealed class CampaignClock(IServiceScopeFactory scopes, LeaseStore leases, IConfiguration config,
    ILogger<CampaignClock> logger)
    : BackgroundService
{
    public static readonly TimeSpan Every = TimeSpan.FromSeconds(30);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Tests tick it by hand, so a background tick never races them.
        if (!config.GetValue("Campaigns:Clock", true)) return;
        try
        {
            await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    if (await leases.TryAcquireAsync("campaigns:clock", TimeSpan.FromMinutes(2), stoppingToken))
                        await TickAsync(stoppingToken);
                }
                catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
                {
                    logger.LogWarning(ex, "The campaign clock failed; trying again shortly");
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
        return await scope.ServiceProvider.GetRequiredService<CampaignService>().TickAsync(ct);
    }
}
