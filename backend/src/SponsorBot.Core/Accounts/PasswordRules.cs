namespace SponsorBot.Core.Accounts;

public static class PasswordRules
{
    public const int MinLength = 10;
    public const int MaxLength = 128;

    /// <summary>Returns why the password can't be used, or null when it's fine.</summary>
    public static string? Check(string? password, string? email = null)
    {
        if (string.IsNullOrEmpty(password)) return Words.T("Enter a password.", "یک رمز عبور وارد کنید.");
        if (password.Length < MinLength) return Words.T($"Use at least {MinLength} characters.",
            $"دست‌کم {MinLength} کاراکتر به کار ببرید.");
        if (password.Length > MaxLength) return Words.T($"Use at most {MaxLength} characters.",
            $"حداکثر {MaxLength} کاراکتر به کار ببرید.");
        if (password.Distinct().Count() < 4) return Words.T("Use a less repetitive password.",
            "رمز عبوری با تکرار کمتر انتخاب کنید.");
        if (!string.IsNullOrWhiteSpace(email) &&
            string.Equals(password.Trim(), email.Trim(), StringComparison.OrdinalIgnoreCase))
            return Words.T("Don't use your e-mail address as the password.", "آدرس ایمیلتان را رمز عبور نکنید.");
        return null;
    }
}
