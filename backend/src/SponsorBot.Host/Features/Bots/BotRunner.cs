using SponsorBot.Core.Bots;
using SponsorBot.Host.Features.Queue;

namespace SponsorBot.Host.Features.Bots;

/// <summary>
/// Keeps every active bot running somewhere: each bot needs one sender, and one poller in polling mode. Every few
/// seconds this worker tries to take the leases nobody holds and starts what it got; whatever another worker holds is
/// left alone. A worker that dies stops renewing, and the others pick its bots up within half a minute.
/// </summary>
public sealed class BotRunner(BotDirectory directory, LeaseStore leases, IServiceProvider services,
    ILogger<BotRunner> logger) : BackgroundService
{
    public static readonly TimeSpan ReconcileEvery = TimeSpan.FromSeconds(3);
    public static readonly TimeSpan RenewEvery = TimeSpan.FromSeconds(10);

    private readonly Dictionary<string, Running> _running = [];

    private sealed record Running(CancellationTokenSource Cancel, Task Task);

    public static string SendLease(Guid botId) => $"send:{botId:N}";

    public static string PollLease(Guid botId) => $"poll:{botId:N}";

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    await ReconcileAsync(stoppingToken);
                }
                catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
                {
                    logger.LogWarning(ex, "Couldn't check which bots to run; trying again");
                }
                await Task.Delay(ReconcileEvery, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
        finally
        {
            foreach (var running in _running.Values) running.Cancel.Cancel();
            await Task.WhenAll(_running.Values.Select(r => r.Task));
        }
    }

    private async Task ReconcileAsync(CancellationToken ct)
    {
        var wanted = new Dictionary<string, Func<CancellationToken, Task>>();
        foreach (var bot in await directory.ActiveAsync(ct))
        {
            var id = bot.Id;
            wanted[SendLease(id)] = token => services.GetRequiredService<BotSender>().RunAsync(id, token);
            if (bot.Mode == BotMode.Polling)
                wanted[PollLease(id)] = token => services.GetRequiredService<BotPoller>().RunAsync(id, token);
        }

        foreach (var (name, running) in _running.ToList())
        {
            if (wanted.ContainsKey(name) && !running.Task.IsCompleted) continue;
            running.Cancel.Cancel();
            _running.Remove(name);
        }

        foreach (var (name, work) in wanted)
        {
            if (_running.ContainsKey(name)) continue;
            if (!await leases.TryAcquireAsync(name, LeaseStore.DefaultTtl, ct)) continue;
            var cancel = CancellationTokenSource.CreateLinkedTokenSource(ct);
            _running[name] = new Running(cancel, Task.Run(() => HoldAsync(name, work, cancel.Token), CancellationToken.None));
        }
    }

    /// <summary>Runs <paramref name="work"/> for as long as the lease can be renewed.</summary>
    private async Task HoldAsync(string name, Func<CancellationToken, Task> work, CancellationToken ct)
    {
        using var held = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var renew = Task.Run(async () =>
        {
            try
            {
                while (!held.IsCancellationRequested)
                {
                    await Task.Delay(RenewEvery, held.Token);
                    if (!await leases.TryAcquireAsync(name, LeaseStore.DefaultTtl, held.Token))
                    {
                        logger.LogInformation("Lost lease {Lease}; another worker has it now", name);
                        await held.CancelAsync();
                    }
                }
            }
            catch (OperationCanceledException)
            {
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Couldn't renew lease {Lease}; stopping", name);
                await held.CancelAsync();
            }
        }, CancellationToken.None);

        try
        {
            await work(held.Token);
        }
        catch (OperationCanceledException) when (held.IsCancellationRequested)
        {
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "{Lease} stopped with an error; it restarts on the next check", name);
        }
        finally
        {
            await held.CancelAsync();
            await renew;
            try
            {
                await leases.ReleaseAsync(name);
            }
            catch (Exception ex)
            {
                logger.LogDebug(ex, "Couldn't release lease {Lease}; it expires on its own", name);
            }
        }
    }
}
