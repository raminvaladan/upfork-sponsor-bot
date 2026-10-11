using System.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using NpgsqlTypes;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Gating;
using SponsorBot.Core.Statistics;
using SponsorBot.Data;
using SponsorBot.Host.Features.Workspace;

namespace SponsorBot.Host.Features.Statistics;

/// <summary>Counts over a range: each kind of event, plus sponsor joins and money received (per coin), from their ledgers.</summary>
public sealed record StatsTotals(int NewUsers, int Active, int Starts, int Opens, int Gates, int Passes, int Deliveries,
    int Joins, int Blocked, int Unblocked, int SponsorJoins, Money Revenue);

public sealed record StatsDay(DateOnly Day, int NewUsers, int Active, int Starts, int Opens, int Gates, int Passes,
    int Deliveries, int Joins, int Blocked, int Unblocked, int SponsorJoins, Money Revenue);

/// <summary>Everyone who ever started the bots in scope, as of now.</summary>
public sealed record StatsAudience(int Total, int Blocked);

/// <summary>Weekday (Monday first) by hour of the workspace, 7 × 24 values each.</summary>
public sealed record StatsHeatmap(int[] Active, int[] Deliveries, int[] NewUsers);

public sealed record ContentStat(Guid Id, string Title, string? Code, string? Kind, string? BotUsername, int Opens,
    int Gates, int Deliveries, bool Removed);

/// <summary>A link's source tag ("" for links without one, and for people who came without a link).</summary>
public sealed record SourceStat(string Source, int NewUsers, int Opens, int Gates, int Passes, int Deliveries);

public sealed record ChannelStat(Guid Id, string Title, string? Username, string? BotUsername, int Joins, bool Removed);

/// <summary>
/// A campaign that ran during the range: its joins in the range and what became of them, beside its whole run's joins,
/// price and cost per join. Retention counts only people who joined at least a day (a week) before now.
/// </summary>
public sealed record CampaignStat(Guid Id, string Name, string ChatTitle, string? ChatUsername, CampaignStatus Status,
    int Joins, int Left, int StillIn, int Joined1, int Stayed1, int Joined7, int Stayed7, int TotalJoins, decimal? Price,
    string Currency, decimal? CostPerJoin);

/// <summary>A rate card's takings in the range (by payment date, per coin) and its times sold that fall in the range.</summary>
public sealed record CardStat(Guid? Id, string Name, AdKind? Kind, int Orders, int Payments, Money Revenue, int Sold);

/// <summary>
/// The ad shop over the range: money received and refunded (per coin), and occupancy: of the places offered (slots in the
/// range, minus blocked ones), how many are sold, reserved by hand, or held for an order in review or awaiting payment.
/// </summary>
public sealed record AdShopStats(Money Revenue, int Payments, Money Refunded, int Offered, int Sold, int Reserved,
    int Waiting, IReadOnlyList<CardStat> Cards);

public sealed record StatisticsResponse(DateOnly From, DateOnly To, DateOnly PreviousFrom, DateOnly PreviousTo,
    string TimeZone, StatsAudience Audience, StatsTotals Totals, StatsTotals Previous, IReadOnlyList<StatsDay> Days,
    StatsHeatmap Heatmap, IReadOnlyList<ContentStat> Content, IReadOnlyList<SourceStat> Sources,
    IReadOnlyList<ChannelStat> Channels, IReadOnlyList<CampaignStat> Campaigns, AdShopStats AdShop,
    DateTimeOffset? RolledUpThrough, DateTimeOffset? EventsSince);

/// <summary>
/// Reads statistics for a range of workspace days, for all bots or one. Event counts come from the hourly roll-up for
/// the hours it has done and from the raw events after that, inside one repeatable-read snapshot, so a roll-up finishing
/// mid-read can't count an hour twice. Campaigns, revenue and occupancy are read from their own tables.
/// </summary>
public sealed class StatisticsQuery(SponsorBotDbContext db, TimeProvider clock)
{
    private sealed record MetricValue(string Metric, int Value);

    private sealed record DayMetric(DateOnly Day, string Metric, int Value);

    private sealed record DayValue(DateOnly Day, int Value);

    private sealed record DayAmount(DateOnly Day, string Coin, decimal Amount);

    private sealed record HeatValue(int Weekday, int Hour, string Metric, int Value);

    private sealed record KeyValue(string Metric, string Key, int Value);

    private sealed record CampaignRaw(Guid Id, string Name, string ChatTitle, string? ChatUsername, string Status,
        decimal? Price, string Currency, int TotalJoins, int Joins, int Left, int StillIn, int Joined1, int Stayed1,
        int Joined7, int Stayed7);

    private sealed record CardRevenue(Guid? CardId, string Coin, int Orders, int Payments, decimal Amount);

    private sealed record CoinAmount(string Coin, decimal Amount);

    private static PayCoin CoinOf(string coin) => coin == nameof(PayCoin.Trx) ? PayCoin.Trx : PayCoin.Usdt;

    private sealed record CardSold(Guid CardId, int Sold);

    private sealed record Occupancy(int Offered, int Sold, int Reserved, int Waiting);

    /// <summary>One read of the range: its own parameters, and the roll-up's place as of the snapshot.</summary>
    private sealed record Scope(string Zone, Guid[]? Bots, DateOnly First, DateOnly Last, DateTimeOffset From,
        DateTimeOffset To, DateTimeOffset Through)
    {
        /// <summary>New parameters for each command: a parameter can't belong to two.</summary>
        public object[] P(params (string Name, object? Value)[] extra)
        {
            var list = new List<NpgsqlParameter>
            {
                new("zone", NpgsqlDbType.Text) { Value = Zone },
                new("bots", NpgsqlDbType.Array | NpgsqlDbType.Uuid) { Value = (object?)Bots ?? DBNull.Value },
                new("from", NpgsqlDbType.TimestampTz) { Value = From },
                new("to", NpgsqlDbType.TimestampTz) { Value = To },
                new("through", NpgsqlDbType.TimestampTz) { Value = Through },
                new("first", NpgsqlDbType.Date) { Value = First },
                new("last", NpgsqlDbType.Date) { Value = Last },
            };
            list.AddRange(extra.Select(e => new NpgsqlParameter(e.Name, e.Value ?? DBNull.Value)));
            return list.ToArray<object>();
        }
    }

    /// <summary>
    /// The range's hourly counts: the roll-up's hours before it stopped, then the live events. Use as a CTE named hours.
    /// </summary>
    private static readonly string Hours = $"""
        WITH hours AS (
            SELECT hour, bot_id, metric, key, value FROM stat_hours
            WHERE hour >= @from AND hour < LEAST(@to, @through) AND (@bots IS NULL OR bot_id = ANY(@bots))
            UNION ALL
            SELECT * FROM ({StatsRollup.Buckets("e.at >= GREATEST(@from, @through) AND e.at < @to AND (@bots IS NULL OR e.bot_id = ANY(@bots))")}) live
        )
        """;

    // The SQL below is put together from constants in this file only, never from anything a request carries: the
    // range, the bot and the time zone always travel as parameters.

    private static readonly string DaysSql = $"""
        {Hours}
        SELECT (hour AT TIME ZONE @zone)::date AS "Day", metric AS "Metric", sum(value)::int AS "Value"
        FROM hours WHERE key = '' GROUP BY 1, 2
        """;

    private static readonly string HeatmapSql = $"""
        {Hours}
        SELECT extract(isodow FROM hour AT TIME ZONE @zone)::int AS "Weekday",
               extract(hour FROM hour AT TIME ZONE @zone)::int AS "Hour",
               metric AS "Metric", sum(value)::int AS "Value"
        FROM hours WHERE key = '' AND metric IN ('{StatKind.Active}', '{StatKind.Deliver}', '{StatKind.NewUser}')
        GROUP BY 1, 2, 3
        """;

    private static readonly string KeyedSql = $"""
        {Hours}
        SELECT metric AS "Metric", key AS "Key", sum(value)::int AS "Value"
        FROM hours WHERE metric IN ({string.Join(", ", StatMetric.ContentKinds.Select(k => k + StatMetric.ByContent)
            .Concat(StatMetric.SourceKinds.Select(k => k + StatMetric.BySource))
            .Append(StatKind.Join + StatMetric.ByChannel)
            .Select(m => $"'{m}'"))})
        GROUP BY 1, 2
        """;

    /// <summary>The people active on each day of the range: the roll-up's days, and the live events after it.</summary>
    private const string ActivePeople = """
        SELECT day, bot_id, user_id FROM user_days
        WHERE day >= @first AND day <= @last AND (@bots IS NULL OR bot_id = ANY(@bots))
        UNION
        SELECT (at AT TIME ZONE @zone)::date, bot_id, user_id FROM stat_events
        WHERE kind = 'active' AND user_id IS NOT NULL AND at >= GREATEST(@from, @through) AND at < @to
          AND (@bots IS NULL OR bot_id = ANY(@bots))
        """;

    public async Task<StatisticsResponse> ReadAsync(Guid? bot, DateOnly first, DateOnly last, int? top, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        var zone = (await WorkspaceStore.GetAsync(db, ct)).TimeZone;
        var state = await StatsRollup.ReadStateAsync(db, ct);

        // One bot, or all of them, within what this member may see.
        var bots = BotScope.Effective(bot);
        var range = Range(zone, bots, first, last, state);
        var (prevFirst, prevLast) = StatsRange.Previous(first, last);
        var previous = Range(zone, bots, prevFirst, prevLast, state);

        var days = await DaysAsync(range, ct);
        var previousDays = await DaysAsync(previous, ct);
        var totals = Sum(days, await ActiveTotalAsync(range, ct));
        var previousTotals = Sum(previousDays, await ActiveTotalAsync(previous, ct));

        var users = db.BotUsers.AsNoTracking().Where(u => bot == null || u.BotId == bot);
        var audience = new StatsAudience(await users.CountAsync(ct), await users.CountAsync(u => u.BlockedAt != null, ct));

        var keyed = await KeyedAsync(range, ct);
        var response = new StatisticsResponse(first, last, prevFirst, prevLast, zone, audience, totals, previousTotals, days,
            await HeatmapAsync(range, ct),
            await ContentAsync(keyed, top, ct),
            Sources(keyed, top),
            await ChannelsAsync(keyed, top, ct),
            await CampaignsAsync(range, top, ct),
            await AdShopAsync(range, ct),
            state?.Through,
            await db.StatEvents.MinAsync(e => (DateTimeOffset?)e.At, ct));
        await transaction.CommitAsync(ct);
        return response;
    }

    private static Scope Range(string zone, Guid[]? bots, DateOnly first, DateOnly last, StatsState? state)
    {
        var from = WorkspaceClock.StartOf(zone, first);
        var to = WorkspaceClock.StartOf(zone, last.AddDays(1));
        // Never rolled up: everything is read from the events.
        var through = state?.Through ?? from;
        return new Scope(zone, bots, first, last, from, to, through);
    }

    private async Task<List<StatsDay>> DaysAsync(Scope range, CancellationToken ct)
    {
        var counts = await db.Database.SqlQueryRaw<DayMetric>(DaysSql, range.P()).ToListAsync(ct);
        var active = await db.Database.SqlQueryRaw<DayValue>($"""
            SELECT day AS "Day", count(*)::int AS "Value" FROM ({ActivePeople}) people GROUP BY day
            """, range.P()).ToListAsync(ct);
        var sponsor = await db.Database.SqlQueryRaw<DayValue>("""
            SELECT (joined_at AT TIME ZONE @zone)::date AS "Day", count(*)::int AS "Value" FROM campaign_joins
            WHERE joined_at >= @from AND joined_at < @to AND (@bots IS NULL OR bot_id = ANY(@bots)) GROUP BY 1
            """, range.P()).ToListAsync(ct);
        var revenue = await db.Database.SqlQueryRaw<DayAmount>("""
            SELECT (decided_at AT TIME ZONE @zone)::date AS "Day", coin AS "Coin", sum(coin_amount) AS "Amount" FROM ad_payments
            WHERE state = 'Credited' AND decided_at >= @from AND decided_at < @to AND (@bots IS NULL OR bot_id = ANY(@bots))
            GROUP BY 1, 2
            """, range.P()).ToListAsync(ct);

        var byDay = counts.ToLookup(c => c.Day);
        var activeByDay = active.ToDictionary(a => a.Day, a => a.Value);
        var sponsorByDay = sponsor.ToDictionary(a => a.Day, a => a.Value);
        var revenueByDay = revenue.GroupBy(a => a.Day).ToDictionary(g => g.Key, g => Money.Sum(g, a => CoinOf(a.Coin), a => a.Amount));
        return Enumerable.Range(0, range.Last.DayNumber - range.First.DayNumber + 1).Select(i =>
        {
            var day = range.First.AddDays(i);
            var metrics = byDay[day].ToDictionary(m => m.Metric, m => m.Value);
            int Get(string kind) => metrics.GetValueOrDefault(kind);
            return new StatsDay(day, Get(StatKind.NewUser), activeByDay.GetValueOrDefault(day), Get(StatKind.Start),
                Get(StatKind.Open), Get(StatKind.Gate), Get(StatKind.Pass), Get(StatKind.Deliver), Get(StatKind.Join),
                Get(StatKind.Block), Get(StatKind.Unblock), sponsorByDay.GetValueOrDefault(day),
                revenueByDay.GetValueOrDefault(day) ?? Money.Zero);
        }).ToList();
    }

    /// <summary>Different people active over the whole range: someone active on five days counts once.</summary>
    private async Task<int> ActiveTotalAsync(Scope range, CancellationToken ct) =>
        (await db.Database.SqlQueryRaw<int>($"""
            SELECT count(*)::int AS "Value" FROM (SELECT DISTINCT bot_id, user_id FROM ({ActivePeople}) people) distinct_people
            """, range.P()).ToListAsync(ct)).Single();

    private static StatsTotals Sum(List<StatsDay> days, int active) => new(
        days.Sum(d => d.NewUsers), active, days.Sum(d => d.Starts), days.Sum(d => d.Opens), days.Sum(d => d.Gates),
        days.Sum(d => d.Passes), days.Sum(d => d.Deliveries), days.Sum(d => d.Joins), days.Sum(d => d.Blocked),
        days.Sum(d => d.Unblocked), days.Sum(d => d.SponsorJoins), days.Aggregate(Money.Zero, (sum, d) => sum + d.Revenue));

    private async Task<StatsHeatmap> HeatmapAsync(Scope range, CancellationToken ct)
    {
        var values = await db.Database.SqlQueryRaw<HeatValue>(HeatmapSql, range.P()).ToListAsync(ct);
        int[] Grid(string metric)
        {
            var grid = new int[7 * 24];
            foreach (var v in values.Where(v => v.Metric == metric)) grid[(v.Weekday - 1) * 24 + v.Hour] += v.Value;
            return grid;
        }
        return new StatsHeatmap(Grid(StatKind.Active), Grid(StatKind.Deliver), Grid(StatKind.NewUser));
    }

    private Task<List<KeyValue>> KeyedAsync(Scope range, CancellationToken ct) =>
        db.Database.SqlQueryRaw<KeyValue>(KeyedSql, range.P()).ToListAsync(ct);

    private static Dictionary<string, int> By(List<KeyValue> keyed, string metric) =>
        keyed.Where(k => k.Metric == metric).ToDictionary(k => k.Key, k => k.Value);

    private async Task<List<ContentStat>> ContentAsync(List<KeyValue> keyed, int? top, CancellationToken ct)
    {
        var opens = By(keyed, StatKind.Open + StatMetric.ByContent);
        var gates = By(keyed, StatKind.Gate + StatMetric.ByContent);
        var deliveries = By(keyed, StatKind.Deliver + StatMetric.ByContent);
        var ranked = opens.Keys.Union(deliveries.Keys).Union(gates.Keys)
            .Select(key => (Key: key, Opens: opens.GetValueOrDefault(key), Gates: gates.GetValueOrDefault(key),
                Deliveries: deliveries.GetValueOrDefault(key)))
            .OrderByDescending(r => r.Deliveries).ThenByDescending(r => r.Opens).ThenBy(r => r.Key, StringComparer.Ordinal)
            .Take(top ?? int.MaxValue).ToList();
        var ids = ranked.Select(r => Guid.Parse(r.Key)).ToList();
        var found = await (from c in db.Contents.AsNoTracking()
                           join b in db.Bots.AsNoTracking() on c.BotId equals b.Id
                           where ids.Contains(c.Id)
                           select new { c.Id, c.Title, c.Code, c.Kind, b.Username }).ToDictionaryAsync(c => c.Id, ct);
        return ranked.Select(r =>
        {
            var id = Guid.Parse(r.Key);
            return found.TryGetValue(id, out var c)
                ? new ContentStat(id, c.Title, c.Code, c.Kind, c.Username, r.Opens, r.Gates, r.Deliveries, false)
                : new ContentStat(id, Words.T("Removed content",
                    "محتوای حذف‌شده"), null, null, null, r.Opens, r.Gates, r.Deliveries, true);
        }).ToList();
    }

    private static List<SourceStat> Sources(List<KeyValue> keyed, int? top)
    {
        var users = By(keyed, StatKind.NewUser + StatMetric.BySource);
        var opens = By(keyed, StatKind.Open + StatMetric.BySource);
        var gates = By(keyed, StatKind.Gate + StatMetric.BySource);
        var passes = By(keyed, StatKind.Pass + StatMetric.BySource);
        var deliveries = By(keyed, StatKind.Deliver + StatMetric.BySource);
        return users.Keys.Union(opens.Keys).Union(deliveries.Keys).Union(gates.Keys)
            .Select(key => new SourceStat(key, users.GetValueOrDefault(key), opens.GetValueOrDefault(key),
                gates.GetValueOrDefault(key), passes.GetValueOrDefault(key), deliveries.GetValueOrDefault(key)))
            .OrderByDescending(s => s.NewUsers + s.Opens).ThenBy(s => s.Source, StringComparer.Ordinal)
            .Take(top ?? int.MaxValue).ToList();
    }

    private async Task<List<ChannelStat>> ChannelsAsync(List<KeyValue> keyed, int? top, CancellationToken ct)
    {
        var ranked = By(keyed, StatKind.Join + StatMetric.ByChannel)
            .OrderByDescending(j => j.Value).ThenBy(j => j.Key, StringComparer.Ordinal).Take(top ?? int.MaxValue).ToList();
        var ids = ranked.Select(r => Guid.Parse(r.Key)).ToList();
        var found = await (from c in db.Channels.AsNoTracking()
                           join b in db.Bots.AsNoTracking() on c.BotId equals b.Id
                           where ids.Contains(c.Id)
                           select new { c.Id, c.Title, c.Username, Bot = b.Username }).ToDictionaryAsync(c => c.Id, ct);
        return ranked.Select(r =>
        {
            var id = Guid.Parse(r.Key);
            return found.TryGetValue(id, out var c)
                ? new ChannelStat(id, c.Title, c.Username, c.Bot, r.Value, false)
                : new ChannelStat(id, Words.T("Removed channel", "کانال حذف‌شده"), null, null, r.Value, true);
        }).ToList();
    }

    private async Task<List<CampaignStat>> CampaignsAsync(Scope range, int? top, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var rows = await db.Database.SqlQueryRaw<CampaignRaw>("""
            SELECT c.id AS "Id", c.name AS "Name", c.chat_title AS "ChatTitle", c.chat_username AS "ChatUsername",
                   c.status AS "Status", c.price AS "Price", c.currency AS "Currency", c.joins AS "TotalJoins",
                   count(j.id)::int AS "Joins",
                   count(j.id) FILTER (WHERE j.left_at IS NOT NULL)::int AS "Left",
                   count(j.id) FILTER (WHERE j.left_at IS NULL)::int AS "StillIn",
                   count(j.id) FILTER (WHERE j.joined_at <= @dayAgo)::int AS "Joined1",
                   count(j.id) FILTER (WHERE j.joined_at <= @dayAgo
                       AND (j.left_at IS NULL OR j.left_at >= j.joined_at + interval '1 day'))::int AS "Stayed1",
                   count(j.id) FILTER (WHERE j.joined_at <= @weekAgo)::int AS "Joined7",
                   count(j.id) FILTER (WHERE j.joined_at <= @weekAgo
                       AND (j.left_at IS NULL OR j.left_at >= j.joined_at + interval '7 days'))::int AS "Stayed7"
            FROM campaigns c
            LEFT JOIN campaign_joins j ON j.campaign_id = c.id AND j.joined_at >= @from AND j.joined_at < @to
                AND (@bots IS NULL OR j.bot_id = ANY(@bots))
            WHERE c.started_at IS NOT NULL AND c.started_at < @to AND (c.finished_at IS NULL OR c.finished_at >= @from)
              AND (@bots IS NULL OR c.bot_ids && @bots)
            GROUP BY c.id
            """, range.P(("dayAgo", now.AddDays(-1)), ("weekAgo", now.AddDays(-7)))).ToListAsync(ct);
        return rows
            .Select(r => new CampaignStat(r.Id, r.Name, r.ChatTitle, r.ChatUsername, Enum.Parse<CampaignStatus>(r.Status),
                r.Joins, r.Left, r.StillIn, r.Joined1, r.Stayed1, r.Joined7, r.Stayed7, r.TotalJoins, r.Price, r.Currency,
                r.Price is { } price && r.TotalJoins > 0 ? Math.Round(price / r.TotalJoins, 4) : null))
            .OrderByDescending(c => c.Joins).ThenByDescending(c => c.TotalJoins).ThenBy(c => c.Name, StringComparer.Ordinal)
            .Take(top ?? int.MaxValue).ToList();
    }

    private async Task<AdShopStats> AdShopAsync(Scope range, CancellationToken ct)
    {
        var revenue = await db.Database.SqlQueryRaw<CardRevenue>("""
            SELECT o.rate_card_id AS "CardId", p.coin AS "Coin", count(DISTINCT p.order_id)::int AS "Orders",
                   count(*)::int AS "Payments", sum(p.coin_amount) AS "Amount"
            FROM ad_payments p LEFT JOIN ad_orders o ON o.id = p.order_id
            WHERE p.state = 'Credited' AND p.decided_at >= @from AND p.decided_at < @to AND (@bots IS NULL OR p.bot_id = ANY(@bots))
            GROUP BY 1, 2
            """, range.P()).ToListAsync(ct);
        var refunded = Money.Sum(await db.Database.SqlQueryRaw<CoinAmount>("""
            SELECT coin AS "Coin", COALESCE(sum(refund_due), 0) AS "Amount" FROM ad_orders
            WHERE refunded_at >= @from AND refunded_at < @to AND (@bots IS NULL OR bot_id = ANY(@bots))
            GROUP BY 1
            """, range.P()).ToListAsync(ct), r => CoinOf(r.Coin), r => r.Amount);

        // Places in the range that advertisers could have: slots not removed and not blocked (for one bot, the slots
        // its cards sell), and what holds them.
        const string slots = """
            WITH slots AS (
                SELECT s.id, s.capacity FROM ad_slots s
                WHERE NOT s.removed AND s.starts_at >= @from AND s.starts_at < @to
                  AND NOT EXISTS (SELECT 1 FROM ad_blocks k WHERE s.starts_at >= k.starts_at AND s.starts_at < k.ends_at)
                  AND (@bots IS NULL OR EXISTS (SELECT 1 FROM rate_cards c WHERE c.id = ANY(s.rate_card_ids) AND c.bot_ids && @bots))
            ), held AS (
                SELECT b.rate_card_id, b.state FROM ad_bookings b JOIN slots ON slots.id = b.slot_id
                WHERE b.released_at IS NULL
                  AND (@bots IS NULL OR EXISTS (SELECT 1 FROM rate_cards c WHERE c.id = b.rate_card_id AND c.bot_ids && @bots))
            )
            """;
        var occupancy = (await db.Database.SqlQueryRaw<Occupancy>($"""
            {slots}
            SELECT (SELECT COALESCE(sum(capacity), 0) FROM slots)::int AS "Offered",
                   count(*) FILTER (WHERE state = 'Paid')::int AS "Sold",
                   count(*) FILTER (WHERE state = 'Reserved')::int AS "Reserved",
                   count(*) FILTER (WHERE state IN ('Review', 'Payment'))::int AS "Waiting"
            FROM held
            """, range.P()).ToListAsync(ct)).Single();
        var sold = await db.Database.SqlQueryRaw<CardSold>($"""
            {slots}
            SELECT rate_card_id AS "CardId", count(*)::int AS "Sold" FROM held WHERE state = 'Paid' GROUP BY 1
            """, range.P()).ToListAsync(ct);

        var cardIds = revenue.Where(r => r.CardId is not null).Select(r => r.CardId!.Value).Union(sold.Select(s => s.CardId)).ToList();
        var names = await db.RateCards.AsNoTracking().Where(c => cardIds.Contains(c.Id))
            .ToDictionaryAsync(c => c.Id, c => (c.Name, c.Kind), ct);
        var soldBy = sold.ToDictionary(s => s.CardId, s => s.Sold);
        var cards = revenue.Select(r => r.CardId).Union(sold.Select(s => (Guid?)s.CardId)).Distinct().Select(id =>
            {
                var money = revenue.Where(r => r.CardId == id).ToList();
                (string Name, AdKind Kind)? known = id is { } cardId && names.TryGetValue(cardId, out var n) ? n : null;
                return new CardStat(id, known?.Name ?? Words.T("Removed order",
                    "سفارش حذف‌شده"), known?.Kind, money.Sum(r => r.Orders), money.Sum(r => r.Payments),
                    Money.Sum(money, r => CoinOf(r.Coin), r => r.Amount), id is { } c ? soldBy.GetValueOrDefault(c) : 0);
            })
            // Busiest first: the two coins don't add up, so by payments, then times sold.
            .OrderByDescending(c => c.Payments).ThenByDescending(c => c.Sold).ThenBy(c => c.Name, StringComparer.Ordinal)
            .ToList();

        return new AdShopStats(Money.Sum(revenue, r => CoinOf(r.Coin), r => r.Amount), revenue.Sum(r => r.Payments), refunded,
            occupancy.Offered, occupancy.Sold, occupancy.Reserved, occupancy.Waiting, cards);
    }
}
