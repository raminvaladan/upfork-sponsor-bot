namespace SponsorBot.Data;

/// <summary>
/// The bots the current request may see: set for a panel user limited to some bots, null for everyone else and for
/// the workers. The context's query filters read it, so a limited member's lists, pages and changes only ever reach
/// their own bots' rows. It lives in the request's async flow, so a pooled context can't carry it to another request.
/// </summary>
public static class BotScope
{
    private static readonly AsyncLocal<Guid[]?> Bots = new();

    public static Guid[]? Current
    {
        get => Bots.Value;
        set => Bots.Value = value;
    }

    /// <summary>The bots a list asked for (<paramref name="bot"/>, or all) narrowed to what the request may see; null for "all".</summary>
    public static Guid[]? Effective(Guid? bot) =>
        bot is { } one
            ? Current is { } limited && !limited.Contains(one) ? [] : [one]
            : Current;
}
