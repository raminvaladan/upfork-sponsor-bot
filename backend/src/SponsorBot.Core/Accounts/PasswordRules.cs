namespace SponsorBot.Core.Accounts;

public static class PasswordRules
{
    public const int MinLength = 10;
    public const int MaxLength = 128;

    /// <summary>Returns why the password can't be used, or null when it's fine.</summary>
    public static string? Check(string? password, string? email = null)
    {
        if (string.IsNullOrEmpty(password)) return "Enter a password.";
        if (password.Length < MinLength) return $"Use at least {MinLength} characters.";
        if (password.Length > MaxLength) return $"Use at most {MaxLength} characters.";
        if (password.Distinct().Count() < 4) return "Use a less repetitive password.";
        if (!string.IsNullOrWhiteSpace(email) &&
            string.Equals(password.Trim(), email.Trim(), StringComparison.OrdinalIgnoreCase))
            return "Don't use your e-mail address as the password.";
        return null;
    }
}
