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

    /// <summary>The bots this member may work with; empty for all of them.</summary>
    public Guid[] BotIds { get; set; } = [];

    /// <summary>The authenticator app's key, encrypted with the install's key ring. Set while turning it on, too.</summary>
    public byte[]? TotpSecret { get; set; }

    /// <summary>When two-step sign-in was turned on; null while it's off.</summary>
    public DateTimeOffset? TotpEnabledAt { get; set; }

    /// <summary>The step of the last code used, so no code works twice.</summary>
    public long? TotpLastStep { get; set; }

    public Guid? InvitedBy { get; set; }

    public static string NewStamp() => Convert.ToHexString(Guid.NewGuid().ToByteArray());

    public static string Normalize(string email) => email.Trim().ToUpperInvariant();
}
