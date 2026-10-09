using Npgsql;

namespace SponsorBot.Host.Features.Queue;

/// <summary>
/// Keeps the queues small: handled updates and sent messages go after 3 days, failures after 30 (long enough to look
/// into them). Statistics never read these tables; phase 9 keeps its own events.
/// </summary>
public sealed class Janitor(NpgsqlDataSource dataSource, LeaseStore leases, TimeProvider clock, ILogger<Janitor> logger)
    : BackgroundService
{
    public static readonly TimeSpan Every = TimeSpan.FromMinutes(10);
    public static readonly TimeSpan KeepDone = TimeSpan.FromDays(3);
    public static readonly TimeSpan KeepFailed = TimeSpan.FromDays(30);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken);
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    if (await leases.TryAcquireAsync("janitor", TimeSpan.FromMinutes(5), stoppingToken))
                        await SweepAsync(stoppingToken);
                }
                catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
                {
                    logger.LogWarning(ex, "Cleaning the queues failed; trying again later");
                }
                await Task.Delay(Every, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    public async Task SweepAsync(CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        await using var command = dataSource.CreateCommand("""
            DELETE FROM inbox WHERE status = 'Done' AND processed_at < @done;
            DELETE FROM inbox WHERE status = 'Dead' AND received_at < @failed;
            DELETE FROM outbox WHERE status = 'Sent' AND sent_at < @done;
            DELETE FROM outbox WHERE status = 'Failed' AND created_at < @failed;
            DELETE FROM leases WHERE expires_at < @leases;
            """);
        command.Parameters.AddWithValue("done", now - KeepDone);
        command.Parameters.AddWithValue("failed", now - KeepFailed);
        command.Parameters.AddWithValue("leases", now - TimeSpan.FromDays(1));
        var removed = await command.ExecuteNonQueryAsync(ct);
        if (removed > 0) logger.LogInformation("Cleaned {Count} old queue rows", removed);
    }
}
