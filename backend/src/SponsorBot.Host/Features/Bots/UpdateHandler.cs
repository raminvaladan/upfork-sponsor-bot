using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Queue;
using SponsorBot.Data;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Telegram;

namespace SponsorBot.Host.Features.Bots;

public sealed record ClaimedUpdate(long Id, Guid BotId, long UpdateId, string Kind, long ChatKey, string Payload, int Attempts);

/// <summary>
/// What a bot does with each update. Phase 2: remember who started it and greet them, and keep track of who blocked
/// it and which channels it was added to. Later phases hang content, the gate and the ad shop off the same switch.
/// </summary>
public sealed class UpdateHandler(SponsorBotDbContext db, Outbox outbox, TimeProvider clock)
{
    public async Task HandleAsync(ClaimedUpdate claimed, CancellationToken ct)
    {
        var update = JsonSerializer.Deserialize<TgUpdate>(claimed.Payload, TelegramJson.Options)
            ?? throw new InvalidDataException("The update was empty.");

        switch (claimed.Kind)
        {
            case "message" when update.Message is { } message:
                await OnMessageAsync(claimed.BotId, message, ct);
                break;
            case "my_chat_member" when update.MyChatMember is { } change:
                await OnMyChatMemberAsync(claimed.BotId, change, ct);
                break;
            // callback_query (phase 4), chat_member and chat_join_request (phase 5) already arrive and are kept;
            // until those phases they are marked done without action.
        }

        await db.SaveChangesAsync(ct);
        await outbox.FlushAsync(ct);
    }

    private async Task OnMessageAsync(Guid botId, TgMessage message, CancellationToken ct)
    {
        if (message.Chat.Type != "private" || message.From is not { IsBot: false } from) return;

        var isStart = StartCommand.TryParse(message.Text, out var source);
        var at = FromUnix(message.Date);
        await RememberUserAsync(botId, from, at, source, isStart ? 1 : 0, ct);

        if (isStart)
            outbox.SendMessage(botId, from.Id, BotTexts.Fill(BotTexts.Welcome, from.FirstName),
                OutboxPriority.Interactive, "welcome");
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
    }

    private static DateTimeOffset FromUnix(long seconds) => DateTimeOffset.FromUnixTimeSeconds(seconds);

    private static string? Clip(string? value, int max) => value is null || value.Length <= max ? value : value[..max];
}
