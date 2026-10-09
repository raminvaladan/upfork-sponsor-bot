using System.Text.Json;

namespace SponsorBot.Core.Library;

/// <summary>
/// Reads what an uploader sent into a <see cref="ContentItem"/>: the file to send again (by file_id), its caption and
/// formatting, and the album it belongs to. Polls, locations, contacts and the like are not content.
/// </summary>
public static class ItemReader
{
    // Order matters: an animation message also carries a "document", so it must be recognised first.
    private static readonly string[] FileKinds = ["animation", "video", "video_note", "voice", "audio", "sticker", "document"];

    public static ContentItem? Read(JsonElement message)
    {
        var mediaGroup = message.TryGetProperty("media_group_id", out var g) ? g.GetString() : null;
        var caption = message.TryGetProperty("caption", out var c) ? c.GetString() : null;
        var captionEntities = message.TryGetProperty("caption_entities", out var ce) ? ce.GetRawText() : null;
        var spoiler = message.TryGetProperty("has_media_spoiler", out var s) && s.ValueKind == JsonValueKind.True;

        if (message.TryGetProperty("photo", out var photos) && photos.ValueKind == JsonValueKind.Array &&
            photos.GetArrayLength() > 0)
        {
            // Telegram lists every size; the last is the largest.
            var largest = photos[photos.GetArrayLength() - 1];
            return new ContentItem
            {
                Kind = "photo",
                FileId = largest.GetProperty("file_id").GetString(),
                FileUniqueId = Str(largest, "file_unique_id"),
                FileSize = Long(largest, "file_size"),
                MediaGroupId = mediaGroup,
                Text = caption,
                Entities = captionEntities,
                HasSpoiler = spoiler,
            };
        }

        foreach (var kind in FileKinds)
        {
            if (!message.TryGetProperty(kind, out var file) || file.ValueKind != JsonValueKind.Object) continue;
            return new ContentItem
            {
                Kind = kind,
                FileId = file.GetProperty("file_id").GetString(),
                FileUniqueId = Str(file, "file_unique_id"),
                FileName = Str(file, "file_name") ?? (kind == "audio" ? Str(file, "title") : null),
                MimeType = Str(file, "mime_type"),
                FileSize = Long(file, "file_size"),
                Duration = (int?)Long(file, "duration"),
                MediaGroupId = mediaGroup,
                Text = kind is "video_note" or "sticker" ? null : caption,
                Entities = kind is "video_note" or "sticker" ? null : captionEntities,
                HasSpoiler = spoiler,
            };
        }

        if (message.TryGetProperty("text", out var text) && text.GetString() is { Length: > 0 } body)
        {
            return new ContentItem
            {
                Kind = "text",
                Text = body,
                Entities = message.TryGetProperty("entities", out var e) ? e.GetRawText() : null,
            };
        }

        return null;
    }

    private static string? Str(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private static long? Long(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetInt64() : null;
}
