using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Gating;
using SponsorBot.Core.Library;
using SponsorBot.Core.Queue;
using SponsorBot.Core.Statistics;
using SponsorBot.Data;
using SponsorBot.Host.Features.Gate;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Host.Features.Statistics;
using SponsorBot.Telegram;

namespace SponsorBot.Host.Features.Library;

/// <summary>
/// Hands a content to someone who opened its link: the gate first (when they still have channels to join), then the
/// sends (protected unless the owner turned that off), and for a timed view a note that it will disappear and the
/// moment to delete it.
/// </summary>
public sealed class DeliveryService(SponsorBotDbContext db, Outbox outbox, GateService gate, BotProfiles profiles,
    StatsLog stats, TimeProvider clock)
{
    /// <summary>
    /// Delivers, shows the gate, or says the link is no longer active. Returns false for a payload that was never a
    /// content code, which the caller answers with the welcome.
    /// </summary>
    public async Task<bool> OpenAsync(Guid botId, TgUser user, string code, string? source, CancellationToken ct)
    {
        var content = await db.Contents.AsNoTracking().Include(c => c.Items)
            .SingleOrDefaultAsync(c => c.BotId == botId && c.Code == code, ct);
        if (content is null && !ContentRules.LooksGenerated(code)) return false;
        if (content is null || !content.IsAvailable(clock.GetUtcNow()) || content.Items.Count == 0)
        {
            await RefuseAsync(botId, user, ct);
            return true;
        }

        stats.Add(StatKind.Open, botId, user.Id, content.Id, source: source);
        if (await gate.HoldAsync(botId, user, content, source, ct)) return true;
        await SendAsync(botId, user, content, source, ct);
        return true;
    }

    /// <summary>The content a gate was holding, once its visitor got through, if it is still available.</summary>
    public async Task DeliverAfterGateAsync(GateVisit visit, TgUser user, CancellationToken ct)
    {
        var content = await db.Contents.AsNoTracking().Include(c => c.Items)
            .SingleOrDefaultAsync(c => c.Id == visit.ContentId, ct);
        if (content is null || !content.IsAvailable(clock.GetUtcNow()) || content.Items.Count == 0)
        {
            await RefuseAsync(visit.BotId, user, ct);
            return;
        }
        await SendAsync(visit.BotId, user, content, visit.Source, ct);
    }

    private async Task RefuseAsync(Guid botId, TgUser user, CancellationToken ct)
    {
        var profile = await profiles.GetAsync(botId, ct);
        outbox.SendHtml(botId, user.Id, profile.For(user, MessageTexts.NotAvailable), OutboxPriority.Interactive,
            "not-available");
    }

    private async Task SendAsync(Guid botId, TgUser user, Content content, string? source, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var timed = content.ViewMode == ViewMode.Timed && content.ViewSeconds is > 0;
        var delivery = new Delivery
        {
            BotId = botId,
            ContentId = content.Id,
            UserId = user.Id,
            Source = source,
            CreatedAt = now,
            DeleteAt = timed ? now.AddSeconds(content.ViewSeconds!.Value) : null,
        };
        db.Deliveries.Add(delivery);
        stats.Add(StatKind.Deliver, botId, user.Id, content.Id, source: source);
        await db.SaveChangesAsync(ct); // the outbox rows below point at its id

        foreach (var call in SendPlan.For(content.Items, user.Id, content.Protect))
            outbox.Enqueue(botId, user.Id, call.Method, call.Payload, OutboxPriority.Interactive, "delivery",
                deliveryId: delivery.Id);

        if (!timed) return;
        var profile = await profiles.GetAsync(botId, ct);
        var note = profile.For(user, MessageTexts.TimedNote,
            ("duration", ContentRules.Describe(content.ViewSeconds!.Value, profile.Lang)), ("title", content.Title));
        outbox.SendHtml(botId, user.Id, note, OutboxPriority.Interactive, "timed-note", deliveryId: delivery.Id);
    }
}
