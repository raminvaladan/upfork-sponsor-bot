using System.Net;
using System.Text;
using System.Text.RegularExpressions;

namespace SponsorBot.Core.Bots;

public enum TextFormat
{
    /// <summary>A message: Telegram's HTML (b, i, u, s, a, code, pre, blockquote, tg-spoiler), up to 4096 characters.</summary>
    Html,

    /// <summary>A button or a pop-up: plain text only.</summary>
    Plain,
}

/// <summary>One text a bot sends that the owner may rewrite, in any language.</summary>
public sealed record TextSpec(string Key, string Name, string Hint, TextFormat Format, int Limit, string Default,
    IReadOnlyList<string> Variables);

/// <summary>
/// The bot's editable texts: what each one is, its default, the variables it takes, and the checks and rendering that
/// keep an owner's HTML acceptable to Telegram. Values put into a text are always escaped.
/// </summary>
public static partial class MessageTexts
{
    public const string Welcome = "welcome";
    public const string Gate = "gate";
    public const string JoinButton = "join_button";
    public const string JoinedButton = "joined_button";
    public const string NotJoined = "not_joined";
    public const string NotAvailable = "not_available";
    public const string TimedNote = "timed_note";
    public const string Regate = "regate";
    public const string RegateRemoved = "regate_removed";

    public static readonly IReadOnlyList<TextSpec> All =
    [
        new(Welcome, "Welcome", "Sent on a plain /start, and for links that aren’t content.", TextFormat.Html, 4096,
            "Hi {first_name}!\n\nThis bot hands out the files posted in its channels. Tap a post’s Watch button and the file arrives right here.",
            ["first_name", "last_name", "username", "bot"]),
        new(Gate, "Gate", "Above the Join buttons, while someone still has channels to join.", TextFormat.Html, 4096,
            "🔒 <b>One step to go</b>\n\nJoin the channels below to get <b>{title}</b>, then tap “I’ve joined”.",
            ["first_name", "title", "count", "bot"]),
        new(JoinButton, "Join button", "One per channel. A channel can also have its own text.", TextFormat.Plain, 64,
            "Join {channel}", ["channel"]),
        new(JoinedButton, "I’ve joined button", "The last button under the gate.", TextFormat.Plain, 64,
            "✅ I’ve joined", []),
        new(NotJoined, "Not joined yet", "Pops up when someone taps “I’ve joined” too early.", TextFormat.Plain, 200,
            "Join {missing} first, then tap “I’ve joined” again.", ["missing", "count"]),
        new(NotAvailable, "Link not active", "For a link that was switched off or has ended.", TextFormat.Html, 4096,
            "This link isn’t active any more. Check the channel for a newer post.", ["first_name", "bot"]),
        new(TimedNote, "Timed view note", "Follows content that deletes itself.", TextFormat.Html, 4096,
            "⏳ This disappears in <b>{duration}</b>. Watch it now.", ["duration", "title"]),
        new(Regate, "Left a channel", "When someone leaves a gate channel soon after taking content.", TextFormat.Html, 4096,
            "You left <b>{channel}</b>. Join again to keep getting files from @{bot}.", ["first_name", "channel", "bot"]),
        new(RegateRemoved, "Left a channel, files removed", "The same, when re-gating also removes what they got.",
            TextFormat.Html, 4096,
            "You left <b>{channel}</b>, so the files you got from @{bot} were removed. Join again, then open the post’s link once more.",
            ["first_name", "channel", "bot"]),
    ];

    /// <summary>What each variable stands for, for the panel.</summary>
    public static readonly IReadOnlyDictionary<string, string> VariableHints = new Dictionary<string, string>
    {
        ["first_name"] = "Their first name",
        ["last_name"] = "Their last name, if they set one",
        ["username"] = "Their @username, without the @",
        ["bot"] = "The bot’s username",
        ["title"] = "The content’s title",
        ["count"] = "How many channels are left to join",
        ["channel"] = "The channel’s name",
        ["missing"] = "The channels still to join",
        ["duration"] = "How long it stays, like “30 minutes”",
    };

    /// <summary>Stand-ins used to check lengths and to preview.</summary>
    public static readonly IReadOnlyDictionary<string, string?> Samples = new Dictionary<string, string?>
    {
        ["first_name"] = "Sara",
        ["last_name"] = "Ahmadi",
        ["username"] = "sara_a",
        ["bot"] = "night_owl_bot",
        ["title"] = "Interstellar (2014)",
        ["count"] = "2",
        ["channel"] = "Cinema Club",
        ["missing"] = "Cinema Club, Film Facts",
        ["duration"] = "30 minutes",
    };

    public static TextSpec? Find(string key) => All.FirstOrDefault(s => s.Key == key);

    public static TextSpec Spec(string key) => Find(key) ?? throw new ArgumentException($"No text called {key}.", nameof(key));

    /// <summary>What's wrong with a template, in the owner's words, or null when Telegram will take it.</summary>
    public static string? Check(TextSpec spec, string? template)
    {
        if (string.IsNullOrWhiteSpace(template)) return "Write something, or reset it to the default.";
        if (template.Length > 8000) return "That's far too long.";

        var tokens = Scan(template, spec.Format == TextFormat.Html);
        foreach (var name in tokens.Where(t => t.Kind == Kind.Var).Select(t => t.Value).Distinct())
        {
            if (spec.Variables.Contains(name)) continue;
            return spec.Variables.Count == 0
                ? $"This text takes no variables, so {{{name}}} would show as it is."
                : $"There's no {{{name}}} here. You can use {string.Join(", ", spec.Variables.Select(v => $"{{{v}}}"))}.";
        }

        if (spec.Format == TextFormat.Plain)
        {
            if (spec.Limit <= 64 && template.Contains('\n')) return "Buttons fit on one line.";
        }
        else if (CheckTags(tokens) is { } tagError)
        {
            return tagError;
        }

        var length = VisibleLength(spec, Render(spec, template, Samples));
        if (length > spec.Limit) return $"Too long: Telegram takes up to {spec.Limit} characters here.";
        return null;
    }

    /// <summary>
    /// The text ready to send: variables filled in (escaped for HTML), and any stray &lt;, &gt; or &amp; escaped so a
    /// typo can't make Telegram refuse the message.
    /// </summary>
    public static string Render(TextSpec spec, string template, IReadOnlyDictionary<string, string?> values)
    {
        var html = spec.Format == TextFormat.Html;
        var output = new StringBuilder(template.Length + 32);
        foreach (var token in Scan(template, html))
        {
            switch (token.Kind)
            {
                case Kind.Var when values.TryGetValue(token.Value, out var value):
                    output.Append(html ? WebUtility.HtmlEncode(value ?? "") : value ?? "");
                    break;
                case Kind.Var:
                    output.Append('{').Append(token.Value).Append('}');
                    break;
                case Kind.Text:
                    output.Append(html ? EscapeStray(token.Value) : token.Value);
                    break;
                case Kind.Open when Allowed.Contains(token.Value):
                    output.Append('<').Append(token.Value);
                    if (token.Attr is { Length: > 0 } attr) output.Append(' ').Append(FillAttr(attr, values));
                    output.Append('>');
                    break;
                case Kind.Close when Allowed.Contains(token.Value):
                    output.Append("</").Append(token.Value).Append('>');
                    break;
                default:
                    output.Append(EscapeStray(token.Raw));
                    break;
            }
        }
        return output.ToString();
    }

    /// <summary>The template a bot uses: the owner's, else the default.</summary>
    public static string TemplateFor(string key, IReadOnlyDictionary<string, string> custom) =>
        custom.TryGetValue(key, out var value) && !string.IsNullOrWhiteSpace(value) ? value : Spec(key).Default;

    /// <summary>How many characters Telegram counts: tags don't, entities count as one.</summary>
    public static int VisibleLength(TextSpec spec, string rendered) =>
        spec.Format == TextFormat.Plain ? rendered.Length : WebUtility.HtmlDecode(AnyTag().Replace(rendered, "")).Length;

    // ── Scanning ────────────────────────────────────────────────────────────────────────────────────────────────

    private enum Kind
    {
        Text,
        Var,
        Open,
        Close,
    }

    private readonly record struct Token(Kind Kind, string Value, string Raw, string? Attr = null);

    private static readonly HashSet<string> Allowed =
        ["b", "strong", "i", "em", "u", "ins", "s", "strike", "del", "a", "code", "pre", "blockquote", "tg-spoiler", "span"];

    [GeneratedRegex(@"\G\{([a-z_]{2,24})\}")]
    private static partial Regex VarAt();

    [GeneratedRegex(@"\G<(/?)([A-Za-z][A-Za-z0-9-]*)((?:\s[^<>]*)?)>")]
    private static partial Regex TagAt();

    [GeneratedRegex(@"\G&(?:lt|gt|amp|quot|#\d{1,7}|#[xX][0-9A-Fa-f]{1,6});")]
    private static partial Regex EntityAt();

    [GeneratedRegex(@"<[^>]*>")]
    private static partial Regex AnyTag();

    [GeneratedRegex(@"^\s*href\s*=\s*(""|')(?<url>[^""']*)\1\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex Href();

    [GeneratedRegex(@"^\s*class\s*=\s*(""|')tg-spoiler\1\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex SpoilerClass();

    [GeneratedRegex(@"^\s*class\s*=\s*(""|')language-[A-Za-z0-9_+#-]{1,24}\1\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex LanguageClass();

    private static List<Token> Scan(string template, bool html)
    {
        var tokens = new List<Token>();
        var text = new StringBuilder();

        void Flush()
        {
            if (text.Length == 0) return;
            tokens.Add(new Token(Kind.Text, text.ToString(), text.ToString()));
            text.Clear();
        }

        var i = 0;
        while (i < template.Length)
        {
            var c = template[i];
            if (c == '{' && VarAt().Match(template, i) is { Success: true } variable)
            {
                Flush();
                tokens.Add(new Token(Kind.Var, variable.Groups[1].Value, variable.Value));
                i += variable.Length;
                continue;
            }
            if (html && c == '<' && TagAt().Match(template, i) is { Success: true } tag)
            {
                Flush();
                var name = tag.Groups[2].Value.ToLowerInvariant();
                tokens.Add(tag.Groups[1].Value == "/"
                    ? new Token(Kind.Close, name, tag.Value, tag.Groups[3].Value.Trim())
                    : new Token(Kind.Open, name, tag.Value, tag.Groups[3].Value.Trim()));
                i += tag.Length;
                continue;
            }
            text.Append(c);
            i++;
        }
        Flush();
        return tokens;
    }

    private static string? CheckTags(List<Token> tokens)
    {
        var open = new Stack<string>();
        foreach (var token in tokens)
        {
            if (token.Kind is not (Kind.Open or Kind.Close)) continue;
            if (!Allowed.Contains(token.Value))
                return $"Telegram can't show <{token.Value}>. Use <b>, <i>, <u>, <s>, <a>, <code>, <pre>, <blockquote> or <tg-spoiler>.";

            if (token.Kind == Kind.Close)
            {
                if (open.Count == 0) return $"</{token.Value}> closes something that was never opened.";
                if (open.Peek() != token.Value) return $"Close <{open.Peek()}> before </{token.Value}>.";
                open.Pop();
                continue;
            }

            var attr = token.Attr ?? "";
            var error = token.Value switch
            {
                "a" when !Href().IsMatch(attr) =>"Links need an address: <a href=\"https://…\">text</a>.",
                "a" when !IsLinkTarget(Href().Match(attr).Groups["url"].Value) => "Link addresses start with https://, http:// or tg://.",
                "a" => null,
                "span" when !SpoilerClass().IsMatch(attr) => "Telegram only takes <span class=\"tg-spoiler\">.",
                "blockquote" when attr.Length > 0 && !attr.Equals("expandable", StringComparison.OrdinalIgnoreCase) =>
                    "<blockquote> takes nothing but “expandable”.",
                "code" when attr.Length > 0 && !LanguageClass().IsMatch(attr) => "<code> takes nothing but a language class.",
                "span" or "blockquote" or "code" => null,
                _ when attr.Length > 0 => $"<{token.Value}> doesn't take anything after its name.",
                _ => null,
            };
            if (error is not null) return error;
            open.Push(token.Value);
        }
        return open.Count > 0 ? $"<{open.Peek()}> is never closed. Add </{open.Peek()}>." : null;
    }

    private static bool IsLinkTarget(string url)
    {
        var filled = VarInText().Replace(url, m => Samples.GetValueOrDefault(m.Groups[1].Value) ?? "x");
        return filled.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ||
               filled.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
               filled.StartsWith("tg://", StringComparison.OrdinalIgnoreCase);
    }

    [GeneratedRegex(@"\{([a-z_]{2,24})\}")]
    private static partial Regex VarInText();

    private static string FillAttr(string attr, IReadOnlyDictionary<string, string?> values) =>
        VarInText().Replace(attr, m => values.TryGetValue(m.Groups[1].Value, out var v)
            ? WebUtility.HtmlEncode(Uri.EscapeDataString(v ?? ""))
            : m.Value);

    /// <summary>Escapes &lt;, &gt; and &amp; that aren't part of a tag or an entity Telegram knows.</summary>
    private static string EscapeStray(string text)
    {
        var output = new StringBuilder(text.Length + 8);
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            switch (c)
            {
                case '<':
                    output.Append("&lt;");
                    break;
                case '>':
                    output.Append("&gt;");
                    break;
                case '&' when EntityAt().Match(text, i) is { Success: true } entity:
                    output.Append(entity.Value);
                    i += entity.Length - 1;
                    break;
                case '&':
                    output.Append("&amp;");
                    break;
                default:
                    output.Append(c);
                    break;
            }
        }
        return output.ToString();
    }
}
