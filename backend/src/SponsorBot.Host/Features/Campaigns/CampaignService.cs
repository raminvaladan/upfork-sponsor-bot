using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Gating;
using SponsorBot.Data;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Host.Features.Gate;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.Campaigns;

/// <summary>What the panel sends to make or change a campaign. The channel and bots are only read when making one.</summary>
public sealed record CampaignInput(string? Name, string? Query, long? ChatId, Guid[]? Bots, DateTimeOffset? StartsAt,
    DateTimeOffset? EndsAt, int? Target, bool? CountNet, int? DailyCap, decimal? Price, string? Currency,
    CampaignPriority? Priority, string[]? Categories, bool ClearEnd = false, bool ClearTarget = false,
    bool ClearDailyCap = false, bool ClearPrice = false);

/// <summary>
/// A campaign's life: made for a sponsor's channel in some bots' gates, started when its time comes (with an invite link
/// of its own per bot), paused by the owner or by the watchdog when a bot loses its rights there, and finished at its
/// target, at its end date, or by hand.
/// </summary>
public sealed class CampaignService(SponsorBotDbContext db, ChannelService channels, TimeProvider clock,
    ILogger<CampaignService> logger)
{
    /// <summary>Checks the terms; returns the problems per field.</summary>
    public FieldErrors Check(CampaignInput input, Campaign? existing)
    {
        var now = clock.GetUtcNow();
        var startsAt = existing is { Status: not CampaignStatus.Scheduled } ? existing.StartsAt : input.StartsAt ?? existing?.StartsAt ?? now;
        var endsAt = input.ClearEnd ? null : input.EndsAt ?? existing?.EndsAt;
        var target = input.ClearTarget ? null : input.Target ?? existing?.Target;
        var cap = input.ClearDailyCap ? null : input.DailyCap ?? existing?.DailyCap;
        var errors = new FieldErrors()
            .Check("name", CampaignRules.CheckName(input.Name ?? existing?.Name))
            .Check("target", CampaignRules.CheckTarget(target))
            .Check("dailyCap", CampaignRules.CheckDailyCap(cap, target))
            .Check("endsAt", CampaignRules.CheckDates(startsAt, endsAt, target))
            .Check("price", CampaignRules.CheckPrice(input.ClearPrice ? null : input.Price ?? existing?.Price,
                input.Currency ?? existing?.Currency))
            .Check("endsAt", existing is null && endsAt is { } end && end <= now ? Words.T("That's already over.",
                "این زمان گذشته است.") : null);
        if (existing is null && (input.Bots is null || input.Bots.Length == 0)) errors.Check("bots", Words.T("Choose at least one bot.",
            "دست‌کم یک ربات انتخاب کنید."));
        if (Categories(input.Categories).Length > CampaignRules.MaxCategories)
            errors.Check("categories", Words.T($"At most {CampaignRules.MaxCategories} categories.",
                $"حداکثر {CampaignRules.MaxCategories} دسته."));
        return errors;
    }

    /// <summary>
    /// Makes the campaign: the channel is added to each chosen bot that doesn't have it yet (checked live), and it starts
    /// at once unless it starts later.
    /// </summary>
    public async Task<Campaign> CreateAsync(CampaignInput input, CancellationToken ct)
    {
        var bots = input.Bots ?? [];
        var reference = input.ChatId is { } chatId
            ? new ChannelRef(null, chatId)
            : ChannelRefs.TryParse(input.Query, out var parsed, out var error)
                ? parsed
                : throw new BotProblem(400, "invalid", error!, "query");
        var inspection = await channels.InspectAsync(reference, bots, ct);
        var missing = inspection.Bots.Where(b => b.ChannelId is null).Select(b => b.BotId).ToList();
        if (missing.Count > 0) await channels.AddAsync(new ChannelRef(null, inspection.ChatId), missing, ct);

        var rows = await db.Channels.Where(c => bots.Contains(c.BotId) && c.ChatId == inspection.ChatId).ToListAsync(ct);
        var taken = rows.Where(r => r.CampaignId != null).Select(r => r.CampaignId!.Value).ToList();
        var busy = await db.Campaigns.Where(c => taken.Contains(c.Id) && c.Status != CampaignStatus.Finished)
            .Select(c => c.Name).FirstOrDefaultAsync(ct);
        if (busy is not null)
            throw new BotProblem(409, "busy", Words.T($"This channel already has an open campaign, “{busy}”. End it first, or wait for it.",
                $"این کانال از قبل یک کمپین باز دارد، «{busy}». اول آن را تمام کنید، یا منتظرش بمانید."), "query");

        var now = clock.GetUtcNow();
        var campaign = new Campaign
        {
            Name = input.Name!.Trim(),
            ChatId = inspection.ChatId,
            ChatTitle = inspection.Title,
            ChatUsername = inspection.Username,
            BotIds = rows.Select(r => r.BotId).Distinct().ToArray(),
            Status = CampaignStatus.Scheduled,
            StartsAt = input.StartsAt is { } start && start > now ? start : now,
            EndsAt = input.EndsAt,
            Target = input.Target,
            CountNet = input.CountNet ?? false,
            DailyCap = input.DailyCap,
            Price = input.Price,
            Currency = input.Currency ?? "USDT",
            Priority = input.Priority ?? CampaignPriority.Normal,
            Categories = Categories(input.Categories),
            ReportToken = CampaignRules.NewReportToken(),
            CreatedAt = now,
            UpdatedAt = now,
        };
        db.Campaigns.Add(campaign);
        foreach (var row in rows)
        {
            row.CampaignId = campaign.Id;
            row.CampaignLink = null;
            row.InGate = true;
            row.UpdatedAt = now;
        }
        await db.SaveChangesAsync(ct);
        if (campaign.StartsAt <= now) await StartAsync(campaign, rows, ct);
        return campaign;
    }

    /// <summary>Changes the terms. The start can only move while the campaign hasn't started.</summary>
    public async Task UpdateAsync(Campaign campaign, CampaignInput input, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        if (input.Name is { } name) campaign.Name = name.Trim();
        if (campaign.Status == CampaignStatus.Scheduled && input.StartsAt is { } start) campaign.StartsAt = start;
        if (input.ClearEnd) campaign.EndsAt = null;
        else if (input.EndsAt is { } end) campaign.EndsAt = end;
        if (input.ClearTarget) campaign.Target = null;
        else if (input.Target is { } target) campaign.Target = target;
        if (input.ClearDailyCap) campaign.DailyCap = null;
        else if (input.DailyCap is { } cap) campaign.DailyCap = cap;
        if (input.ClearPrice) campaign.Price = null;
        else if (input.Price is { } price) campaign.Price = price;
        campaign.Currency = input.Currency ?? campaign.Currency;
        campaign.CountNet = input.CountNet ?? campaign.CountNet;
        campaign.Priority = input.Priority ?? campaign.Priority;
        if (input.Categories is not null) campaign.Categories = Categories(input.Categories);
        campaign.UpdatedAt = now;
        await db.SaveChangesAsync(ct);
        await SettleAsync(campaign, now, ct);
    }

    public async Task StartAsync(Campaign campaign, List<Channel>? rows, CancellationToken ct)
    {
        rows ??= await RowsAsync(campaign.Id, ct);
        var now = clock.GetUtcNow();
        campaign.StartedAt ??= now;
        var ready = rows.Count > 0 && rows.All(r => r.Health == ChannelHealth.Ready);
        campaign.Status = ready ? CampaignStatus.Running : CampaignStatus.Paused;
        campaign.PausedFor = ready ? null : PauseReason.LostRights;
        campaign.UpdatedAt = now;
        await EnsureLinksAsync(campaign, rows, ct);
        await db.SaveChangesAsync(ct);
    }

    public async Task PauseAsync(Campaign campaign, CancellationToken ct)
    {
        if (campaign.Status is not (CampaignStatus.Running or CampaignStatus.Paused))
            throw new BotProblem(400, "invalid", Words.T("Only a campaign that has started can be paused.",
                "فقط کمپینی که شروع شده می‌تواند متوقف شود."));
        campaign.Status = CampaignStatus.Paused;
        campaign.PausedFor = PauseReason.Owner;
        campaign.UpdatedAt = clock.GetUtcNow();
        await db.SaveChangesAsync(ct);
    }

    public async Task ResumeAsync(Campaign campaign, CancellationToken ct)
    {
        if (campaign.Status != CampaignStatus.Paused) return;
        var rows = await RowsAsync(campaign.Id, ct);
        var broken = rows.FirstOrDefault(r => r.Health != ChannelHealth.Ready);
        if (rows.Count == 0 || broken is not null)
            throw new BotProblem(400, "invalid", broken is null
                ? Words.T("None of its bots has the channel any more.", "هیچ‌کدام از ربات‌هایش دیگر این کانال را ندارند.")
                : Words.T($"@{await BotNameAsync(broken.BotId, ct)} still can't check members of {broken.Title}. Make it an admin there first.",
                    $"ربات @{await BotNameAsync(broken.BotId, ct)} هنوز نمی‌تواند اعضای {broken.Title} را بررسی کند. اول آن را آنجا ادمین کنید."));
        campaign.Status = CampaignStatus.Running;
        campaign.PausedFor = null;
        campaign.UpdatedAt = clock.GetUtcNow();
        await EnsureLinksAsync(campaign, rows, ct);
        await db.SaveChangesAsync(ct);
        await SettleAsync(campaign, clock.GetUtcNow(), ct);
    }

    public async Task FinishAsync(Campaign campaign, FinishReason reason, CancellationToken ct)
    {
        if (campaign.Status == CampaignStatus.Finished) return;
        var now = clock.GetUtcNow();
        campaign.Status = CampaignStatus.Finished;
        campaign.FinishedFor = reason;
        campaign.FinishedAt = now;
        campaign.PausedFor = null;
        campaign.UpdatedAt = now;
        foreach (var row in await RowsAsync(campaign.Id, ct)) await TryAsync(() => channels.DropCampaignLinkAsync(row, ct));
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Campaign {Name} finished ({Reason}) with {Joins} joins", campaign.Name, reason, campaign.Joins);
    }

    /// <summary>
    /// Deletes a campaign and what it counted. Its channels stay with their bots, switched off, so they don't silently
    /// become permanent gate channels.
    /// </summary>
    public async Task DeleteAsync(Campaign campaign, CancellationToken ct)
    {
        foreach (var row in await RowsAsync(campaign.Id, ct))
        {
            await TryAsync(() => channels.DropCampaignLinkAsync(row, ct));
            row.CampaignId = null;
            row.InGate = false;
        }
        db.Campaigns.Remove(campaign);
        await db.SaveChangesAsync(ct);
    }

    /// <summary>
    /// The clock: starts what's due, ends what's over, pauses campaigns whose bot can no longer check members (and
    /// resumes them when it can again), retries missing invite links and revokes finished ones. Returns how many
    /// campaigns changed state.
    /// </summary>
    public async Task<int> TickAsync(CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var changed = 0;
        var open = await db.Campaigns.Where(c => c.Status != CampaignStatus.Finished).ToListAsync(ct);
        foreach (var campaign in open)
        {
            var before = campaign.Status;
            var rows = await RowsAsync(campaign.Id, ct);
            if (campaign.Status == CampaignStatus.Scheduled)
            {
                if (campaign.StartsAt <= now) await StartAsync(campaign, rows, ct);
            }
            else if (!await SettleAsync(campaign, now, ct))
            {
                var ready = rows.Count > 0 && rows.All(r => r.Health == ChannelHealth.Ready);
                if (campaign.Status == CampaignStatus.Running && !ready)
                {
                    campaign.Status = CampaignStatus.Paused;
                    campaign.PausedFor = PauseReason.LostRights;
                    campaign.UpdatedAt = now;
                    logger.LogWarning("Campaign {Name} paused: a bot can't check members of {Chat} any more", campaign.Name,
                        campaign.ChatTitle);
                }
                else if (campaign is { Status: CampaignStatus.Paused, PausedFor: PauseReason.LostRights } && ready)
                {
                    campaign.Status = CampaignStatus.Running;
                    campaign.PausedFor = null;
                    campaign.UpdatedAt = now;
                }
                if (campaign.Status == CampaignStatus.Running) await EnsureLinksAsync(campaign, rows, ct);
            }
            if (campaign.Status != before) changed++;
        }

        var stale = await (
            from row in db.Channels
            join k in db.Campaigns on row.CampaignId equals k.Id
            where row.CampaignLink != null && k.Status == CampaignStatus.Finished
            select row).ToListAsync(ct);
        foreach (var row in stale) await TryAsync(() => channels.DropCampaignLinkAsync(row, ct));
        await db.SaveChangesAsync(ct);
        return changed;
    }

    /// <summary>Finishes a started campaign that reached its end date or its target. Returns true if it did.</summary>
    private async Task<bool> SettleAsync(Campaign campaign, DateTimeOffset now, CancellationToken ct)
    {
        if (campaign.Status is not (CampaignStatus.Running or CampaignStatus.Paused)) return false;
        if (campaign.EndsAt is { } end && end <= now)
        {
            await FinishAsync(campaign, FinishReason.EndDate, ct);
            return true;
        }
        if (campaign.Target is { } target && campaign.Progress >= target)
        {
            await FinishAsync(campaign, FinishReason.Target, ct);
            return true;
        }
        return false;
    }

    private async Task EnsureLinksAsync(Campaign campaign, List<Channel> rows, CancellationToken ct)
    {
        foreach (var row in rows.Where(r => r.CampaignLink is null))
            await TryAsync(() => channels.EnsureCampaignLinkAsync(row, campaign.Name, ct));
    }

    public Task<List<Channel>> RowsAsync(Guid campaignId, CancellationToken ct) =>
        db.Channels.Where(c => c.CampaignId == campaignId).ToListAsync(ct);

    private Task<string> BotNameAsync(Guid botId, CancellationToken ct) =>
        db.Bots.Where(b => b.Id == botId).Select(b => b.Username).SingleAsync(ct);

    /// <summary>Telegram being unreachable never stops the clock or an owner's action: the link is retried later.</summary>
    private async Task TryAsync(Func<Task> action)
    {
        try
        {
            await action();
        }
        catch (BotProblem problem)
        {
            logger.LogInformation("A campaign link change waits for Telegram: {Problem}", problem.Message);
        }
    }

    private static string[] Categories(string[]? categories) =>
        (categories ?? []).Select(c => c.Trim()).Where(c => c.Length is > 0 and <= 40).Distinct().ToArray();
}
