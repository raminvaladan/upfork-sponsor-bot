using System.Buffers.Binary;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace SponsorBot.Core.Accounts;

/// <summary>
/// Time-based one-time codes (TOTP, RFC 6238) as authenticator apps such as Google Authenticator make them: the
/// HMAC-SHA1 of the number of 30-second steps since 1970, cut to 6 digits (RFC 4226). The app and the server share a
/// random key, which the user scans once as a QR code of <see cref="KeyUri"/>.
/// </summary>
public static class Totp
{
    public const int Digits = 6;
    public const int PeriodSeconds = 30;

    /// <summary>160 bits, the size RFC 4226 recommends for HMAC-SHA1.</summary>
    public const int KeyBytes = 20;

    /// <summary>Steps either side of now whose codes count too: a phone's clock a little off, or a code typed as it changed.</summary>
    public const int Drift = 1;

    public static byte[] NewKey() => RandomNumberGenerator.GetBytes(KeyBytes);

    public static long StepAt(DateTimeOffset time) => time.ToUnixTimeSeconds() / PeriodSeconds;

    /// <summary>The code for one step: RFC 4226's HOTP, with the step as its counter.</summary>
    public static string CodeAt(ReadOnlySpan<byte> key, long step)
    {
        Span<byte> counter = stackalloc byte[8];
        BinaryPrimitives.WriteInt64BigEndian(counter, step);
        Span<byte> hash = stackalloc byte[HMACSHA1.HashSizeInBytes];
        HMACSHA1.HashData(key, counter, hash);

        var offset = hash[^1] & 0x0f;
        var number = (BinaryPrimitives.ReadInt32BigEndian(hash.Slice(offset, 4)) & 0x7fffffff) % 1_000_000;
        return number.ToString("D6", CultureInfo.InvariantCulture);
    }

    /// <summary>
    /// The step a code was made for, if it's within <see cref="Drift"/> of now and later than
    /// <paramref name="lastUsedStep"/> (so a code can't be used twice); null otherwise. Every candidate is compared in
    /// constant time.
    /// </summary>
    public static long? Match(ReadOnlySpan<byte> key, string? code, DateTimeOffset now, long? lastUsedStep)
    {
        if (Normalize(code) is not { } digits) return null;

        var typed = Encoding.ASCII.GetBytes(digits);
        var current = StepAt(now);
        long? matched = null;
        for (var step = current - Drift; step <= current + Drift; step++)
        {
            var same = CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(CodeAt(key, step)), typed);
            if (same && matched is null && (lastUsedStep is null || step > lastUsedStep)) matched = step;
        }
        return matched;
    }

    /// <summary>
    /// A typed code as its six digits: spaces and a dash are fine ("123 456"), and so are Persian or Arabic digits
    /// ("۱۲۳۴۵۶"); null if it isn't one.
    /// </summary>
    public static string? Normalize(string? code)
    {
        if (code is null) return null;
        var digits = new StringBuilder(Digits);
        foreach (var c in code)
        {
            if (char.IsWhiteSpace(c) || c == '-') continue;
            if (AsciiDigit(c) is not { } digit) return null;
            digits.Append(digit);
        }
        return digits.Length == Digits ? digits.ToString() : null;
    }

    /// <summary>A decimal digit of any script as its ASCII digit ('۴' → '4'); null for anything else.</summary>
    public static char? AsciiDigit(char c) =>
        char.GetUnicodeCategory(c) == UnicodeCategory.DecimalDigitNumber ? (char)('0' + (int)char.GetNumericValue(c)) : null;

    /// <summary>The key in the otpauth:// form apps read from a QR code; the app lists it as "issuer (account)".</summary>
    public static string KeyUri(string issuer, string account, ReadOnlySpan<byte> key)
    {
        var name = Uri.EscapeDataString(issuer);
        return $"otpauth://totp/{name}:{Uri.EscapeDataString(account)}?secret={Base32(key)}&issuer={name}" +
               $"&algorithm=SHA1&digits={Digits}&period={PeriodSeconds}";
    }

    /// <summary>The key as it's typed into an app by hand: RFC 4648 base32, without padding.</summary>
    public static string Base32(ReadOnlySpan<byte> key)
    {
        const string alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
        var text = new StringBuilder((key.Length * 8 + 4) / 5);
        int buffer = 0, bits = 0;
        foreach (var b in key)
        {
            buffer = (buffer << 8) | b;
            bits += 8;
            while (bits >= 5)
            {
                bits -= 5;
                text.Append(alphabet[(buffer >> bits) & 31]);
            }
            buffer &= (1 << bits) - 1;
        }
        if (bits > 0) text.Append(alphabet[(buffer << (5 - bits)) & 31]);
        return text.ToString();
    }
}

/// <summary>One of a user's one-time recovery codes, for signing in without their phone. Only its SHA-256 is kept.</summary>
public sealed class RecoveryCode
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public Guid UserId { get; set; }

    public byte[] CodeHash { get; set; } = [];

    /// <summary>Set once it's used: it doesn't work again.</summary>
    public DateTimeOffset? UsedAt { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>
/// Recovery codes: <see cref="Count"/> at a time, ten characters shown as "abcde-23456", from an alphabet without
/// look-alikes (no 0/o, 1/l/i) so a code copied by hand still works; about 49 bits each.
/// </summary>
public static class RecoveryCodes
{
    public const int Count = 10;
    public const int Length = 10;

    /// <summary>Fewer than this left, and the user is told to make new ones.</summary>
    public const int FewLeft = 3;

    private const string Alphabet = "abcdefghjkmnpqrstuvwxyz23456789";

    public static string New()
    {
        Span<char> chars = stackalloc char[Length];
        for (var i = 0; i < chars.Length; i++) chars[i] = Alphabet[RandomNumberGenerator.GetInt32(Alphabet.Length)];
        var code = new string(chars);
        return $"{code[..5]}-{code[5..]}";
    }

    /// <summary>A typed code as it's hashed: lower case, no spaces or dashes, digits of any script as ASCII; null if it can't be one.</summary>
    public static string? Normalize(string? typed)
    {
        if (typed is null) return null;
        var text = new StringBuilder(Length);
        foreach (var c in typed)
        {
            if (char.IsWhiteSpace(c) || c == '-') continue;
            var letter = Totp.AsciiDigit(c) ?? char.ToLowerInvariant(c);
            if (!Alphabet.Contains(letter)) return null;
            text.Append(letter);
        }
        return text.Length == Length ? text.ToString() : null;
    }

    public static byte[] Hash(string normalized) => SHA256.HashData(Encoding.ASCII.GetBytes(normalized));
}
