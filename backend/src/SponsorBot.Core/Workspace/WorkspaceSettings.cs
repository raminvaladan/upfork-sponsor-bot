namespace SponsorBot.Core.Workspace;

/// <summary>The install's own name and the time zone that calendars, schedules and bot messages use.</summary>
public sealed record WorkspaceSettings(string Name, string TimeZone)
{
    public const string Key = "workspace";
    public const int MaxNameLength = 60;

    public static string? CheckName(string? name)
    {
        if (string.IsNullOrWhiteSpace(name)) return Words.T("Give the workspace a name.", "برای فضای کاری نامی بگذارید.");
        if (name.Trim().Length > MaxNameLength) return Words.T($"Keep it under {MaxNameLength} characters.",
            $"کمتر از {MaxNameLength} کاراکتر باشد.");
        return null;
    }
}
