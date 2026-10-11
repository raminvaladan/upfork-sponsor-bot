using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Accounts;
using SponsorBot.Data;
using SponsorBot.Host.Features.Account;
using SponsorBot.Host.Features.Auth;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.Team;

public sealed record BotRef(Guid Id, string Username);

public sealed record MemberRow(Guid Id, string Name, string Email, PanelRole Role, IReadOnlyList<BotRef> Bots, bool TwoStep,
    int Sessions, DateTimeOffset CreatedAt, DateTimeOffset? LastSignInAt, DateTimeOffset? LockedUntil, bool You, bool CanChange);

public sealed record InviteRow(Guid Id, string Email, PanelRole Role, IReadOnlyList<BotRef> Bots, DateTimeOffset CreatedAt,
    DateTimeOffset ExpiresAt, string? InvitedBy);

public sealed record TeamResponse(IReadOnlyList<MemberRow> Members, IReadOnlyList<InviteRow> Invites);

public sealed record InviteInput(string? Email, PanelRole? Role, Guid[]? Bots);

public sealed record MemberInput(PanelRole? Role, Guid[]? Bots);

/// <summary>An invite just made: its token is shown this once and only its hash is kept.</summary>
public sealed record InviteCreated(InviteRow Invite, string Token);

public sealed record JoinInfo(string Email, PanelRole Role, string Workspace, string? InvitedBy);

public sealed record JoinInput(string? Token, string? Name, string? Password);

/// <summary>
/// The team: who can sign in to this panel, with which role and bots. People join through an invite link (no e-mail
/// is sent: the owner passes the link on); the owner can change anyone else, an admin operators and viewers. Changes
/// count at once, because every request reads the role afresh. Removing someone, or resetting their two-step sign-in,
/// signs them out everywhere.
/// </summary>
public static class TeamEndpoints
{
    public const string JoinLimit = "join";

    public static void MapTeam(this RouteGroupBuilder api)
    {
        var full = WorkspaceEndpoints.FullPolicy;
        var team = api.MapGroup("/team").RequireAuthorization(full);

        team.MapGet("/", async (HttpContext http, SponsorBotDbContext db, TimeProvider clock, CancellationToken ct) =>
            Results.Ok(await LoadAsync(http, db, clock, ct)));

        team.MapPost("/invites", async (InviteInput input, HttpContext http, SponsorBotDbContext db, TimeProvider clock,
            CancellationToken ct) =>
        {
            var actor = http.User.Role()!.Value;
            var email = input.Email?.Trim();
            var normalized = email is null ? "" : PanelUser.Normalize(email);
            var bots = (input.Bots ?? []).Distinct().ToArray();
            var known = await db.Bots.Where(b => bots.Contains(b.Id)).CountAsync(ct);
            var errors = new FieldErrors()
                .Check("email", EmailRules.Check(email) ??
                    (await db.PanelUsers.AnyAsync(u => u.NormalizedEmail == normalized, ct) ? Words.T("Someone on the team already uses this address.",
                        "کسی در تیم از این آدرس استفاده می‌کند.") : null))
                .Check("role", input.Role is not { } role ? Words.T("Pick a role.", "یک نقش انتخاب کنید.") :
                    !Access.CanManageMember(actor, role) ? Words.T("Only the owner can invite admins.",
                        "فقط مالک می‌تواند مدیر دعوت کند.") : null)
                .Check("bots", known != bots.Length ? Words.T("One of those bots is gone.",
                    "یکی از آن ربات‌ها دیگر وجود ندارد.") : null);
            if (errors.Any) return errors.ToResult();

            var now = clock.GetUtcNow();
            // A new invite for the same address replaces any it still has open.
            await db.TeamInvites.Where(i => i.NormalizedEmail == normalized && i.UsedAt == null).ExecuteDeleteAsync(ct);
            var token = TeamInvite.NewToken();
            var invite = new TeamInvite
            {
                TokenHash = TeamInvite.Hash(token), Email = email!, NormalizedEmail = normalized, Role = input.Role!.Value, BotIds = bots,
                CreatedBy = http.User.UserId(), CreatedAt = now, ExpiresAt = now + TeamInvite.Lifetime,
            };
            db.TeamInvites.Add(invite);
            Audit.Add(db, http, clock, "team.invite", target: email, data: new { invite.Role, bots });
            await db.SaveChangesAsync(ct);
            var row = (await InvitesAsync(db, now, ct)).Single(i => i.Id == invite.Id);
            return Results.Ok(new InviteCreated(row, token));
        });

        team.MapDelete("/invites/{id:guid}", async (Guid id, HttpContext http, SponsorBotDbContext db, TimeProvider clock,
            CancellationToken ct) =>
        {
            var invite = await db.TeamInvites.SingleOrDefaultAsync(i => i.Id == id && i.UsedAt == null, ct);
            if (invite is null) return ApiResults.Error(StatusCodes.Status404NotFound, "not_found", Words.T("That invite was used or withdrawn already.",
                "این دعوت قبلاً استفاده یا پس گرفته شده است."));
            if (!Access.CanManageMember(http.User.Role()!.Value, invite.Role)) return Forbidden();
            db.TeamInvites.Remove(invite);
            Audit.Add(db, http, clock, "team.invite-withdrawn", target: invite.Email);
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });

        team.MapPut("/{id:guid}", async (Guid id, MemberInput input, HttpContext http, SponsorBotDbContext db, TimeProvider clock,
            CancellationToken ct) =>
        {
            if (await ChangeableAsync(id, http, db, ct) is not { } member) return Forbidden();
            var bots = (input.Bots ?? []).Distinct().ToArray();
            var known = await db.Bots.Where(b => bots.Contains(b.Id)).CountAsync(ct);
            var errors = new FieldErrors()
                .Check("role", input.Role is not { } role ? Words.T("Pick a role.", "یک نقش انتخاب کنید.") :
                    !Access.CanManageMember(http.User.Role()!.Value, role) ? Words.T("Only the owner can make someone an admin.",
                        "فقط مالک می‌تواند کسی را مدیر کند.") : null)
                .Check("bots", known != bots.Length ? Words.T("One of those bots is gone.",
                    "یکی از آن ربات‌ها دیگر وجود ندارد.") : null);
            if (errors.Any) return errors.ToResult();
            var before = new { member.Role, Bots = member.BotIds };
            member.Role = input.Role!.Value;
            member.BotIds = bots;
            Audit.Add(db, http, clock, "team.change", target: member.Email, data: new { before, after = new { member.Role, Bots = bots } });
            await db.SaveChangesAsync(ct);
            return Results.Ok(await LoadAsync(http, db, clock, ct));
        });

        team.MapDelete("/{id:guid}", async (Guid id, HttpContext http, SponsorBotDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            if (await ChangeableAsync(id, http, db, ct) is not { } member) return Forbidden();
            db.PanelUsers.Remove(member); // their sessions and recovery codes go with them
            Audit.Add(db, http, clock, "team.remove", target: member.Email, data: new { member.Name, member.Role });
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });

        team.MapPost("/{id:guid}/sign-out", async (Guid id, HttpContext http, SponsorBotDbContext db, TimeProvider clock,
            CancellationToken ct) =>
        {
            if (await ChangeableAsync(id, http, db, ct) is not { } member) return Forbidden();
            var ended = await SessionCookie.RevokeAsync(db, member.Id, clock.GetUtcNow(), ct: ct);
            Audit.Add(db, http, clock, "team.sign-out", target: member.Email, data: new { sessions = ended });
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { ended });
        });

        // A lost phone: two-step sign-in goes off (they turn it on again with a new key) and they're signed out.
        team.MapPost("/{id:guid}/two-step/reset", async (Guid id, HttpContext http, SponsorBotDbContext db, TwoStep twoStep,
            TimeProvider clock, CancellationToken ct) =>
        {
            if (await ChangeableAsync(id, http, db, ct) is not { } member) return Forbidden();
            await twoStep.TurnOffAsync(member.Id, ct);
            await SessionCookie.RevokeAsync(db, member.Id, clock.GetUtcNow(), ct: ct);
            Audit.Add(db, http, clock, "team.two-step-reset", target: member.Email);
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });

        // Joining: anyone with the link, rate limited.
        var join = api.MapGroup("/join").AllowAnonymous().RequireRateLimiting(JoinLimit);

        join.MapGet("/{token}", async (string token, SponsorBotDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            if (await OpenInviteAsync(db, token, clock.GetUtcNow(), ct) is not { } invite) return Expired();
            var by = invite.CreatedBy is { } who ? await db.PanelUsers.Where(u => u.Id == who).Select(u => u.Name).SingleOrDefaultAsync(ct) : null;
            return Results.Ok(new JoinInfo(invite.Email, invite.Role, (await WorkspaceStore.GetAsync(db, ct)).Name, by));
        });

        join.MapPost("/", async (JoinInput input, HttpContext http, SponsorBotDbContext db, IPasswordHasher<PanelUser> hasher,
            TimeProvider clock, CancellationToken ct) =>
        {
            var now = clock.GetUtcNow();
            if (await OpenInviteAsync(db, input.Token, now, ct) is not { } invite) return Expired();
            var errors = new FieldErrors()
                .Check("name", string.IsNullOrWhiteSpace(input.Name) ? Words.T("Enter your name.", "نامتان را وارد کنید.") :
                    input.Name.Trim().Length > 80 ? Words.T("Keep it under 80 characters.", "کمتر از 80 کاراکتر باشد.") : null)
                .Check("password", PasswordRules.Check(input.Password, invite.Email));
            if (errors.Any) return errors.ToResult();
            if (await db.PanelUsers.AnyAsync(u => u.NormalizedEmail == invite.NormalizedEmail, ct))
                return ApiResults.Error(StatusCodes.Status409Conflict, "taken", Words.T("Someone already joined with this address. Sign in instead.",
                    "کسی قبلاً با این آدرس عضو شده است. به جای آن وارد شوید."));

            // Used once: a second click finds it used.
            if (await db.TeamInvites.Where(i => i.Id == invite.Id && i.UsedAt == null)
                    .ExecuteUpdateAsync(s => s.SetProperty(i => i.UsedAt, now), ct) == 0)
                return Expired();
            var user = new PanelUser
            {
                Email = invite.Email, NormalizedEmail = invite.NormalizedEmail, Name = input.Name!.Trim(), PasswordHash = "",
                Role = invite.Role, BotIds = invite.BotIds, InvitedBy = invite.CreatedBy, CreatedAt = now, LastSignInAt = now,
            };
            user.PasswordHash = hasher.HashPassword(user, input.Password!);
            db.PanelUsers.Add(user);
            Audit.Add(db, http, clock, "team.joined", user.Id, target: user.Email, data: new { user.Role, invitedBy = invite.CreatedBy });
            await db.SaveChangesAsync(ct);
            await SessionCookie.SignInAsync(http, db, user, remember: true, now);
            return Results.Ok(await MeResponse.LoadAsync(db, user.Id, ct));
        });
    }

    private static async Task<TeamInvite?> OpenInviteAsync(SponsorBotDbContext db, string? token, DateTimeOffset now, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(token) || token.Length > 100) return null;
        var hash = TeamInvite.Hash(token);
        return await db.TeamInvites.AsNoTracking().SingleOrDefaultAsync(i => i.TokenHash == hash && i.UsedAt == null && i.ExpiresAt > now, ct);
    }

    /// <summary>A member the signed-in user may change: not themselves, and within what their role allows.</summary>
    private static async Task<PanelUser?> ChangeableAsync(Guid id, HttpContext http, SponsorBotDbContext db, CancellationToken ct)
    {
        if (id == http.User.UserId()) return null;
        var member = await db.PanelUsers.SingleOrDefaultAsync(u => u.Id == id, ct);
        return member is not null && Access.CanManageMember(http.User.Role()!.Value, member.Role) ? member : null;
    }

    private static async Task<TeamResponse> LoadAsync(HttpContext http, SponsorBotDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var me = http.User.UserId();
        var actor = http.User.Role()!.Value;
        var bots = await db.Bots.AsNoTracking().ToDictionaryAsync(b => b.Id, b => b.Username, ct);
        var sessions = await db.PanelSessions.AsNoTracking().Where(s => s.RevokedAt == null && s.ExpiresAt > now)
            .GroupBy(s => s.UserId).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(g => g.Key, g => g.Count, ct);
        var members = await db.PanelUsers.AsNoTracking().OrderBy(u => u.Role).ThenBy(u => u.CreatedAt).ToListAsync(ct);
        return new TeamResponse(
            members.Select(u => new MemberRow(u.Id, u.Name, u.Email, u.Role, Refs(u.BotIds, bots), u.TotpEnabledAt is not null,
                sessions.GetValueOrDefault(u.Id), u.CreatedAt, u.LastSignInAt, u.LockedUntil > now ? u.LockedUntil : null, u.Id == me,
                u.Id != me && Access.CanManageMember(actor, u.Role))).ToList(),
            await InvitesAsync(db, now, ct));
    }

    private static async Task<List<InviteRow>> InvitesAsync(SponsorBotDbContext db, DateTimeOffset now, CancellationToken ct)
    {
        var bots = await db.Bots.AsNoTracking().ToDictionaryAsync(b => b.Id, b => b.Username, ct);
        var names = await db.PanelUsers.AsNoTracking().ToDictionaryAsync(u => u.Id, u => u.Name, ct);
        var invites = await db.TeamInvites.AsNoTracking().Where(i => i.UsedAt == null && i.ExpiresAt > now)
            .OrderByDescending(i => i.CreatedAt).ToListAsync(ct);
        return invites.Select(i => new InviteRow(i.Id, i.Email, i.Role, Refs(i.BotIds, bots), i.CreatedAt, i.ExpiresAt,
            i.CreatedBy is { } by ? names.GetValueOrDefault(by) : null)).ToList();
    }

    private static List<BotRef> Refs(Guid[] ids, Dictionary<Guid, string> bots) =>
        ids.Where(bots.ContainsKey).Select(id => new BotRef(id, bots[id])).ToList();

    private static IResult Forbidden() =>
        ApiResults.Error(StatusCodes.Status403Forbidden, "forbidden", Words.T("You can't change this member: only the owner manages admins, and nobody changes themselves here.",
            "نمی‌توانید این عضو را تغییر دهید: فقط مالک مدیرها را مدیریت می‌کند، و هیچ‌کس اینجا خودش را تغییر نمی‌دهد."));

    private static IResult Expired() =>
        ApiResults.Error(StatusCodes.Status404NotFound, "invite_expired", Words.T("This invite has expired or was used. Ask for a new one.",
            "این دعوت منقضی شده یا استفاده شده است. یک دعوت تازه بخواهید."));
}
