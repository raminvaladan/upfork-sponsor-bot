using System.Security.Claims;
using SponsorBot.Core.Accounts;

namespace SponsorBot.Host.Infrastructure;

public static class ClaimsExtensions
{
    public const string StampClaim = "stamp";

    /// <summary>The server-side session (<see cref="PanelSession"/>) a cookie stands for.</summary>
    public const string SessionClaim = "sid";

    /// <summary>One per bot a limited member may work with; none for everyone else.</summary>
    public const string BotClaim = "bot";

    public static Guid? UserId(this ClaimsPrincipal user) =>
        Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;

    public static Guid? SessionId(this ClaimsPrincipal user) =>
        Guid.TryParse(user.FindFirstValue(SessionClaim), out var id) ? id : null;

    public static PanelRole? Role(this ClaimsPrincipal user) =>
        Enum.TryParse<PanelRole>(user.FindFirstValue(ClaimTypes.Role), out var role) ? role : null;

    /// <summary>The bots this user is limited to, or null when they may see all of them.</summary>
    public static Guid[]? LimitedTo(this ClaimsPrincipal user)
    {
        var bots = user.FindAll(BotClaim).Select(c => Guid.TryParse(c.Value, out var id) ? id : Guid.Empty)
            .Where(id => id != Guid.Empty).ToArray();
        return bots.Length == 0 ? null : bots;
    }
}
