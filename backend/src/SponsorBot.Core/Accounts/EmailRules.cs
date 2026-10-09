using System.Net.Mail;

namespace SponsorBot.Core.Accounts;

public static class EmailRules
{
    public const int MaxLength = 254;

    /// <summary>Returns why the address can't be used, or null when it's fine.</summary>
    public static string? Check(string? email)
    {
        if (string.IsNullOrWhiteSpace(email)) return "Enter an e-mail address.";
        var trimmed = email.Trim();
        if (trimmed.Length > MaxLength) return "That address is too long.";
        if (!MailAddress.TryCreate(trimmed, out var parsed) || parsed.Address != trimmed || !trimmed.Contains('.'))
            return "That doesn't look like an e-mail address.";
        return null;
    }
}
