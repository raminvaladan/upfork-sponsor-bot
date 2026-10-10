using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Gating;
using SponsorBot.Core.Library;
using SponsorBot.Core.Queue;
using SponsorBot.Data;
using SponsorBot.Host.Features.AdShop;
using SponsorBot.Host.Features.Gate;
using SponsorBot.Host.Features.Library;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Telegram;

namespace SponsorBot.Host.Features.Bots;

public sealed record ClaimedUpdate(long Id, Guid BotId, long UpdateId, string Kind, long ChatKey, string Payload, int Attempts);

/// <summary>
/// What a bot does with each update: remember who started it, hand out content from links behind the gate, let
/// uploaders add content, take ad orders, and keep track of who blocked it, which channels it was added to, and who
/// left a gate channel. Everything one update does is saved together, or not at all.
/// </summary>
public sealed class UpdateHandler(SponsorBotDbContext db, Outbox outbox, DeliveryService delivery, UploadDesk uploads,
    GateService gate, ChannelService channels, ChannelClaims claims, BotProfiles profiles, AdDesk ads, TimeProvider clock)
{
    public async Task HandleAsync(ClaimedUpdate claimed, CancellationToken ct)
    {
        using var raw = JsonDocument.Parse(claimed.Payload);
        var update = raw.RootElement.Deserialize<TgUpdate>(TelegramJson.Options)
            ?? throw new InvalidDataException("The update was empty.");

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        switch (claimed.Kind)
        {
            case "message" when update.Message is { } message:
                await OnMessageAsync(claimed.BotId, message, raw.RootElement.GetProperty("message"), ct);
                break;
            case "callback_query" when update.CallbackQuery is { } query:
                if (query.Data?.StartsWith(AdDesk.CallbackPrefix, StringComparison.Ordinal) == true)
                    await ads.OnCallbackAsync(claimed.BotId, query, ct);
                else if (await gate.OnCallbackAsync(claimed.BotId, query, ct) is { } passed)
                    await delivery.DeliverAfterGateAsync(passed, query.From, ct);
                break;
            case "my_chat_member" when update.MyChatMember is { } change:
                await OnMyChatMemberAsync(claimed.BotId, change, ct);
                break;
            case "chat_member" when update.ChatMember is { } change:
                await gate.OnChatMemberAsync(claimed.BotId, change, ct);
                break;
            case "chat_join_request" when update.ChatJoinRequest is { } request:
                await gate.OnJoinRequestAsync(claimed.BotId, request, ct);
                break;
        }

        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        await outbox.FlushAsync(ct);
    }

    private async Task OnMessageAsync(Guid botId, TgMessage message, JsonElement raw, CancellationToken ct)
    {
        if (message.Chat.Type != "private" || message.From is not { IsBot: false } from) return;

        var isStart = StartCommand.TryParse(message.Text, out var payload);
        var at = FromUnix(message.Date);
        var isInvite = payload?.StartsWith(ContentRules.InvitePrefix, StringComparison.Ordinal) == true;
        var isClaim = payload?.StartsWith(ChannelClaim.Prefix, StringComparison.Ordinal) == true;
        await RememberUserAsync(botId, from, at, isInvite || isClaim ? null : payload, isStart ? 1 : 0, ct);
        var botUsername = await db.Bots.Where(b => b.Id == botId).Select(b => b.Username).SingleAsync(ct);

        if (isStart)
        {
            if (payload == AdDesk.StartPayload)
                await ads.ShowShopAsync(botId, from, null, ct);
            else if (isInvite)
                await uploads.ClaimAsync(botId, botUsername, from, payload!, ct);
            else if (isClaim)
                await claims.OpenAsync(botId, from, payload!, ct);
            else if (ContentRules.TryParseLink(payload, out var code, out var source) &&
                     await delivery.OpenAsync(botId, from, code, source, ct))
            {
            }
            else if (await uploads.IsUploaderAsync(botId, from.Id, ct))
                uploads.SendHelp(botId, botUsername, from.Id);
            else
            {
                var profile = await profiles.GetAsync(botId, ct);
                outbox.SendHtml(botId, from.Id, profile.For(from, MessageTexts.Welcome), OutboxPriority.Interactive, "welcome");
            }
            return;
        }

        if (AdDesk.Command(message.Text) is { } command)
        {
            await ads.OnCommandAsync(botId, from, command, ct);
            return;
        }

        // A post forwarded to add a private channel from the panel.
        if (await claims.TakeForwardAsync(botId, from, raw, ct)) return;

        // Someone in the middle of an ad order: what they send is the next step's answer.
        if (await ads.OnMessageAsync(botId, from, raw, ct)) return;

        // Anything else matters only from uploaders: files become content. Others' messages are just remembered.
        if (await uploads.IsUploaderAsync(botId, from.Id, ct))
            await uploads.HandleAsync(botId, botUsername, from, raw, ct);
    }

    /// <summary>Adds the person, or refreshes their name and last visit. The first source is kept from the first visit.</summary>
    private Task RememberUserAsync(Guid botId, TgUser from, DateTimeOffset at, string? source, int starts,
        CancellationToken ct) =>
        db.Database.ExecuteSqlAsync($"""
            INSERT INTO bot_users (bot_id, user_id, first_name, last_name, username, language_code, is_premium,
                                   first_seen_at, last_seen_at, first_source, starts)
            VALUES ({botId}, {from.Id}, {Clip(from.FirstName, 128)}, {Clip(from.LastName, 128)}, {from.Username},
                    {Clip(from.LanguageCode, 16)}, {from.IsPremium ?? false}, {at}, {at}, {source}, {starts})
            ON CONFLICT (bot_id, user_id) DO UPDATE SET
                first_name = excluded.first_name,
                last_name = excluded.last_name,
                username = excluded.username,
                language_code = COALESCE(excluded.language_code, bot_users.language_code),
                is_premium = excluded.is_premium,
                last_seen_at = GREATEST(bot_users.last_seen_at, excluded.last_seen_at),
                starts = bot_users.starts + excluded.starts,
                blocked_at = NULL
            """, ct);

    private async Task OnMyChatMemberAsync(Guid botId, TgChatMemberUpdated change, CancellationToken ct)
    {
        var at = FromUnix(change.Date);
        var status = change.NewChatMember.Status;

        if (change.Chat.Type == "private")
        {
            // The person blocked the bot (kicked) or unblocked it (member).
            DateTimeOffset? blockedAt = status == MemberStatus.Kicked ? at : null;
            await db.BotUsers
                .Where(u => u.BotId == botId && u.UserId == change.Chat.Id)
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.BlockedAt, blockedAt), ct);
            return;
        }

        var member = change.NewChatMember;
        var creator = status == MemberStatus.Creator;
        var admin = status == MemberStatus.Administrator;
        var canInvite = creator || (admin && member.CanInviteUsers == true);
        var canPost = creator || (admin && (member.CanPostMessages ?? change.Chat.Type != "channel"));
        var canDelete = creator || (admin && member.CanDeleteMessages == true);
        var now = clock.GetUtcNow();

        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO bot_chats (bot_id, chat_id, type, title, username, bot_status, can_invite_users,
                                   can_post_messages, can_delete_messages, updated_at)
            VALUES ({botId}, {change.Chat.Id}, {change.Chat.Type}, {Clip(change.Chat.Title, 256)}, {change.Chat.Username},
                    {status}, {canInvite}, {canPost}, {canDelete}, {now})
            ON CONFLICT (bot_id, chat_id) DO UPDATE SET
                type = excluded.type, title = excluded.title, username = excluded.username,
                bot_status = excluded.bot_status, can_invite_users = excluded.can_invite_users,
                can_post_messages = excluded.can_post_messages, can_delete_messages = excluded.can_delete_messages,
                updated_at = excluded.updated_at
            """, ct);

        // A gate channel follows the bot's rights at once: lost admin rights stop the gate there, new ones start it.
        await channels.OnBotRightsChangedAsync(botId, change, ct);
    }

    private static DateTimeOffset FromUnix(long seconds) => DateTimeOffset.FromUnixTimeSeconds(seconds);

    private static string? Clip(string? value, int max) => value is null || value.Length <= max ? value : value[..max];
}
