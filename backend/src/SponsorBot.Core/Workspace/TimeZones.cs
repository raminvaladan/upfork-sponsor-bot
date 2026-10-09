namespace SponsorBot.Core.Workspace;

public static class TimeZones
{
    /// <summary>
    /// True for an IANA zone id such as "Asia/Tehran" or "UTC". Windows ids ("Iran Standard Time") are refused even on
    /// Windows, so a workspace keeps working when it moves to a Linux server.
    /// </summary>
    public static bool IsValid(string? id)
    {
        if (string.IsNullOrWhiteSpace(id) || id.Length > 64) return false;
        if (!TimeZoneInfo.TryFindSystemTimeZoneById(id, out _)) return false;
        return id == "UTC" || TimeZoneInfo.TryConvertIanaIdToWindowsId(id, out _);
    }
}
