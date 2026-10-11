using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using NpgsqlTypes;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Broadcasts;
using SponsorBot.Core.Queue;
using SponsorBot.Data;
using SponsorBot.Host.Features.AdShop;
using SponsorBot.Host.Features.Gate;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Host.Infrastructure;
using SponsorBot.Telegram;

namespace SponsorBot.Host.Features.Broadcasts;

/// <summary>
/// Runs broadcasts. When one starts, its audience is worked out once (each person once, through the first of its bots
/// they use); then each tick hands the next few people to each bot's send queue, at most <see cref="Broadcast.Rate"/>
/// a second and never more than three seconds' worth waiting there, at broadcast priority, so replies to people using
/// the bot always go first. What the queue did is read back into each person's state and the broadcast's counts.
/// Pausing holds what's queued; cancelling drops it. A picture or video is uploaded with the first message through
/// each bot, and the rest use the file id Telegram gave back.
/// </summary>
public sealed class BroadcastService(SponsorBotDbContext db, Outbox outbox, BotProfiles profiles, TimeProvider clock,
    ILogger<BroadcastService> logger)
{
    public const string Purpose = "broadcast";
    public const string TestPurpose = "broadcast-test";

    /// <summary>Stands in for {first_name} in the queued template; replaced per person, escaped, as rows are queued.</summary>
    private const string Sentinel = "__sb_first_name__";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static Segment ReadSegment(string json) => JsonSerializer.Deserialize<Segment>(json, Json) ?? Segment.Everyone;

    public static string WriteSegment(Segment segment) => JsonSerializer.Serialize(segment, Json);

    public static List<BroadcastButton> ReadButtons(string json) => JsonSerializer.Deserialize<List<BroadcastButton>>(json, Json) ?? [];

    public static string WriteButtons(IEnumerable<BroadcastButton> buttons) => JsonSerializer.Serialize(buttons, Json);

    // ── The audience ────────────────────────────────────────────────────────────────────────────────────────────

    /// <summary>
    /// People of the bots in @bots a segment takes in: never blocked, never banned. (No braces in here: EF formats raw
    /// SQL, so a regex's {6,16} would turn into a parameter.)
    /// </summary>
    private const string Audience = """
        u.bot_id = ANY(@bots) AND u.blocked_at IS NULL AND u.banned_at IS NULL
          AND (@joined::timestamptz IS NULL OR u.first_seen_at >= @joined::timestamptz)
          AND (@active::timestamptz IS NULL OR u.last_seen_at >= @active::timestamptz)
          AND (@inactive::timestamptz IS NULL OR u.last_seen_at < @inactive::timestamptz)
          AND (cardinality(@langs::text[]) = 0 OR lower(split_part(COALESCE(u.language_code, ''), '-', 1)) = ANY(@langs::text[]))
          AND (NOT @premium OR u.is_premium)
          AND (cardinality(@sources::text[]) = 0
               OR COALESCE(substring(u.first_source FROM '^[A-Za-z0-9]+-([A-Za-z0-9_]+)$'), '') = ANY(@sources::text[]))
          AND (cardinality(@contents::uuid[]) = 0 OR EXISTS (
               SELECT 1 FROM deliveries d WHERE d.bot_id = u.bot_id AND d.user_id = u.user_id AND d.content_id = ANY(@contents::uuid[])))
        """;

    private static readonly string CountSql = $"""
        SELECT count(DISTINCT u.user_id)::int AS "Value" FROM bot_users u WHERE {Audience}
        """;

    private static readonly string MaterializeSql = $"""
        INSERT INTO broadcast_recipients (broadcast_id, bot_id, user_id, state)
        SELECT @b, u.bot_id, u.user_id, 'Waiting' FROM bot_users u
        WHERE {Audience}
          AND NOT EXISTS (SELECT 1 FROM broadcast_recipients r WHERE r.broadcast_id = @b AND r.user_id = u.user_id)
        ON CONFLICT DO NOTHING
        """;

    private object[] SegmentParameters(Guid[] bots, Segment segment, params NpgsqlParameter[] extra)
    {
        var now = clock.GetUtcNow();
        DateTimeOffset? Ago(int? days) => days is { } d ? now.AddDays(-d) : null;
        var list = new List<NpgsqlParameter>
        {
            new("bots", NpgsqlDbType.Array | NpgsqlDbType.Uuid) { Value = bots },
            new("joined", NpgsqlDbType.TimestampTz) { Value = (object?)Ago(segment.JoinedWithinDays) ?? DBNull.Value },
            new("active", NpgsqlDbType.TimestampTz) { Value = (object?)Ago(segment.ActiveWithinDays) ?? DBNull.Value },
            new("inactive", NpgsqlDbType.TimestampTz) { Value = (object?)Ago(segment.InactiveForDays) ?? DBNull.Value },
            new("langs", NpgsqlDbType.Array | NpgsqlDbType.Text) { Value = (segment.Languages ?? []).Select(l => l.ToLowerInvariant()).ToArray() },
            new("premium", NpgsqlDbType.Boolean) { Value = segment.PremiumOnly },
            new("sources", NpgsqlDbType.Array | NpgsqlDbType.Text) { Value = segment.Sources ?? [] },
            new("contents", NpgsqlDbType.Array | NpgsqlDbType.Uuid) { Value = segment.ContentIds ?? [] },
        };
        list.AddRange(extra);
        return list.ToArray<object>();
    }

    /// <summary>How many people a broadcast to these bots and this segment would reach right now, each once.</summary>
    public async Task<int> CountAsync(Guid[] bots, Segment segment, CancellationToken ct) =>
        bots.Length == 0 ? 0 : (await db.Database.SqlQueryRaw<int>(CountSql, SegmentParameters(bots, segment)).ToListAsync(ct)).Single();

    // ── Starting, pausing, resuming, cancelling ─────────────────────────────────────────────────────────────────

    /// <summary>
    /// Works out the audience (through the bots that are running, in the order they were picked) and starts sending.
    /// Returns what stops it, or null.
    /// </summary>
    public async Task<string?> StartAsync(Broadcast broadcast, CancellationToken ct)
    {
        var running = await db.Bots.AsNoTracking().Where(b => broadcast.BotIds.Contains(b.Id) && b.Status == BotStatus.Active)
            .Select(b => b.Id).ToListAsync(ct);
        if (running.Count == 0)
            return broadcast.BotIds.Length == 1 ? Stored.BroadcastBotNotRunning.Write() : Stored.NoBotRunning.Write();

        var now = clock.GetUtcNow();
        broadcast.Status = BroadcastStatus.Sending;
        broadcast.StartedAt = now;
        broadcast.UpdatedAt = now;
        broadcast.Problem = null;
        await db.SaveChangesAsync(ct);

        var segment = ReadSegment(broadcast.Segment);
        var audience = 0;
        foreach (var botId in broadcast.BotIds.Where(running.Contains))
            audience += await db.Database.ExecuteSqlRawAsync(MaterializeSql,
                SegmentParameters([botId], segment, new NpgsqlParameter("b", NpgsqlDbType.Uuid) { Value = broadcast.Id }), ct);
        broadcast.Audience = audience;
        if (audience == 0)
        {
            broadcast.Status = BroadcastStatus.Done;
            broadcast.FinishedAt = now;
        }
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Broadcast {Name} started for {Audience} people", broadcast.Name, audience);
        await TickAsync(broadcast, ct);
        return null;
    }

    public async Task PauseAsync(Broadcast broadcast, string? problem, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        broadcast.Status = BroadcastStatus.Paused;
        broadcast.PausedAt = now;
        broadcast.Problem = problem;
        broadcast.UpdatedAt = now;
        await db.SaveChangesAsync(ct);
        // What's already queued waits there (a message the sender has in hand still goes, and is counted).
        await db.Database.ExecuteSqlAsync(
            $"UPDATE outbox SET status = 'Held' WHERE broadcast_id = {broadcast.Id} AND status = 'Pending'", ct);
    }

    public async Task ResumeAsync(Broadcast broadcast, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        broadcast.Status = BroadcastStatus.Sending;
        broadcast.PausedAt = null;
        broadcast.Problem = null;
        broadcast.UpdatedAt = now;
        await db.SaveChangesAsync(ct);
        await db.Database.ExecuteSqlAsync(
            $"UPDATE outbox SET status = 'Pending', not_before = {now} WHERE broadcast_id = {broadcast.Id} AND status = 'Held'", ct);
        foreach (var botId in broadcast.BotIds) outbox.Touch(botId);
        await outbox.FlushAsync(ct);
        await TickAsync(broadcast, ct);
    }

    /// <summary>Stops it for good: nobody new gets it, and what's queued is dropped.</summary>
    public async Task CancelAsync(Broadcast broadcast, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var started = broadcast.StartedAt is not null;
        broadcast.Status = BroadcastStatus.Cancelled;
        broadcast.FinishedAt = now;
        broadcast.UpdatedAt = now;
        await db.SaveChangesAsync(ct);
        if (!started) return;
        await db.Database.ExecuteSqlAsync(
            $"UPDATE outbox SET status = 'Cancelled' WHERE broadcast_id = {broadcast.Id} AND status IN ('Pending', 'Held')", ct);
        await db.Database.ExecuteSqlAsync(
            $"UPDATE broadcast_recipients SET state = 'Cancelled', done_at = {now} WHERE broadcast_id = {broadcast.Id} AND state = 'Waiting'", ct);
        await ReconcileAsync(broadcast, now, ct);
    }

    // ── Each tick ───────────────────────────────────────────────────────────────────────────────────────────────

    private sealed record Counts(int Sent, int Failed, int Blocked);

    private sealed record TopUp(int Queued, int Skipped);

    private const string ReconcileSql = """
        WITH done AS (
            UPDATE broadcast_recipients r SET
                state = CASE WHEN o.status = 'Sent' THEN 'Sent'
                             WHEN o.status = 'Cancelled' THEN 'Cancelled'
                             WHEN o.error ILIKE '%blocked%' OR o.error ILIKE '%deactivated%' THEN 'Blocked'
                             ELSE 'Failed' END,
                done_at = COALESCE(o.sent_at, @now)
            FROM outbox o
            WHERE r.broadcast_id = @b AND r.state = 'Queued' AND o.id = r.outbox_id
              AND o.status IN ('Sent', 'Failed', 'Cancelled')
            RETURNING r.state
        ), lost AS (
            UPDATE broadcast_recipients r SET state = 'Failed', done_at = @now
            WHERE r.broadcast_id = @b AND r.state = 'Queued' AND NOT EXISTS (SELECT 1 FROM outbox o WHERE o.id = r.outbox_id)
            RETURNING r.state
        )
        SELECT (SELECT count(*) FROM done WHERE state = 'Sent')::int AS "Sent",
               ((SELECT count(*) FROM done WHERE state = 'Failed') + (SELECT count(*) FROM lost))::int AS "Failed",
               (SELECT count(*) FROM done WHERE state = 'Blocked')::int AS "Blocked"
        """;

    /// <summary>
    /// The next <c>@n</c> waiting people of one bot: queued (with their first name in the text when it has one), or
    /// skipped if they blocked the bot or were banned since. Locked rows are passed over, so two ticks at once never
    /// queue anyone twice.
    /// </summary>
    private const string TopUpSql = """
        WITH next AS (
            SELECT r.user_id, u.first_name, (u.user_id IS NULL OR u.blocked_at IS NOT NULL OR u.banned_at IS NOT NULL) AS skip
            FROM broadcast_recipients r
            LEFT JOIN bot_users u ON u.bot_id = r.bot_id AND u.user_id = r.user_id
            WHERE r.broadcast_id = @b AND r.bot_id = @bot AND r.state = 'Waiting'
            ORDER BY r.user_id
            LIMIT @n
            FOR UPDATE OF r SKIP LOCKED
        ), queued AS (
            INSERT INTO outbox (bot_id, chat_id, method, payload, priority, purpose, status, attempts, not_before, created_at,
                                broadcast_id, ad_run_id)
            SELECT @bot, n.user_id, @method,
                   CASE WHEN @field::text IS NULL
                        THEN jsonb_set(@payload::jsonb, ARRAY['chat_id'], to_jsonb(n.user_id))
                        ELSE jsonb_set(jsonb_set(@payload::jsonb, ARRAY['chat_id'], to_jsonb(n.user_id)), ARRAY[@field::text],
                             to_jsonb(replace(@template::text, @sentinel::text,
                                 replace(replace(replace(COALESCE(n.first_name, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'))))
                   END,
                   @priority, @purpose, 'Pending', 0, @now, @now, @b, @run
            FROM next n WHERE NOT n.skip
            RETURNING id, chat_id
        ), marked AS (
            UPDATE broadcast_recipients r SET state = 'Queued', outbox_id = q.id
            FROM queued q WHERE r.broadcast_id = @b AND r.bot_id = @bot AND r.user_id = q.chat_id
            RETURNING 1
        ), skipped AS (
            UPDATE broadcast_recipients r SET state = 'Skipped', done_at = @now
            FROM next n WHERE n.skip AND r.broadcast_id = @b AND r.bot_id = @bot AND r.user_id = n.user_id
            RETURNING 1
        )
        SELECT (SELECT count(*) FROM marked)::int AS "Queued", (SELECT count(*) FROM skipped)::int AS "Skipped"
        """;

    /// <summary>
    /// One step: reads back what the send queues did, hands each bot its next people (while sending), and finishes
    /// when nobody is waiting or queued. Safe to run from two places at once.
    /// </summary>
    public async Task TickAsync(Broadcast broadcast, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        await ReconcileAsync(broadcast, now, ct);
        if (broadcast.Status == BroadcastStatus.Sending)
        {
            var media = broadcast.MediaKind is null || broadcast.AdRunId is not null
                ? null
                : await db.BroadcastMedia.SingleOrDefaultAsync(m => m.BroadcastId == broadcast.Id, ct);
            var active = await db.Bots.AsNoTracking().Where(b => broadcast.BotIds.Contains(b.Id) && b.Status == BotStatus.Active)
                .Select(b => b.Id).ToListAsync(ct);
            foreach (var botId in broadcast.BotIds.Where(active.Contains))
            {
                await TopUpAsync(broadcast, media, botId, now, ct);
                if (broadcast.Status != BroadcastStatus.Sending) break;
            }
            await outbox.FlushAsync(ct);

            var unfinished = await db.BroadcastRecipients.AnyAsync(r => r.BroadcastId == broadcast.Id &&
                (r.State == RecipientState.Waiting || r.State == RecipientState.Queued), ct);
            if (!unfinished && broadcast.Status == BroadcastStatus.Sending)
            {
                broadcast.Status = BroadcastStatus.Done;
                broadcast.FinishedAt = now;
                broadcast.UpdatedAt = now;
                logger.LogInformation("Broadcast {Name} is done: {Sent} of {Audience} sent", broadcast.Name, broadcast.Sent,
                    broadcast.Audience);
            }
        }
        await db.SaveChangesAsync(ct);
    }

    private async Task ReconcileAsync(Broadcast broadcast, DateTimeOffset now, CancellationToken ct)
    {
        var counts = (await db.Database.SqlQueryRaw<Counts>(ReconcileSql,
            new NpgsqlParameter("b", broadcast.Id), new NpgsqlParameter("now", now)).ToListAsync(ct)).Single();
        if (counts.Sent + counts.Failed + counts.Blocked == 0) return;
        // Counted in SQL, so two ticks at once can't lose each other's numbers; the entity follows.
        await db.Database.ExecuteSqlAsync($"""
            UPDATE broadcasts SET sent = sent + {counts.Sent}, failed = failed + {counts.Failed},
                                  blocked = blocked + {counts.Blocked}, updated_at = {now}
            WHERE id = {broadcast.Id}
            """, ct);
        // The entity takes the new numbers as already saved (setting IsModified = false would put the old ones back).
        var entry = db.Entry(broadcast);
        entry.Property(b => b.Sent).OriginalValue = broadcast.Sent += counts.Sent;
        entry.Property(b => b.Failed).OriginalValue = broadcast.Failed += counts.Failed;
        entry.Property(b => b.Blocked).OriginalValue = broadcast.Blocked += counts.Blocked;
    }

    private async Task TopUpAsync(Broadcast broadcast, BroadcastMedia? media, Guid botId, DateTimeOffset now, CancellationToken ct)
    {
        var waiting = await db.Outbox.CountAsync(o => o.BroadcastId == broadcast.Id && o.BotId == botId &&
            (o.Status == OutboxStatus.Pending || o.Status == OutboxStatus.Held), ct);
        var room = Math.Min(broadcast.Rate, broadcast.Rate * 3 - waiting);
        if (room <= 0) return;

        var attach = false;
        // The first message through this bot carries the file; the others wait for the id Telegram gives it.
        if (media is not null && FileIdFor(media, botId) is null && !await LearnFileIdAsync(broadcast, media, botId, ct))
        {
            if (waiting > 0) return;
            var failures = await db.Outbox.Where(o => o.BroadcastId == broadcast.Id && o.BotId == botId &&
                    o.Status == OutboxStatus.Failed && !EF.Functions.ILike(o.Error ?? "", "%blocked%") &&
                    !EF.Functions.ILike(o.Error ?? "", "%deactivated%"))
                .OrderByDescending(o => o.Id).Select(o => o.Error).ToListAsync(ct);
            if (failures.Count >= 3)
            {
                await PauseAsync(broadcast, Stored.MediaRefused.Write(broadcast.MediaKind, failures[0]), ct);
                return;
            }
            attach = true;
            room = 1;
        }

        var built = await BuildAsync(broadcast, botId, media, attach, null, ct);
        var result = (await db.Database.SqlQueryRaw<TopUp>(TopUpSql,
            new NpgsqlParameter("b", broadcast.Id),
            new NpgsqlParameter("bot", botId),
            new NpgsqlParameter("n", room),
            new NpgsqlParameter("method", built.Method),
            new NpgsqlParameter("payload", NpgsqlDbType.Jsonb) { Value = built.Payload.ToJsonString() },
            new NpgsqlParameter("field", NpgsqlDbType.Text) { Value = (object?)built.Field ?? DBNull.Value },
            new NpgsqlParameter("template", NpgsqlDbType.Text) { Value = (object?)built.Template ?? DBNull.Value },
            new NpgsqlParameter("sentinel", Sentinel),
            new NpgsqlParameter("priority", OutboxPriority.Broadcast),
            new NpgsqlParameter("purpose", Purpose),
            new NpgsqlParameter("now", now),
            new NpgsqlParameter("run", NpgsqlDbType.Uuid) { Value = (object?)broadcast.AdRunId ?? DBNull.Value }).ToListAsync(ct)).Single();
        if (result.Skipped > 0)
        {
            await db.Database.ExecuteSqlAsync(
                $"UPDATE broadcasts SET skipped = skipped + {result.Skipped} WHERE id = {broadcast.Id}", ct);
            db.Entry(broadcast).Property(b => b.Skipped).OriginalValue = broadcast.Skipped += result.Skipped;
        }
        if (result.Queued > 0) outbox.Touch(botId);
    }

    private static string? FileIdFor(BroadcastMedia media, Guid botId) =>
        JsonNode.Parse(media.FileIds)?[botId.ToString()]?.GetValue<string>();

    /// <summary>Once the first message through a bot went out, keeps the file id Telegram gave its picture or video.</summary>
    private async Task<bool> LearnFileIdAsync(Broadcast broadcast, BroadcastMedia media, Guid botId, CancellationToken ct)
    {
        var sent = await db.Outbox.AsNoTracking()
            .Where(o => o.BroadcastId == broadcast.Id && o.BotId == botId && o.Status == OutboxStatus.Sent && o.Result != null)
            .OrderBy(o => o.Id).Select(o => o.Result).FirstOrDefaultAsync(ct);
        if (sent is null || FileIdIn(JsonNode.Parse(sent), broadcast.MediaKind!) is not { } fileId) return false;
        var ids = JsonNode.Parse(media.FileIds)?.AsObject() ?? new JsonObject();
        ids[botId.ToString()] = fileId;
        media.FileIds = ids.ToJsonString();
        await db.SaveChangesAsync(ct);
        return true;
    }

    /// <summary>The file id in a sent message: a photo's largest size, or the video's or GIF's own.</summary>
    public static string? FileIdIn(JsonNode? message, string kind) => kind switch
    {
        "photo" => message?["photo"]?.AsArray().LastOrDefault()?["file_id"]?.GetValue<string>(),
        "animation" => (message?["animation"] ?? message?["document"])?["file_id"]?.GetValue<string>(),
        _ => message?[kind]?["file_id"]?.GetValue<string>(),
    };

    // ── The message ─────────────────────────────────────────────────────────────────────────────────────────────

    /// <summary>
    /// The call one bot makes, chat_id left at 0. With <paramref name="firstName"/> null, {first_name} stays a
    /// placeholder that the queueing fills per person (<c>Field</c> names where, <c>Template</c> is the text).
    /// </summary>
    private sealed record Built(string Method, JsonObject Payload, string? Field, string? Template);

    private async Task<Built> BuildAsync(Broadcast broadcast, Guid botId, BroadcastMedia? media, bool attach, string? firstName,
        CancellationToken ct)
    {
        if (broadcast.AdRunId is { } runId)
        {
            var orderId = await db.AdRuns.Where(r => r.Id == runId).Select(r => r.OrderId).SingleAsync(ct);
            var order = await db.AdOrders.AsNoTracking().SingleAsync(o => o.Id == orderId, ct);
            var (adMethod, adPayload) = AdDesk.AdMessage(order, await profiles.GetAsync(botId, ct), 0)[0];
            return new Built(adMethod, adPayload, null, null);
        }

        var hasMedia = broadcast.MediaKind is not null;
        var text = string.IsNullOrWhiteSpace(broadcast.Text)
            ? null
            : MessageTexts.Render(BroadcastRules.TextSpec(hasMedia), broadcast.Text,
                new Dictionary<string, string?> { [BroadcastRules.FirstName] = firstName ?? Sentinel });
        var payload = new JsonObject { ["chat_id"] = 0 };
        string method, field;
        if (hasMedia)
        {
            var kind = broadcast.MediaKind!;
            method = kind switch { "video" => "sendVideo", "animation" => "sendAnimation", _ => "sendPhoto" };
            payload[kind] = attach || media is null
                ? TelegramApi.Attachment(media?.Data ?? [], media?.FileName ?? "file")
                : (JsonNode?)FileIdFor(media, botId);
            field = "caption";
            if (text is not null)
            {
                payload["caption"] = text;
                payload["parse_mode"] = "HTML";
            }
        }
        else
        {
            method = "sendMessage";
            field = "text";
            payload["text"] = text ?? "";
            payload["parse_mode"] = "HTML";
            payload["link_preview_options"] = new JsonObject { ["is_disabled"] = true };
        }

        var buttons = ReadButtons(broadcast.Buttons);
        if (buttons.Count > 0)
            payload["reply_markup"] = new JsonObject
            {
                ["inline_keyboard"] = new JsonArray(buttons.Select(b =>
                    (JsonNode)new JsonArray(new JsonObject { ["text"] = b.Text.Trim(), ["url"] = b.Url.Trim() })).ToArray()),
            };
        if (broadcast.Protect) payload["protect_content"] = true;
        if (broadcast.Silent) payload["disable_notification"] = true;

        var personal = text is not null && text.Contains(Sentinel, StringComparison.Ordinal) ? field : null;
        return new Built(method, payload, personal, personal is null ? null : text);
    }

    /// <summary>
    /// Sends the message as it stands to one person (the owner, say) through one bot, straight away and with their
    /// name. Not part of the broadcast's numbers.
    /// </summary>
    public async Task SendTestAsync(Broadcast broadcast, Guid botId, long userId, string firstName, CancellationToken ct)
    {
        var media = broadcast.MediaKind is null ? null : await db.BroadcastMedia.SingleOrDefaultAsync(m => m.BroadcastId == broadcast.Id, ct);
        var built = await BuildAsync(broadcast, botId, media, attach: media is not null && FileIdFor(media, botId) is null, firstName, ct);
        built.Payload["chat_id"] = userId;
        outbox.Enqueue(botId, userId, built.Method, built.Payload, OutboxPriority.Interactive, TestPurpose);
        await db.SaveChangesAsync(ct);
        await outbox.FlushAsync(ct);
    }

    // ── Ad shop broadcasts ──────────────────────────────────────────────────────────────────────────────────────

    /// <summary>
    /// An ad shop broadcast (phase 8) as a broadcast: to everyone who started the card's running bots, once each, with
    /// the order's ad. It shows on the Broadcasts page, where it can be followed, paused or cancelled.
    /// </summary>
    public async Task<Broadcast> StartForAdAsync(AdRun run, AdOrder order, Guid[] bots, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var broadcast = new Broadcast
        {
            Name = $"Ad order #{order.Number}",
            Status = BroadcastStatus.Scheduled,
            BotIds = bots,
            Segment = WriteSegment(Segment.Everyone),
            Text = order.Text,
            MediaKind = order.MediaKind,
            AdRunId = run.Id,
            OrderNumber = order.Number,
            ScheduledAt = now,
            CreatedAt = now,
            UpdatedAt = now,
        };
        db.Broadcasts.Add(broadcast);
        await db.SaveChangesAsync(ct);
        await StartAsync(broadcast, ct);
        return broadcast;
    }
}
