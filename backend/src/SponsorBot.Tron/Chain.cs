using System.Text.RegularExpressions;

namespace SponsorBot.Tron;

/// <summary>The TRON networks a shop can take payments on: the real one, and the Nile testnet for trying things out.</summary>
public enum TronNetwork
{
    Mainnet,
    Nile,
}

public static class TronNetworks
{
    /// <summary>TronGrid's address for the network.</summary>
    public static string ApiUrl(TronNetwork network) =>
        network == TronNetwork.Nile ? "https://nile.trongrid.io" : "https://api.trongrid.io";

    /// <summary>
    /// The one token that pays: Tether's USDT (TRC-20) contract on the network. Tokens that merely call themselves
    /// "USDT" are a common scam and never count.
    /// </summary>
    public static string UsdtContract(TronNetwork network) =>
        network == TronNetwork.Nile ? "TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf" : "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";

    /// <summary>Where anyone can look a transaction up.</summary>
    public static string TransactionUrl(TronNetwork network, string txid) =>
        (network == TronNetwork.Nile ? "https://nile.tronscan.org" : "https://tronscan.org") + "/#/transaction/" + txid;

    public static string AddressUrl(TronNetwork network, string address) =>
        (network == TronNetwork.Nile ? "https://nile.tronscan.org" : "https://tronscan.org") + "/#/address/" + address;
}

/// <summary>Transaction ids (TXIDs, "hashes") as TRON prints them: 64 hexadecimal characters, kept lower-cased.</summary>
public static partial class TransactionIds
{
    /// <summary>The TXID in canonical form, or null if it isn't one. Takes upper case, surrounding spaces and a 0x prefix.</summary>
    public static string? Normalize(string? txid)
    {
        var text = txid?.Trim();
        if (text is null) return null;
        if (text.StartsWith("0x", StringComparison.OrdinalIgnoreCase)) text = text[2..];
        return Exact().IsMatch(text) ? text.ToLowerInvariant() : null;
    }

    /// <summary>
    /// The one TXID somewhere in a message: on its own, or inside a Tronscan link. Null when there's none, or more than
    /// one (which one would it be?).
    /// </summary>
    public static string? Find(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        var found = Anywhere().Matches(text).Select(m => m.Value.ToLowerInvariant()).Distinct().ToList();
        return found.Count == 1 ? found[0] : null;
    }

    [GeneratedRegex("^[0-9a-fA-F]{64}$", RegexOptions.CultureInvariant)]
    private static partial Regex Exact();

    [GeneratedRegex("(?<![0-9a-fA-F])[0-9a-fA-F]{64}(?![0-9a-fA-F])", RegexOptions.CultureInvariant)]
    private static partial Regex Anywhere();
}

/// <summary>Where a transaction stands on the chain, as far as paying goes.</summary>
public enum ChainTransactionState
{
    /// <summary>The network doesn't know it (yet): a mistyped id, another network, or it was never sent.</summary>
    NotFound,

    /// <summary>In a block, but not confirmed (solidified) yet. On TRON that takes about a minute.</summary>
    Unconfirmed,

    /// <summary>Confirmed, but it failed (reverted, out of energy …), so nothing moved.</summary>
    Failed,

    Confirmed,
}

/// <summary>The coins a payment can be made in.</summary>
public enum TronCoin
{
    /// <summary>The network's official USDT (TRC-20).</summary>
    Usdt,

    /// <summary>TRON's own coin.</summary>
    Trx,
}

/// <summary>One transfer of the network's official USDT made by a transaction, as its event log reports it.</summary>
public sealed record UsdtTransfer(string FromAddress, string ToAddress, long AmountMicros);

/// <summary>A plain TRX transfer (TransferContract): the transaction itself sends TRX, in sun (millionths of a TRX).</summary>
public sealed record TrxTransfer(string FromAddress, string ToAddress, long AmountSun);

/// <summary>
/// A TRON transaction cut down to what paying needs: whether it's confirmed, when, the USDT it moved and the TRX it
/// sent. Transfers of any other token, including ones calling themselves USDT, are left out.
/// </summary>
public sealed record ChainTransaction(string Txid, ChainTransactionState State, DateTimeOffset? BlockTime,
    IReadOnlyList<UsdtTransfer> UsdtTransfers)
{
    /// <summary>The TRX the transaction itself sent (a plain transfer), when it moved no USDT.</summary>
    public IReadOnlyList<TrxTransfer> TrxTransfers { get; init; } = [];

    public static ChainTransaction NotFound(string txid) => new(txid, ChainTransactionState.NotFound, null, []);
}

/// <summary>TronGrid couldn't be reached, or refused (a bad key, too many requests).</summary>
public sealed class TronGridException(string message, int status = 0, Exception? inner = null) : Exception(message, inner)
{
    public int Status { get; } = status;

    /// <summary>TronGrid turned the API key down.</summary>
    public bool IsKeyRefused => Status is 401 or 403;
}
