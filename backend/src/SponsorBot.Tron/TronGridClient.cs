using System.Globalization;
using System.Net.Http.Json;
using System.Numerics;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace SponsorBot.Tron;

/// <summary>
/// Looks transactions up through TronGrid's node API (<c>/walletsolidity/gettransactioninfobyid</c>, then
/// <c>/wallet/…</c>). The solidity node only knows confirmed (solidified) transactions, so finding one there is the
/// confirmation; one only the full node knows is in a block but not confirmed yet. USDT transfers are read from the
/// transaction's event log, which also covers transfers made through another contract (an exchange's batch payout).
/// Only events of the network's USDT contract count. A confirmed transaction that moved no USDT is read once more
/// (<c>/walletsolidity/gettransactionbyid</c>) for a plain TRX transfer. The network and the key are the shop's settings,
/// so every call names them. The key travels in a header, never in a URL.
/// </summary>
public sealed class TronGridClient(HttpClient http)
{
    public const string ApiKeyHeader = "TRON-PRO-API-KEY";

    /// <summary>keccak256("Transfer(address,address,uint256)"): the event every TRC-20 transfer logs.</summary>
    public const string TransferTopic = "ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

    public static readonly TimeSpan CallTimeout = TimeSpan.FromSeconds(12);

    public async Task<ChainTransaction> GetTransactionAsync(TronNetwork network, string? apiKey, string txid, CancellationToken ct)
    {
        var usdt = TronAddress.ToHex(TronNetworks.UsdtContract(network))!;
        var confirmed = await GetInfoAsync(network, apiKey, "walletsolidity/gettransactioninfobyid", txid, ct);
        if (confirmed is not null)
        {
            var parsed = Parse(confirmed, txid, usdt);
            if (parsed.State != ChainTransactionState.Confirmed || parsed.UsdtTransfers.Count > 0) return parsed;
            using var body = await PostAsync(network, apiKey, "walletsolidity/gettransactionbyid", new { value = txid }, ct);
            return parsed with { TrxTransfers = ParseTrx(body.RootElement) };
        }

        var seen = await GetInfoAsync(network, apiKey, "wallet/gettransactioninfobyid", txid, ct);
        return seen is null
            ? ChainTransaction.NotFound(txid)
            : new ChainTransaction(txid, ChainTransactionState.Unconfirmed, DateTimeOffset.FromUnixTimeMilliseconds(seen.BlockTimeStamp), []);
    }

    /// <summary>The newest block's number: proves the network answers and the key is taken.</summary>
    public async Task<long> GetLatestBlockAsync(TronNetwork network, string? apiKey, CancellationToken ct)
    {
        using var body = await PostAsync(network, apiKey, "wallet/getnowblock", new { }, ct);
        return body.RootElement.TryGetProperty("block_header", out var header) &&
               header.TryGetProperty("raw_data", out var raw) && raw.TryGetProperty("number", out var number)
            ? number.GetInt64()
            : throw new TronGridException("TronGrid's answer didn't say which block it's on.");
    }

    /// <summary>The node's record of the transaction, or null if it doesn't know it (it answers with an empty object then).</summary>
    private async Task<TransactionInfo?> GetInfoAsync(TronNetwork network, string? apiKey, string path, string txid, CancellationToken ct)
    {
        using var body = await PostAsync(network, apiKey, path, new { value = txid }, ct);
        var info = body.RootElement.Deserialize<TransactionInfo>();
        return string.Equals(info?.Id, txid, StringComparison.OrdinalIgnoreCase) ? info : null;
    }

    private async Task<JsonDocument> PostAsync(TronNetwork network, string? apiKey, string path, object payload, CancellationToken ct)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(CallTimeout);
        using var request = new HttpRequestMessage(HttpMethod.Post, $"{TronNetworks.ApiUrl(network)}/{path}")
        {
            Content = JsonContent.Create(payload),
        };
        if (!string.IsNullOrWhiteSpace(apiKey)) request.Headers.TryAddWithoutValidation(ApiKeyHeader, apiKey.Trim());
        try
        {
            using var response = await http.SendAsync(request, timeout.Token);
            if (!response.IsSuccessStatusCode)
                throw new TronGridException((int)response.StatusCode switch
                {
                    401 or 403 => "TronGrid refused the API key.",
                    429 => "TronGrid asked to slow down.",
                    var code => $"TronGrid answered {code}.",
                }, (int)response.StatusCode);
            return await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(timeout.Token), cancellationToken: timeout.Token);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException && !ct.IsCancellationRequested)
        {
            throw new TronGridException("TronGrid couldn't be reached.", 0, ex);
        }
    }

    /// <summary>A confirmed transaction: failed, or its transfers of the USDT contract (<paramref name="usdtHex"/>, 40 hex characters).</summary>
    internal static ChainTransaction Parse(TransactionInfo info, string txid, string usdtHex)
    {
        var blockTime = DateTimeOffset.FromUnixTimeMilliseconds(info.BlockTimeStamp);
        if (info.Result == "FAILED" || info.Receipt?.Result is { } result && result != "SUCCESS")
            return new ChainTransaction(txid, ChainTransactionState.Failed, blockTime, []);

        var transfers = new List<UsdtTransfer>();
        foreach (var log in info.Log ?? [])
        {
            if (!string.Equals(Hex20(log.Address), usdtHex, StringComparison.OrdinalIgnoreCase) ||
                log.Topics is not { Count: 3 } topics ||
                !string.Equals(topics[0], TransferTopic, StringComparison.OrdinalIgnoreCase))
                continue;
            var from = TronAddress.FromHex(Word(topics[1]));
            var to = TronAddress.FromHex(Word(topics[2]));
            var amount = Amount(log.Data);
            if (from is null || to is null || amount is null) continue;
            transfers.Add(new UsdtTransfer(from, to, amount.Value));
        }
        return new ChainTransaction(txid, ChainTransactionState.Confirmed, blockTime, transfers);
    }

    /// <summary>
    /// The TRX a transaction sent itself: a successful TransferContract's owner, receiver and amount (in sun). Other
    /// contracts (TRC-10 tokens, smart contract calls) send none.
    /// </summary>
    internal static IReadOnlyList<TrxTransfer> ParseTrx(JsonElement transaction)
    {
        if (transaction.ValueKind != JsonValueKind.Object) return [];
        if (transaction.TryGetProperty("ret", out var ret) && ret.ValueKind == JsonValueKind.Array && ret.GetArrayLength() > 0 &&
            ret[0].TryGetProperty("contractRet", out var outcome) && outcome.GetString() is { } result && result != "SUCCESS")
            return [];
        if (!transaction.TryGetProperty("raw_data", out var raw) || !raw.TryGetProperty("contract", out var contracts) ||
            contracts.ValueKind != JsonValueKind.Array)
            return [];
        var transfers = new List<TrxTransfer>();
        foreach (var contract in contracts.EnumerateArray())
        {
            if (!contract.TryGetProperty("type", out var type) || type.GetString() != "TransferContract" ||
                !contract.TryGetProperty("parameter", out var parameter) || !parameter.TryGetProperty("value", out var value))
                continue;
            var from = value.TryGetProperty("owner_address", out var owner) ? TronAddress.FromHex(Hex20(owner.GetString())) : null;
            var to = value.TryGetProperty("to_address", out var receiver) ? TronAddress.FromHex(Hex20(receiver.GetString())) : null;
            var amount = value.TryGetProperty("amount", out var sun) && sun.TryGetInt64(out var n) && n > 0 ? n : 0;
            if (from is not null && to is not null && amount > 0) transfers.Add(new TrxTransfer(from, to, amount));
        }
        return transfers;
    }

    /// <summary>A contract address as the log writes it (20 bytes of hex, sometimes after the 41 prefix).</summary>
    private static string? Hex20(string? hex) => hex is { Length: 42 } && hex.StartsWith("41", StringComparison.Ordinal) ? hex[2..] : hex;

    /// <summary>An address in a 32-byte topic: the last 20 bytes, after 12 zero bytes.</summary>
    private static string? Word(string? topic) =>
        topic is { Length: 64 } && topic.AsSpan(0, 24).IndexOfAnyExcept('0') < 0 ? topic[24..] : null;

    /// <summary>A uint256 amount of micro-USDT, when it's positive and fits a long.</summary>
    private static long? Amount(string? data)
    {
        if (data is not { Length: 64 } || !data.All(char.IsAsciiHexDigit)) return null;
        var value = BigInteger.Parse("0" + data, NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture);
        return value > 0 && value <= long.MaxValue ? (long)value : null;
    }

    internal sealed record TransactionInfo(
        [property: JsonPropertyName("id")] string? Id,
        [property: JsonPropertyName("blockTimeStamp")] long BlockTimeStamp,
        [property: JsonPropertyName("result")] string? Result,
        [property: JsonPropertyName("receipt")] Receipt? Receipt,
        [property: JsonPropertyName("log")] List<LogEntry>? Log);

    internal sealed record Receipt([property: JsonPropertyName("result")] string? Result);

    internal sealed record LogEntry(
        [property: JsonPropertyName("address")] string? Address,
        [property: JsonPropertyName("topics")] List<string>? Topics,
        [property: JsonPropertyName("data")] string? Data);
}
