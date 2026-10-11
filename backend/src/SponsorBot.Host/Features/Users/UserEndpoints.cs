using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Library;
using SponsorBot.Core.Queue;
using SponsorBot.Data;
using SponsorBot.Host.Features.Overview;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.Users;

public sealed record UserRow(Guid BotId, string BotUsername, long UserId, string FirstName, string? LastName, string? Username,
    string? Language, bool Premium, DateTimeOffset FirstSeenAt, DateTimeOffset LastSeenAt, string? FirstSource, string? Source,
    int Starts, DateTimeOffset? BlockedAt, DateTimeOffset? BannedAt);

public sealed record UserCounts(int All, int New, int Active, int Blocked, int Banned);

public sealed record UsersPage(IReadOnlyList<UserRow> Users, int Total, int Page, int PageSize, UserCounts Counts);

public sealed record ProfileNumbers(int Deliveries, int Contents, int GatesPassed, int ChannelJoins, int SponsorJoins,
    int ActiveDays, int Orders, Money Paid);

public sealed record TakenRow(Guid ContentId, string Title, string? Code, string? Source, DateTimeOffset At, bool Removed);

public sealed record JoinRow(Guid ChannelId, string Title, string? Username, DateTimeOffset At);

public sealed record SponsorJoinRow(Guid CampaignId, string Name, string ChatTitle, DateTimeOffset JoinedAt, DateTimeOffset? LeftAt, string Via);

public sealed record OrderRef(Guid Id, long Number, string CardName, OrderStatus Status, decimal Total, decimal Paid, DateTimeOffset CreatedAt,
    PayCoin Coin);

public sealed record OtherBot(Guid BotId, string Username, DateTimeOffset FirstSeenAt, DateTimeOffset? BlockedAt, DateTimeOffset? BannedAt);

public sealed record UserProfile(UserRow User, string? BanReason, string? BannedBy, ProfileNumbers Numbers,
    IReadOnlyList<DayCount> Activity, IReadOnlyList<TakenRow> Content, IReadOnlyList<JoinRow> Channels,
    IReadOnlyList<SponsorJoinRow> Campaigns, IReadOnlyList<OrderRef> Orders, IReadOnlyList<OtherBot> OtherBots);

public sealed record BanInput(string? Reason, bool Everywhere);

public sealed record MessageInput(string? Text);

/// <summary>
/// The Users pages: everyone who started a bot, searchable, and a profile per person (where they came from, what they
/// took, what they joined, what they ordered, when they were around), with ban, unban and a one-off message.
/// </summary>
public static class UserEndpoints
{
    public const int PageSize = 50;

    /// <summary>A person's own message from the owner: Telegram HTML with their first name.</summary>
    public static readonly TextSpec MessageSpec =
        new("owner_message", "Message", "", TextFormat.Html, 4096, "", ["first_name"]);

    public static void MapUsers(this RouteGroupBuilder api)
    {
        var manage = WorkspaceEndpoints.ManagePolicy;
        var users = api.MapGroup("/users");

        users.MapGet("/", ListAsync);
        users.MapGet("/{botId:guid}/{userId:long}", ProfileAsync);

        users.MapPost("/{botId:guid}/{userId:long}/ban", async (Guid botId, long userId, BanInput input, SponsorBotDbContext db,
            HttpContext http, TimeProvider clock, CancellationToken ct) =>
        {
            var reason = string.IsNullOrWhiteSpace(input.Reason) ? null : input.Reason.Trim();
            if (reason is { Length: > 300 })
                return ApiResults.Invalid(new Dictionary<string, string> { ["reason"] = Words.T("Keep the reason under 300 characters.",
                    "دلیل کمتر از 300 کاراکتر باشد.") });
            if (!await db.BotUsers.AnyAsync(u => u.BotId == botId && u.UserId == userId, ct)) return NotFound();
            var now = clock.GetUtcNow();
            var by = http.User.UserId();
            var changed = await db.BotUsers.Where(u => u.UserId == userId && (input.Everywhere || u.BotId == botId))
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.BannedAt, now).SetProperty(u => u.BanReason, reason)
                    .SetProperty(u => u.BannedBy, by), ct);
            Audit.Add(db, http, clock, "user.ban", target: userId.ToString(), data: new { botId, input.Everywhere, reason, bots = changed });
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }).RequireAuthorization(manage);

        users.MapPost("/{botId:guid}/{userId:long}/unban", async (Guid botId, long userId, BanInput input, SponsorBotDbContext db,
            HttpContext http, TimeProvider clock, CancellationToken ct) =>
        {
            if (!await db.BotUsers.AnyAsync(u => u.BotId == botId && u.UserId == userId, ct)) return NotFound();
            var changed = await db.BotUsers.Where(u => u.UserId == userId && (input.Everywhere || u.BotId == botId))
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.BannedAt, (DateTimeOffset?)null)
                    .SetProperty(u => u.BanReason, (string?)null).SetProperty(u => u.BannedBy, (Guid?)null), ct);
            Audit.Add(db, http, clock, "user.unban", target: userId.ToString(), data: new { botId, input.Everywhere, bots = changed });
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }).RequireAuthorization(manage);

        users.MapPost("/{botId:guid}/{userId:long}/message", async (Guid botId, long userId, MessageInput input,
            SponsorBotDbContext db, Outbox outbox, HttpContext http, TimeProvider clock, CancellationToken ct) =>
        {
            var user = await db.BotUsers.AsNoTracking().SingleOrDefaultAsync(u => u.BotId == botId && u.UserId == userId, ct);
            if (user is null) return NotFound();
            if (MessageTexts.Check(MessageSpec, input.Text) is { } problem)
                return ApiResults.Invalid(new Dictionary<string, string> { ["text"] = problem });
            if (user.BlockedAt is not null)
                return ApiResults.Error(StatusCodes.Status409Conflict, "blocked", Words.T($"{user.FirstName} blocked the bot, so nothing can reach them.",
                    $"{user.FirstName} ربات را مسدود کرده، پس هیچ پیامی به او نمی‌رسد."));
            if (await db.Bots.AsNoTracking().Where(b => b.Id == botId).Select(b => b.Status).SingleAsync(ct) != BotStatus.Active)
                return ApiResults.Error(StatusCodes.Status409Conflict, "bot_paused", Words.T("The bot isn't running, so it can't send anything.",
                    "ربات اجرا نمی‌شود، پس نمی‌تواند چیزی بفرستد."));
            var html = MessageTexts.Render(MessageSpec, input.Text!, new Dictionary<string, string?> { ["first_name"] = user.FirstName });
            outbox.SendHtml(botId, userId, html, OutboxPriority.Shop, "owner-message");
            Audit.Add(db, http, clock, "user.message", target: userId.ToString(), data: new { botId, length = html.Length });
            await db.SaveChangesAsync(ct);
            await outbox.FlushAsync(ct);
            return Results.NoContent();
        }).RequireAuthorization(manage).RequireRateLimiting(Policies.SensitiveLimit);
    }

    private static IResult NotFound() =>
        ApiResults.Error(StatusCodes.Status404NotFound, "not_found", Words.T("That person isn't among this bot's users.",
            "این شخص جزو کاربران این ربات نیست."));

    /// <summary>The tag of the link that first brought someone ("post1" from "Ab3dEf7h-post1"), if it was a tagged content link.</summary>
    public static string? SourceOf(string? firstSource) =>
        ContentRules.TryParseLink(firstSource, out _, out var tag) ? tag : null;

    private static async Task<IResult> ListAsync(Guid? bot, string? q, string? filter, string? sort, int? page,
        SponsorBotDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var week = now.AddDays(-7);
        var scoped = db.BotUsers.AsNoTracking().Where(u => bot == null || u.BotId == bot);
        var counts = await scoped.GroupBy(_ => 1).Select(g => new UserCounts(
            g.Count(),
            g.Count(u => u.FirstSeenAt >= week),
            g.Count(u => u.LastSeenAt >= week),
            g.Count(u => u.BlockedAt != null),
            g.Count(u => u.BannedAt != null))).SingleOrDefaultAsync(ct) ?? new UserCounts(0, 0, 0, 0, 0);

        var query = filter switch
        {
            "new" => scoped.Where(u => u.FirstSeenAt >= week),
            "active" => scoped.Where(u => u.LastSeenAt >= week),
            "blocked" => scoped.Where(u => u.BlockedAt != null),
            "banned" => scoped.Where(u => u.BannedAt != null),
            _ => scoped,
        };
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            if (long.TryParse(term, out var id))
            {
                query = query.Where(u => u.UserId == id);
            }
            else
            {
                var handle = term.TrimStart('@');
                var like = "%" + handle.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
                query = term.StartsWith('@')
                    ? query.Where(u => u.Username != null && EF.Functions.ILike(u.Username, like))
                    : query.Where(u => EF.Functions.ILike(u.FirstName + " " + (u.LastName ?? ""), like) ||
                                       (u.Username != null && EF.Functions.ILike(u.Username, like)));
            }
        }

        var total = await query.CountAsync(ct);
        var ordered = sort switch
        {
            "seen" => query.OrderByDescending(u => u.LastSeenAt).ThenBy(u => u.UserId),
            "name" => query.OrderBy(u => u.FirstName).ThenBy(u => u.LastName).ThenBy(u => u.UserId),
            _ => query.OrderByDescending(u => u.FirstSeenAt).ThenBy(u => u.UserId),
        };
        var current = Math.Max(1, page ?? 1);
        var rows = await (from u in ordered.Skip((current - 1) * PageSize).Take(PageSize)
                          join b in db.Bots.AsNoTracking() on u.BotId equals b.Id
                          select new { User = u, b.Username }).ToListAsync(ct);
        return Results.Ok(new UsersPage(rows.Select(r => Row(r.User, r.Username)).ToList(), total, current, PageSize, counts));
    }

    public static UserRow Row(BotUser u, string botUsername) => new(u.BotId, botUsername, u.UserId, u.FirstName, u.LastName,
        u.Username, u.LanguageCode, u.IsPremium, u.FirstSeenAt, u.LastSeenAt, u.FirstSource, SourceOf(u.FirstSource), u.Starts,
        u.BlockedAt, u.BannedAt);

    private static async Task<IResult> ProfileAsync(Guid botId, long userId, SponsorBotDbContext db, TimeProvider clock,
        CancellationToken ct)
    {
        var user = await db.BotUsers.AsNoTracking().SingleOrDefaultAsync(u => u.BotId == botId && u.UserId == userId, ct);
        if (user is null) return NotFound();
        var bot = await db.Bots.AsNoTracking().SingleAsync(b => b.Id == botId, ct);
        var bannedBy = user.BannedBy is { } by
            ? await db.PanelUsers.AsNoTracking().Where(p => p.Id == by).Select(p => p.Name).SingleOrDefaultAsync(ct)
            : null;

        var deliveries = db.Deliveries.AsNoTracking().Where(d => d.BotId == botId && d.UserId == userId);
        var taken = await (from d in deliveries.OrderByDescending(d => d.CreatedAt).Take(50)
                           join c in db.Contents.AsNoTracking() on d.ContentId equals c.Id into found
                           from c in found.DefaultIfEmpty()
                           select new TakenRow(d.ContentId, c != null ? c.Title : Words.T("Removed content",
                               "محتوای حذف‌شده"), c != null ? c.Code : null,
                               d.Source, d.CreatedAt, c == null)).ToListAsync(ct);
        var joins = db.ChannelJoins.AsNoTracking().Where(j => j.BotId == botId && j.UserId == userId);
        var channels = await (from j in joins.OrderByDescending(j => j.At).Take(50)
                              join c in db.Channels.AsNoTracking() on j.ChannelId equals c.Id
                              select new JoinRow(c.Id, c.Title, c.Username, j.At)).ToListAsync(ct);
        var sponsorJoins = db.CampaignJoins.AsNoTracking().Where(j => j.BotId == botId && j.UserId == userId);
        var campaigns = await (from j in sponsorJoins.OrderByDescending(j => j.JoinedAt).Take(50)
                               join c in db.Campaigns.AsNoTracking() on j.CampaignId equals c.Id
                               select new SponsorJoinRow(c.Id, c.Name, c.ChatTitle, j.JoinedAt, j.LeftAt, j.Via)).ToListAsync(ct);
        var orders = await db.AdOrders.AsNoTracking()
            .Where(o => o.BotId == botId && o.UserId == userId && o.Status != OrderStatus.Draft)
            .OrderByDescending(o => o.CreatedAt).Take(50)
            .Select(o => new OrderRef(o.Id, o.Number, o.CardName, o.Status, o.Total, o.Paid, o.CreatedAt, o.Coin)).ToListAsync(ct);
        var others = await (from u in db.BotUsers.AsNoTracking()
                            join b in db.Bots.AsNoTracking() on u.BotId equals b.Id
                            where u.UserId == userId && u.BotId != botId
                            orderby u.FirstSeenAt
                            select new OtherBot(b.Id, b.Username, u.FirstSeenAt, u.BlockedAt, u.BannedAt)).ToListAsync(ct);

        // Active days: the roll-up's, and the live events since (statistics, phase 9).
        var zone = (await WorkspaceStore.GetAsync(db, ct)).TimeZone;
        var today = WorkspaceClock.Today(zone, clock.GetUtcNow());
        var first = today.AddDays(-29);
        var since = WorkspaceClock.StartOf(zone, first);
        var rolled = await db.UserDays.AsNoTracking().Where(d => d.BotId == botId && d.UserId == userId && d.Day >= first)
            .Select(d => d.Day).ToListAsync(ct);
        var live = await db.Database.SqlQuery<DateOnly>($"""
            SELECT DISTINCT (at AT TIME ZONE {zone})::date AS "Value" FROM stat_events
            WHERE bot_id = {botId} AND user_id = {userId} AND kind = 'active' AND at >= {since}
            """).ToListAsync(ct);
        var activeDays = rolled.Concat(live).ToHashSet();
        var allDays = await db.UserDays.AsNoTracking().CountAsync(d => d.BotId == botId && d.UserId == userId, ct);
        var activity = Enumerable.Range(0, 30).Select(i => first.AddDays(i))
            .Select(day => new DayCount(day, activeDays.Contains(day) ? 1 : 0)).ToList();

        var numbers = new ProfileNumbers(
            await deliveries.CountAsync(ct),
            await deliveries.Select(d => d.ContentId).Distinct().CountAsync(ct),
            await db.Gates.AsNoTracking().CountAsync(g => g.BotId == botId && g.UserId == userId && g.PassedAt != null, ct),
            await joins.CountAsync(ct),
            await sponsorJoins.CountAsync(ct),
            allDays + live.Except(rolled).Count(),
            orders.Count,
            // What they paid, per coin as they paid it.
            Money.Sum(await db.AdPayments.AsNoTracking().Where(p => p.BotId == botId && p.UserId == userId && p.State == PaymentState.Credited)
                .GroupBy(p => p.Coin).Select(g => new { Coin = g.Key, Amount = g.Sum(p => p.CoinAmount) }).ToListAsync(ct),
                g => g.Coin, g => g.Amount));

        return Results.Ok(new UserProfile(Row(user, bot.Username), user.BanReason, bannedBy, numbers, activity, taken, channels,
            campaigns, orders, others));
    }
}
