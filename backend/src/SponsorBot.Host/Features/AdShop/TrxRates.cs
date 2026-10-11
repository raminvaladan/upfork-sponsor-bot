using Microsoft.Extensions.Caching.Memory;
using SponsorBot.Core.AdShop;
using SponsorBot.Tron;

namespace SponsorBot.Host.Features.AdShop;

/// <summary>
/// The price of 1 TRX in USDT an order is quoted at: the owner's fixed rate when there is one, else the market's
/// (<see cref="TrxPriceClient"/>), kept for five minutes so a busy shop doesn't ask the price sources for every order.
/// </summary>
public sealed class TrxRates(TrxPriceClient prices, IMemoryCache cache, ILogger<TrxRates> logger)
{
    private const string CacheKey = "trx.market";

    public static readonly TimeSpan KeepFor = TimeSpan.FromMinutes(5);

    /// <summary>The rate to quote at now, or null when TRX isn't taken or no price could be had.</summary>
    public async Task<decimal?> RateAsync(PaymentSettings settings, CancellationToken ct) =>
        !settings.AcceptTrx ? null : settings.TrxRate ?? await MarketAsync(ct);

    /// <summary>The market's price, or null when no source answers.</summary>
    public async Task<decimal?> MarketAsync(CancellationToken ct)
    {
        if (cache.TryGetValue(CacheKey, out decimal kept)) return kept;
        var price = await prices.GetUsdtPerTrxAsync(ct);
        if (price is { } found) cache.Set(CacheKey, found, KeepFor);
        else logger.LogWarning("No market price for TRX: orders are quoted in USDT only for now");
        return price;
    }
}
