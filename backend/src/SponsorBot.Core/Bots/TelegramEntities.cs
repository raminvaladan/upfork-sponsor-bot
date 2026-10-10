using System.Text;
using System.Text.Json;

namespace SponsorBot.Core.Bots;

/// <summary>
/// Turns a message's text and its entities (Telegram's formatting: offsets and lengths in UTF-16 code units) into
/// Telegram's HTML, so the panel can show an advertiser's text with its bold, italics and links. Entities Telegram finds
/// by itself (mentions, hashtags, plain URLs) need no tag and stay as text.
/// </summary>
public static class TelegramEntities
{
    private sealed record Entity(int Offset, int Length, string Type, string? Url, string? Language)
    {
        public int End => Offset + Length;
    }

    public static string ToHtml(string? text, string? entitiesJson)
    {
        if (string.IsNullOrEmpty(text)) return "";
        var entities = Parse(entitiesJson)
            .Where(e => e.Length > 0 && e.Offset >= 0 && e.End <= text.Length && Open(e) is not null)
            .OrderBy(e => e.Offset).ThenByDescending(e => e.Length)
            .ToList();
        var boundaries = entities.SelectMany(e => new[] { e.Offset, e.End }).Append(0).Append(text.Length)
            .Distinct().Order().ToList();

        var html = new StringBuilder(text.Length + entities.Count * 12);
        var stack = new List<Entity>();
        for (var b = 0; b < boundaries.Count; b++)
        {
            var at = boundaries[b];
            if (stack.Any(e => e.End == at))
            {
                // Close everything down to the last entity ending here; ones that go on are opened again after.
                var reopen = new List<Entity>();
                while (stack.Any(e => e.End == at))
                {
                    var top = stack[^1];
                    stack.RemoveAt(stack.Count - 1);
                    html.Append(Close(top));
                    if (top.End != at) reopen.Insert(0, top);
                }
                foreach (var e in reopen)
                {
                    stack.Add(e);
                    html.Append(Open(e));
                }
            }
            foreach (var e in entities.Where(e => e.Offset == at))
            {
                stack.Add(e);
                html.Append(Open(e));
            }
            if (b + 1 < boundaries.Count) html.Append(Escape(text[at..boundaries[b + 1]]));
        }
        for (var i = stack.Count - 1; i >= 0; i--) html.Append(Close(stack[i]));
        return html.ToString();
    }

    private static string? Open(Entity e) => e.Type switch
    {
        "bold" => "<b>",
        "italic" => "<i>",
        "underline" => "<u>",
        "strikethrough" => "<s>",
        "spoiler" => "<tg-spoiler>",
        "code" => "<code>",
        "pre" when e.Language is { Length: > 0 } language => $"<pre><code class=\"language-{Escape(language)}\">",
        "pre" => "<pre>",
        "text_link" when e.Url is { Length: > 0 } url => $"<a href=\"{Escape(url)}\">",
        "blockquote" => "<blockquote>",
        "expandable_blockquote" => "<blockquote expandable>",
        _ => null,
    };

    private static string Close(Entity e) => e.Type switch
    {
        "bold" => "</b>",
        "italic" => "</i>",
        "underline" => "</u>",
        "strikethrough" => "</s>",
        "spoiler" => "</tg-spoiler>",
        "code" => "</code>",
        "pre" when e.Language is { Length: > 0 } => "</code></pre>",
        "pre" => "</pre>",
        "text_link" => "</a>",
        _ => "</blockquote>",
    };

    private static string Escape(string text) =>
        text.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;").Replace("\"", "&quot;");

    private static List<Entity> Parse(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return [];
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.ValueKind != JsonValueKind.Array) return [];
            return doc.RootElement.EnumerateArray()
                .Where(e => e.ValueKind == JsonValueKind.Object)
                .Select(e => new Entity(
                    e.TryGetProperty("offset", out var o) ? o.GetInt32() : -1,
                    e.TryGetProperty("length", out var l) ? l.GetInt32() : 0,
                    e.TryGetProperty("type", out var t) ? t.GetString() ?? "" : "",
                    e.TryGetProperty("url", out var u) ? u.GetString() : null,
                    e.TryGetProperty("language", out var g) ? g.GetString() : null))
                .ToList();
        }
        catch (JsonException)
        {
            return [];
        }
    }
}
