namespace SponsorBot.Core.Workspace;

/// <summary>The install's own name and the time zone that calendars, schedules and bot messages use.</summary>
public sealed record WorkspaceSettings(string Name, string TimeZone)
{
    public const string Key = "workspace";
    public const int MaxNameLength = 60;

    public static string? CheckName(string? name)
    {
        if (string.IsNullOrWhiteSpace(name)) return "Give the workspace a name.";
        if (name.Trim().Length > MaxNameLength) return $"Keep it under {MaxNameLength} characters.";
        return null;
    }
}
