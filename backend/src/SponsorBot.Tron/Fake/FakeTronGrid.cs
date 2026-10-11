using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;

namespace SponsorBot.Tron.Fake;

/// <summary>
/// An in-memory TronGrid for tests: plug it in as the HTTP handler of <see cref="TronGridClient"/>, make transfers on
/// it, and the client finds them exactly as it would on TRON (confirmed or not, failed, USDT, TRX or another token).
/// It also answers <see cref="TrxPriceClient"/>'s market price lookups with <see cref="TrxPrice"/>.
/// </summary>
public sealed class FakeTronGrid : HttpMessageHandler
{
    private readonly ConcurrentDictionary<string, FakeTransaction> _transactions = new();

    /// <summary>When set, calls without this key in the header are refused (401).</summary>
    public string? RequiredKey { get; set; }

    /// <summary>TronGrid can't be reached.</summary>
    public bool Down { get; set; }

    /// <summary>Every call: the network's host, the path and the key it carried.</summary>
    public ConcurrentQueue<(string Host, string Path, string? Key)> Calls { get; } = new();

    public long Block { get; set; } = 61_234_567;

    /// <summary>What the market says 1 TRX is worth in USDT; null: no price source answers.</summary>
    public decimal? TrxPrice { get; set; } = 0.30m;

    /// <summary>A USDT transfer (or another token's, with <paramref name="contract"/>) on <paramref name="network"/>. Returns its TXID.</summary>
    public string Pay(TronNetwork network, string from, string to, decimal amount, DateTimeOffset at, bool confirmed = true,
        string? contract = null)
    {
        var txid = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32));
        _transactions[txid] = new FakeTransaction(network, confirmed, false, at,
        [
            new FakeTransfer(contract ?? TronNetworks.UsdtContract(network), from, to, (long)decimal.Round(amount * 1_000_000m)),
        ]);
        return txid;
    }

    /// <summary>A plain TRX transfer (no token at all). Returns its TXID.</summary>
    public string PayTrx(TronNetwork network, DateTimeOffset at, string? from = null, string? to = null, decimal amount = 10m,
        bool confirmed = true)
    {
        var txid = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32));
        _transactions[txid] = new FakeTransaction(network, confirmed, false, at, [],
            from is null || to is null ? null : new FakeTransfer("TRX", from, to, (long)decimal.Round(amount * 1_000_000m)));
        return txid;
    }

    public void Confirm(string txid) => _transactions[txid] = _transactions[txid] with { Confirmed = true };

    public void Fail(string txid) => _transactions[txid] = _transactions[txid] with { Failed = true, Confirmed = true };

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        var host = request.RequestUri!.Host;
        var path = request.RequestUri.AbsolutePath.Trim('/');
        if (!host.EndsWith("trongrid.io", StringComparison.Ordinal))
            return TrxPrice is { } price && host == "api.coingecko.com"
                ? Json(HttpStatusCode.OK, new JsonObject { ["tron"] = new JsonObject { ["usd"] = price } })
                : Json(HttpStatusCode.ServiceUnavailable, new JsonObject { ["error"] = "unavailable" });
        var key = request.Headers.TryGetValues(TronGridClient.ApiKeyHeader, out var values) ? values.FirstOrDefault() : null;
        Calls.Enqueue((host, path, key));
        if (Down) throw new HttpRequestException("TronGrid is down (fake).");
        if (RequiredKey is not null && key != RequiredKey)
            return Json(HttpStatusCode.Unauthorized, new JsonObject { ["Error"] = "ApiKey not exists" });

        var network = host.StartsWith("nile", StringComparison.Ordinal) ? TronNetwork.Nile : TronNetwork.Mainnet;
        var body = request.Content is null ? new JsonObject() : JsonNode.Parse(await request.Content.ReadAsStringAsync(ct)) as JsonObject;
        var txid = body?["value"]?.GetValue<string>()?.ToLowerInvariant();

        switch (path)
        {
            case "wallet/getnowblock":
                return Json(HttpStatusCode.OK, new JsonObject
                {
                    ["block_header"] = new JsonObject { ["raw_data"] = new JsonObject { ["number"] = Block } },
                });
            case "walletsolidity/gettransactioninfobyid" or "wallet/gettransactioninfobyid":
            {
                if (txid is null || !_transactions.TryGetValue(txid, out var tx) || tx.Network != network ||
                    (path.StartsWith("walletsolidity", StringComparison.Ordinal) && !tx.Confirmed))
                    return Json(HttpStatusCode.OK, new JsonObject());
                return Json(HttpStatusCode.OK, Info(txid, tx));
            }
            case "walletsolidity/gettransactionbyid":
            {
                if (txid is null || !_transactions.TryGetValue(txid, out var tx) || tx.Network != network || !tx.Confirmed)
                    return Json(HttpStatusCode.OK, new JsonObject());
                var contract = tx.Trx is { } trx
                    ? new JsonObject
                    {
                        ["type"] = "TransferContract",
                        ["parameter"] = new JsonObject
                        {
                            ["value"] = new JsonObject
                            {
                                ["amount"] = trx.AmountMicros,
                                ["owner_address"] = "41" + TronAddress.ToHex(trx.From),
                                ["to_address"] = "41" + TronAddress.ToHex(trx.To),
                            },
                        },
                    }
                    : new JsonObject { ["type"] = "TriggerSmartContract" };
                return Json(HttpStatusCode.OK, new JsonObject
                {
                    ["txID"] = txid,
                    ["ret"] = new JsonArray(new JsonObject { ["contractRet"] = tx.Failed ? "REVERT" : "SUCCESS" }),
                    ["raw_data"] = new JsonObject { ["contract"] = new JsonArray(contract) },
                });
            }
            default:
                return Json(HttpStatusCode.NotFound, new JsonObject { ["Error"] = "Not found" });
        }
    }

    private static JsonObject Info(string txid, FakeTransaction tx)
    {
        var info = new JsonObject
        {
            ["id"] = txid,
            ["blockNumber"] = 61_234_000,
            ["blockTimeStamp"] = tx.At.ToUnixTimeMilliseconds(),
            ["receipt"] = new JsonObject { ["result"] = tx.Failed ? "REVERT" : "SUCCESS" },
        };
        if (tx.Failed) info["result"] = "FAILED";
        var logs = new JsonArray();
        if (!tx.Failed)
            foreach (var transfer in tx.Transfers)
                logs.Add(new JsonObject
                {
                    ["address"] = TronAddress.ToHex(transfer.Contract),
                    ["topics"] = new JsonArray(TronGridClient.TransferTopic, Topic(transfer.From), Topic(transfer.To)),
                    ["data"] = transfer.AmountMicros.ToString("x64", CultureInfo.InvariantCulture),
                });
        if (logs.Count > 0) info["log"] = logs;
        return info;
    }

    private static string Topic(string address) => new string('0', 24) + TronAddress.ToHex(address);

    private static HttpResponseMessage Json(HttpStatusCode status, JsonNode body) => new(status)
    {
        Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json"),
    };

    private sealed record FakeTransaction(TronNetwork Network, bool Confirmed, bool Failed, DateTimeOffset At,
        IReadOnlyList<FakeTransfer> Transfers, FakeTransfer? Trx = null);

    private sealed record FakeTransfer(string Contract, string From, string To, long AmountMicros);
}
