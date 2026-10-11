using System.Globalization;
using System.Text.Json;

namespace SponsorBot.Tron;

/// <summary>
/// What 1 TRX is worth in USDT on the market, for quoting an order's price in TRX. Asks CoinGecko, then Kraken, then
/// Binance (each turns some countries' servers away), and takes the first sensible answer. Null when none answers: the
/// order is then quoted in USDT only, or at the owner's fixed rate.
/// </summary>
public sealed class TrxPriceClient(HttpClient http)
{
    public static readonly TimeSpan CallTimeout = TimeSpan.FromSeconds(8);

    private static readonly (string Url, Func<JsonElement, string?> Read)[] Sources =
    [
        ("https://api.coingecko.com/api/v3/simple/price?ids=tron&vs_currencies=usd",
            json => json.TryGetProperty("tron", out var tron) && tron.TryGetProperty("usd", out var usd) ? usd.GetRawText() : null),
        ("https://api.kraken.com/0/public/Ticker?pair=TRXUSD",
            json => json.TryGetProperty("result", out var result) && result.EnumerateObject().FirstOrDefault().Value is
                { ValueKind: JsonValueKind.Object } pair && pair.TryGetProperty("c", out var last) && last.GetArrayLength() > 0
                ? last[0].GetString()
                : null),
        ("https://api.binance.com/api/v3/ticker/price?symbol=TRXUSDT",
            json => json.TryGetProperty("price", out var price) ? price.GetString() : null),
    ];

    public async Task<decimal?> GetUsdtPerTrxAsync(CancellationToken ct)
    {
        foreach (var (url, read) in Sources)
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(CallTimeout);
            try
            {
                using var response = await http.GetAsync(url, timeout.Token);
                if (!response.IsSuccessStatusCode) continue;
                using var body = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(timeout.Token),
                    cancellationToken: timeout.Token);
                if (body.RootElement.ValueKind == JsonValueKind.Object &&
                    decimal.TryParse(read(body.RootElement), NumberStyles.Float, CultureInfo.InvariantCulture, out var price) &&
                    price is > 0 and < 1000)
                    return decimal.Round(price, 6);
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException or InvalidOperationException &&
                                       !ct.IsCancellationRequested)
            {
                // The next source, then.
            }
        }
        return null;
    }
}
