using System.Numerics;
using System.Security.Cryptography;
using System.Text;

namespace SponsorBot.Tron;

/// <summary>
/// TRON addresses in their usual Base58Check form ("T…", 34 characters): 25 bytes that are the 0x41 network prefix, a
/// 20-byte account hash and a 4-byte checksum (the first bytes of a double SHA-256 over the other 21). Checking the
/// checksum catches a mistyped or cut-off address before any advertiser pays it. Mainnet and Nile share the format.
/// </summary>
public static class TronAddress
{
    public const int Length = 34;
    private const byte Prefix = 0x41;
    private const string Alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

    public static bool IsValid(string? address)
    {
        if (address is null || address.Length != Length || address[0] != 'T') return false;
        var bytes = DecodeBase58(address);
        if (bytes is not { Length: 25 } || bytes[0] != Prefix) return false;
        var checksum = SHA256.HashData(SHA256.HashData(bytes.AsSpan(0, 21)));
        return bytes.AsSpan(21, 4).SequenceEqual(checksum.AsSpan(0, 4));
    }

    /// <summary>
    /// The address of a 20-byte account hash written in hex, as TRON's node API writes addresses in event logs: 40
    /// characters, or 42 with the 41 prefix. Null if it isn't one.
    /// </summary>
    public static string? FromHex(string? hex)
    {
        if (hex is { Length: 42 } && hex.StartsWith("41", StringComparison.Ordinal)) hex = hex[2..];
        if (hex is not { Length: 40 } || !hex.All(char.IsAsciiHexDigit)) return null;
        var bytes = new byte[25];
        bytes[0] = Prefix;
        Convert.FromHexString(hex).CopyTo(bytes, 1);
        SHA256.HashData(SHA256.HashData(bytes.AsSpan(0, 21))).AsSpan(0, 4).CopyTo(bytes.AsSpan(21));
        return EncodeBase58(bytes);
    }

    /// <summary>A valid address's 20-byte account hash as 40 lower-case hex characters (without the 41 prefix), or null.</summary>
    public static string? ToHex(string? address) =>
        IsValid(address) ? Convert.ToHexStringLower(DecodeBase58(address!)!.AsSpan(1, 20)) : null;

    private static string EncodeBase58(byte[] bytes)
    {
        var value = new BigInteger(bytes, isUnsigned: true, isBigEndian: true);
        var text = new StringBuilder();
        while (!value.IsZero)
        {
            value = BigInteger.DivRem(value, 58, out var digit);
            text.Insert(0, Alphabet[(int)digit]);
        }
        // Every leading zero byte is written as a '1'.
        foreach (var _ in bytes.TakeWhile(b => b == 0)) text.Insert(0, '1');
        return text.ToString();
    }

    private static byte[]? DecodeBase58(string text)
    {
        var value = BigInteger.Zero;
        foreach (var c in text)
        {
            var digit = Alphabet.IndexOf(c);
            if (digit < 0) return null;
            value = value * 58 + digit;
        }
        // Every leading '1' stands for a leading zero byte.
        var leadingZeros = text.TakeWhile(c => c == '1').Count();
        var body = value.IsZero ? [] : value.ToByteArray(isUnsigned: true, isBigEndian: true);
        var result = new byte[leadingZeros + body.Length];
        body.CopyTo(result, leadingZeros);
        return result;
    }
}
