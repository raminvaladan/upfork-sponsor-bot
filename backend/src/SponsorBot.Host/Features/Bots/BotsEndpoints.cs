using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Queue;
using SponsorBot.Data;
using SponsorBot.Host.Features.AdShop;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;
using SponsorBot.Telegram;

namespace SponsorBot.Host.Features.Bots;

public sealed record BotSummary(Guid Id, long TelegramId, string Username, string Name, BotMode Mode, Lang Language,
    BotStatus Status, string? StatusDetail, string TokenHint, bool HasPhoto, int Users, int NewToday, int Blocked,
    DateTimeOffset? LastUpdateAt, DateTimeOffset CreatedAt);

/// <summary>
/// The bots, whether webhooks are possible here (PublicUrl set), and whether this server talks to a simulated
/// Telegram (development), in which case the panel offers demo tokens.
/// </summary>
public sealed record BotList(IReadOnlyList<BotSummary> Bots, bool WebhookAvailable, bool FakeTelegram);

public sealed record QueueCounts(int InboxPending, int InboxDead, int OutboxPending, int OutboxFailed, int SentToday);

public sealed record RecentUser(long UserId, string Name, string? Username, string? FirstSource, DateTimeOffset FirstSeenAt,
    DateTimeOffset LastSeenAt, bool Blocked);

public sealed record ChatRow(long ChatId, string Type, string? Title, string? Username, string BotStatus,
    bool CanInviteUsers, bool CanPostMessages, DateTimeOffset UpdatedAt);

public sealed record BotDetail(BotSummary Bot, string? WebhookUrl, bool WebhookAvailable, QueueCounts Queue,
    IReadOnlyList<RecentUser> RecentUsers, IReadOnlyList<ChatRow> Chats);

public sealed record WebhookReport(string Url, bool Matches, int PendingUpdateCount, DateTimeOffset? LastErrorAt,
    string? LastErrorMessage, string? IpAddress);

public sealed record LeaseReport(string Worker, DateTimeOffset ExpiresAt, bool Alive);

public sealed record BotHealthReport(DateTimeOffset CheckedAt, bool Reachable, string? Error, WebhookReport? Webhook,
    LeaseReport? Sender, LeaseReport? Poller);

public sealed record TokenRequest(string? Token);

public sealed record ConnectRequest(string? Token, BotMode? Mode, Lang? Language);

public sealed record ModeRequest(BotMode? Mode);

public sealed record LanguageRequest(Lang? Language);

public static class BotsEndpoints
{
    public static void MapBots(this RouteGroupBuilder api)
    {
        var bots = api.MapGroup("/bots");
        var manage = WorkspaceEndpoints.ManagePolicy;

        bots.MapGet("/", ListAsync);
        // A bot's page lists its newest people: more than a viewer sees. The list and photos serve the bot picker.
        bots.MapGet("/{id:guid}", DetailAsync).RequireAuthorization(WorkspaceEndpoints.StaffPolicy);
        bots.MapGet("/{id:guid}/health", HealthAsync).RequireAuthorization(WorkspaceEndpoints.StaffPolicy);
        bots.MapGet("/{id:guid}/photo", PhotoAsync);

        bots.MapPost("/inspect", async (TokenRequest request, BotService service, CancellationToken ct) =>
            await Run(async () =>
            {
                var me = await service.InspectAsync(request.Token, ct);
                return Results.Ok(new
                {
                    telegramId = me.Id,
                    username = me.Username,
                    name = me.LastName is null ? me.FirstName : $"{me.FirstName} {me.LastName}",
                    alreadyConnected = await service.IsConnectedAsync(me.Id, ct),
                });
            })).RequireAuthorization(WorkspaceEndpoints.FullPolicy);

        bots.MapPost("/", async (ConnectRequest request, BotService service, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) => await Run(async () =>
        {
            var bot = await service.ConnectAsync(request.Token, request.Mode ?? BotMode.Polling, request.Language ?? Lang.En, ct);
            Audit.Add(db, http, clock, "bot.connect", target: bot.Id.ToString(), data: new { bot.Username, bot.Mode, bot.Language });
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { id = bot.Id });
        })).RequireAuthorization(WorkspaceEndpoints.FullPolicy);

        bots.MapPut("/{id:guid}/mode", (Guid id, ModeRequest request, BotService service, SponsorBotDbContext db,
            HttpContext http, TimeProvider clock, CancellationToken ct) =>
            Act(id, db, http, clock, "bot.mode", bot => service.SetModeAsync(bot, request.Mode ?? bot.Mode, ct), ct))
            .RequireAuthorization(manage);

        // The bot's language: the defaults of the texts it says (those its owner rewrote stay), the dates and lists in
        // them, and its menu.
        bots.MapPut("/{id:guid}/language", async (Guid id, LanguageRequest request, SponsorBotDbContext db, AdCommands commands,
            Outbox outbox, HttpContext http, TimeProvider clock, CancellationToken ct) =>
        {
            var bot = await db.Bots.SingleOrDefaultAsync(b => b.Id == id, ct);
            if (bot is null) return NotFound();
            if (request.Language is not { } language)
                return ApiResults.Invalid(new Dictionary<string, string> { ["language"] = Words.T("Pick a language.",
                    "یک زبان انتخاب کنید.") });
            if (bot.Language != language)
            {
                bot.Language = language;
                bot.UpdatedAt = clock.GetUtcNow();
                Audit.Add(db, http, clock, "bot.language", target: id.ToString(), data: new { bot.Username, Language = language });
                await db.SaveChangesAsync(ct);
                await commands.SyncAsync([id], ct, clearIdle: false);
                await db.SaveChangesAsync(ct);
                await outbox.FlushAsync(ct);
            }
            return Results.Ok((await SummariesAsync(db, clock, id, ct)).Single());
        }).RequireAuthorization(manage);

        // Every bot at once: switching the panel's language takes the bots' default texts along (rewritten ones stay).
        bots.MapPut("/language", async (LanguageRequest request, SponsorBotDbContext db, AdCommands commands, Outbox outbox,
            HttpContext http, TimeProvider clock, CancellationToken ct) =>
        {
            if (request.Language is not { } language)
                return ApiResults.Invalid(new Dictionary<string, string> { ["language"] = Words.T("Pick a language.",
                    "یک زبان انتخاب کنید.") });
            var changed = await db.Bots.Where(b => b.Language != language).ToListAsync(ct);
            if (changed.Count > 0)
            {
                var now = clock.GetUtcNow();
                foreach (var bot in changed)
                {
                    bot.Language = language;
                    bot.UpdatedAt = now;
                }
                Audit.Add(db, http, clock, "bot.language", data: new { Bots = changed.Select(b => b.Username).ToList(), Language = language });
                await db.SaveChangesAsync(ct);
                await commands.SyncAsync(changed.Select(b => b.Id).ToList(), ct, clearIdle: false);
                await db.SaveChangesAsync(ct);
                await outbox.FlushAsync(ct);
            }
            return Results.Ok(new { changed = changed.Count });
        }).RequireAuthorization(manage);

        bots.MapPost("/{id:guid}/pause", (Guid id, BotService service, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) =>
            Act(id, db, http, clock, "bot.pause", bot => service.PauseAsync(bot, ct), ct)).RequireAuthorization(manage);

        bots.MapPost("/{id:guid}/resume", (Guid id, BotService service, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) =>
            Act(id, db, http, clock, "bot.resume", bot => service.ResumeAsync(bot, ct), ct)).RequireAuthorization(manage);

        bots.MapPost("/{id:guid}/refresh", (Guid id, BotService service, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) =>
            Act(id, db, http, clock, "bot.refresh", bot => service.RefreshAsync(bot, ct), ct)).RequireAuthorization(manage);

        bots.MapPut("/{id:guid}/token", (Guid id, TokenRequest request, BotService service, SponsorBotDbContext db,
            HttpContext http, TimeProvider clock, CancellationToken ct) =>
            Act(id, db, http, clock, "bot.token", bot => service.ReplaceTokenAsync(bot, request.Token, ct), ct))
            .RequireAuthorization(manage);

        bots.MapPost("/{id:guid}/retry-failed", async (Guid id, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) =>
        {
            var now = clock.GetUtcNow();
            var retried = await db.Inbox
                .Where(i => i.BotId == id && i.Status == InboxStatus.Dead)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(i => i.Status, InboxStatus.Pending)
                    .SetProperty(i => i.Attempts, 0)
                    .SetProperty(i => i.NextAttemptAt, now)
                    .SetProperty(i => i.Error, (string?)null), ct);
            Audit.Add(db, http, clock, "bot.retry-failed", target: id.ToString(), data: new { retried });
            await db.SaveChangesAsync(ct);
            await db.Database.ExecuteSqlAsync($"SELECT pg_notify({Signals.Inbox}, '')", ct);
            return Results.Ok(new { retried });
        }).RequireAuthorization(manage);

        bots.MapDelete("/{id:guid}", async (Guid id, BotService service, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) =>
        {
            var bot = await db.Bots.SingleOrDefaultAsync(b => b.Id == id, ct);
            if (bot is null) return NotFound();
            await service.RemoveAsync(bot, ct);
            Audit.Add(db, http, clock, "bot.remove", target: id.ToString(), data: new { bot.Username });
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }).RequireAuthorization(WorkspaceEndpoints.FullPolicy);
    }

    private static async Task<IResult> ListAsync(SponsorBotDbContext db, BotService service, TelegramOptions telegram,
        TimeProvider clock, CancellationToken ct)
    {
        var summaries = await SummariesAsync(db, clock, null, ct);
        return Results.Ok(new BotList(summaries, service.PublicUrl is not null, telegram.UseFake));
    }

    private static async Task<IResult> DetailAsync(Guid id, SponsorBotDbContext db, BotService service,
        TimeProvider clock, CancellationToken ct)
    {
        var summary = (await SummariesAsync(db, clock, id, ct)).SingleOrDefault();
        if (summary is null) return NotFound();

        var workspace = await WorkspaceStore.GetAsync(db, ct);
        var today = WorkspaceClock.StartOfDay(workspace.TimeZone, clock.GetUtcNow());
        var inbox = await db.Inbox.Where(i => i.BotId == id)
            .GroupBy(i => i.Status).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);
        var outbox = await db.Outbox.Where(o => o.BotId == id)
            .GroupBy(o => o.Status).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);
        var sentToday = await db.Outbox.CountAsync(o => o.BotId == id && o.Status == OutboxStatus.Sent && o.SentAt >= today, ct);

        var queue = new QueueCounts(
            inbox.Where(x => x.Key is InboxStatus.Pending or InboxStatus.Processing).Sum(x => x.Count),
            inbox.Where(x => x.Key == InboxStatus.Dead).Sum(x => x.Count),
            outbox.Where(x => x.Key == OutboxStatus.Pending).Sum(x => x.Count),
            outbox.Where(x => x.Key == OutboxStatus.Failed).Sum(x => x.Count),
            sentToday);

        var recent = await db.BotUsers.AsNoTracking().Where(u => u.BotId == id)
            .OrderByDescending(u => u.FirstSeenAt).Take(12)
            .Select(u => new RecentUser(u.UserId, u.LastName == null ? u.FirstName : u.FirstName + " " + u.LastName,
                u.Username, u.FirstSource, u.FirstSeenAt, u.LastSeenAt, u.BlockedAt != null))
            .ToListAsync(ct);

        var chats = await db.BotChats.AsNoTracking().Where(c => c.BotId == id)
            .OrderByDescending(c => c.UpdatedAt)
            .Select(c => new ChatRow(c.ChatId, c.Type, c.Title, c.Username, c.BotStatus, c.CanInviteUsers,
                c.CanPostMessages, c.UpdatedAt))
            .ToListAsync(ct);

        return Results.Ok(new BotDetail(summary, summary.Mode == BotMode.Webhook ? service.WebhookUrlFor(id) : null,
            service.PublicUrl is not null, queue, recent, chats));
    }

    private static async Task<IResult> HealthAsync(Guid id, SponsorBotDbContext db, BotService service, LeaseStore leases,
        TimeProvider clock, CancellationToken ct)
    {
        var bot = await db.Bots.AsNoTracking().SingleOrDefaultAsync(b => b.Id == id, ct);
        if (bot is null) return NotFound();

        var now = clock.GetUtcNow();
        LeaseReport? Lease((string Owner, DateTimeOffset ExpiresAt)? lease) =>
            lease is { } l ? new LeaseReport(l.Owner.Split(':')[0], l.ExpiresAt, l.ExpiresAt > now) : null;
        var sender = Lease(await leases.PeekAsync(BotRunner.SendLease(id), ct));
        var poller = bot.Mode == BotMode.Polling ? Lease(await leases.PeekAsync(BotRunner.PollLease(id), ct)) : null;

        if (bot.Status == BotStatus.TokenInvalid)
            return Results.Ok(new BotHealthReport(now, false, bot.StatusDetail ?? Words.T("Telegram refused the token.",
                "تلگرام توکن را نپذیرفت."), null, sender, poller));

        try
        {
            var info = await service.WebhookInfoAsync(bot, ct);
            var expected = service.WebhookUrlFor(id);
            var webhook = new WebhookReport(info.Url,
                bot.Mode == BotMode.Webhook ? info.Url == expected : string.IsNullOrEmpty(info.Url),
                info.PendingUpdateCount,
                info.LastErrorDate is { } t ? DateTimeOffset.FromUnixTimeSeconds(t) : null,
                info.LastErrorMessage, info.IpAddress);
            return Results.Ok(new BotHealthReport(now, true, null, webhook, sender, poller));
        }
        catch (BotProblem problem)
        {
            return Results.Ok(new BotHealthReport(now, false, problem.Message, null, sender, poller));
        }
    }

    private static async Task<IResult> PhotoAsync(Guid id, SponsorBotDbContext db, HttpContext http, CancellationToken ct)
    {
        var photo = await db.BotPhotos.AsNoTracking().SingleOrDefaultAsync(p => p.BotId == id, ct);
        if (photo is null) return Results.NotFound();
        http.Response.Headers.CacheControl = "private, max-age=300";
        return Results.File(photo.Data, photo.ContentType, lastModified: photo.UpdatedAt);
    }

    /// <summary>One row per bot with its counts, for the list and the detail page.</summary>
    internal static async Task<List<BotSummary>> SummariesAsync(SponsorBotDbContext db, TimeProvider clock, Guid? only,
        CancellationToken ct)
    {
        var workspace = await WorkspaceStore.GetAsync(db, ct);
        var today = WorkspaceClock.StartOfDay(workspace.TimeZone, clock.GetUtcNow());

        var bots = await db.Bots.AsNoTracking().Where(b => only == null || b.Id == only)
            .OrderBy(b => b.CreatedAt).ToListAsync(ct);
        var ids = bots.Select(b => b.Id).ToList();

        var users = await db.BotUsers.Where(u => ids.Contains(u.BotId)).GroupBy(u => u.BotId)
            .Select(g => new
            {
                BotId = g.Key,
                Total = g.Count(),
                New = g.Count(u => u.FirstSeenAt >= today),
                Blocked = g.Count(u => u.BlockedAt != null),
            })
            .ToDictionaryAsync(x => x.BotId, ct);
        var lastUpdates = await db.Inbox.Where(i => ids.Contains(i.BotId)).GroupBy(i => i.BotId)
            .Select(g => new { BotId = g.Key, Last = g.Max(i => i.ReceivedAt) })
            .ToDictionaryAsync(x => x.BotId, x => (DateTimeOffset?)x.Last, ct);
        var photos = await db.BotPhotos.Where(p => ids.Contains(p.BotId)).Select(p => p.BotId).ToListAsync(ct);

        return bots.Select(b =>
        {
            users.TryGetValue(b.Id, out var u);
            return new BotSummary(b.Id, b.TelegramId, b.Username, b.Name, b.Mode, b.Language, b.Status, b.StatusDetail, b.TokenHint,
                photos.Contains(b.Id), u?.Total ?? 0, u?.New ?? 0, u?.Blocked ?? 0,
                lastUpdates.GetValueOrDefault(b.Id), b.CreatedAt);
        }).ToList();
    }

    /// <summary>Loads the bot, runs an action, writes the audit entry, and answers with the fresh summary.</summary>
    private static async Task<IResult> Act(Guid id, SponsorBotDbContext db, HttpContext http, TimeProvider clock,
        string action, Func<Bot, Task> run, CancellationToken ct) => await Run(async () =>
    {
        var bot = await db.Bots.SingleOrDefaultAsync(b => b.Id == id, ct);
        if (bot is null) return NotFound();
        await run(bot);
        Audit.Add(db, http, clock, action, target: id.ToString(), data: new { bot.Username, bot.Mode, bot.Status });
        await db.SaveChangesAsync(ct);
        return Results.Ok((await SummariesAsync(db, clock, id, ct)).Single());
    });

    /// <summary>Runs an action, turning a <see cref="BotProblem"/> into the panel's error shape.</summary>
    internal static async Task<IResult> Run(Func<Task<IResult>> action)
    {
        try
        {
            return await action();
        }
        catch (BotProblem problem) when (problem.Field is not null)
        {
            return Results.Json(new ApiError(problem.Code, problem.Message,
                new Dictionary<string, string> { [problem.Field] = problem.Message }), statusCode: problem.Status);
        }
        catch (BotProblem problem)
        {
            return ApiResults.Error(problem.Status, problem.Code, problem.Message);
        }
    }

    private static IResult NotFound() =>
        ApiResults.Error(StatusCodes.Status404NotFound, "not_found", Words.T("That bot isn't connected any more.",
            "این ربات دیگر وصل نیست."));
}
