using Microsoft.Extensions.Caching.Memory;
using SponsorBot.Core.Statistics;
using SponsorBot.Data;
using SponsorBot.Host.Features.Workspace;

namespace SponsorBot.Host.Features.Statistics;

/// <summary>
/// Writes statistics events. They join the caller's unit of work and go out with its SaveChanges, many rows in one
/// batch, in the same transaction as the update that caused them: a retried update can't count twice, and a failed one
/// counts nothing.
/// </summary>
public sealed class StatsLog(SponsorBotDbContext db, IMemoryCache cache, TimeProvider clock)
{
    private const string ZoneCacheKey = "stats:zone";

    public void Add(string kind, Guid botId, long? userId, Guid? contentId = null, Guid? refId = null, string? source = null) =>
        db.StatEvents.Add(new StatEvent
        {
            At = clock.GetUtcNow(),
            BotId = botId,
            Kind = kind,
            UserId = userId,
            ContentId = contentId,
            RefId = refId,
            Source = source is { Length: > 64 } ? source[..64] : source,
        });

    /// <summary>
    /// The start of the current hour in the workspace's time zone. Offsets are whole quarter hours, so it's now less the
    /// local minutes and seconds; a time zone change shows up within a minute.
    /// </summary>
    public async Task<DateTimeOffset> HourAsync(CancellationToken ct)
    {
        var zone = await cache.GetOrCreateAsync(ZoneCacheKey, async entry =>
        {
            entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(1);
            return WorkspaceClock.Zone((await WorkspaceStore.GetAsync(db, ct)).TimeZone);
        }) ?? TimeZoneInfo.Utc;
        return HourStart(zone, clock.GetUtcNow());
    }

    public static DateTimeOffset HourStart(TimeZoneInfo zone, DateTimeOffset now)
    {
        var local = TimeZoneInfo.ConvertTime(now, zone);
        return (now - TimeSpan.FromTicks(local.Ticks % TimeSpan.TicksPerHour)).ToUniversalTime();
    }
}
