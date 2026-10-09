using SponsorBot.Core.Bots;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Telegram;

namespace SponsorBot.Host.Features.Bots;

/// <summary>
/// Long polling for one bot in polling mode, by whichever worker holds its "poll" lease. Updates go to the inbox;
/// Telegram only forgets them once the next request confirms they were stored.
/// </summary>
public sealed class BotPoller(TelegramApi api, BotDirectory directory, BotHealth health, InboxIntake intake,
    ILogger<BotPoller> logger)
{
    public const int LongPollSeconds = 25;

    public async Task RunAsync(Guid botId, CancellationToken ct)
    {
        long offset = 0;
        while (!ct.IsCancellationRequested)
        {
            var bot = await directory.GetAsync(botId, ct);
            if (bot is null || bot.Status != BotStatus.Active || bot.Mode != BotMode.Polling) return;

            try
            {
                var updates = await api.GetUpdatesAsync(bot.Token, offset, LongPollSeconds, ct);
                if (updates.Length == 0) continue;
                await intake.AcceptAsync(botId, updates, ct);
                offset = updates.Max(u => u.GetProperty("update_id").GetInt64()) + 1;
            }
            catch (TelegramException e) when (e.ErrorCode == 409 && e.Description.Contains("webhook", StringComparison.OrdinalIgnoreCase))
            {
                // A webhook is still set at Telegram (changed elsewhere, or a switch half done): polling needs it gone.
                logger.LogInformation("Bot {BotId}: removing a leftover webhook to poll", botId);
                await api.DeleteWebhookAsync(bot.Token, ct);
            }
            catch (TelegramException e) when (e.IsUnauthorized)
            {
                await health.MarkTokenInvalidAsync(botId, e.Description, ct);
                return;
            }
            catch (TelegramException e) when (!ct.IsCancellationRequested)
            {
                var wait = e.IsTooManyRequests ? TimeSpan.FromSeconds(e.RetryAfter ?? 5) : TimeSpan.FromSeconds(3);
                logger.LogWarning("Bot {BotId}: polling failed ({Error}); again in {Wait}", botId, e.Description, wait);
                await Task.Delay(wait, ct);
            }
        }
    }
}
