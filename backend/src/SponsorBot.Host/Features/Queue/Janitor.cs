using Npgsql;

namespace SponsorBot.Host.Features.Queue;

/// <summary>
/// Keeps the queues small: handled updates and sent messages go after 3 days, failures after 30 (long enough to look
/// into them). Statistics never read these tables; phase 9 keeps its own events. Old gates and expired channel links
/// go too.
/// </summary>
public sealed class Janitor(NpgsqlDataSource dataSource, LeaseStore leases, TimeProvider clock, ILogger<Janitor> logger)
    : BackgroundService
{
    public static readonly TimeSpan Every = TimeSpan.FromMinutes(10);
    public static readonly TimeSpan KeepDone = TimeSpan.FromDays(3);
    public static readonly TimeSpan KeepFailed = TimeSpan.FromDays(30);

    /// <summary>Gates shown to visitors, kept for the channel statistics. Joins they led to are kept for good.</summary>
    public static readonly TimeSpan KeepGates = TimeSpan.FromDays(90);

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
            DELETE FROM channel_claims WHERE expires_at < @leases;
            DELETE FROM gates WHERE created_at < @gates;
            DELETE FROM join_requests WHERE at < @failed;
            """);
        command.Parameters.AddWithValue("done", now - KeepDone);
        command.Parameters.AddWithValue("failed", now - KeepFailed);
        command.Parameters.AddWithValue("leases", now - TimeSpan.FromDays(1));
        command.Parameters.AddWithValue("gates", now - KeepGates);
        var removed = await command.ExecuteNonQueryAsync(ct);
        if (removed > 0) logger.LogInformation("Cleaned {Count} old queue rows", removed);
    }
}
