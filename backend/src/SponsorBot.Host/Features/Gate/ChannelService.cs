using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Gating;
using SponsorBot.Data;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Telegram;

namespace SponsorBot.Host.Features.Gate;

/// <summary>What one bot can do in a channel, checked live.</summary>
public sealed record BotCheck(Guid BotId, string BotUsername, string? Status, bool CanInviteUsers, bool CanPostMessages,
    bool CanDeleteMessages, ChannelHealth Health, string? Problem, Guid? ChannelId, bool CanPinMessages = false);

/// <summary>A channel as Telegram describes it, and each chosen bot's standing there.</summary>
public sealed record Inspection(long ChatId, string Type, string Title, string? Username, int? MemberCount,
    IReadOnlyList<BotCheck> Bots);

/// <summary>
/// Adding, checking and removing gate channels. Everything is asked of Telegram live: the bot's status and rights, the
/// title, the member count. Each bot also gets an invite link of its own where it may make one.
/// </summary>
public sealed class ChannelService(SponsorBotDbContext db, TelegramApi api, BotDirectory directory, TimeProvider clock,
    ILogger<ChannelService> logger)
{
    public const long MaxPhotoBytes = 1_000_000;

    public async Task<Inspection> InspectAsync(ChannelRef reference, IReadOnlyCollection<Guid> botIds, CancellationToken ct)
    {
        var bots = await RuntimesAsync(botIds, ct);
        TgChatFullInfo? info = null;
        foreach (var bot in bots)
        {
            try
            {
                info = await Telegram(() => api.GetChatAsync(bot.Token, reference.ForApi, ct));
                break;
            }
            catch (TelegramException)
            {
                // A private channel is visible only to bots already in it: try the next bot.
            }
        }

        if (info is null)
            throw new BotProblem(404, "not_found", reference.Username is { } name
                ? Words.T($"Telegram doesn't know @{name}. Check the spelling; if the channel is private, paste a post link instead.",
                    $"تلگرام @{name} را نمی‌شناسد. املایش را بررسی کنید؛ اگر کانال خصوصی است، به جایش لینک یک پست را بچسبانید.")
                : bots.Count == 1
                    ? Words.T($"@{bots[0].Username} can't see that channel. Make it an admin there first, then check again.",
                        $"ربات @{bots[0].Username} این کانال را نمی‌بیند. اول آن را آنجا ادمین کنید، بعد دوباره بررسی کنید.")
                    : Words.T("None of the chosen bots can see that channel. Make them admins there first, then check again.",
                        "هیچ‌کدام از ربات‌های انتخاب‌شده این کانال را نمی‌بینند. اول آن‌ها را آنجا ادمین کنید، بعد دوباره بررسی کنید."),
                "query");
        if (info.Type is not ("channel" or "supergroup"))
            throw new BotProblem(400, "invalid", info.Type == "private"
                ? Words.T("That's a person, not a channel.", "این یک شخص است، نه کانال.")
                : Words.T("That's a basic group. Only channels and supergroups can be part of the gate.",
                    "این یک گروه ساده است. فقط کانال‌ها و سوپرگروه‌ها می‌توانند در قفل عضویت باشند."), "query");

        var checks = new List<BotCheck>();
        int? members = null;
        foreach (var bot in bots)
        {
            var existing = await db.Channels.Where(c => c.BotId == bot.Id && c.ChatId == info.Id)
                .Select(c => (Guid?)c.Id).SingleOrDefaultAsync(ct);
            var check = await CheckBotAsync(bot, info, ct) with { ChannelId = existing };
            checks.Add(check);
            if (members is null && check.Status is "administrator" or "creator")
                members = await TryCountAsync(bot.Token, info.Id, ct);
        }
        return new Inspection(info.Id, info.Type, info.Title ?? "Untitled", info.Username, members, checks);
    }

    /// <summary>Adds the channel to every chosen bot that doesn't have it yet, even before the bot is an admin there.</summary>
    public async Task<List<Channel>> AddAsync(ChannelRef reference, IReadOnlyCollection<Guid> botIds, CancellationToken ct)
    {
        var inspection = await InspectAsync(reference, botIds, ct);
        var added = new List<Channel>();
        var now = clock.GetUtcNow();
        foreach (var check in inspection.Bots.Where(b => b.ChannelId is null))
        {
            var count = await db.Channels.CountAsync(c => c.BotId == check.BotId, ct);
            if (count >= GateRules.MaxChannelsPerBot)
                throw new BotProblem(400, "invalid", Words.T($"@{check.BotUsername} already has {GateRules.MaxChannelsPerBot} channels.",
                    $"ربات @{check.BotUsername} از قبل {GateRules.MaxChannelsPerBot} کانال دارد."), "query");
            var last = await db.Channels.Where(c => c.BotId == check.BotId).MaxAsync(c => (int?)c.Position, ct) ?? -1;

            var channel = new Channel
            {
                BotId = check.BotId,
                ChatId = inspection.ChatId,
                Type = inspection.Type,
                Title = Clip(inspection.Title, 256),
                Username = inspection.Username,
                MemberCount = inspection.MemberCount,
                BotStatus = check.Status ?? "left",
                CanInviteUsers = check.CanInviteUsers,
                CanPostMessages = check.CanPostMessages,
                CanDeleteMessages = check.CanDeleteMessages,
                CanPinMessages = check.CanPinMessages,
                HealthDetail = check.Problem is null ? null : Clip(check.Problem, 300),
                Position = last + 1,
                AddedAt = now,
                UpdatedAt = now,
                CheckedAt = now,
            };
            var bot = await directory.GetAsync(check.BotId, ct);
            if (bot is not null) await EnsureInviteLinkAsync(channel, bot, ct);
            channel.Assess();
            db.Channels.Add(channel);
            await db.SaveChangesAsync(ct);
            if (bot is not null) await RefreshPhotoAsync(channel, bot.Token, ct);
            added.Add(channel);
        }
        return added;
    }

    /// <summary>Asks Telegram again about a channel: title, username, members, the bot's rights, the invite link.</summary>
    public async Task RefreshAsync(Channel channel, bool withPhoto, CancellationToken ct)
    {
        var bot = await directory.GetAsync(channel.BotId, ct);
        if (bot is null || bot.Status != BotStatus.Active) return;
        var now = clock.GetUtcNow();
        channel.CheckedAt = now;
        channel.UpdatedAt = now;

        TgChatFullInfo info;
        try
        {
            info = await Telegram(() => api.GetChatAsync(bot.Token, channel.ChatId.ToString(), ct));
        }
        catch (TelegramException e)
        {
            channel.Health = ChannelHealth.Gone;
            channel.HealthDetail = Clip(e.Description, 300);
            return;
        }

        channel.Title = Clip(info.Title ?? channel.Title, 256);
        channel.Username = info.Username;
        channel.Type = info.Type;
        var check = await CheckBotAsync(bot, info, ct);
        channel.BotStatus = check.Status ?? "left";
        channel.CanInviteUsers = check.CanInviteUsers;
        channel.CanPostMessages = check.CanPostMessages;
        channel.CanDeleteMessages = check.CanDeleteMessages;
        channel.CanPinMessages = check.CanPinMessages;
        channel.HealthDetail = check.Problem is null ? null : Clip(check.Problem, 300);
        if (channel.IsAdmin) channel.MemberCount = await TryCountAsync(bot.Token, channel.ChatId, ct) ?? channel.MemberCount;
        await EnsureInviteLinkAsync(channel, bot, ct);
        channel.Assess();
        if (withPhoto) await RefreshPhotoAsync(channel, bot.Token, ct);
    }

    /// <summary>
    /// Telegram said the bot's own rights in a chat changed (my_chat_member): update the channel at once, so a bot that
    /// lost its admin rights stops gating there, and one that got them starts.
    /// </summary>
    public async Task OnBotRightsChangedAsync(Guid botId, TgChatMemberUpdated change, CancellationToken ct)
    {
        var channel = await db.Channels.SingleOrDefaultAsync(c => c.BotId == botId && c.ChatId == change.Chat.Id, ct);
        if (channel is null) return;
        var (status, invite, post, delete, pin) = Rights(change.NewChatMember, change.Chat.Type);
        channel.BotStatus = status;
        channel.CanInviteUsers = invite;
        channel.CanPostMessages = post;
        channel.CanDeleteMessages = delete;
        channel.CanPinMessages = pin;
        if (change.Chat.Title is { Length: > 0 } title) channel.Title = Clip(title, 256);
        channel.Username = change.Chat.Username ?? channel.Username;
        channel.HealthDetail = null;
        channel.UpdatedAt = channel.CheckedAt = clock.GetUtcNow();
        if (await directory.GetAsync(botId, ct) is { } bot) await EnsureInviteLinkAsync(channel, bot, ct);
        channel.Assess();
    }

    public async Task RemoveAsync(Channel channel, CancellationToken ct)
    {
        if (channel.InviteLink is { } link) await RevokeAsync(channel, link, ct);
        if (channel.CampaignLink is { } campaignLink) await RevokeAsync(channel, campaignLink, ct);
        db.Channels.Remove(channel);
        await db.SaveChangesAsync(ct);
    }

    private async Task<BotCheck> CheckBotAsync(BotRuntime bot, TgChatFullInfo info, CancellationToken ct)
    {
        try
        {
            var member = await Telegram(() => api.GetChatMemberAsync(bot.Token, info.Id, bot.TelegramId, ct));
            var (status, invite, post, delete, pin) = Rights(member, info.Type);
            var admin = status is "administrator" or "creator";
            var health = !admin ? ChannelHealth.NotAdmin
                : invite || info.Username is not null ? ChannelHealth.Ready
                : ChannelHealth.NoJoinLink;
            return new BotCheck(bot.Id, bot.Username, status, invite, post, delete, health, null, null, pin);
        }
        catch (TelegramException e)
        {
            return new BotCheck(bot.Id, bot.Username, null, false, false, false, ChannelHealth.NotAdmin, e.Description, null);
        }
    }

    /// <summary>The bot's own invite link (named after it), when it may make one and has none yet.</summary>
    private async Task EnsureInviteLinkAsync(Channel channel, BotRuntime bot, CancellationToken ct)
    {
        if (channel.InviteLink is not null || !channel.IsAdmin || !channel.CanInviteUsers) return;
        try
        {
            var link = await Telegram(() => api.CreateChatInviteLinkAsync(bot.Token, channel.ChatId, $"Gate · @{bot.Username}", ct,
                channel.CountRequests));
            channel.InviteLink = link.InviteLink;
        }
        catch (TelegramException e)
        {
            logger.LogInformation("Bot {BotId}: couldn't make an invite link for {Channel}: {Error}", bot.Id, channel.Title,
                e.Description);
        }
    }

    /// <summary>
    /// A link of the campaign's own, named after it, so joins through it are credited to it. Throws a
    /// <see cref="BotProblem"/> when Telegram can't be reached; other refusals leave the bot's own link in place.
    /// </summary>
    public async Task EnsureCampaignLinkAsync(Channel channel, string campaignName, CancellationToken ct)
    {
        if (channel.CampaignLink is not null || !channel.IsAdmin || !channel.CanInviteUsers) return;
        if (await directory.GetAsync(channel.BotId, ct) is not { Status: BotStatus.Active } bot) return;
        try
        {
            var link = await Telegram(() => api.CreateChatInviteLinkAsync(bot.Token, channel.ChatId, campaignName, ct,
                channel.CountRequests));
            channel.CampaignLink = link.InviteLink;
        }
        catch (TelegramException e)
        {
            logger.LogInformation("Bot {BotId}: couldn't make a campaign link for {Channel}: {Error}", bot.Id, channel.Title,
                e.Description);
        }
    }

    /// <summary>Revokes a finished campaign's link (best effort) and forgets it.</summary>
    public async Task DropCampaignLinkAsync(Channel channel, CancellationToken ct)
    {
        if (channel.CampaignLink is not { } link) return;
        await RevokeAsync(channel, link, ct);
        channel.CampaignLink = null;
    }

    /// <summary>
    /// Switches a channel to (or from) join requests: the bot's links are made again to ask to join, or to join
    /// straight away.
    /// </summary>
    public async Task SetCountRequestsAsync(Channel channel, bool countRequests, string? campaignName, CancellationToken ct)
    {
        if (channel.CountRequests == countRequests) return;
        channel.CountRequests = countRequests;
        if (await directory.GetAsync(channel.BotId, ct) is not { Status: BotStatus.Active } bot) return;
        if (channel.InviteLink is { } old)
        {
            await RevokeAsync(channel, old, ct);
            channel.InviteLink = null;
        }
        await EnsureInviteLinkAsync(channel, bot, ct);
        if (channel.CampaignLink is { } campaignLink && campaignName is not null)
        {
            await RevokeAsync(channel, campaignLink, ct);
            channel.CampaignLink = null;
            await EnsureCampaignLinkAsync(channel, campaignName, ct);
        }
    }

    private async Task RevokeAsync(Channel channel, string link, CancellationToken ct)
    {
        if (await directory.GetAsync(channel.BotId, ct) is not { Status: BotStatus.Active } bot) return;
        try
        {
            await api.RevokeChatInviteLinkAsync(bot.Token, channel.ChatId, link, ct);
        }
        catch (TelegramException e)
        {
            logger.LogInformation("Couldn't revoke a link of {Channel}: {Error}", channel.Title, e.Description);
        }
    }

    private async Task<int?> TryCountAsync(string token, long chatId, CancellationToken ct)
    {
        try
        {
            return await Telegram(() => api.GetChatMemberCountAsync(token, chatId, ct));
        }
        catch (TelegramException)
        {
            return null;
        }
    }

    private async Task RefreshPhotoAsync(Channel channel, string token, CancellationToken ct)
    {
        try
        {
            var info = await api.GetChatAsync(token, channel.ChatId.ToString(), ct);
            var existing = await db.ChannelPhotos.SingleOrDefaultAsync(p => p.ChannelId == channel.Id, ct);
            if (info.Photo is null)
            {
                if (existing is not null) db.ChannelPhotos.Remove(existing);
                channel.HasPhoto = false;
                await db.SaveChangesAsync(ct);
                return;
            }

            var file = await api.GetFileAsync(token, info.Photo.SmallFileId, ct);
            if (file.FilePath is null) return;
            var bytes = await api.DownloadFileAsync(token, file.FilePath, MaxPhotoBytes, ct);
            var type = Path.GetExtension(file.FilePath).ToLowerInvariant() switch
            {
                ".png" => "image/png",
                ".webp" => "image/webp",
                _ => "image/jpeg",
            };
            if (existing is null)
                db.ChannelPhotos.Add(new ChannelPhoto { ChannelId = channel.Id, Data = bytes, ContentType = type, UpdatedAt = clock.GetUtcNow() });
            else
            {
                existing.Data = bytes;
                existing.ContentType = type;
                existing.UpdatedAt = clock.GetUtcNow();
            }
            channel.HasPhoto = true;
            await db.SaveChangesAsync(ct);
        }
        catch (TelegramException e)
        {
            logger.LogInformation("Couldn't fetch the photo of {Channel}: {Error}", channel.Title, e.Description);
        }
    }

    private async Task<List<BotRuntime>> RuntimesAsync(IReadOnlyCollection<Guid> botIds, CancellationToken ct)
    {
        var bots = new List<BotRuntime>();
        foreach (var id in botIds.Distinct())
            if (await directory.GetAsync(id, ct) is { } bot)
            {
                if (bot.Status != BotStatus.Active)
                    throw new BotProblem(400, "invalid", bot.Status == BotStatus.Paused
                        ? Words.T($"@{bot.Username} is paused; resume it first.",
                            $"ربات @{bot.Username} متوقف است؛ اول آن را از سر بگیرید.")
                        : Words.T($"@{bot.Username} is not running; resume it first.",
                            $"ربات @{bot.Username} اجرا نمی‌شود؛ اول آن را از سر بگیرید."), "bots");
                bots.Add(bot);
            }
        return bots.Count > 0 ? bots : throw new BotProblem(400, "invalid", Words.T("Choose at least one bot.",
            "دست‌کم یک ربات انتخاب کنید."), "bots");
    }

    /// <summary>
    /// The bot's status and rights, as the gate and the ad shop understand them (creators can do everything). Pinning in
    /// a channel takes "Edit messages of others"; in a group, "Pin messages".
    /// </summary>
    public static (string Status, bool Invite, bool Post, bool Delete, bool Pin) Rights(TgChatMember member, string chatType)
    {
        var creator = member.Status == MemberStatus.Creator;
        var admin = member.Status == MemberStatus.Administrator;
        return (member.Status,
            creator || (admin && member.CanInviteUsers == true),
            creator || (admin && (member.CanPostMessages ?? chatType != "channel")),
            creator || (admin && member.CanDeleteMessages == true),
            creator || (admin && (chatType == "channel" ? member.CanEditMessages == true : member.CanPinMessages == true)));
    }

    /// <summary>Lets a check fail on its own terms, but turns "Telegram can't be reached" into a problem for the owner.</summary>
    private static async Task<T> Telegram<T>(Func<Task<T>> call)
    {
        try
        {
            return await call();
        }
        catch (TelegramException e) when (e.IsTransient)
        {
            throw new BotProblem(502, "telegram_unreachable",
                Words.T("Telegram can't be reached from this server right now. Try again in a moment.",
                    "فعلاً از این سرور به تلگرام دسترسی نیست. کمی بعد دوباره امتحان کنید."));
        }
        catch (TelegramException e) when (e.IsUnauthorized)
        {
            throw new BotProblem(400, "token_refused", Words.T("Telegram refused the bot's token. Replace it on the bot's page.",
                "تلگرام توکن ربات را نپذیرفت. آن را در صفحهٔ ربات عوض کنید."));
        }
    }

    private static string Clip(string value, int max) => value.Length <= max ? value : value[..max];
}
