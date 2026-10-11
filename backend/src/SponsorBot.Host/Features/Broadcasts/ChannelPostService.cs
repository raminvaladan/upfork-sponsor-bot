using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Broadcasts;
using SponsorBot.Core.Gating;
using SponsorBot.Core.Queue;
using SponsorBot.Data;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Host.Infrastructure;
using SponsorBot.Telegram;

namespace SponsorBot.Host.Features.Broadcasts;

/// <summary>
/// Posts in the owner's channels with a Watch button. When a post's time comes, it's checked (the bot runs, may post
/// there, the content is on) and handed to the bot's send queue; once Telegram has it, it's posted, and pinned if
/// asked. A post that can't go out keeps trying for two hours, then fails with the reason.
/// </summary>
public sealed class ChannelPostService(SponsorBotDbContext db, Outbox outbox, TimeProvider clock, ILogger<ChannelPostService> logger)
{
    public const string Purpose = "channel-post";
    public static readonly TimeSpan GiveUpAfter = TimeSpan.FromHours(2);
    private static readonly TimeSpan RetryEvery = TimeSpan.FromSeconds(30);

    /// <summary>The Watch button's link: the content's link in the bot, with the post's source tag.</summary>
    public static string WatchLink(string botUsername, string code, string? source) =>
        $"https://t.me/{botUsername}?start={code}{(string.IsNullOrEmpty(source) ? "" : "-" + source)}";

    /// <summary>What stops a bot posting in a channel now, or null. In English, as a post stores it (<see cref="Stored"/>).</summary>
    public static string? CanPost(Channel? channel, Bot bot)
    {
        if (channel is null) return Stored.PostChannelGone.Write();
        if (bot.Status != BotStatus.Active) return Stored.BotNotRunning.Write(bot.Username);
        if (channel.Health == ChannelHealth.Gone) return Stored.ChannelLost.Write(bot.Username, channel.Title);
        if (!channel.IsAdmin || !channel.CanPostMessages) return Stored.CantPostShort.Write(bot.Username, channel.Title);
        return null;
    }

    public async Task<int> TickAsync(CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var changed = 0;
        var due = await db.ChannelPosts.Where(p => p.Status == PostStatus.Scheduled && p.PostAt <= now &&
                (p.Problem == null || p.UpdatedAt <= now - RetryEvery))
            .OrderBy(p => p.PostAt).Take(20).ToListAsync(ct);
        foreach (var post in due)
        {
            await StartAsync(post, now, ct);
            changed++;
        }

        var sending = await db.ChannelPosts.Where(p => p.Status == PostStatus.Sending).Take(50).ToListAsync(ct);
        foreach (var post in sending)
            if (await FollowAsync(post, now, ct)) changed++;

        await db.SaveChangesAsync(ct);
        await outbox.FlushAsync(ct);
        return changed;
    }

    private async Task StartAsync(ChannelPost post, DateTimeOffset now, CancellationToken ct)
    {
        var bot = await db.Bots.AsNoTracking().SingleAsync(b => b.Id == post.BotId, ct);
        var channel = await db.Channels.AsNoTracking().SingleOrDefaultAsync(c => c.Id == post.ChannelId, ct);
        var content = await db.Contents.AsNoTracking().SingleOrDefaultAsync(c => c.Id == post.ContentId, ct);
        var problem = CanPost(channel, bot) ??
                      (content is null ? Stored.ContentRemoved.Write() :
                       !content.IsAvailable(now) ? Stored.ContentOff.Write(content.Title) : null);
        post.UpdatedAt = now;
        if (problem is not null)
        {
            post.Problem = problem;
            if (now - post.PostAt >= GiveUpAfter)
            {
                post.Status = PostStatus.Failed;
                logger.LogWarning("Channel post {Id} failed: {Problem}", post.Id, problem);
            }
            return;
        }

        var cover = await db.ChannelPostMedia.AsNoTracking().SingleOrDefaultAsync(m => m.PostId == post.Id, ct);
        var text = MessageTexts.Render(BroadcastRules.PostSpec(cover is not null), post.Text, new Dictionary<string, string?>());
        var payload = new JsonObject { ["chat_id"] = channel!.ChatId };
        string method;
        if (cover is not null)
        {
            method = "sendPhoto";
            payload["photo"] = TelegramApi.Attachment(cover.Data, cover.FileName);
            payload["caption"] = text;
        }
        else
        {
            method = "sendMessage";
            payload["text"] = text;
            payload["link_preview_options"] = new JsonObject { ["is_disabled"] = true };
        }
        payload["parse_mode"] = "HTML";
        payload["reply_markup"] = new JsonObject
        {
            ["inline_keyboard"] = new JsonArray(new JsonArray(new JsonObject
            {
                ["text"] = post.ButtonText, ["url"] = WatchLink(bot.Username, content!.Code, post.Source),
            })),
        };
        if (post.Silent) payload["disable_notification"] = true;

        var message = outbox.Enqueue(post.BotId, channel.ChatId, method, payload, OutboxPriority.Shop, Purpose);
        await db.SaveChangesAsync(ct); // the post keeps the message's id
        post.OutboxId = message.Id;
        post.Status = PostStatus.Sending;
        post.ChatId = channel.ChatId;
        post.ChatTitle = channel.Title;
        post.ChatUsername = channel.Username;
        post.Problem = post.Pin && !channel.CanPinMessages
            ? Stored.GoesUnpinned.Write(bot.Username, channel.Title)
            : null;
        post.Pin = post.Pin && channel.CanPinMessages;
    }

    private async Task<bool> FollowAsync(ChannelPost post, DateTimeOffset now, CancellationToken ct)
    {
        var sent = await db.Outbox.AsNoTracking().Where(o => o.Id == post.OutboxId)
            .Select(o => new { o.Status, o.Result, o.Error, o.SentAt }).SingleOrDefaultAsync(ct);
        if (sent is { Status: OutboxStatus.Pending or OutboxStatus.Held }) return false;
        post.UpdatedAt = now;
        if (sent is null || sent.Status == OutboxStatus.Failed)
        {
            post.Status = PostStatus.Failed;
            post.Problem = sent?.Error is { } error ? Stored.PostRefused.Write(error) : Stored.PostLost.Write();
            return true;
        }
        if (sent.Status == OutboxStatus.Cancelled)
        {
            post.Status = PostStatus.Cancelled;
            return true;
        }

        post.Status = PostStatus.Posted;
        post.PostedAt = sent.SentAt ?? now;
        post.MessageId = sent.Result is { } result ? JsonNode.Parse(result)?["message_id"]?.GetValue<long>() : null;
        if (post.Pin && post.MessageId is { } messageId)
            outbox.Enqueue(post.BotId, post.ChatId, "pinChatMessage", new JsonObject
            {
                ["chat_id"] = post.ChatId,
                ["message_id"] = messageId,
                ["disable_notification"] = true,
            }, OutboxPriority.Shop, Purpose);
        logger.LogInformation("Posted in {Channel}", post.ChatTitle);
        return true;
    }

    /// <summary>Stops a post that hasn't gone up; one already handed to Telegram's queue is pulled from it if it can be.</summary>
    public async Task<bool> CancelAsync(ChannelPost post, CancellationToken ct)
    {
        if (post.Status is not (PostStatus.Scheduled or PostStatus.Sending)) return false;
        if (post.Status == PostStatus.Sending &&
            await db.Outbox.Where(o => o.Id == post.OutboxId && o.Status == OutboxStatus.Pending)
                .ExecuteUpdateAsync(s => s.SetProperty(o => o.Status, OutboxStatus.Cancelled), ct) == 0)
            return false;
        post.Status = PostStatus.Cancelled;
        post.UpdatedAt = clock.GetUtcNow();
        await db.SaveChangesAsync(ct);
        return true;
    }

    /// <summary>The post's address in Telegram, once it's up.</summary>
    public static string? Link(ChannelPost post) => RunRules.PostLink(post.ChatId, post.ChatUsername, post.MessageId);
}
