using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Accounts;
using SponsorBot.Core.Workspace;
using SponsorBot.Data;
using SponsorBot.Host.Features.Workspace;

namespace SponsorBot.Host.Features.Auth;

public sealed record MeUser(Guid Id, string Name, string Email, PanelRole Role);

/// <summary>Who is signed in and which workspace they're in: the first thing the panel loads.</summary>
public sealed record MeResponse(MeUser User, WorkspaceSettings Workspace)
{
    public static MeUser From(PanelUser user) => new(user.Id, user.Name, user.Email, user.Role);

    public static async Task<MeResponse?> LoadAsync(SponsorBotDbContext db, Guid? userId, CancellationToken ct)
    {
        if (userId is null) return null;
        var user = await db.PanelUsers.AsNoTracking().SingleOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null) return null;
        return new MeResponse(From(user), await WorkspaceStore.GetAsync(db, ct));
    }
}
