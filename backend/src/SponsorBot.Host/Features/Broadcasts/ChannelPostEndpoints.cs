using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Broadcasts;
using SponsorBot.Core.Gating;
using SponsorBot.Data;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.Broadcasts;

public sealed record ChannelPostInput(Guid ContentId, Guid ChannelId, string? Text, string? ButtonText, string? Source, bool Pin,
    bool Silent, DateTimeOffset? PostAt);

public sealed record PostTarget(Guid Id, Guid BotId, string Title, string? Username, bool HasPhoto, bool CanPost, bool CanPin,
    string? Problem, int? MemberCount);

public sealed record ChannelPostRow(Guid Id, Guid BotId, string BotUsername, Guid ChannelId, string ChatTitle, string? ChatUsername,
    Guid ContentId, string ContentTitle, string? ContentCode, string Text, string ButtonText, string? Source, string WatchLink,
    bool Pin, bool Silent, bool HasCover, DateTimeOffset PostAt, PostStatus Status, DateTimeOffset? PostedAt, string? Link,
    string? Problem, DateTimeOffset CreatedAt);

/// <summary>Channel posts: the channels a bot can post in, and posts with a Watch button, now or later.</summary>
public static class ChannelPostEndpoints
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static void MapChannelPosts(this RouteGroupBuilder api)
    {
        // Posting content to channels is an operator's work too.
        var manage = WorkspaceEndpoints.OperatePolicy;
        var posts = api.MapGroup("/channel-posts");

        posts.MapGet("/", async (Guid? bot, string? status, SponsorBotDbContext db, CancellationToken ct) =>
        {
            var query = db.ChannelPosts.AsNoTracking().Where(p => bot == null || p.BotId == bot);
            query = status switch
            {
                "scheduled" => query.Where(p => p.Status == PostStatus.Scheduled || p.Status == PostStatus.Sending),
                "posted" => query.Where(p => p.Status == PostStatus.Posted),
                "failed" => query.Where(p => p.Status == PostStatus.Failed || p.Status == PostStatus.Cancelled),
                _ => query,
            };
            var list = await query.OrderByDescending(p => p.PostAt).Take(200).ToListAsync(ct);
            return Results.Ok(await RowsAsync(db, list, ct));
        });

        posts.MapGet("/targets", async (Guid bot, SponsorBotDbContext db, CancellationToken ct) =>
        {
            var owner = await db.Bots.AsNoTracking().SingleOrDefaultAsync(b => b.Id == bot, ct);
            if (owner is null) return Results.Ok(Array.Empty<PostTarget>());
            // The bot's own channels: not a sponsor's campaign channel.
            var channels = await db.Channels.AsNoTracking().Where(c => c.BotId == bot && c.CampaignId == null && c.Type == "channel")
                .OrderBy(c => c.Position).ToListAsync(ct);
            return Results.Ok(channels.Select(c =>
            {
                var problem = Stored.Show(ChannelPostService.CanPost(c, owner));
                return new PostTarget(c.Id, c.BotId, c.Title, c.Username, c.HasPhoto, problem is null, c.CanPinMessages, problem, c.MemberCount);
            }).ToList());
        });

        posts.MapGet("/{id:guid}/cover", async (Guid id, SponsorBotDbContext db, CancellationToken ct) =>
        {
            var cover = await db.ChannelPostMedia.AsNoTracking().SingleOrDefaultAsync(m => m.PostId == id, ct);
            return cover is null ? Results.NotFound() : Results.File(cover.Data, cover.ContentType);
        });

        // A form: "data" (the post, as JSON) and, optionally, "cover" (a picture). One request, so a post going out now
        // can't leave before its cover arrives.
        posts.MapPost("/", async (HttpRequest request, SponsorBotDbContext db, HttpContext http, TimeProvider clock,
            CancellationToken ct) =>
        {
            if (!request.HasFormContentType) return Invalid("data", Words.T("Send the post as a form.",
                "پست را به صورت فرم بفرستید."));
            var form = await request.ReadFormAsync(ct);
            ChannelPostInput? input;
            try
            {
                input = JsonSerializer.Deserialize<ChannelPostInput>(form["data"].ToString(), Json);
            }
            catch (JsonException)
            {
                input = null;
            }
            if (input is null) return Invalid("data", Words.T("The post couldn't be read.", "پست خوانده نشد."));

            var now = clock.GetUtcNow();
            var post = new ChannelPost { ChatTitle = "", Text = "", ButtonText = "", CreatedBy = http.User.UserId(), CreatedAt = now };
            var cover = form.Files.GetFile("cover");
            if (await ApplyAsync(post, input, cover is not null, db, now, ct) is { } invalid) return invalid;
            if (cover is not null)
            {
                var (_, problem) = BroadcastRules.CheckCover(cover.ContentType, cover.Length);
                if (problem is not null) return Invalid("cover", problem);
                using var buffer = new MemoryStream();
                await cover.CopyToAsync(buffer, ct);
                db.ChannelPostMedia.Add(new ChannelPostMedia
                {
                    PostId = post.Id, Data = buffer.ToArray(), ContentType = cover.ContentType,
                    FileName = BroadcastEndpoints.SafeName(cover.FileName, "photo"),
                });
            }
            db.ChannelPosts.Add(post);
            Audit.Add(db, http, clock, "channel-post.create", target: post.Id.ToString(),
                data: new { post.ChatTitle, post.PostAt, post.ContentId });
            await db.SaveChangesAsync(ct);
            return Results.Ok((await RowsAsync(db, [post], ct))[0]);
        }).RequireAuthorization(manage);

        posts.MapPut("/{id:guid}", async (Guid id, ChannelPostInput input, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) =>
        {
            var post = await db.ChannelPosts.SingleOrDefaultAsync(p => p.Id == id, ct);
            if (post is null) return NotFound();
            if (post.Status != PostStatus.Scheduled)
                return ApiResults.Error(StatusCodes.Status409Conflict, "locked", Words.T("It has gone out already, so it can't be changed.",
                    "قبلاً منتشر شده، پس تغییر نمی‌کند."));
            var hasCover = await db.ChannelPostMedia.AnyAsync(m => m.PostId == id, ct);
            if (await ApplyAsync(post, input, hasCover, db, clock.GetUtcNow(), ct) is { } invalid) return invalid;
            post.Problem = null;
            Audit.Add(db, http, clock, "channel-post.update", target: id.ToString(), data: new { post.ChatTitle, post.PostAt });
            await db.SaveChangesAsync(ct);
            return Results.Ok((await RowsAsync(db, [post], ct))[0]);
        }).RequireAuthorization(manage);

        posts.MapPost("/{id:guid}/cancel", async (Guid id, ChannelPostService service, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) =>
        {
            var post = await db.ChannelPosts.SingleOrDefaultAsync(p => p.Id == id, ct);
            if (post is null) return NotFound();
            if (!await service.CancelAsync(post, ct))
                return ApiResults.Error(StatusCodes.Status409Conflict, "too_late", Words.T("It has gone out already.",
                    "قبلاً منتشر شده است."));
            Audit.Add(db, http, clock, "channel-post.cancel", target: id.ToString(), data: new { post.ChatTitle });
            await db.SaveChangesAsync(ct);
            return Results.Ok((await RowsAsync(db, [post], ct))[0]);
        }).RequireAuthorization(manage);

        posts.MapDelete("/{id:guid}", async (Guid id, SponsorBotDbContext db, HttpContext http, TimeProvider clock, CancellationToken ct) =>
        {
            var post = await db.ChannelPosts.SingleOrDefaultAsync(p => p.Id == id, ct);
            if (post is null) return NotFound();
            if (post.Status is PostStatus.Scheduled or PostStatus.Sending)
                return ApiResults.Error(StatusCodes.Status409Conflict, "busy", Words.T("Cancel it first.",
                    "اول آن را لغو کنید."));
            db.ChannelPosts.Remove(post);
            Audit.Add(db, http, clock, "channel-post.delete", target: id.ToString(), data: new { post.ChatTitle });
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }).RequireAuthorization(manage);
    }

    private static async Task<IResult?> ApplyAsync(ChannelPost post, ChannelPostInput input, bool hasCover, SponsorBotDbContext db,
        DateTimeOffset now, CancellationToken ct)
    {
        var content = await db.Contents.AsNoTracking().SingleOrDefaultAsync(c => c.Id == input.ContentId, ct);
        var channel = await db.Channels.AsNoTracking().SingleOrDefaultAsync(c => c.Id == input.ChannelId, ct);
        var source = string.IsNullOrWhiteSpace(input.Source) ? null : input.Source.Trim();
        var errors = new FieldErrors()
            .Check("contentId", content is null ? Words.T("Pick the content the Watch button opens.",
                "محتوایی را که دکمهٔ «مشاهده» باز می‌کند انتخاب کنید.") : null)
            .Check("channelId", channel is null ? Words.T("Pick a channel.", "یک کانال انتخاب کنید.") :
                content is not null && channel.BotId != content.BotId ? Words.T("Pick one of the channels of the content's bot.",
                    "یکی از کانال‌های ربات این محتوا را انتخاب کنید.") :
                channel.CampaignId is not null ? Words.T("That's a sponsor's channel.", "این کانال یک اسپانسر است.") : null)
            .Check("text", BroadcastRules.CheckPostText(input.Text, hasCover))
            .Check("buttonText", BroadcastRules.CheckButtonText(input.ButtonText))
            .Check("source", BroadcastRules.CheckSource(source))
            .Check("postAt", input.PostAt is { } at && at > now.AddDays(366) ? Words.T("Pick a time within a year.",
                "زمانی تا یک سال آینده انتخاب کنید.") : null);
        if (errors.Any) return errors.ToResult();

        post.BotId = content!.BotId;
        post.ContentId = content.Id;
        post.ChannelId = channel!.Id;
        post.ChatId = channel.ChatId;
        post.ChatTitle = channel.Title;
        post.ChatUsername = channel.Username;
        post.Text = input.Text!;
        post.ButtonText = input.ButtonText!.Trim();
        post.Source = source;
        post.Pin = input.Pin;
        post.Silent = input.Silent;
        post.PostAt = input.PostAt is { } when && when > now ? when : now;
        post.Status = PostStatus.Scheduled;
        post.UpdatedAt = now;
        return null;
    }

    private static async Task<List<ChannelPostRow>> RowsAsync(SponsorBotDbContext db, List<ChannelPost> posts, CancellationToken ct)
    {
        var ids = posts.Select(p => p.Id).ToList();
        var contentIds = posts.Select(p => p.ContentId).Distinct().ToList();
        var bots = await db.Bots.AsNoTracking().ToDictionaryAsync(b => b.Id, b => b.Username, ct);
        var contents = await db.Contents.AsNoTracking().Where(c => contentIds.Contains(c.Id))
            .ToDictionaryAsync(c => c.Id, c => new { c.Title, c.Code }, ct);
        var covers = await db.ChannelPostMedia.AsNoTracking().Where(m => ids.Contains(m.PostId)).Select(m => m.PostId).ToListAsync(ct);
        return posts.Select(p =>
        {
            var bot = bots.GetValueOrDefault(p.BotId, "removed_bot");
            var content = contents.GetValueOrDefault(p.ContentId);
            return new ChannelPostRow(p.Id, p.BotId, bot, p.ChannelId, p.ChatTitle, p.ChatUsername, p.ContentId,
                content?.Title ?? Words.T("Removed content", "محتوای حذف‌شده"), content?.Code, p.Text, p.ButtonText, p.Source,
                content is null ? "" : ChannelPostService.WatchLink(bot, content.Code, p.Source), p.Pin, p.Silent,
                covers.Contains(p.Id), p.PostAt, p.Status, p.PostedAt, ChannelPostService.Link(p), Stored.Show(p.Problem), p.CreatedAt);
        }).ToList();
    }

    private static IResult Invalid(string field, string problem) =>
        ApiResults.Invalid(new Dictionary<string, string> { [field] = problem });

    private static IResult NotFound() =>
        ApiResults.Error(StatusCodes.Status404NotFound, "not_found", Words.T("That post doesn't exist any more.",
            "این پست دیگر وجود ندارد."));
}
