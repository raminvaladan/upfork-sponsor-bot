using SponsorBot.Core.AdShop;
using SponsorBot.Core.Statistics;
using SponsorBot.Data;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.Statistics;

/// <summary>
/// The Statistics page, for all bots or one, over any range of workspace days, and every one of its tables as CSV.
/// Weekday/hour cells and days are in the workspace's time zone.
/// </summary>
public static class StatisticsEndpoints
{
    /// <summary>Rows per table on the page; the CSV has them all.</summary>
    public const int Top = 10;

    public static readonly string[] Tables = ["days", "content", "sources", "channels", "campaigns", "ad-shop", "hours"];

    public static void MapStatistics(this RouteGroupBuilder api)
    {
        var stats = api.MapGroup("/statistics");

        stats.MapGet("/", async (Guid? bot, string? from, string? to, StatisticsQuery query, SponsorBotDbContext db,
            TimeProvider clock, CancellationToken ct) =>
        {
            var (first, last, error) = await RangeAsync(db, clock, from, to, ct);
            if (error is not null) return error;
            return Results.Ok(await query.ReadAsync(bot, first, last, Top, ct));
        });

        stats.MapGet("/export/{table}", async (string table, Guid? bot, string? from, string? to, StatisticsQuery query,
            SponsorBotDbContext db, HttpContext http, TimeProvider clock, CancellationToken ct) =>
        {
            if (!Tables.Contains(table))
                return ApiResults.Error(StatusCodes.Status404NotFound, "not_found", Words.T("There's no such table to export.",
                    "چنین جدولی برای خروجی وجود ندارد."));
            var (first, last, error) = await RangeAsync(db, clock, from, to, ct);
            if (error is not null) return error;

            var data = await query.ReadAsync(bot, first, last, null, ct);
            var csv = new Csv(WorkspaceClock.Zone(data.TimeZone));
            var rows = Write(csv, table, data);
            Audit.Add(db, http, clock, $"export.statistics.{table}", data: new { bot, from = first, to = last, rows });
            await db.SaveChangesAsync(ct);
            return csv.ToResult($"statistics-{table}-{first:yyyy-MM-dd}-to-{last:yyyy-MM-dd}.csv");
        }).RequireRateLimiting(Policies.SensitiveLimit);
    }

    /// <summary>The range asked for, in workspace days, or the error to answer with.</summary>
    private static async Task<(DateOnly First, DateOnly Last, IResult? Error)> RangeAsync(SponsorBotDbContext db,
        TimeProvider clock, string? from, string? to, CancellationToken ct)
    {
        var zone = (await WorkspaceStore.GetAsync(db, ct)).TimeZone;
        var problem = StatsRange.TryParse(from, to, WorkspaceClock.Today(zone, clock.GetUtcNow()), out var first, out var last);
        return problem is null
            ? (first, last, null)
            : (first, last, ApiResults.Invalid(new Dictionary<string, string> { ["range"] = problem }));
    }

    /// <summary>Writes one table and returns how many rows it had.</summary>
    public static int Write(Csv csv, string table, StatisticsResponse data)
    {
        switch (table)
        {
            case "days":
                csv.Row("Day", "New people", "Active people", "Starts", "Links opened", "Gate shown", "Got through",
                    "Delivered", "Gate joins", "Sponsor joins", "Blocked", "Unblocked", "USDT received", "TRX received");
                foreach (var d in data.Days)
                    csv.Row(d.Day, d.NewUsers, d.Active, d.Starts, d.Opens, d.Gates, d.Passes, d.Deliveries, d.Joins,
                        d.SponsorJoins, d.Blocked, d.Unblocked, d.Revenue.Usdt, d.Revenue.Trx);
                return data.Days.Count;

            case "content":
                csv.Row("Content", "Code", "Kind", "Bot", "Links opened", "Gate shown", "Delivered", "Removed");
                foreach (var c in data.Content)
                    csv.Row(c.Title, c.Code, c.Kind, c.BotUsername, c.Opens, c.Gates,
                        c.Deliveries, c.Removed);
                return data.Content.Count;

            case "sources":
                csv.Row("Source tag", "New people", "Links opened", "Gate shown", "Got through", "Delivered");
                foreach (var s in data.Sources)
                    csv.Row(s.Source == "" ? "(no tag)" : s.Source, s.NewUsers, s.Opens, s.Gates, s.Passes, s.Deliveries);
                return data.Sources.Count;

            case "channels":
                csv.Row("Channel", "Username", "Bot", "Joins through the gate", "Removed");
                foreach (var c in data.Channels)
                    csv.Row(c.Title, c.Username, c.BotUsername, c.Joins, c.Removed);
                return data.Channels.Count;

            case "campaigns":
                csv.Row("Campaign", "Channel", "Channel username", "Status", "Joins in range", "Left again", "Still in", "Stayed a day (%)",
                    "Stayed a week (%)", "Joins, whole campaign", "Price", "Currency", "Cost per join");
                foreach (var c in data.Campaigns)
                    csv.Row(c.Name, c.ChatTitle, c.ChatUsername, c.Status, c.Joins, c.Left,
                        c.StillIn, Percent(c.Stayed1, c.Joined1), Percent(c.Stayed7, c.Joined7), c.TotalJoins, c.Price,
                        c.Currency, c.CostPerJoin);
                return data.Campaigns.Count;

            case "ad-shop":
                csv.Row("Rate card", "Kind", "Orders paid", "Payments", "USDT received", "TRX received", "Times sold in range");
                foreach (var c in data.AdShop.Cards)
                    csv.Row(c.Name, c.Kind is { } kind ? KindName(kind) : null, c.Orders, c.Payments, c.Revenue.Usdt, c.Revenue.Trx, c.Sold);
                return data.AdShop.Cards.Count;

            case "hours":
                csv.Row("Weekday", "Hour", "Active people", "Delivered", "New people");
                string[] weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
                for (var i = 0; i < 7 * 24; i++)
                    csv.Row(weekdays[i / 24], $"{i % 24:00}:00", data.Heatmap.Active[i], data.Heatmap.Deliveries[i],
                        data.Heatmap.NewUsers[i]);
                return 7 * 24;
        }
        return 0;
    }

    public static string KindName(AdKind kind) => kind switch
    {
        AdKind.ChannelPost => "Channel post",
        AdKind.GateSponsorship => "Gate sponsorship",
        _ => "Broadcast",
    };

    private static decimal? Percent(int part, int whole) => whole == 0 ? null : Math.Round(100m * part / whole, 1);
}
