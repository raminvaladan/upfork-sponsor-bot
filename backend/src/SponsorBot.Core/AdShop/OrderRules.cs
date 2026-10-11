using System.Text.Json;

namespace SponsorBot.Core.AdShop;

/// <summary>The order steps a card asks for, in order, and the checks on what the advertiser sends.</summary>
public static class OrderRules
{
    public const int MaxLinkLength = 512;

    public const int MaxShortAnswer = 200;

    public const int MaxLongAnswer = 1000;

    public const int MaxReasonLength = 500;

    public const int MaxReviewHours = 168;

    /// <summary>A draft nobody touched for this long is dropped.</summary>
    public static readonly TimeSpan DraftLifetime = TimeSpan.FromHours(24);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public const string Channel = "channel";
    public const string Blocks = "blocks";
    public const string Text = "text";
    public const string Media = "media";
    public const string Link = "link";
    public const string Slots = "slots";
    public const string Preview = "preview";
    public const string QuestionPrefix = "q:";

    /// <summary>
    /// The steps an order for this card goes through: a sponsorship's channel, or the ad's text, picture and link; then
    /// each of the owner's questions; then the slots and the preview.
    /// </summary>
    public static List<string> Steps(RateCard card)
    {
        var steps = new List<string>();
        if (card.Kind == AdKind.GateSponsorship)
        {
            steps.Add(Channel);
            if (card.ByBlock) steps.Add(Blocks);
        }
        else
        {
            if (card.TextNeed != Need.None) steps.Add(Text);
            if (card.MediaNeed != Need.None) steps.Add(Media);
            if (card.LinkNeed != Need.None) steps.Add(Link);
        }
        steps.AddRange(AdShopRules.ReadQuestions(card.Questions).Select(q => QuestionPrefix + q.Id));
        steps.Add(Slots);
        steps.Add(Preview);
        return steps;
    }

    /// <summary>The step after <paramref name="step"/> (null: the first one).</summary>
    public static string Next(RateCard card, string? step)
    {
        var steps = Steps(card);
        var at = step is null ? -1 : steps.IndexOf(step);
        return steps[Math.Min(at + 1, steps.Count - 1)];
    }

    /// <summary>The step before <paramref name="step"/>, or null when it's the first.</summary>
    public static string? Previous(RateCard card, string step)
    {
        var steps = Steps(card);
        var at = steps.IndexOf(step);
        return at <= 0 ? null : steps[at - 1];
    }

    /// <summary>Whether the advertiser may skip a step: the card makes it optional (slots and the preview never are).</summary>
    public static bool CanSkip(RateCard card, string step) => step switch
    {
        Text => card.TextNeed == Need.Optional,
        Media => card.MediaNeed == Need.Optional,
        Link => card.LinkNeed == Need.Optional,
        _ when step.StartsWith(QuestionPrefix, StringComparison.Ordinal) =>
            Question(card, step) is { Required: false },
        _ => false,
    };

    public static AdQuestion? Question(RateCard card, string step) =>
        step.StartsWith(QuestionPrefix, StringComparison.Ordinal)
            ? AdShopRules.ReadQuestions(card.Questions).FirstOrDefault(q => q.Id == step[QuestionPrefix.Length..])
            : null;

    /// <summary>
    /// Reads a link: http(s) and tg:// addresses as they are, and bare t.me or domain links with https:// added.
    /// Returns null when it isn't one.
    /// </summary>
    public static string? ReadLink(string? text)
    {
        var value = text?.Trim();
        if (string.IsNullOrEmpty(value) || value.Length > MaxLinkLength || value.Any(char.IsWhiteSpace)) return null;
        if (value.StartsWith("tg://", StringComparison.OrdinalIgnoreCase)) return value;
        if (!value.Contains("://", StringComparison.Ordinal)) value = "https://" + value;
        if (!Uri.TryCreate(value, UriKind.Absolute, out var uri)) return null;
        if (uri.Scheme is not ("http" or "https")) return null;
        // A host with a dot (example.com, t.me): "hello" alone isn't a link.
        return uri.Host.Contains('.') && !uri.Host.StartsWith('.') && !uri.Host.EndsWith('.') ? uri.ToString() : null;
    }

    public static int AnswerLimit(AdQuestion question) => question.Long ? MaxLongAnswer : MaxShortAnswer;

    public static string? CheckReason(string? reason) =>
        string.IsNullOrWhiteSpace(reason) ? Words.T("Say why, in a sentence: the advertiser sees it.",
            "در یک جمله بگویید چرا: تبلیغ‌دهنده آن را می‌بیند.") :
        reason.Trim().Length > MaxReasonLength ? Words.T($"Keep it under {MaxReasonLength} characters.",
            $"کمتر از {MaxReasonLength} کاراکتر باشد.") : null;

    public static string? CheckReviewHours(int? hours) =>
        hours is null or < 1 or > MaxReviewHours ? Words.T($"Between 1 and {MaxReviewHours} hours (a week).",
            $"بین 1 تا {MaxReviewHours} ساعت (یک هفته).") : null;

    public static List<AdAnswer> ReadAnswers(string json) => JsonSerializer.Deserialize<List<AdAnswer>>(json, Json) ?? [];

    public static string WriteAnswers(IEnumerable<AdAnswer> answers) => JsonSerializer.Serialize(answers, Json);

    /// <summary>Sets one answer, keeping the questions in the card's order.</summary>
    public static string SetAnswer(string json, RateCard card, AdQuestion question, string? answer)
    {
        var answers = ReadAnswers(json).Where(a => a.Id != question.Id).ToList();
        answers.Add(new AdAnswer(question.Id, question.Label, answer));
        var order = AdShopRules.ReadQuestions(card.Questions).Select(q => q.Id).ToList();
        return WriteAnswers(answers.OrderBy(a => order.IndexOf(a.Id) is var i && i < 0 ? int.MaxValue : i));
    }
}
