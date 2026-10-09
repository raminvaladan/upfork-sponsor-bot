using System.Security.Claims;

namespace SponsorBot.Host.Infrastructure;

public static class ClaimsExtensions
{
    public const string StampClaim = "stamp";

    public static Guid? UserId(this ClaimsPrincipal user) =>
        Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
}
