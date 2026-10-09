using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using SponsorBot.Core.Bots;
using SponsorBot.Data;

namespace SponsorBot.Host.Features.Bots;

/// <summary>Encrypts bot tokens and webhook secrets with the install's Data Protection key ring.</summary>
public sealed class BotSecrets(IDataProtectionProvider provider)
{
    private readonly IDataProtector _protector = provider.CreateProtector("SponsorBot.Bots.v1");

    public string Protect(string value) => _protector.Protect(value);

    public string Unprotect(string value) => _protector.Unprotect(value);

    /// <summary>A webhook secret in the alphabet Telegram allows (A-Z a-z 0-9 _ -).</summary>
    public static string NewWebhookSecret() =>
        RandomNumberGenerator.GetString("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-", 48);
}

/// <summary>What the webhook, the poller and the sender need about a bot, with the secrets decrypted.</summary>
public sealed record BotRuntime(Guid Id, long TelegramId, string Username, string Token, string WebhookSecret,
    BotMode Mode, BotStatus Status);

/// <summary>
/// Looks bots up with their secrets decrypted, cached briefly: the webhook asks on every update. Changes made through
/// the panel call <see cref="Forget"/>; another process notices within <see cref="CacheFor"/>.
/// </summary>
public sealed class BotDirectory(IServiceScopeFactory scopes, BotSecrets secrets, IMemoryCache cache)
{
    public static readonly TimeSpan CacheFor = TimeSpan.FromSeconds(20);

    public async Task<BotRuntime?> GetAsync(Guid id, CancellationToken ct)
    {
        if (cache.TryGetValue(Key(id), out BotRuntime? cached)) return cached;
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SponsorBotDbContext>();
        var bot = await db.Bots.AsNoTracking().SingleOrDefaultAsync(b => b.Id == id, ct);
        var runtime = bot is null ? null : ToRuntime(bot);
        cache.Set(Key(id), runtime, CacheFor);
        return runtime;
    }

    /// <summary>Every bot that should be running right now, fresh from the database.</summary>
    public async Task<IReadOnlyList<BotRuntime>> ActiveAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SponsorBotDbContext>();
        var bots = await db.Bots.AsNoTracking().Where(b => b.Status == BotStatus.Active).ToListAsync(ct);
        return bots.Select(ToRuntime).ToList();
    }

    public void Forget(Guid id) => cache.Remove(Key(id));

    public BotRuntime ToRuntime(Bot bot) => new(bot.Id, bot.TelegramId, bot.Username, secrets.Unprotect(bot.TokenProtected),
        secrets.Unprotect(bot.WebhookSecretProtected), bot.Mode, bot.Status);

    private static string Key(Guid id) => $"bot:{id:N}";
}

/// <summary>Marks a bot whose token Telegram refused, from wherever that was noticed.</summary>
public sealed class BotHealth(IServiceScopeFactory scopes, BotDirectory directory, TimeProvider clock,
    ILogger<BotHealth> logger)
{
    public async Task MarkTokenInvalidAsync(Guid botId, string detail, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SponsorBotDbContext>();
        var changed = await db.Bots
            .Where(b => b.Id == botId && b.Status == BotStatus.Active)
            .ExecuteUpdateAsync(s => s
                .SetProperty(b => b.Status, BotStatus.TokenInvalid)
                .SetProperty(b => b.StatusDetail, detail)
                .SetProperty(b => b.UpdatedAt, clock.GetUtcNow()), ct);
        if (changed > 0) logger.LogWarning("Bot {BotId}: Telegram refused its token ({Detail})", botId, detail);
        directory.Forget(botId);
    }
}
