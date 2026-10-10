using System.Security.Cryptography;

namespace SponsorBot.Core.Accounts;

/// <summary>
/// One signed-in browser. The session cookie carries its id; signing out, "sign out everywhere", a password change,
/// turning on two-step sign-in or being removed from the team ends it here, at once.
/// </summary>
public sealed class PanelSession
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public Guid UserId { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset LastSeenAt { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }

    /// <summary>"Keep me signed in": 30 days from the last visit, instead of 12 hours.</summary>
    public bool Persistent { get; set; }

    public string? Ip { get; set; }

    public string? UserAgent { get; set; }

    public DateTimeOffset? RevokedAt { get; set; }
}

/// <summary>
/// An invitation to join the team: whoever opens its link sets their name and password and gets the role (and bot
/// limits) it carries. Only the SHA-256 of its token is kept; it works once, for a week.
/// </summary>
public sealed class TeamInvite
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromDays(7);

    public Guid Id { get; set; } = Guid.CreateVersion7();

    public byte[] TokenHash { get; set; } = [];

    public required string Email { get; set; }

    public required string NormalizedEmail { get; set; }

    public PanelRole Role { get; set; }

    /// <summary>The bots the new member may work with; empty for all of them.</summary>
    public Guid[] BotIds { get; set; } = [];

    public Guid? CreatedBy { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }

    public DateTimeOffset? UsedAt { get; set; }

    public static string NewToken() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
        .TrimEnd('=').Replace('+', '-').Replace('/', '_');

    public static byte[] Hash(string token) => SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(token));
}

/// <summary>
/// What each role may do. Owners and admins run everything; operators handle content, ad orders and channel posts;
/// viewers see the Overview and Statistics. Anyone may be limited to some bots, and then sees only theirs; workspace-wide
/// settings (bots, the shop, payments, the team, the audit log) need an owner or admin without limits.
/// </summary>
public static class Access
{
    public static bool CanManage(PanelRole role) => role is PanelRole.Owner or PanelRole.Admin;

    public static bool CanOperate(PanelRole role) => role is PanelRole.Owner or PanelRole.Admin or PanelRole.Operator;

    /// <summary>Sees more than the Overview and Statistics.</summary>
    public static bool IsStaff(PanelRole role) => role != PanelRole.Viewer;

    /// <summary>
    /// Whether <paramref name="actor"/> may invite, change or remove someone with <paramref name="role"/>: the owner
    /// anyone but another owner, an admin operators and viewers.
    /// </summary>
    public static bool CanManageMember(PanelRole actor, PanelRole role) =>
        actor == PanelRole.Owner ? role != PanelRole.Owner : actor == PanelRole.Admin && role is PanelRole.Operator or PanelRole.Viewer;
}
