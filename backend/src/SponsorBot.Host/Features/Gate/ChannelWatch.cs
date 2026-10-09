using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Bots;
using SponsorBot.Data;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Host.Features.Queue;

namespace SponsorBot.Host.Features.Gate;

/// <summary>
/// Re-checks every gate channel every few hours: titles, member counts, and above all whether the bot is still an
/// admin. Telegram reports lost rights at once (my_chat_member), so this is the safety net for anything missed while
/// the bot was down. One worker at a time does it.
/// </summary>
public sealed class ChannelWatch(IServiceScopeFactory scopes, LeaseStore leases, TimeProvider clock,
    ILogger<ChannelWatch> logger) : BackgroundService
{
    public static readonly TimeSpan Every = TimeSpan.FromMinutes(10);
    public static readonly TimeSpan CheckAfter = TimeSpan.FromHours(3);
    public const int PerRound = 40;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await Task.Delay(TimeSpan.FromSeconds(45), stoppingToken);
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    if (await leases.TryAcquireAsync("channels:watch", Every - TimeSpan.FromMinutes(1), stoppingToken))
                        await RoundAsync(stoppingToken);
                }
                catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
                {
                    logger.LogWarning(ex, "Checking channels failed; trying again later");
                }
                await Task.Delay(Every, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    /// <summary>Checks the channels that waited longest; returns how many were checked.</summary>
    public async Task<int> RoundAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SponsorBotDbContext>();
        var service = scope.ServiceProvider.GetRequiredService<ChannelService>();
        var due = clock.GetUtcNow() - CheckAfter;
        var activeBots = db.Bots.Where(b => b.Status == BotStatus.Active).Select(b => b.Id);
        var channels = await db.Channels
            .Where(c => c.CheckedAt < due && activeBots.Contains(c.BotId))
            .OrderBy(c => c.CheckedAt).Take(PerRound).ToListAsync(ct);

        foreach (var channel in channels)
        {
            try
            {
                await service.RefreshAsync(channel, withPhoto: false, ct);
            }
            catch (BotProblem problem)
            {
                // Telegram unreachable or the token refused: leave it for the next round.
                logger.LogInformation("Couldn't check {Channel}: {Problem}", channel.Title, problem.Message);
                break;
            }
        }
        await db.SaveChangesAsync(ct);
        return channels.Count;
    }
}
