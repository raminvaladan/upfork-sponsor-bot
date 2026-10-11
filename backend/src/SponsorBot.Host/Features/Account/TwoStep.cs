using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Accounts;
using SponsorBot.Data;

namespace SponsorBot.Host.Features.Account;

/// <summary>What a second-step code turned out to be.</summary>
public enum TwoStepCode
{
    Wrong,

    /// <summary>The key couldn't be read back (the key ring is gone): only a recovery code works.</summary>
    Unreadable,

    /// <summary>A code from the authenticator app.</summary>
    App,

    /// <summary>One of the user's recovery codes, now used up.</summary>
    Recovery,
}

/// <summary>
/// Two-step sign-in. The app's key is kept encrypted with the install's key ring. A right code is used up at once, in
/// one conditional update (the app's step is remembered, a recovery code marked used), so two requests can't both get
/// through with it. Wrong codes go into the audit log, which also limits them: <see cref="MaxFailures"/> an account in
/// <see cref="FailureWindow"/>. Between the password and the code, the browser holds a challenge: a token that names
/// the user, lasts <see cref="ChallengeLifetime"/>, and dies with a password change.
/// </summary>
public sealed class TwoStep(SponsorBotDbContext db, IDataProtectionProvider protection, TimeProvider clock,
    ILogger<TwoStep> logger)
{
    public const string FailedAction = "auth.two-step-failed";
    public const int MaxFailures = 10;
    public static readonly TimeSpan FailureWindow = TimeSpan.FromMinutes(15);
    public static readonly TimeSpan ChallengeLifetime = TimeSpan.FromMinutes(10);
    public const string Issuer = "Sponsor Bot";

    private IDataProtector Keys => protection.CreateProtector("SponsorBot.TwoStep.Key");

    // The expiry is inside the protected text and checked against the app's clock (a time-limited protector would use
    // the machine's, which tests can't move).
    private IDataProtector Challenges => protection.CreateProtector("SponsorBot.TwoStep.Challenge");

    public byte[] Protect(byte[] key) => Keys.Protect(key);

    public byte[]? Unprotect(byte[] secret)
    {
        try
        {
            return Keys.Unprotect(secret);
        }
        catch (CryptographicException)
        {
            return null;
        }
    }

    /// <summary>Checks a code (from the app, or a recovery code) and, if it's right, uses it up.</summary>
    public async Task<TwoStepCode> UseAsync(PanelUser user, string? code, CancellationToken ct)
    {
        if (user.TotpSecret is null || user.TotpEnabledAt is null) return TwoStepCode.Wrong;

        if (Totp.Normalize(code) is not null)
        {
            if (Unprotect(user.TotpSecret) is not { } key)
            {
                logger.LogError("The authenticator key of panel user {UserId} can't be decrypted: is the key ring missing?", user.Id);
                return TwoStepCode.Unreadable;
            }
            if (Totp.Match(key, code, clock.GetUtcNow(), user.TotpLastStep) is not { } step) return TwoStepCode.Wrong;
            var claimed = await db.PanelUsers
                .Where(u => u.Id == user.Id && u.TotpEnabledAt != null && (u.TotpLastStep == null || u.TotpLastStep < step))
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.TotpLastStep, step), ct);
            return claimed == 1 ? TwoStepCode.App : TwoStepCode.Wrong;
        }

        if (RecoveryCodes.Normalize(code) is { } recovery)
        {
            var hash = RecoveryCodes.Hash(recovery);
            var now = clock.GetUtcNow();
            var used = await db.RecoveryCodes.Where(r => r.UserId == user.Id && r.CodeHash == hash && r.UsedAt == null)
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.UsedAt, now), ct);
            return used == 1 ? TwoStepCode.Recovery : TwoStepCode.Wrong;
        }
        return TwoStepCode.Wrong;
    }

    /// <summary>True when the account had too many wrong codes lately: none is checked until the window moves on.</summary>
    public async Task<bool> TooManyFailuresAsync(Guid userId, CancellationToken ct)
    {
        var since = clock.GetUtcNow() - FailureWindow;
        return await db.AuditLog.CountAsync(a => a.UserId == userId && a.Action == FailedAction && a.At > since, ct) >= MaxFailures;
    }

    public static string WrongMessage(TwoStepCode result) =>
        result == TwoStepCode.Unreadable
            ? Words.T("Codes from your authenticator app can't be checked right now. Use one of your recovery codes.",
                "کدهای برنامهٔ احراز هویت فعلاً بررسی نمی‌شوند. از یکی از کدهای بازیابی‌تان استفاده کنید.")
            : Words.T("That code isn't right. Enter the 6-digit code your authenticator app shows now, or a recovery code.",
                "این کد درست نیست. کد 6 رقمی‌ای را که برنامهٔ احراز هویت همین الان نشان می‌دهد وارد کنید، یا یک کد بازیابی.");

    public static string TooManyMessage => Words.T($"Too many wrong codes. Wait {FailureWindow.TotalMinutes:0} minutes, then try again.",
        $"کدهای اشتباه زیاد شد. {FailureWindow.TotalMinutes:0} دقیقه صبر کنید، بعد دوباره امتحان کنید.");

    /// <summary>A fresh set of recovery codes for the user (saved with the next SaveChanges); shown once.</summary>
    public List<string> AddRecoveryCodes(Guid userId)
    {
        var now = clock.GetUtcNow();
        var codes = new List<string>(RecoveryCodes.Count);
        var seen = new HashSet<string>();
        while (codes.Count < RecoveryCodes.Count)
        {
            var code = RecoveryCodes.New();
            var hash = RecoveryCodes.Hash(RecoveryCodes.Normalize(code)!);
            if (!seen.Add(Convert.ToHexString(hash))) continue;
            codes.Add(code);
            db.RecoveryCodes.Add(new RecoveryCode { UserId = userId, CodeHash = hash, CreatedAt = now });
        }
        return codes;
    }

    /// <summary>Turns it off: the key and the recovery codes go.</summary>
    public async Task TurnOffAsync(Guid userId, CancellationToken ct)
    {
        await db.PanelUsers.Where(u => u.Id == userId).ExecuteUpdateAsync(s => s
            .SetProperty(u => u.TotpSecret, (byte[]?)null)
            .SetProperty(u => u.TotpEnabledAt, (DateTimeOffset?)null)
            .SetProperty(u => u.TotpLastStep, (long?)null), ct);
        await db.RecoveryCodes.Where(r => r.UserId == userId).ExecuteDeleteAsync(ct);
    }

    // ── The challenge between the password and the code ──────────────────────────────────────────────────────────

    public string NewChallenge(PanelUser user, bool remember) =>
        Challenges.Protect($"{user.Id}|{user.SecurityStamp}|{(remember ? 1 : 0)}|{(clock.GetUtcNow() + ChallengeLifetime).ToUnixTimeSeconds()}");

    /// <summary>The user and "remember me" a challenge stands for, if it's unexpired and their password hasn't changed since.</summary>
    public async Task<(PanelUser User, bool Remember)?> ReadChallengeAsync(string? challenge, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(challenge)) return null;
        string text;
        try
        {
            text = Challenges.Unprotect(challenge);
        }
        catch (CryptographicException)
        {
            return null;
        }
        var parts = text.Split('|');
        if (parts.Length != 4 || !Guid.TryParse(parts[0], out var id) || !long.TryParse(parts[3], out var expires) ||
            clock.GetUtcNow().ToUnixTimeSeconds() >= expires)
            return null;
        var user = await db.PanelUsers.SingleOrDefaultAsync(u => u.Id == id, ct);
        if (user is null || !CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(user.SecurityStamp), Encoding.UTF8.GetBytes(parts[1])))
            return null;
        return (user, parts[2] == "1");
    }
}
