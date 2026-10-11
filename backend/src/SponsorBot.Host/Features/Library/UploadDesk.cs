using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Library;
using SponsorBot.Core.Queue;
using SponsorBot.Data;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Telegram;
using static SponsorBot.Host.Features.Bots.BotTexts;

namespace SponsorBot.Host.Features.Library;

/// <summary>
/// The uploader's side of a bot, inside Telegram. A file, photo, video or album sent to the bot becomes a content with
/// its own link straight away (an album's items join the content its first item made). /pack collects several files,
/// or text, under one link until /done.
/// </summary>
public sealed class UploadDesk(SponsorBotDbContext db, Outbox outbox, TimeProvider clock)
{
    /// <summary>Album items arrive as separate messages; ones this close to the first join its content.</summary>
    public static readonly TimeSpan AlbumWindow = TimeSpan.FromSeconds(20);

    /// <summary>Replies wait this long after an album item, so they come once the whole album is in.</summary>
    public static readonly TimeSpan AlbumSettle = TimeSpan.FromSeconds(2);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public Task<bool> IsUploaderAsync(Guid botId, long userId, CancellationToken ct) =>
        db.Uploaders.AnyAsync(u => u.BotId == botId && u.UserId == userId, ct);

    /// <summary>/start up_XXXX: someone opened an invite link from the panel.</summary>
    public async Task ClaimAsync(Guid botId, string botUsername, TgUser from, string payload, CancellationToken ct)
    {
        var code = payload[ContentRules.InvitePrefix.Length..];
        var now = clock.GetUtcNow();
        var invite = await db.UploaderInvites.SingleOrDefaultAsync(i => i.Code == code && i.BotId == botId, ct);
        if (invite is null || invite.UsedBy is not null || invite.ExpiresAt <= now)
        {
            outbox.SendMessage(botId, from.Id, InviteInvalid, OutboxPriority.Interactive, "uploader-invite");
            return;
        }

        invite.UsedBy = from.Id;
        invite.UsedAt = now;
        var name = from.LastName is null ? from.FirstName : $"{from.FirstName} {from.LastName}";
        var existing = await db.Uploaders.SingleOrDefaultAsync(u => u.BotId == botId && u.UserId == from.Id, ct);
        if (existing is null)
            db.Uploaders.Add(new Core.Library.Uploader
            {
                BotId = botId, UserId = from.Id, Name = name, Username = from.Username, AddedAt = now,
            });
        else
        {
            existing.Name = name;
            existing.Username = from.Username;
        }
        outbox.SendHtml(botId, from.Id, InviteAccepted(botUsername), OutboxPriority.Interactive, "uploader-invite");
    }

    public void SendHelp(Guid botId, string botUsername, long userId) =>
        outbox.SendHtml(botId, userId, UploaderHelp(botUsername), OutboxPriority.Interactive, "uploader-help");

    /// <summary>Anything an uploader sends that isn't /start.</summary>
    public async Task HandleAsync(Guid botId, string botUsername, TgUser from, JsonElement message, CancellationToken ct)
    {
        var text = message.TryGetProperty("text", out var t) ? t.GetString()?.Trim() : null;
        var command = text is { Length: > 1 } && text[0] == '/' ? text.Split(' ', '@')[0].ToLowerInvariant() : null;
        var draft = await db.UploadDrafts.SingleOrDefaultAsync(d => d.BotId == botId && d.UserId == from.Id, ct);

        switch (command)
        {
            case "/help":
                SendHelp(botId, botUsername, from.Id);
                return;
            case "/pack":
                if (draft is not null) db.UploadDrafts.Remove(draft);
                db.UploadDrafts.Add(new UploadDraft { BotId = botId, UserId = from.Id, Items = "[]", StartedAt = clock.GetUtcNow() });
                Reply(botId, from.Id, Say("📦 New pack. Send the files (and any text) in order, then /done. /cancel drops it.",
                    "📦 بستهٔ تازه. فایل‌ها (و هر متنی) را به ترتیب بفرستید، بعد /done. با /cancel رها می‌شود."));
                return;
            case "/cancel":
                if (draft is null)
                {
                    Reply(botId, from.Id, Say("There's no pack in progress.", "بسته‌ای در حال ساخت نیست."));
                    return;
                }
                db.UploadDrafts.Remove(draft);
                Reply(botId, from.Id, Say("The pack was dropped. Nothing was saved.", "بسته رها شد. چیزی ذخیره نشد."));
                return;
            case "/done":
                await FinishPackAsync(botId, botUsername, from.Id, draft, ct);
                return;
            case "/list":
                await ListAsync(botId, botUsername, from.Id, ct);
                return;
            case not null:
                Reply(botId, from.Id, Say("Unknown command. /help lists what works here.",
                    "دستور ناشناخته. /help دستورهایی را که اینجا کار می‌کنند نشان می‌دهد."));
                return;
        }

        var item = ItemReader.Read(message);
        if (item is null)
        {
            Reply(botId, from.Id, NotContent);
            return;
        }

        if (draft is not null)
        {
            var items = JsonSerializer.Deserialize<List<ContentItem>>(draft.Items, Json) ?? [];
            if (items.Count >= ContentRules.MaxItems)
            {
                Reply(botId, from.Id, Say($"A pack holds at most {ContentRules.MaxItems} items. Send /done to save it.",
                    $"هر بسته حداکثر {ContentRules.MaxItems} مورد دارد. برای ذخیره، /done را بفرستید."));
                return;
            }
            var sameAlbum = item.MediaGroupId is not null && items.LastOrDefault()?.MediaGroupId == item.MediaGroupId;
            item.Position = items.Count;
            items.Add(item);
            draft.Items = JsonSerializer.Serialize(items, Json);
            if (!sameAlbum)
                outbox.SendMessage(botId, from.Id,
                    Say($"Added {KindLabel(item.Kind).ToLowerInvariant()}. Send more, or /done to save the pack.",
                        $"{KindLabel(item.Kind)} اضافه شد. باز هم بفرستید، یا برای ذخیرهٔ بسته /done را بفرستید."),
                    OutboxPriority.Interactive, "uploader-reply",
                    notBefore: item.MediaGroupId is null ? null : clock.GetUtcNow() + AlbumSettle);
            return;
        }

        if (item.Kind == "text")
        {
            Reply(botId, from.Id, TextNeedsPack);
            return;
        }

        // The rest of an album: join the content its first item made a moment ago.
        if (item.MediaGroupId is { } group)
        {
            var since = clock.GetUtcNow() - AlbumWindow;
            var album = await db.Contents.Include(c => c.Items)
                .Where(c => c.BotId == botId && c.UploadedBy == from.Id && c.CreatedAt >= since)
                .Where(c => c.Items.Any(i => i.MediaGroupId == group))
                .SingleOrDefaultAsync(ct);
            if (album is not null)
            {
                item.Position = album.Items.Count;
                album.Items.Add(item);
                Recount(album);
                return;
            }
        }

        var content = await CreateAsync(botId, from.Id, [item], ct);
        SendSaved(botId, botUsername, from.Id, content, item.MediaGroupId is null ? null : clock.GetUtcNow() + AlbumSettle);
    }

    private async Task FinishPackAsync(Guid botId, string botUsername, long userId, UploadDraft? draft, CancellationToken ct)
    {
        if (draft is null)
        {
            Reply(botId, userId, Say("There's no pack in progress. Start one with /pack.",
                "بسته‌ای در حال ساخت نیست. با /pack یکی شروع کنید."));
            return;
        }
        var items = JsonSerializer.Deserialize<List<ContentItem>>(draft.Items, Json) ?? [];
        if (items.Count == 0)
        {
            Reply(botId, userId, Say("The pack is empty. Send some files first, or /cancel.",
                "بسته خالی است. اول چند فایل بفرستید، یا /cancel."));
            return;
        }
        db.UploadDrafts.Remove(draft);
        var content = await CreateAsync(botId, userId, items, ct);
        SendSaved(botId, botUsername, userId, content, null);
    }

    private async Task<Content> CreateAsync(Guid botId, long userId, List<ContentItem> items, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var workspace = await WorkspaceStore.GetAsync(db, ct);
        var local = TimeZoneInfo.ConvertTime(now, WorkspaceClock.Zone(workspace.TimeZone));
        var kind = ContentRules.KindOf(items);

        string code;
        do code = ContentRules.NewCode();
        while (await db.Contents.AnyAsync(c => c.BotId == botId && c.Code == code, ct));

        for (var i = 0; i < items.Count; i++) items[i].Position = i;
        var content = new Content
        {
            BotId = botId,
            Code = code,
            Title = ContentRules.TitleFor(items, Words.Current == Lang.Fa
                ? $"{KindLabel(kind)} · {local.Day} {PersianDates.Months[local.Month - 1]}، {local:HH:mm}"
                : $"{KindLabel(kind)} · {local:MMM d, HH:mm}"),
            Kind = kind,
            UploadedBy = userId,
            CreatedAt = now,
            UpdatedAt = now,
            Items = items,
        };
        Recount(content);
        db.Contents.Add(content);
        return content;
    }

    private static void Recount(Content content)
    {
        content.ItemCount = content.Items.Count;
        content.TotalBytes = content.Items.Sum(i => i.FileSize ?? 0);
        content.Kind = ContentRules.KindOf(content.Items);
    }

    private void SendSaved(Guid botId, string botUsername, long userId, Content content, DateTimeOffset? notBefore)
    {
        var link = LinkFor(botUsername, content.Code);
        var album = content.Items.Any(i => i.MediaGroupId is not null);
        var summary = content.ItemCount > 1 || album
            ? album
                ? Say($"{KindLabel(content.Kind)} album", $"آلبوم {KindLabel(content.Kind)}")
                : Say($"{KindLabel(content.Kind)} · {content.ItemCount} items",
                    $"{KindLabel(content.Kind)} · {content.ItemCount} مورد")
            : KindLabel(content.Kind);

        outbox.SendHtml(botId, userId, Say($"""
            ✅ <b>Saved</b> · {H(summary)}
            <b>{H(content.Title)}</b>

            Link (tap to copy):
            <code>{H(link)}</code>

            It's protected and stays until you change that in the panel. The next message is the post for your channel: forward it there.
            """, $"""
            ✅ <b>ذخیره شد</b> · {H(summary)}
            <b>{H(content.Title)}</b>

            لینک (برای کپی بزنید):
            <code>{H(link)}</code>

            محافظت‌شده است و می‌ماند تا وقتی در پنل تغییرش دهید. پیام بعدی پست کانال شماست: آن را به کانال فوروارد کنید.
            """), OutboxPriority.Interactive, "uploader-reply", notBefore: notBefore);

        outbox.SendHtml(botId, userId, Say($"<b>{H(content.Title)}</b>\n\nTap Watch to get it from @{H(botUsername)}.",
                $"<b>{H(content.Title)}</b>\n\nروی «مشاهده» بزنید تا آن را از @{H(botUsername)} بگیرید."),
            OutboxPriority.Interactive, "post-preview", WatchButton(link), notBefore);
    }

    private async Task ListAsync(Guid botId, string botUsername, long userId, CancellationToken ct)
    {
        var latest = await db.Contents.AsNoTracking()
            .Where(c => c.BotId == botId)
            .OrderByDescending(c => c.CreatedAt).Take(8)
            .Select(c => new { c.Title, c.Code, c.Active })
            .ToListAsync(ct);
        if (latest.Count == 0)
        {
            Reply(botId, userId, Say("Nothing uploaded yet. Send a file to start.",
                "هنوز چیزی آپلود نشده. برای شروع یک فایل بفرستید."));
            return;
        }
        var lines = latest.Select(c =>
            $"• <b>{H(c.Title)}</b>{(c.Active ? "" : Say(" (off)",
                " (خاموش)"))}\n  <code>{H(LinkFor(botUsername, c.Code))}</code>");
        outbox.SendHtml(botId, userId, Say("<b>Latest links</b>", "<b>آخرین لینک‌ها</b>") + "\n\n" + string.Join("\n\n", lines),
            OutboxPriority.Interactive, "uploader-reply");
    }

    private void Reply(Guid botId, long userId, string text) =>
        outbox.SendMessage(botId, userId, text, OutboxPriority.Interactive, "uploader-reply");

    public static string LinkFor(string botUsername, string code) => $"https://t.me/{botUsername}?start={code}";

    public static JsonArray WatchButton(string link) =>
        new(new JsonArray(new JsonObject { ["text"] = Say("▶️ Watch", "▶️ مشاهده"), ["url"] = link }));

    public static string KindLabel(string kind) => kind switch
    {
        "video" => Say("Video", "ویدیو"),
        "photo" => Say("Photo", "عکس"),
        "document" => Say("File", "فایل"),
        "audio" => Say("Audio", "صدا"),
        "voice" => Say("Voice message", "پیام صوتی"),
        "animation" => Say("GIF", "گیف"),
        "video_note" => Say("Video note", "پیام ویدیویی"),
        "sticker" => Say("Sticker", "استیکر"),
        "text" => Say("Text", "متن"),
        _ => Say("Pack", "بسته"),
    };
}
