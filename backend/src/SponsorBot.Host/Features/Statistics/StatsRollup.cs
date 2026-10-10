using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using SponsorBot.Core.Statistics;
using SponsorBot.Core.Workspace;
using SponsorBot.Data;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Host.Features.Workspace;

namespace SponsorBot.Host.Features.Statistics;

/// <summary>
/// The hourly roll-up: once an hour of the workspace's time zone is over (and two minutes more, for events still being
/// saved), its events are counted into <c>stat_hours</c> per bot and metric, and the people active in it into
/// <c>user_days</c>. The dashboard reads those for the hours rolled up and the raw events for the rest, so it is always
/// up to the second. When the workspace's time zone changes, everything the events table still holds is rolled up
/// again on the new hours. One worker does it at a time (a lease, and an advisory lock inside).
/// </summary>
public sealed class StatsRollup(IServiceScopeFactory scopes, LeaseStore leases, IConfiguration config, TimeProvider clock,
    ILogger<StatsRollup> logger) : BackgroundService
{
    public static readonly TimeSpan Every = TimeSpan.FromMinutes(5);

    /// <summary>How long after an hour ends it's rolled up: events written at :59 may still be in a transaction.</summary>
    public static readonly TimeSpan Settle = TimeSpan.FromMinutes(2);

    private const long LockKey = 0x5374_6174_7352; // "StatsR"

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>Built from constants only; the hours and the zone are parameters.</summary>
    private static readonly string InsertHours =
        $"INSERT INTO stat_hours (hour, bot_id, metric, key, value) {Buckets("e.at >= @from AND e.at < @to")}";

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Tests roll up by hand, so a background run never races them.
        if (!config.GetValue("Statistics:Rollup", true)) return;
        try
        {
            await Task.Delay(TimeSpan.FromSeconds(20), stoppingToken);
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    if (await leases.TryAcquireAsync("stats:rollup", TimeSpan.FromMinutes(15), stoppingToken))
                    {
                        var hours = await RollUpAsync(stoppingToken);
                        if (hours > 0) logger.LogInformation("Rolled up {Hours} hours of statistics", hours);
                    }
                }
                catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
                {
                    logger.LogWarning(ex, "Rolling up statistics failed; trying again later");
                }
                await Task.Delay(Every, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    /// <summary>Rolls up every whole hour that isn't yet. Returns how many hours it (re)counted.</summary>
    public async Task<int> RollUpAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SponsorBotDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({LockKey})", ct);

        var zoneId = (await WorkspaceStore.GetAsync(db, ct)).TimeZone;
        var zone = WorkspaceClock.Zone(zoneId);
        var state = await ReadStateAsync(db, ct);
        var to = StatsLog.HourStart(zone, clock.GetUtcNow() - Settle);

        DateTimeOffset from;
        if (state is null || state.Zone != zoneId)
        {
            // First run, or the time zone changed: start over from the oldest event there is.
            var first = await db.StatEvents.MinAsync(e => (DateTimeOffset?)e.At, ct);
            from = first is { } at ? StatsLog.HourStart(zone, at) : to;
            if (first is not null)
            {
                await db.Database.ExecuteSqlAsync($"DELETE FROM stat_hours WHERE hour > {from.AddHours(-1)}", ct);
                await db.Database.ExecuteSqlAsync($"DELETE FROM user_days WHERE day >= {WorkspaceClock.Today(zoneId, from)}", ct);
            }
        }
        else
        {
            if (to <= state.Through)
            {
                await transaction.CommitAsync(ct);
                return 0;
            }
            // The last hour once more: an event saved just after it was rolled up gets counted now.
            from = state.Through.AddHours(-1);
            await db.Database.ExecuteSqlAsync($"DELETE FROM stat_hours WHERE hour >= {from} AND hour < {to}", ct);
        }

        var hours = 0;
        if (to > from)
        {
            var parameters = new object[]
            {
                new NpgsqlParameter("zone", zoneId),
                new NpgsqlParameter("from", from),
                new NpgsqlParameter("to", to),
            };
            await db.Database.ExecuteSqlRawAsync(InsertHours, parameters, ct);
            await db.Database.ExecuteSqlRawAsync("""
                INSERT INTO user_days (day, bot_id, user_id)
                SELECT DISTINCT (at AT TIME ZONE @zone)::date, bot_id, user_id FROM stat_events
                WHERE kind = 'active' AND user_id IS NOT NULL AND at >= @from AND at < @to
                ON CONFLICT DO NOTHING
                """, parameters.Select(p => ((NpgsqlParameter)p).Clone()).ToArray<object>(), ct);
            hours = (int)Math.Round((to - from).TotalHours);
        }

        await WriteStateAsync(db, new StatsState(to, zoneId), clock.GetUtcNow(), ct);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return hours;
    }

    /// <summary>
    /// Events matching <paramref name="where"/> (over <c>stat_events e</c>, with <c>@zone</c> set), counted per workspace
    /// hour, bot and metric: each kind's total, and the kinds that have them by content, by source tag and by channel.
    /// The roll-up stores this; the dashboard runs it over the events not rolled up yet. One pass over the events.
    /// </summary>
    public static string Buckets(string where)
    {
        static string List(IEnumerable<string> kinds) => string.Join(", ", kinds.Select(k => $"'{k}'"));
        return $"""
            SELECT date_trunc('hour', e.at, @zone) AS hour, e.bot_id, m.metric, m.key, count(*)::int AS value
            FROM stat_events e
            CROSS JOIN LATERAL (VALUES
                (e.kind, ''),
                (CASE WHEN e.kind IN ({List(StatMetric.ContentKinds)}) THEN e.kind || '{StatMetric.ByContent}' END, e.content_id::text),
                (CASE WHEN e.kind IN ({List(StatMetric.SourceKinds)}) THEN e.kind || '{StatMetric.BySource}' END, COALESCE(e.source, '')),
                (CASE WHEN e.kind = '{StatKind.Join}' THEN e.kind || '{StatMetric.ByChannel}' END, e.ref_id::text)
            ) AS m(metric, key)
            WHERE {where} AND m.metric IS NOT NULL AND m.key IS NOT NULL
            GROUP BY 1, 2, 3, 4
            """;
    }

    public static async Task<StatsState?> ReadStateAsync(SponsorBotDbContext db, CancellationToken ct)
    {
        var row = await db.AppSettings.AsNoTracking().SingleOrDefaultAsync(s => s.Key == StatsState.Key, ct);
        return row is null ? null : JsonSerializer.Deserialize<StatsState>(row.Value, Json);
    }

    private static async Task WriteStateAsync(SponsorBotDbContext db, StatsState state, DateTimeOffset now, CancellationToken ct)
    {
        var json = JsonSerializer.Serialize(state, Json);
        var row = await db.AppSettings.SingleOrDefaultAsync(s => s.Key == StatsState.Key, ct);
        if (row is null) db.AppSettings.Add(new AppSetting { Key = StatsState.Key, Value = json, UpdatedAt = now });
        else
        {
            row.Value = json;
            row.UpdatedAt = now;
        }
    }
}
