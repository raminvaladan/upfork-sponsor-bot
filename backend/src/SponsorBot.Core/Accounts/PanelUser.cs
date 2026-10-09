namespace SponsorBot.Core.Accounts;

/// <summary>Someone who signs in to the panel. Telegram users are a different thing (phase 2).</summary>
public sealed class PanelUser
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public required string Email { get; set; }

    /// <summary>Upper-cased, trimmed e-mail; unique, used for sign-in lookups.</summary>
    public required string NormalizedEmail { get; set; }

    public required string Name { get; set; }

    public required string PasswordHash { get; set; }

    public PanelRole Role { get; set; } = PanelRole.Admin;

    /// <summary>Changes whenever the password does, which ends every other session.</summary>
    public string SecurityStamp { get; set; } = NewStamp();

    public int FailedSignIns { get; set; }

    public DateTimeOffset? LockedUntil { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset? LastSignInAt { get; set; }

    public static string NewStamp() => Convert.ToHexString(Guid.NewGuid().ToByteArray());

    public static string Normalize(string email) => email.Trim().ToUpperInvariant();
}
