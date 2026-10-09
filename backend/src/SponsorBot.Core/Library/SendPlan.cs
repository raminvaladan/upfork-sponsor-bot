using System.Text.Json.Nodes;

namespace SponsorBot.Core.Library;

/// <summary>One Bot API call that hands out part of a content.</summary>
public sealed record SendCall(string Method, JsonObject Payload);

/// <summary>
/// Turns a content's items into the Bot API calls that deliver them, in order: albums go out as albums again (up to 10
/// per call, as Telegram allows), everything else one by one, all by file_id.
/// </summary>
public static class SendPlan
{
    private static readonly HashSet<string> AlbumKinds = ["photo", "video", "document", "audio"];

    public static List<SendCall> For(IReadOnlyList<ContentItem> items, long chatId, bool protect)
    {
        var calls = new List<SendCall>();
        var ordered = items.OrderBy(i => i.Position).ToList();

        for (var i = 0; i < ordered.Count;)
        {
            var item = ordered[i];
            if (item.MediaGroupId is { } group && AlbumKinds.Contains(item.Kind))
            {
                var album = new List<ContentItem>();
                while (i < ordered.Count && ordered[i].MediaGroupId == group && AlbumKinds.Contains(ordered[i].Kind))
                    album.Add(ordered[i++]);

                foreach (var chunk in album.Chunk(10))
                {
                    if (chunk.Length == 1)
                    {
                        calls.Add(Single(chunk[0], chatId, protect));
                        continue;
                    }
                    calls.Add(new SendCall("sendMediaGroup", new JsonObject
                    {
                        ["chat_id"] = chatId,
                        ["media"] = new JsonArray(chunk.Select(MediaEntry).ToArray<JsonNode?>()),
                        ["protect_content"] = protect,
                    }));
                }
                continue;
            }

            calls.Add(Single(item, chatId, protect));
            i++;
        }
        return calls;
    }

    private static SendCall Single(ContentItem item, long chatId, bool protect)
    {
        var payload = new JsonObject { ["chat_id"] = chatId, ["protect_content"] = protect };

        if (item.Kind == "text")
        {
            payload["text"] = item.Text;
            if (Entities(item) is { } entities) payload["entities"] = entities;
            return new SendCall("sendMessage", payload);
        }

        payload[item.Kind] = item.FileId;
        if (item.Kind is not ("video_note" or "sticker"))
        {
            if (!string.IsNullOrEmpty(item.Text)) payload["caption"] = item.Text;
            if (Entities(item) is { } entities) payload["caption_entities"] = entities;
        }
        if (item.HasSpoiler && item.Kind is "photo" or "video" or "animation") payload["has_spoiler"] = true;
        if (item.Kind == "video") payload["supports_streaming"] = true;

        var method = item.Kind switch
        {
            "photo" => "sendPhoto",
            "video" => "sendVideo",
            "document" => "sendDocument",
            "audio" => "sendAudio",
            "voice" => "sendVoice",
            "animation" => "sendAnimation",
            "video_note" => "sendVideoNote",
            "sticker" => "sendSticker",
            _ => throw new InvalidOperationException($"Can't send a {item.Kind}."),
        };
        return new SendCall(method, payload);
    }

    private static JsonObject MediaEntry(ContentItem item)
    {
        var entry = new JsonObject { ["type"] = item.Kind, ["media"] = item.FileId };
        if (!string.IsNullOrEmpty(item.Text)) entry["caption"] = item.Text;
        if (Entities(item) is { } entities) entry["caption_entities"] = entities;
        if (item.HasSpoiler && item.Kind is "photo" or "video") entry["has_spoiler"] = true;
        if (item.Kind == "video") entry["supports_streaming"] = true;
        return entry;
    }

    private static JsonNode? Entities(ContentItem item) =>
        string.IsNullOrEmpty(item.Entities) ? null : JsonNode.Parse(item.Entities);
}
