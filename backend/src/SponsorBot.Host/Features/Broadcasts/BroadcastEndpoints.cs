using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Broadcasts;
using SponsorBot.Data;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.Broadcasts;

public sealed record BroadcastInput(string? Name, Guid[]? Bots, Segment? Segment, string? Text, List<BroadcastButton>? Buttons,
    bool Protect, bool Silent, int? Rate);

public sealed record AudienceInput(Guid[]? Bots, Segment? Segment);

public sealed record SendInput(DateTimeOffset? At);

public sealed record TestInput(Guid BotId, long UserId);

public sealed record BroadcastBot(Guid Id, string Username, bool Running);

public sealed record BroadcastRow(Guid Id, string Name, BroadcastStatus Status, IReadOnlyList<BroadcastBot> Bots, string? Text,
    string? MediaKind, Segment Segment, int Audience, int Sent, int Failed, int Blocked, int Skipped, int Rate,
    DateTimeOffset? ScheduledAt, DateTimeOffset? StartedAt, DateTimeOffset? PausedAt, DateTimeOffset? FinishedAt,
    string? Problem, long? OrderNumber, Guid? OrderId, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt);

public sealed record MediaInfo(string Kind, string ContentType, string FileName, int Bytes);

public sealed record RecipientCounts(int Waiting, int Queued, int Sent, int Failed, int Blocked, int Skipped, int Cancelled);

public sealed record BotProgress(Guid BotId, string Username, int Audience, int Sent);

public sealed record BroadcastDetail(BroadcastRow Broadcast, IReadOnlyList<BroadcastButton> Buttons, bool Protect, bool Silent,
    MediaInfo? Media, RecipientCounts Progress, IReadOnlyList<BotProgress> PerBot);

/// <summary>Broadcasts: drafts, the audience a segment reaches, media, sending now or later, and following one live.</summary>
public static class BroadcastEndpoints
{
    public static void MapBroadcasts(this RouteGroupBuilder api)
    {
        var manage = WorkspaceEndpoints.ManagePolicy;
        var broadcasts = api.MapGroup("/broadcasts");

        broadcasts.MapGet("/", async (string? status, Guid? bot, SponsorBotDbContext db, CancellationToken ct) =>
        {
            var query = db.Broadcasts.AsNoTracking().Where(b => bot == null || b.BotIds.Contains(bot.Value));
            query = status switch
            {
                "active" => query.Where(b => b.Status == BroadcastStatus.Sending || b.Status == BroadcastStatus.Paused),
                "scheduled" => query.Where(b => b.Status == BroadcastStatus.Scheduled),
                "drafts" => query.Where(b => b.Status == BroadcastStatus.Draft),
                "done" => query.Where(b => b.Status == BroadcastStatus.Done || b.Status == BroadcastStatus.Cancelled),
                _ => query,
            };
            var rows = await query.OrderByDescending(b => b.CreatedAt).Take(200).ToListAsync(ct);
            return Results.Ok(await RowsAsync(db, rows, ct));
        });

        broadcasts.MapGet("/{id:guid}", (Guid id, SponsorBotDbContext db, CancellationToken ct) => DetailAsync(id, db, ct));

        broadcasts.MapPost("/audience", async (AudienceInput input, BroadcastService service, SponsorBotDbContext db, CancellationToken ct) =>
        {
            var segment = input.Segment ?? Segment.Everyone;
            if (BroadcastRules.CheckSegment(segment) is { } problem)
                return ApiResults.Invalid(new Dictionary<string, string> { ["segment"] = problem });
            // Only bots this member may see count (the count is raw SQL, outside the model's filters).
            var asked = (input.Bots ?? []).Distinct().ToArray();
            var bots = await db.Bots.Where(b => asked.Contains(b.Id)).Select(b => b.Id).ToArrayAsync(ct);
            var perBot = new List<object>();
            foreach (var bot in bots)
                perBot.Add(new { botId = bot, count = await service.CountAsync([bot], segment, ct) });
            return Results.Ok(new { count = await service.CountAsync(bots, segment, ct), perBot });
        });

        broadcasts.MapPost("/", async (BroadcastInput input, SponsorBotDbContext db, HttpContext http, TimeProvider clock,
            CancellationToken ct) =>
        {
            var now = clock.GetUtcNow();
            var broadcast = new Broadcast { Name = "", Status = BroadcastStatus.Draft, CreatedBy = http.User.UserId(), CreatedAt = now, UpdatedAt = now };
            if (await ApplyAsync(broadcast, input, db, hasMedia: false, ct) is { } invalid) return invalid;
            db.Broadcasts.Add(broadcast);
            Audit.Add(db, http, clock, "broadcast.create", target: broadcast.Id.ToString(), data: new { broadcast.Name });
            await db.SaveChangesAsync(ct);
            return await DetailAsync(broadcast.Id, db, ct);
        }).RequireAuthorization(manage);

        broadcasts.MapPut("/{id:guid}", async (Guid id, BroadcastInput input, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) =>
        {
            var broadcast = await db.Broadcasts.SingleOrDefaultAsync(b => b.Id == id, ct);
            if (broadcast is null) return NotFound();
            if (!broadcast.IsEditable || broadcast.AdRunId is not null) return Locked();
            if (await ApplyAsync(broadcast, input, db, broadcast.MediaKind is not null, ct) is { } invalid) return invalid;
            broadcast.UpdatedAt = clock.GetUtcNow();
            await db.SaveChangesAsync(ct);
            return await DetailAsync(id, db, ct);
        }).RequireAuthorization(manage);

        broadcasts.MapPost("/{id:guid}/media", async (Guid id, HttpRequest request, SponsorBotDbContext db, TimeProvider clock,
            CancellationToken ct) =>
        {
            var broadcast = await db.Broadcasts.SingleOrDefaultAsync(b => b.Id == id, ct);
            if (broadcast is null) return NotFound();
            if (!broadcast.IsEditable || broadcast.AdRunId is not null) return Locked();
            if (!request.HasFormContentType) return MediaProblem(Words.T("Send the file as a form upload.",
                "فایل را به صورت فرم آپلود بفرستید."));
            var form = await request.ReadFormAsync(ct);
            if (form.Files.GetFile("file") is not { } file) return MediaProblem(Words.T("Pick a picture, video or GIF.",
                "یک تصویر، ویدیو یا GIF انتخاب کنید."));
            var (kind, problem) = BroadcastRules.CheckMedia(file.ContentType, file.Length);
            if (problem is not null) return MediaProblem(problem);
            // A caption is shorter than a message: the text has to fit it.
            if (!string.IsNullOrWhiteSpace(broadcast.Text) && BroadcastRules.CheckText(broadcast.Text, hasMedia: true) is { } tooLong)
                return MediaProblem(Words.T($"With a picture or video the text becomes its caption. {tooLong}",
                    $"با تصویر یا ویدیو، متن کپشن آن می‌شود. {tooLong}"));

            using var buffer = new MemoryStream();
            await file.CopyToAsync(buffer, ct);
            var media = await db.BroadcastMedia.SingleOrDefaultAsync(m => m.BroadcastId == id, ct);
            if (media is null)
            {
                media = new BroadcastMedia { BroadcastId = id, Data = [], ContentType = "", FileName = "" };
                db.BroadcastMedia.Add(media);
            }
            media.Data = buffer.ToArray();
            media.ContentType = file.ContentType;
            media.FileName = SafeName(file.FileName, kind!);
            media.FileIds = "{}";
            broadcast.MediaKind = kind;
            broadcast.UpdatedAt = clock.GetUtcNow();
            await db.SaveChangesAsync(ct);
            return await DetailAsync(id, db, ct);
        }).RequireAuthorization(manage);

        broadcasts.MapDelete("/{id:guid}/media", async (Guid id, SponsorBotDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            var broadcast = await db.Broadcasts.SingleOrDefaultAsync(b => b.Id == id, ct);
            if (broadcast is null) return NotFound();
            if (!broadcast.IsEditable || broadcast.AdRunId is not null) return Locked();
            await db.BroadcastMedia.Where(m => m.BroadcastId == id).ExecuteDeleteAsync(ct);
            broadcast.MediaKind = null;
            broadcast.UpdatedAt = clock.GetUtcNow();
            await db.SaveChangesAsync(ct);
            return await DetailAsync(id, db, ct);
        }).RequireAuthorization(manage);

        broadcasts.MapGet("/{id:guid}/media", async (Guid id, SponsorBotDbContext db, HttpContext http, CancellationToken ct) =>
        {
            var media = await db.BroadcastMedia.AsNoTracking().SingleOrDefaultAsync(m => m.BroadcastId == id, ct);
            if (media is null) return Results.NotFound();
            http.Response.Headers.CacheControl = "private, no-cache";
            return Results.File(media.Data, media.ContentType, enableRangeProcessing: true);
        });

        broadcasts.MapPost("/{id:guid}/send", async (Guid id, SendInput input, BroadcastService service, SponsorBotDbContext db,
            HttpContext http, TimeProvider clock, CancellationToken ct) =>
        {
            var broadcast = await db.Broadcasts.SingleOrDefaultAsync(b => b.Id == id, ct);
            if (broadcast is null) return NotFound();
            if (!broadcast.IsEditable || broadcast.AdRunId is not null) return Locked();
            if (ReadyProblem(broadcast) is { } notReady)
                return ApiResults.Error(StatusCodes.Status409Conflict, "not_ready", notReady);
            var now = clock.GetUtcNow();
            if (input.At is { } at && at > now.AddMinutes(1))
            {
                if (at > now.AddDays(366))
                    return ApiResults.Invalid(new Dictionary<string, string> { ["at"] = Words.T("Pick a time within a year.",
                        "زمانی تا یک سال آینده انتخاب کنید.") });
                broadcast.Status = BroadcastStatus.Scheduled;
                broadcast.ScheduledAt = at;
                broadcast.UpdatedAt = now;
                Audit.Add(db, http, clock, "broadcast.schedule", target: id.ToString(), data: new { broadcast.Name, at });
                await db.SaveChangesAsync(ct);
                return await DetailAsync(id, db, ct);
            }
            broadcast.ScheduledAt = now;
            Audit.Add(db, http, clock, "broadcast.send", target: id.ToString(), data: new { broadcast.Name });
            await db.SaveChangesAsync(ct);
            if (await service.StartAsync(broadcast, ct) is { } problem)
                return ApiResults.Error(StatusCodes.Status409Conflict, "not_running", problem);
            return await DetailAsync(id, db, ct);
        }).RequireAuthorization(manage);

        broadcasts.MapPost("/{id:guid}/unschedule", (Guid id, SponsorBotDbContext db, HttpContext http, TimeProvider clock,
            CancellationToken ct) => Act(id, db, http, clock, "broadcast.unschedule", b => b.Status == BroadcastStatus.Scheduled && b.AdRunId is null,
            b =>
            {
                b.Status = BroadcastStatus.Draft;
                b.ScheduledAt = null;
                b.UpdatedAt = clock.GetUtcNow();
                return Task.CompletedTask;
            }, ct)).RequireAuthorization(manage);

        broadcasts.MapPost("/{id:guid}/pause", (Guid id, BroadcastService service, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) => Act(id, db, http, clock, "broadcast.pause",
            b => b.Status == BroadcastStatus.Sending, b => service.PauseAsync(b, null, ct), ct)).RequireAuthorization(manage);

        broadcasts.MapPost("/{id:guid}/resume", (Guid id, BroadcastService service, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) => Act(id, db, http, clock, "broadcast.resume",
            b => b.Status == BroadcastStatus.Paused, async b =>
            {
                // Paused before it could start (its bots weren't running): starting is what's left to do.
                if (b.StartedAt is null)
                {
                    if (await service.StartAsync(b, ct) is { } problem) await service.PauseAsync(b, problem, ct);
                }
                else await service.ResumeAsync(b, ct);
            }, ct)).RequireAuthorization(manage);

        broadcasts.MapPost("/{id:guid}/cancel", (Guid id, BroadcastService service, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) => Act(id, db, http, clock, "broadcast.cancel",
            b => !b.IsOver && b.Status != BroadcastStatus.Draft, b => service.CancelAsync(b, ct), ct)).RequireAuthorization(manage);

        broadcasts.MapPost("/{id:guid}/test", async (Guid id, TestInput input, BroadcastService service, SponsorBotDbContext db,
            HttpContext http, TimeProvider clock, CancellationToken ct) =>
        {
            var broadcast = await db.Broadcasts.SingleOrDefaultAsync(b => b.Id == id, ct);
            if (broadcast is null) return NotFound();
            if (ReadyProblem(broadcast) is { } notReady)
                return ApiResults.Error(StatusCodes.Status409Conflict, "not_ready", notReady);
            var person = await db.BotUsers.AsNoTracking().SingleOrDefaultAsync(u => u.BotId == input.BotId && u.UserId == input.UserId, ct);
            if (person is null)
                return ApiResults.Invalid(new Dictionary<string, string> { ["userId"] = Words.T("Pick someone who started this bot.",
                    "کسی را انتخاب کنید که این ربات را استارت کرده است.") });
            if (person.BlockedAt is not null)
                return ApiResults.Invalid(new Dictionary<string, string> { ["userId"] = Words.T($"{person.FirstName} blocked the bot.",
                    $"{person.FirstName} ربات را مسدود کرده است.") });
            await service.SendTestAsync(broadcast, input.BotId, input.UserId, person.FirstName, ct);
            Audit.Add(db, http, clock, "broadcast.test", target: id.ToString(), data: new { input.BotId, input.UserId });
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }).RequireAuthorization(manage).RequireRateLimiting(Policies.SensitiveLimit);

        broadcasts.MapPost("/{id:guid}/duplicate", async (Guid id, SponsorBotDbContext db, HttpContext http, TimeProvider clock,
            CancellationToken ct) =>
        {
            var source = await db.Broadcasts.AsNoTracking().SingleOrDefaultAsync(b => b.Id == id, ct);
            if (source is null) return NotFound();
            if (source.AdRunId is not null) return Locked();
            var now = clock.GetUtcNow();
            var copy = new Broadcast
            {
                Name = source.Name.Length + 7 > BroadcastRules.MaxNameLength ? source.Name : Words.T($"{source.Name} (copy)",
                    $"{source.Name} (کپی)"),
                Status = BroadcastStatus.Draft, BotIds = source.BotIds, Segment = source.Segment, Text = source.Text,
                MediaKind = source.MediaKind, Buttons = source.Buttons, Protect = source.Protect, Silent = source.Silent,
                Rate = source.Rate, CreatedBy = http.User.UserId(), CreatedAt = now, UpdatedAt = now,
            };
            db.Broadcasts.Add(copy);
            if (await db.BroadcastMedia.AsNoTracking().SingleOrDefaultAsync(m => m.BroadcastId == id, ct) is { } media)
                db.BroadcastMedia.Add(new BroadcastMedia
                {
                    BroadcastId = copy.Id, Data = media.Data, ContentType = media.ContentType, FileName = media.FileName,
                    FileIds = media.FileIds,
                });
            Audit.Add(db, http, clock, "broadcast.duplicate", target: copy.Id.ToString(), data: new { from = id });
            await db.SaveChangesAsync(ct);
            return await DetailAsync(copy.Id, db, ct);
        }).RequireAuthorization(manage);

        broadcasts.MapDelete("/{id:guid}", async (Guid id, SponsorBotDbContext db, HttpContext http, TimeProvider clock,
            CancellationToken ct) =>
        {
            var broadcast = await db.Broadcasts.SingleOrDefaultAsync(b => b.Id == id, ct);
            if (broadcast is null) return NotFound();
            if (broadcast.Status is BroadcastStatus.Sending or BroadcastStatus.Paused || broadcast.AdRunId is not null)
                return ApiResults.Error(StatusCodes.Status409Conflict, "busy", Words.T("Cancel it first; ad shop broadcasts stay with their order.",
                    "اول آن را لغو کنید؛ ارسال‌های همگانی فروشگاه تبلیغات با سفارششان می‌مانند."));
            db.Broadcasts.Remove(broadcast);
            Audit.Add(db, http, clock, "broadcast.delete", target: id.ToString(), data: new { broadcast.Name });
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }).RequireAuthorization(manage);
    }

    /// <summary>Checks the input and copies it onto the broadcast; returns the error to answer with, or null.</summary>
    private static async Task<IResult?> ApplyAsync(Broadcast broadcast, BroadcastInput input, SponsorBotDbContext db, bool hasMedia,
        CancellationToken ct)
    {
        var bots = (input.Bots ?? []).Distinct().ToArray();
        var known = await db.Bots.AsNoTracking().Where(b => bots.Contains(b.Id)).Select(b => b.Id).ToListAsync(ct);
        var segment = input.Segment ?? Segment.Everyone;
        var errors = new FieldErrors()
            .Check("name", BroadcastRules.CheckName(input.Name))
            .Check("bots", bots.Length == 0 ? Words.T("Pick at least one bot.",
                "دست‌کم یک ربات انتخاب کنید.") : known.Count != bots.Length ? Words.T("One of those bots is gone.",
                "یکی از آن ربات‌ها دیگر وجود ندارد.") : null)
            .Check("segment", BroadcastRules.CheckSegment(segment))
            .Check("text", string.IsNullOrWhiteSpace(input.Text) ? null : BroadcastRules.CheckText(input.Text, hasMedia))
            .Check("buttons", BroadcastRules.CheckButtons(input.Buttons))
            .Check("rate", BroadcastRules.CheckRate(input.Rate ?? BroadcastRules.DefaultRate));
        if (errors.Any) return errors.ToResult();

        broadcast.Name = input.Name!.Trim();
        broadcast.BotIds = bots;
        broadcast.Segment = BroadcastService.WriteSegment(segment with
        {
            Sources = segment.Sources?.Distinct().ToArray(),
            Languages = segment.Languages?.Select(l => l.ToLowerInvariant()).Distinct().ToArray(),
            ContentIds = segment.ContentIds?.Distinct().ToArray(),
        });
        broadcast.Text = string.IsNullOrWhiteSpace(input.Text) ? null : input.Text;
        broadcast.Buttons = BroadcastService.WriteButtons((input.Buttons ?? []).Select(b => new BroadcastButton(b.Text.Trim(), b.Url.Trim())));
        broadcast.Protect = input.Protect;
        broadcast.Silent = input.Silent;
        broadcast.Rate = input.Rate ?? BroadcastRules.DefaultRate;
        return null;
    }

    /// <summary>What a broadcast still lacks before it can go out, or null.</summary>
    private static string? ReadyProblem(Broadcast broadcast) =>
        broadcast.AdRunId is not null ? null :
        string.IsNullOrWhiteSpace(broadcast.Text) && broadcast.MediaKind is null ? Words.T("Write the message, or add a picture or video, first.",
            "اول پیام را بنویسید، یا عکس یا ویدیویی اضافه کنید.") :
        broadcast.BotIds.Length == 0 ? Words.T("Pick at least one bot first.", "اول دست‌کم یک ربات انتخاب کنید.") : null;

    private static async Task<IResult> Act(Guid id, SponsorBotDbContext db, HttpContext http, TimeProvider clock, string action,
        Func<Broadcast, bool> allowed, Func<Broadcast, Task> run, CancellationToken ct)
    {
        var broadcast = await db.Broadcasts.SingleOrDefaultAsync(b => b.Id == id, ct);
        if (broadcast is null) return NotFound();
        if (!allowed(broadcast))
            return ApiResults.Error(StatusCodes.Status409Conflict, "wrong_state", Words.T("It changed meanwhile. Look again.",
                "در این فاصله تغییر کرده است. دوباره نگاه کنید."));
        await run(broadcast);
        Audit.Add(db, http, clock, action, target: id.ToString(), data: new { broadcast.Name });
        await db.SaveChangesAsync(ct);
        return await DetailAsync(id, db, ct);
    }

    private static async Task<List<BroadcastRow>> RowsAsync(SponsorBotDbContext db, List<Broadcast> rows, CancellationToken ct)
    {
        var bots = await db.Bots.AsNoTracking().ToDictionaryAsync(b => b.Id, ct);
        var runIds = rows.Where(r => r.AdRunId is not null).Select(r => r.AdRunId!.Value).ToList();
        var orders = await db.AdRuns.AsNoTracking().Where(r => runIds.Contains(r.Id)).ToDictionaryAsync(r => r.Id, r => r.OrderId, ct);
        return rows.Select(b => new BroadcastRow(b.Id, b.Name, b.Status,
            b.BotIds.Where(bots.ContainsKey).Select(id => new BroadcastBot(id, bots[id].Username,
                bots[id].Status == Core.Bots.BotStatus.Active)).ToList(),
            b.Text, b.MediaKind, BroadcastService.ReadSegment(b.Segment), b.Audience, b.Sent, b.Failed, b.Blocked, b.Skipped, b.Rate,
            b.ScheduledAt, b.StartedAt, b.PausedAt, b.FinishedAt, Stored.Show(b.Problem), b.OrderNumber,
            b.AdRunId is { } run && orders.TryGetValue(run, out var order) ? order : null, b.CreatedAt, b.UpdatedAt)).ToList();
    }

    private static async Task<IResult> DetailAsync(Guid id, SponsorBotDbContext db, CancellationToken ct)
    {
        var broadcast = await db.Broadcasts.AsNoTracking().SingleOrDefaultAsync(b => b.Id == id, ct);
        if (broadcast is null) return NotFound();
        var row = (await RowsAsync(db, [broadcast], ct))[0];
        var media = await db.BroadcastMedia.AsNoTracking().Where(m => m.BroadcastId == id)
            .Select(m => new { m.ContentType, m.FileName, Bytes = m.Data.Length }).SingleOrDefaultAsync(ct);
        var states = await db.BroadcastRecipients.AsNoTracking().Where(r => r.BroadcastId == id)
            .GroupBy(r => r.State).Select(g => new { State = g.Key, Count = g.Count() }).ToDictionaryAsync(g => g.State, g => g.Count, ct);
        int Of(RecipientState state) => states.GetValueOrDefault(state);
        var perBot = await (from r in db.BroadcastRecipients.AsNoTracking().Where(r => r.BroadcastId == id)
                            group r by r.BotId into g
                            select new { BotId = g.Key, Audience = g.Count(), Sent = g.Count(r => r.State == RecipientState.Sent) })
            .ToListAsync(ct);
        return Results.Ok(new BroadcastDetail(row, BroadcastService.ReadButtons(broadcast.Buttons), broadcast.Protect, broadcast.Silent,
            media is null || broadcast.MediaKind is null ? null : new MediaInfo(broadcast.MediaKind, media.ContentType, media.FileName, media.Bytes),
            new RecipientCounts(Of(RecipientState.Waiting), Of(RecipientState.Queued), Of(RecipientState.Sent), Of(RecipientState.Failed),
                Of(RecipientState.Blocked), Of(RecipientState.Skipped), Of(RecipientState.Cancelled)),
            perBot.Select(p => new BotProgress(p.BotId, row.Bots.FirstOrDefault(b => b.Id == p.BotId)?.Username ?? Words.T("removed bot",
                "ربات حذف‌شده"),
                p.Audience, p.Sent)).ToList()));
    }

    /// <summary>A file name Telegram shows and a header can carry: letters, digits, dot, dash and underscore.</summary>
    public static string SafeName(string? name, string kind)
    {
        var extension = kind switch { "video" => ".mp4", "animation" => ".gif", _ => ".jpg" };
        var stem = global::System.Text.RegularExpressions.Regex.Replace(Path.GetFileNameWithoutExtension(name ?? ""), "[^A-Za-z0-9._-]+", "_").Trim('_');
        var ext = Path.GetExtension(name ?? "").ToLowerInvariant();
        if (ext is not (".jpg" or ".jpeg" or ".png" or ".webp" or ".mp4" or ".gif")) ext = extension;
        return (stem.Length == 0 ? kind : stem.Length > 60 ? stem[..60] : stem) + ext;
    }

    private static IResult NotFound() =>
        ApiResults.Error(StatusCodes.Status404NotFound, "not_found", Words.T("That broadcast doesn't exist any more.",
            "این ارسال همگانی دیگر وجود ندارد."));

    private static IResult Locked() =>
        ApiResults.Error(StatusCodes.Status409Conflict, "locked", Words.T("It has started, so it can't be changed. Duplicate it to send it again.",
            "شروع شده، پس تغییر نمی‌کند. برای ارسال دوباره، تکثیرش کنید."));

    private static IResult MediaProblem(string problem) =>
        ApiResults.Invalid(new Dictionary<string, string> { ["file"] = problem });
}
