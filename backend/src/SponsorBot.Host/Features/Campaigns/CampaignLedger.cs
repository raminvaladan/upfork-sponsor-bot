using Microsoft.EntityFrameworkCore;
using SponsorBot.Data;

namespace SponsorBot.Host.Features.Campaigns;

/// <summary>
/// Credits joins to campaigns and notes leaves, in single statements so that two bots (or two workers) reporting the
/// same person can never count them twice. Runs inside the update's own transaction.
/// </summary>
public static class CampaignLedger
{
    /// <summary>
    /// Credits a join to a running campaign: a new person counts once, someone coming back after leaving is no longer
    /// "left". Reaching the target finishes the campaign on the spot. Returns true when it finished.
    /// </summary>
    public static async Task<bool> CreditAsync(SponsorBotDbContext db, Guid campaignId, Guid botId, long userId, string via,
        DateTimeOffset now, DateOnly today, CancellationToken ct)
    {
        await db.Database.ExecuteSqlAsync($"""
            WITH running AS (
                SELECT id FROM campaigns WHERE id = {campaignId} AND status = 'Running'
            ), upsert AS (
                INSERT INTO campaign_joins (campaign_id, bot_id, user_id, joined_at, via)
                SELECT id, {botId}, {userId}, {now}, {via} FROM running
                ON CONFLICT (campaign_id, user_id) DO UPDATE SET left_at = NULL
                    WHERE campaign_joins.left_at IS NOT NULL
                RETURNING (xmax = 0) AS fresh
            ), counts AS (
                SELECT count(*) FILTER (WHERE fresh)::int AS fresh, count(*) FILTER (WHERE NOT fresh)::int AS back FROM upsert
            )
            UPDATE campaigns SET
                joins = joins + counts.fresh,
                left_count = left_count - counts.back,
                joins_today = CASE WHEN joins_day = {today} THEN joins_today ELSE 0 END + counts.fresh,
                joins_day = {today},
                updated_at = {now}
            FROM counts
            WHERE id = {campaignId} AND counts.fresh + counts.back > 0
            """, ct);
        return await FinishIfReachedAsync(db, campaignId, now, ct);
    }

    public static async Task<bool> FinishIfReachedAsync(SponsorBotDbContext db, Guid campaignId, DateTimeOffset now,
        CancellationToken ct) =>
        await db.Database.ExecuteSqlAsync($"""
            UPDATE campaigns SET status = 'Finished', finished_for = 'Target', finished_at = {now}, updated_at = {now}
            WHERE id = {campaignId} AND status = 'Running' AND target IS NOT NULL
              AND (CASE WHEN count_net THEN joins - left_count ELSE joins END) >= target
            """, ct) > 0;

    /// <summary>Someone left a channel: every campaign of that channel they joined through notes it, once.</summary>
    public static Task LeaveAsync(SponsorBotDbContext db, long chatId, long userId, DateTimeOffset now, CancellationToken ct) =>
        db.Database.ExecuteSqlAsync($"""
            WITH gone AS (
                UPDATE campaign_joins j SET left_at = {now}
                FROM campaigns c
                WHERE j.campaign_id = c.id AND c.chat_id = {chatId} AND j.user_id = {userId} AND j.left_at IS NULL
                RETURNING j.campaign_id
            )
            UPDATE campaigns c SET left_count = c.left_count + g.n, updated_at = {now}
            FROM (SELECT campaign_id, count(*)::int AS n FROM gone GROUP BY campaign_id) g
            WHERE c.id = g.campaign_id
            """, ct);
}
