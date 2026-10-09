using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Library;
using SponsorBot.Core.Queue;
using SponsorBot.Data;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Host.Features.Queue;

namespace SponsorBot.Host.Features.Library;

/// <summary>
/// Hands a content to someone who opened its link: queues the sends (protected unless the owner turned that off), and
/// for a timed view a note that it will disappear and the moment to delete it. Phase 4 puts the gate in front.
/// </summary>
public sealed class DeliveryService(SponsorBotDbContext db, Outbox outbox, TimeProvider clock)
{
    /// <summary>
    /// Delivers, or says the link is no longer active. Returns false for a payload that was never a content code, which
    /// the caller answers with the welcome.
    /// </summary>
    public async Task<bool> DeliverAsync(Guid botId, long userId, string code, string? source, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var content = await db.Contents.AsNoTracking().Include(c => c.Items)
            .SingleOrDefaultAsync(c => c.BotId == botId && c.Code == code, ct);

        if (content is null && !ContentRules.LooksGenerated(code)) return false;
        if (content is null || !content.IsAvailable(now) || content.Items.Count == 0)
        {
            outbox.SendMessage(botId, userId, BotTexts.NotAvailable, OutboxPriority.Interactive, "not-available");
            return true;
        }

        var timed = content.ViewMode == ViewMode.Timed && content.ViewSeconds is > 0;
        var delivery = new Delivery
        {
            BotId = botId,
            ContentId = content.Id,
            UserId = userId,
            Source = source,
            CreatedAt = now,
            DeleteAt = timed ? now.AddSeconds(content.ViewSeconds!.Value) : null,
        };
        db.Deliveries.Add(delivery);
        await db.SaveChangesAsync(ct); // the outbox rows below point at its id

        foreach (var call in SendPlan.For(content.Items, userId, content.Protect))
            outbox.Enqueue(botId, userId, call.Method, call.Payload, OutboxPriority.Interactive, "delivery",
                deliveryId: delivery.Id);

        if (timed)
            outbox.SendHtml(botId, userId, BotTexts.TimedNote(ContentRules.Describe(content.ViewSeconds!.Value)),
                OutboxPriority.Interactive, "timed-note", deliveryId: delivery.Id);
        return true;
    }
}
