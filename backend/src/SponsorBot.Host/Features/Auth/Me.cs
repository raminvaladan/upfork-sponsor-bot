using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Accounts;
using SponsorBot.Core.Workspace;
using SponsorBot.Data;
using SponsorBot.Host.Features.Workspace;

namespace SponsorBot.Host.Features.Auth;

/// <summary>
/// What the signed-in user may do, worked out once on the server so the panel shows only what works: run everything
/// (<see cref="Manage"/>), handle content, orders and posts (<see cref="Operate"/>), see more than the Overview and
/// Statistics (<see cref="Staff"/>), and change workspace-wide settings (<see cref="Everything"/>: an owner or admin
/// without bot limits).
/// </summary>
public sealed record MePermissions(bool Manage, bool Operate, bool Staff, bool Everything)
{
    public static MePermissions For(PanelUser user)
    {
        var unlimited = user.BotIds.Length == 0;
        return new MePermissions(Access.CanManage(user.Role), Access.CanOperate(user.Role), Access.IsStaff(user.Role),
            Access.CanManage(user.Role) && unlimited);
    }
}

public sealed record MeUser(Guid Id, string Name, string Email, PanelRole Role, Guid[] Bots, bool TwoStep, MePermissions Can);

/// <summary>Who is signed in and which workspace they're in: the first thing the panel loads.</summary>
public sealed record MeResponse(MeUser User, WorkspaceSettings Workspace)
{
    public static MeUser From(PanelUser user) =>
        new(user.Id, user.Name, user.Email, user.Role, user.BotIds, user.TotpEnabledAt is not null, MePermissions.For(user));

    public static async Task<MeResponse?> LoadAsync(SponsorBotDbContext db, Guid? userId, CancellationToken ct)
    {
        if (userId is null) return null;
        var user = await db.PanelUsers.AsNoTracking().SingleOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null) return null;
        return new MeResponse(From(user), await WorkspaceStore.GetAsync(db, ct));
    }
}
