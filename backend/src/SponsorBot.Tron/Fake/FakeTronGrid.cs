using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;

namespace SponsorBot.Tron.Fake;

/// <summary>
/// An in-memory TronGrid for tests: plug it in as the HTTP handler of <see cref="TronGridClient"/>, make transfers on
/// it, and the client finds them exactly as it would on TRON (confirmed or not, failed, USDT or another token).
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

    /// <summary>A transaction that moved no token at all (plain TRX).</summary>
    public string PayTrx(TronNetwork network, DateTimeOffset at)
    {
        var txid = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32));
        _transactions[txid] = new FakeTransaction(network, true, false, at, []);
        return txid;
    }

    public void Confirm(string txid) => _transactions[txid] = _transactions[txid] with { Confirmed = true };

    public void Fail(string txid) => _transactions[txid] = _transactions[txid] with { Failed = true, Confirmed = true };

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        var host = request.RequestUri!.Host;
        var path = request.RequestUri.AbsolutePath.Trim('/');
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
        IReadOnlyList<FakeTransfer> Transfers);

    private sealed record FakeTransfer(string Contract, string From, string To, long AmountMicros);
}
