using System.Net.Mail;

namespace SponsorBot.Core.Accounts;

public static class EmailRules
{
    public const int MaxLength = 254;

    /// <summary>Returns why the address can't be used, or null when it's fine.</summary>
    public static string? Check(string? email)
    {
        if (string.IsNullOrWhiteSpace(email)) return Words.T("Enter an e-mail address.", "یک آدرس ایمیل وارد کنید.");
        var trimmed = email.Trim();
        if (trimmed.Length > MaxLength) return Words.T("That address is too long.", "این آدرس خیلی بلند است.");
        if (!MailAddress.TryCreate(trimmed, out var parsed) || parsed.Address != trimmed || !trimmed.Contains('.'))
            return Words.T("That doesn't look like an e-mail address.", "این به آدرس ایمیل نمی‌ماند.");
        return null;
    }
}
