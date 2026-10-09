namespace SponsorBot.Host.Features.Workspace;

/// <summary>Day boundaries in the workspace's time zone: "today" for the owner is their today, not UTC's.</summary>
public static class WorkspaceClock
{
    public static TimeZoneInfo Zone(string timeZone) =>
        TimeZoneInfo.TryFindSystemTimeZoneById(timeZone, out var zone) ? zone : TimeZoneInfo.Utc;

    /// <summary>The moment today began in <paramref name="timeZone"/>, as a UTC instant.</summary>
    public static DateTimeOffset StartOfDay(string timeZone, DateTimeOffset now, int daysBack = 0)
    {
        var zone = Zone(timeZone);
        var local = TimeZoneInfo.ConvertTime(now, zone);
        var midnight = local.Date.AddDays(-daysBack);
        var offset = zone.GetUtcOffset(midnight);
        return new DateTimeOffset(midnight, offset).ToUniversalTime();
    }

    public static DateOnly Today(string timeZone, DateTimeOffset now) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, Zone(timeZone)).Date);
}
