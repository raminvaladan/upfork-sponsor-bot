using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Gating;
using SponsorBot.Data;
using SponsorBot.Host.Features.AdShop;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Host.Features.Overview;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.Gate;

public sealed record ChannelRow(Guid Id, Guid BotId, string BotUsername, long ChatId, string Type, string Title,
    string? Username, int? MemberCount, bool HasPhoto, string BotStatus, bool CanInviteUsers, bool CanPostMessages,
    bool CanDeleteMessages, ChannelHealth Health, string? HealthDetail, string? JoinUrl, string? InviteLink,
    string? CustomJoinUrl, string? ButtonText, bool InGate, bool Pinned, int Position, DateTimeOffset AddedAt,
    DateTimeOffset CheckedAt, int JoinsToday, int JoinsWeek, int JoinsTotal, int ShownWeek, bool CountRequests,
    ChannelCampaign? Campaign);

/// <summary>The campaign a sponsor's channel belongs to: the channel is in the gate only while it runs.</summary>
public sealed record ChannelCampaign(Guid Id, string Name, CampaignStatus Status, int Progress, int? Target);

/// <summary>A chat Telegram told the bot about (it was made admin there) that isn't a gate channel yet.</summary>
public sealed record AvailableChat(Guid BotId, string BotUsername, long ChatId, string Type, string? Title, string? Username,
    bool IsAdmin, bool CanInviteUsers);

public sealed record ChannelList(IReadOnlyList<ChannelRow> Channels, IReadOnlyList<AvailableChat> Available);

public sealed record ChannelDetail(ChannelRow Channel, IReadOnlyList<DayCount> JoinsByDay);

public sealed record LookupRequest(string? Query, long? ChatId, Guid[]? Bots);

/// <summary>Null leaves a field as it is; an empty string clears a text.</summary>
public sealed record ChannelUpdate(bool? InGate, bool? Pinned, string? ButtonText, string? CustomJoinUrl,
    bool? CountRequests, bool Detach = false);

public sealed record OrderRequest(Guid[]? Ids);

public sealed record GateSettingsDto(bool GateOn, int? PerVisit, GateOrder Order, RegateMode Regate, int RegateHours);

public sealed record TextVariable(string Name, string Hint);

public sealed record TextRow(string Key, string Name, string Hint, TextFormat Format, int Limit, string Default,
    string Value, bool Custom, IReadOnlyList<TextVariable> Variables);

public sealed record TextsRequest(Dictionary<string, string?>? Texts);

public sealed record ClaimStatus(bool Opened, bool Expired, long? ChatId, string? Title, string? Username, string? Type);

internal sealed record ShownCount(Guid ChannelId, int Count);

/// <summary>The gate in the panel: channels per bot, their order and switches, the bot's gate settings and texts.</summary>
public static class GateEndpoints
{
    public static void MapGate(this RouteGroupBuilder api)
    {
        var manage = WorkspaceEndpoints.ManagePolicy;
        var channels = api.MapGroup("/channels");

        channels.MapGet("/", ListAsync);
        channels.MapGet("/{id:guid}", DetailAsync);
        channels.MapGet("/{id:guid}/photo", PhotoAsync);

        channels.MapPost("/inspect", (LookupRequest request, ChannelService service, CancellationToken ct) =>
            BotsEndpoints.Run(async () => Results.Ok(await service.InspectAsync(Reference(request), request.Bots ?? [], ct))))
            .RequireAuthorization(manage);

        channels.MapPost("/", (LookupRequest request, ChannelService service, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) => BotsEndpoints.Run(async () =>
        {
            var added = await service.AddAsync(Reference(request), request.Bots ?? [], ct);
            if (added.Count == 0)
                throw new BotProblem(409, "already_added", Words.T("Every chosen bot already has this channel.",
                    "همهٔ ربات‌های انتخاب‌شده از قبل این کانال را دارند."), "query");
            Audit.Add(db, http, clock, "channel.add", target: added[0].ChatId.ToString(),
                data: new { added[0].Title, Bots = added.Select(c => c.BotId) });
            await db.SaveChangesAsync(ct);
            return Results.Ok(await RowsAsync(db, clock, added, ct));
        })).RequireAuthorization(manage);

        channels.MapPut("/{id:guid}", UpdateAsync).RequireAuthorization(manage);

        channels.MapPost("/{id:guid}/check", (Guid id, ChannelService service, SponsorBotDbContext db, TimeProvider clock,
            CancellationToken ct) => BotsEndpoints.Run(async () =>
        {
            var channel = await db.Channels.SingleOrDefaultAsync(c => c.Id == id, ct);
            if (channel is null) return NotFound();
            await service.RefreshAsync(channel, withPhoto: true, ct);
            await db.SaveChangesAsync(ct);
            return Results.Ok((await RowsAsync(db, clock, [channel], ct))[0]);
        })).RequireAuthorization(manage);

        channels.MapDelete("/{id:guid}", async (Guid id, ChannelService service, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) =>
        {
            var channel = await db.Channels.SingleOrDefaultAsync(c => c.Id == id, ct);
            if (channel is null) return NotFound();
            await service.RemoveAsync(channel, ct);
            Audit.Add(db, http, clock, "channel.remove", target: channel.ChatId.ToString(), data: new { channel.Title, channel.BotId });
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }).RequireAuthorization(manage);

        var bot = api.MapGroup("/bots/{botId:guid}");

        bot.MapPut("/channel-order", async (Guid botId, OrderRequest request, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) =>
        {
            var ids = request.Ids ?? [];
            var rows = await db.Channels.Where(c => c.BotId == botId).ToListAsync(ct);
            // Listed ones first in the order given, the rest after them as they were.
            var ordered = ids.Select(id => rows.FirstOrDefault(r => r.Id == id)).OfType<Channel>()
                .Concat(rows.Where(r => !ids.Contains(r.Id)).OrderBy(r => r.Position)).ToList();
            for (var i = 0; i < ordered.Count; i++) ordered[i].Position = i;
            Audit.Add(db, http, clock, "channel.order", target: botId.ToString());
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }).RequireAuthorization(manage);

        bot.MapPost("/channel-claims", async (Guid botId, SponsorBotDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            var username = await db.Bots.Where(b => b.Id == botId).Select(b => b.Username).SingleOrDefaultAsync(ct);
            if (username is null) return ApiResults.Error(404, "not_found", Words.T("That bot isn't connected any more.",
                "این ربات دیگر وصل نیست."));
            var claim = new ChannelClaim
            {
                Code = ChannelClaims.NewCode(), BotId = botId, ExpiresAt = clock.GetUtcNow() + ChannelClaims.Lifetime,
            };
            db.ChannelClaims.Add(claim);
            await db.SaveChangesAsync(ct);
            return Results.Ok(new
            {
                claim.Code,
                Link = $"https://t.me/{username}?start={ChannelClaim.Prefix}{claim.Code}",
                claim.ExpiresAt,
            });
        }).RequireAuthorization(manage);

        bot.MapGet("/channel-claims/{code}", async (Guid botId, string code, SponsorBotDbContext db, TimeProvider clock,
            CancellationToken ct) =>
        {
            var claim = await db.ChannelClaims.AsNoTracking().SingleOrDefaultAsync(c => c.Code == code && c.BotId == botId, ct);
            if (claim is null) return ApiResults.Error(404, "not_found", Words.T("That link doesn't exist.",
                "این لینک وجود ندارد."));
            return Results.Ok(new ClaimStatus(claim.OpenedBy is not null, claim.ExpiresAt <= clock.GetUtcNow() && claim.ChatId is null,
                claim.ChatId, claim.ChatTitle, claim.ChatUsername, claim.ChatType));
        }).RequireAuthorization(manage);

        bot.MapGet("/gate", async (Guid botId, SponsorBotDbContext db, CancellationToken ct) =>
            await db.Bots.AnyAsync(b => b.Id == botId, ct)
                ? Results.Ok(ToDto(await SettingsAsync(db, botId, tracked: false, ct)))
                : BotNotFound());

        bot.MapPut("/gate", async (Guid botId, GateSettingsDto request, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) =>
        {
            if (!await db.Bots.AnyAsync(b => b.Id == botId, ct)) return BotNotFound();
            var errors = new FieldErrors()
                .Check("perVisit", request.PerVisit is < 1 or > GateRules.MaxPerVisit
                    ? Words.T($"Between 1 and {GateRules.MaxPerVisit}, or all of them.",
                        $"بین 1 تا {GateRules.MaxPerVisit}، یا همه.") : null)
                .Check("regateHours", request.RegateHours is < 1 or > GateRules.MaxRegateHours
                    ? Words.T($"Between 1 and {GateRules.MaxRegateHours} hours: Telegram lets a bot delete messages for 48.",
                        $"بین 1 تا {GateRules.MaxRegateHours} ساعت: تلگرام به ربات اجازه می‌دهد پیام‌ها را تا 48 ساعت پاک کند.") : null);
            if (errors.Any) return errors.ToResult();

            var settings = await SettingsAsync(db, botId, tracked: true, ct);
            settings.GateOn = request.GateOn;
            settings.PerVisit = request.PerVisit;
            settings.Order = request.Order;
            settings.Regate = request.Regate;
            settings.RegateHours = request.RegateHours;
            settings.UpdatedAt = clock.GetUtcNow();
            Audit.Add(db, http, clock, "gate.settings", target: botId.ToString(), data: request);
            await db.SaveChangesAsync(ct);
            return Results.Ok(ToDto(settings));
        }).RequireAuthorization(manage);

        bot.MapGet("/texts", async (Guid botId, SponsorBotDbContext db, CancellationToken ct) =>
            await LanguageAsync(db, botId, ct) is { } lang
                ? Results.Ok(Texts(await SettingsAsync(db, botId, tracked: false, ct), lang))
                : BotNotFound());

        bot.MapPut("/texts", async (Guid botId, TextsRequest request, SponsorBotDbContext db, AdCommands commands,
            Outbox outbox, HttpContext http, TimeProvider clock, CancellationToken ct) =>
        {
            if (await LanguageAsync(db, botId, ct) is not { } lang) return BotNotFound();
            var settings = await SettingsAsync(db, botId, tracked: true, ct);
            var custom = BotProfiles.ParseTexts(settings.Texts);
            var errors = new FieldErrors();
            foreach (var (key, value) in request.Texts ?? [])
            {
                var spec = MessageTexts.Find(key);
                if (spec is null)
                {
                    errors.Check(key, Words.T("There's no such text.", "چنین متنی وجود ندارد."));
                    continue;
                }
                var text = value?.Replace("\r\n", "\n").Trim();
                if (string.IsNullOrEmpty(text) || text == MessageTexts.DefaultIn(spec, lang))
                {
                    custom.Remove(key);
                    continue;
                }
                if (errors.Check(key, MessageTexts.Check(spec, text, lang)).Any) continue;
                custom[key] = text;
            }
            if (errors.Any) return errors.ToResult();

            settings.Texts = JsonSerializer.Serialize(custom);
            settings.UpdatedAt = clock.GetUtcNow();
            Audit.Add(db, http, clock, "bot.texts", target: botId.ToString(), data: new { Changed = request.Texts?.Keys });
            await db.SaveChangesAsync(ct);
            // The menu's words are texts too.
            if (request.Texts?.Keys.Any(k => k is MessageTexts.AdsCommand or MessageTexts.AdsOrdersButton) == true)
            {
                await commands.SyncAsync([botId], ct, clearIdle: false);
                await db.SaveChangesAsync(ct);
                await outbox.FlushAsync(ct);
            }
            return Results.Ok(Texts(settings, lang));
        }).RequireAuthorization(manage);
    }

    private static async Task<IResult> ListAsync(Guid? bot, SponsorBotDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var channels = await db.Channels.AsNoTracking()
            .Where(c => bot == null || c.BotId == bot)
            .OrderBy(c => c.BotId).ThenBy(c => c.Position).ThenBy(c => c.AddedAt)
            .ToListAsync(ct);
        var rows = await RowsAsync(db, clock, channels, ct);

        var usernames = await db.Bots.AsNoTracking().ToDictionaryAsync(b => b.Id, b => b.Username, ct);
        var taken = channels.Select(c => (c.BotId, c.ChatId)).ToHashSet();
        var chats = await db.BotChats.AsNoTracking()
            .Where(c => (bot == null || c.BotId == bot) && (c.Type == "channel" || c.Type == "supergroup") &&
                        (c.BotStatus == "administrator" || c.BotStatus == "creator"))
            .OrderByDescending(c => c.UpdatedAt)
            .ToListAsync(ct);
        var available = chats.Where(c => !taken.Contains((c.BotId, c.ChatId)))
            .Select(c => new AvailableChat(c.BotId, usernames.GetValueOrDefault(c.BotId, ""), c.ChatId, c.Type, c.Title,
                c.Username, true, c.CanInviteUsers))
            .ToList();
        return Results.Ok(new ChannelList(rows, available));
    }

    private static async Task<IResult> DetailAsync(Guid id, SponsorBotDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var channel = await db.Channels.AsNoTracking().SingleOrDefaultAsync(c => c.Id == id, ct);
        if (channel is null) return NotFound();
        var row = (await RowsAsync(db, clock, [channel], ct))[0];
        var workspace = await WorkspaceStore.GetAsync(db, ct);
        var zone = workspace.TimeZone;
        var now = clock.GetUtcNow();
        var from = WorkspaceClock.StartOfDay(zone, now, OverviewEndpoints.Days - 1);
        var perDay = await db.Database.SqlQuery<DayCount>($"""
            SELECT (at AT TIME ZONE {zone})::date AS "Day", count(*)::int AS "Count"
            FROM channel_joins WHERE channel_id = {id} AND at >= {from} GROUP BY 1
            """).ToListAsync(ct);
        return Results.Ok(new ChannelDetail(row, OverviewEndpoints.FillDays(perDay, zone, now)));
    }

    private static Task<IResult> UpdateAsync(Guid id, ChannelUpdate request, SponsorBotDbContext db, ChannelService service,
        HttpContext http, TimeProvider clock, CancellationToken ct) => BotsEndpoints.Run(async () =>
    {
        var channel = await db.Channels.SingleOrDefaultAsync(c => c.Id == id, ct);
        if (channel is null) return NotFound();

        var buttonText = request.ButtonText is null ? channel.ButtonText : request.ButtonText.Trim() is { Length: > 0 } b ? b : null;
        var joinUrl = request.CustomJoinUrl is null ? channel.CustomJoinUrl : request.CustomJoinUrl.Trim() is { Length: > 0 } u ? u : null;
        var errors = new FieldErrors()
            .Check("buttonText", buttonText is null ? null : MessageTexts.Check(MessageTexts.Spec(MessageTexts.JoinButton), buttonText))
            .Check("customJoinUrl", joinUrl is null ? null
                : joinUrl.Length > 256 ? Words.T("That link is too long.", "این لینک خیلی بلند است.")
                : !Uri.TryCreate(joinUrl, UriKind.Absolute, out var parsed) || parsed.Scheme != Uri.UriSchemeHttps
                    ? Words.T("Join links start with https://, like https://t.me/+AbCdEf…",
                        "لینک عضویت با https:// شروع می‌شود، مثل https://t.me/+AbCdEf…")
                    : null);
        if (errors.Any) return errors.ToResult();

        channel.InGate = request.InGate ?? channel.InGate;
        channel.Pinned = request.Pinned ?? channel.Pinned;
        channel.ButtonText = buttonText;
        channel.CustomJoinUrl = joinUrl;
        if (request.CountRequests is { } countRequests)
        {
            var campaignName = channel.CampaignId is { } campaignId
                ? await db.Campaigns.Where(c => c.Id == campaignId).Select(c => c.Name).SingleOrDefaultAsync(ct)
                : null;
            await service.SetCountRequestsAsync(channel, countRequests, campaignName, ct);
        }
        if (request.Detach && channel.CampaignId is { } detached)
        {
            // A sponsor's channel whose campaign is over becomes one of the owner's own: in the gate for good.
            var open = await db.Campaigns.AnyAsync(c => c.Id == detached && c.Status != CampaignStatus.Finished, ct);
            if (open) return ApiResults.Error(400, "invalid", Words.T("Its campaign is still open. End the campaign first.",
                "کمپین آن هنوز باز است. اول کمپین را تمام کنید."));
            channel.CampaignId = null;
            channel.CampaignLink = null;
        }
        if (channel.Health != ChannelHealth.Gone) channel.Assess();
        channel.UpdatedAt = clock.GetUtcNow();
        Audit.Add(db, http, clock, "channel.update", target: channel.ChatId.ToString(), data: new
        {
            channel.Title, channel.InGate, channel.Pinned, channel.ButtonText, channel.CustomJoinUrl, channel.CountRequests,
            request.Detach,
        });
        await db.SaveChangesAsync(ct);
        return Results.Ok((await RowsAsync(db, clock, [channel], ct))[0]);
    });

    private static async Task<IResult> PhotoAsync(Guid id, SponsorBotDbContext db, HttpContext http, CancellationToken ct)
    {
        var photo = await db.ChannelPhotos.AsNoTracking().SingleOrDefaultAsync(p => p.ChannelId == id, ct);
        if (photo is null) return Results.NotFound();
        http.Response.Headers.CacheControl = "private, max-age=300";
        return Results.File(photo.Data, photo.ContentType, lastModified: photo.UpdatedAt);
    }

    internal static async Task<List<ChannelRow>> RowsAsync(SponsorBotDbContext db, TimeProvider clock,
        IReadOnlyList<Channel> channels, CancellationToken ct)
    {
        if (channels.Count == 0) return [];
        var ids = channels.Select(c => c.Id).ToList();
        var botIds = channels.Select(c => c.BotId).Distinct().ToArray();
        var usernames = await db.Bots.Where(b => botIds.Contains(b.Id)).ToDictionaryAsync(b => b.Id, b => b.Username, ct);
        var now = clock.GetUtcNow();
        var workspace = await WorkspaceStore.GetAsync(db, ct);
        var today = WorkspaceClock.StartOfDay(workspace.TimeZone, now);
        var week = now.AddDays(-7);

        var joins = await db.ChannelJoins.Where(j => ids.Contains(j.ChannelId)).GroupBy(j => j.ChannelId)
            .Select(g => new
            {
                Id = g.Key,
                Total = g.Count(),
                Week = g.Count(j => j.At >= week),
                Today = g.Count(j => j.At >= today),
            })
            .ToDictionaryAsync(x => x.Id, ct);
        var shown = (await db.Database.SqlQuery<ShownCount>($"""
                SELECT m.channel_id AS "ChannelId", count(*)::int AS "Count"
                FROM gates g, unnest(g.missing_at_start) AS m(channel_id)
                WHERE g.bot_id = ANY({botIds}) AND g.created_at >= {week}
                GROUP BY m.channel_id
                """).ToListAsync(ct))
            .ToDictionary(s => s.ChannelId, s => s.Count);
        var campaignIds = channels.Where(c => c.CampaignId != null).Select(c => c.CampaignId!.Value).Distinct().ToList();
        var campaigns = await db.Campaigns.AsNoTracking().Where(k => campaignIds.Contains(k.Id))
            .ToDictionaryAsync(k => k.Id, k => new ChannelCampaign(k.Id, k.Name, k.Status, k.CountNet ? k.Joins - k.LeftCount : k.Joins, k.Target), ct);

        return channels.Select(c =>
        {
            joins.TryGetValue(c.Id, out var j);
            return new ChannelRow(c.Id, c.BotId, usernames.GetValueOrDefault(c.BotId, ""), c.ChatId, c.Type, c.Title,
                c.Username, c.MemberCount, c.HasPhoto, c.BotStatus, c.CanInviteUsers, c.CanPostMessages,
                c.CanDeleteMessages, c.Health, Stored.Show(c.HealthDetail), c.JoinUrl, c.InviteLink, c.CustomJoinUrl, c.ButtonText,
                c.InGate, c.Pinned, c.Position, c.AddedAt, c.CheckedAt, j?.Today ?? 0, j?.Week ?? 0, j?.Total ?? 0,
                shown.GetValueOrDefault(c.Id), c.CountRequests,
                c.CampaignId is { } campaignId ? campaigns.GetValueOrDefault(campaignId) : null);
        }).ToList();
    }

    private static ChannelRef Reference(LookupRequest request)
    {
        if (request.ChatId is { } chatId) return new ChannelRef(null, chatId);
        return ChannelRefs.TryParse(request.Query, out var reference, out var error)
            ? reference
            : throw new BotProblem(400, "invalid", error!, "query");
    }

    private static async Task<BotSettings> SettingsAsync(SponsorBotDbContext db, Guid botId, bool tracked,
        CancellationToken ct)
    {
        var query = tracked ? db.BotSettings : db.BotSettings.AsNoTracking();
        var settings = await query.SingleOrDefaultAsync(s => s.BotId == botId, ct);
        if (settings is not null) return settings;
        settings = new BotSettings { BotId = botId };
        if (tracked) db.BotSettings.Add(settings);
        return settings;
    }

    private static GateSettingsDto ToDto(BotSettings s) => new(s.GateOn, s.PerVisit, s.Order, s.Regate, s.RegateHours);

    /// <summary>The bot's language, or null when there's no such bot.</summary>
    private static Task<Lang?> LanguageAsync(SponsorBotDbContext db, Guid botId, CancellationToken ct) =>
        db.Bots.Where(b => b.Id == botId).Select(b => (Lang?)b.Language).SingleOrDefaultAsync(ct);

    /// <summary>The bot's texts, with the defaults of its language.</summary>
    private static List<TextRow> Texts(BotSettings settings, Lang lang)
    {
        var custom = BotProfiles.ParseTexts(settings.Texts);
        return MessageTexts.All.Select(spec =>
        {
            var fallback = MessageTexts.DefaultIn(spec, lang);
            return new TextRow(spec.Key, spec.Name, spec.Hint, spec.Format, spec.Limit, fallback,
                custom.GetValueOrDefault(spec.Key) ?? fallback, custom.ContainsKey(spec.Key),
                spec.Variables.Select(v => new TextVariable(v, MessageTexts.VariableHints.GetValueOrDefault(v, v))).ToList());
        }).ToList();
    }

    private static IResult NotFound() =>
        ApiResults.Error(StatusCodes.Status404NotFound, "not_found", Words.T("That channel isn't in the gate any more.",
            "این کانال دیگر در قفل عضویت نیست."));

    private static IResult BotNotFound() =>
        ApiResults.Error(StatusCodes.Status404NotFound, "not_found", Words.T("That bot isn't connected any more.",
            "این ربات دیگر وصل نیست."));
}
