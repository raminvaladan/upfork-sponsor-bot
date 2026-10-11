using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Library;
using SponsorBot.Data;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;
using SponsorBot.Tron;

namespace SponsorBot.Host.Features.Statistics;

/// <summary>
/// The panel's other tables as CSV, whole rather than a page at a time: content, campaigns, orders, payments, and the
/// people who started a bot. Each export is noted in the audit log; the people list (names and Telegram ids) is for
/// owners and admins only. Usernames go without their @, which spreadsheets would take for the start of a formula.
/// </summary>
public static class ExportEndpoints
{
    public static void MapExports(this RouteGroupBuilder api)
    {
        var export = api.MapGroup("/export").RequireRateLimiting(Policies.SensitiveLimit);

        export.MapGet("/content", (Guid? bot, SponsorBotDbContext db, HttpContext http, TimeProvider clock, CancellationToken ct) =>
            Run(db, http, clock, "content", bot, ct, async csv =>
            {
                var rows = await (from c in db.Contents.AsNoTracking()
                                  join b in db.Bots.AsNoTracking() on c.BotId equals b.Id
                                  where bot == null || c.BotId == bot
                                  orderby c.CreatedAt descending
                                  select new { Content = c, Bot = b.Username }).ToListAsync(ct);
                var delivered = await db.Deliveries.AsNoTracking().Where(d => bot == null || d.BotId == bot)
                    .GroupBy(d => d.ContentId).Select(g => new { g.Key, Count = g.Count() })
                    .ToDictionaryAsync(g => g.Key, g => g.Count, ct);
                csv.Row("Title", "Code", "Link", "Bot", "Kind", "Category", "Files", "Viewing", "Protected", "Gated",
                    "Active", "Expires", "Delivered", "Added");
                foreach (var row in rows)
                {
                    var c = row.Content;
                    csv.Row(c.Title, c.Code, $"https://t.me/{row.Bot}?start={c.Code}", row.Bot, c.Kind, c.Category,
                        c.ItemCount,
                        c.ViewMode == ViewMode.Timed && c.ViewSeconds is { } seconds ? $"Timed, {ContentRules.Describe(seconds)}" : "Stays",
                        c.Protect, c.Gated, c.Active, c.ExpiresAt, delivered.GetValueOrDefault(c.Id), c.CreatedAt);
                }
                return rows.Count;
            }));

        export.MapGet("/campaigns", (Guid? bot, SponsorBotDbContext db, HttpContext http, TimeProvider clock, CancellationToken ct) =>
            Run(db, http, clock, "campaigns", bot, ct, async csv =>
            {
                var campaigns = await db.Campaigns.AsNoTracking().Where(c => bot == null || c.BotIds.Contains(bot.Value))
                    .OrderByDescending(c => c.CreatedAt).ToListAsync(ct);
                var bots = await db.Bots.AsNoTracking().ToDictionaryAsync(b => b.Id, b => b.Username, ct);
                csv.Row("Campaign", "Channel", "Channel username", "Status", "Starts", "Ends", "Target", "Counts", "Daily cap", "Joins", "Left again",
                    "Progress", "Price", "Currency", "Cost per join", "Bots", "Started", "Finished");
                foreach (var c in campaigns)
                    csv.Row(c.Name, c.ChatTitle, c.ChatUsername, c.Status, c.StartsAt, c.EndsAt,
                        c.Target, c.CountNet ? "People still in" : "Every join", c.DailyCap, c.Joins, c.LeftCount, c.Progress,
                        c.Price, c.Currency, c.Price is { } price && c.Joins > 0 ? Math.Round(price / c.Joins, 4) : null,
                        string.Join(" ", c.BotIds.Select(id => bots.GetValueOrDefault(id, "(removed bot)"))), c.StartedAt,
                        c.FinishedAt);
                return campaigns.Count;
            }));

        export.MapGet("/orders", (Guid? bot, SponsorBotDbContext db, HttpContext http, TimeProvider clock, CancellationToken ct) =>
            Run(db, http, clock, "orders", bot, ct, async csv =>
            {
                var orders = await (from o in db.AdOrders.AsNoTracking()
                                    join b in db.Bots.AsNoTracking() on o.BotId equals b.Id
                                    where o.Status != OrderStatus.Draft && (bot == null || o.BotId == bot)
                                    orderby o.Number descending
                                    select new { Order = o, Bot = b.Username }).ToListAsync(ct);
                csv.Row("Order", "Status", "Advertiser", "Username", "Telegram id", "Bot", "Rate card", "Kind", "Times",
                    "Coin", "Total", "Paid", "Refund due", "Refunded", "Sent for review", "Decided", "Paid in full", "Reject reason");
                foreach (var row in orders)
                {
                    var o = row.Order;
                    csv.Row(o.Number, o.Status, o.UserName, o.Username, o.UserId, row.Bot,
                        o.CardName, StatisticsEndpoints.KindName(o.Kind), o.SlotCount, o.Coin == PayCoin.Trx ? "TRX" : "USDT", o.Total, o.Paid,
                        o.RefundDue,
                        o.RefundedAt, o.SubmittedAt, o.DecidedAt, o.PaidAt, o.RejectReason);
                }
                return orders.Count;
            }));

        export.MapGet("/payments", (Guid? bot, SponsorBotDbContext db, HttpContext http, TimeProvider clock, CancellationToken ct) =>
            Run(db, http, clock, "payments", bot, ct, async csv =>
            {
                var payments = await db.AdPayments.AsNoTracking()
                    .Where(p => p.State != PaymentState.Unassigned && (bot == null || p.BotId == bot))
                    .OrderByDescending(p => p.SubmittedAt).ToListAsync(ct);
                csv.Row("Transaction", "Network", "State", "Problem", "Amount (USDT)", "Coin", "Coin amount", "From", "To", "Order",
                    "Counted by hand", "Sent", "Decided", "Tronscan");
                foreach (var p in payments)
                    csv.Row(p.Txid, p.Network, p.State, p.Problem, p.Amount, p.Coin == PayCoin.Trx ? "TRX" : "USDT", p.CoinAmount,
                        p.FromAddress, p.ToAddress, p.OrderNumber,
                        p.CreditedBy is not null, p.SubmittedAt, p.DecidedAt,
                        TronNetworks.TransactionUrl(p.Network == PaymentSettings.Nile ? TronNetwork.Nile : TronNetwork.Mainnet, p.Txid));
                return payments.Count;
            }));

        export.MapGet("/users", (Guid? bot, SponsorBotDbContext db, HttpContext http, TimeProvider clock, CancellationToken ct) =>
            Run(db, http, clock, "users", bot, ct, async csv =>
            {
                var users = await (from u in db.BotUsers.AsNoTracking()
                                   join b in db.Bots.AsNoTracking() on u.BotId equals b.Id
                                   where bot == null || u.BotId == bot
                                   orderby u.FirstSeenAt descending
                                   select new { User = u, Bot = b.Username }).ToListAsync(ct);
                csv.Row("Telegram id", "First name", "Last name", "Username", "Language", "Premium", "Bot", "First seen",
                    "Last seen", "Came from", "Starts", "Blocked the bot", "Banned", "Ban reason");
                foreach (var row in users)
                {
                    var u = row.User;
                    csv.Row(u.UserId, u.FirstName, u.LastName, u.Username, u.LanguageCode,
                        u.IsPremium, row.Bot, u.FirstSeenAt, u.LastSeenAt, u.FirstSource, u.Starts, u.BlockedAt, u.BannedAt,
                        u.BanReason);
                }
                return users.Count;
            })).RequireAuthorization(WorkspaceEndpoints.ManagePolicy);
    }

    /// <summary>Writes the table, notes the export in the audit log, and answers with the file.</summary>
    private static async Task<IResult> Run(SponsorBotDbContext db, HttpContext http, TimeProvider clock, string table, Guid? bot,
        CancellationToken ct, Func<Csv, Task<int>> write)
    {
        var workspace = await WorkspaceStore.GetAsync(db, ct);
        var csv = new Csv(WorkspaceClock.Zone(workspace.TimeZone));
        var rows = await write(csv);
        Audit.Add(db, http, clock, $"export.{table}", data: new { bot, rows });
        await db.SaveChangesAsync(ct);
        var day = WorkspaceClock.Today(workspace.TimeZone, clock.GetUtcNow());
        return csv.ToResult($"{table}-{day:yyyy-MM-dd}.csv");
    }
}
