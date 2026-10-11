using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Gating;
using SponsorBot.Data;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.AdShop;

public sealed record RateCardRow(Guid Id, string Name, string? Description, decimal Price, PayCoin Coin, int? MaxBlocks, AdKind Kind, Guid[] Bots,
    Guid? ChannelId, long? ChatId, string? ChatTitle, string? ChatUsername, string? PostedBy, bool ChannelHasPhoto,
    int? StaysHours, int? PinHours, int? Days, int? Joins, Need TextNeed, int TextLimit, Need MediaNeed, bool AllowPhoto,
    bool AllowVideo, Need LinkNeed, IReadOnlyList<AdQuestion> Questions, bool Active, int Position, int SlotsAhead,
    int FreeAhead, int Booked, string? Problem, DateTimeOffset CreatedAt);

/// <summary>One of the owner's own channels, as one bot's row: where a channel post can go, and whether that bot can run it.</summary>
public sealed record PostChannel(Guid ChannelId, Guid BotId, string BotUsername, long ChatId, string Title, string? Username,
    bool HasPhoto, int? MemberCount, bool CanPost, bool CanDelete, string? Problem, bool CanPin);

public sealed record RateCardList(IReadOnlyList<RateCardRow> Cards, IReadOnlyList<PostChannel> Channels, AdShopSettings Settings);

public sealed record SettingsInput(int? HorizonDays, int? LeadHours, int? MaxSlotsPerOrder, int? ReviewHours = null);

public sealed record CardOrderInput(Guid[]? Ids);

public sealed record ActiveInput(bool Active);

public sealed record PatternInput(int[]? Weekdays, int[]? Times, int? Capacity, Guid[]? Cards, DateOnly? StartsOn,
    DateOnly? EndsOn);

public sealed record PatternRow(Guid Id, int[] Weekdays, int[] Times, int Capacity, Guid[] Cards, DateOnly StartsOn,
    DateOnly? EndsOn, int SlotsAhead, int Booked, DateTimeOffset CreatedAt);

public sealed record SlotsInput(DateTimeOffset[]? Starts, int? Capacity, Guid[]? Cards);

public sealed record SlotUpdate(int? Capacity, Guid[]? Cards, DateTimeOffset? StartsAt, bool Restore = false);

public sealed record ReserveInput(Guid? CardId, string? Note);

public sealed record BlockInput(DateTimeOffset? StartsAt, DateTimeOffset? EndsAt, string? Note);

public sealed record BookingRow(Guid Id, Guid RateCardId, BookingState State, DateTimeOffset? HoldUntil, Guid? OrderId,
    long? OrderNumber, string? Note, DateTimeOffset CreatedAt);

public sealed record SlotRow(Guid Id, Guid? PatternId, DateTimeOffset StartsAt, int Capacity, int Taken, Guid[] Cards,
    bool Edited, bool Removed, bool Blocked, IReadOnlyList<BookingRow> Bookings);

public sealed record BlockRow(Guid Id, DateTimeOffset StartsAt, DateTimeOffset EndsAt, string? Note);

public sealed record CalendarRange(IReadOnlyList<SlotRow> Slots, IReadOnlyList<BlockRow> Blocks, DateTimeOffset Now,
    DateTimeOffset LeadEnd, DateTimeOffset HorizonEnd);

public sealed record StateCount(BookingState State, int Count);

/// <summary>The next 30 days: slots, places in them, how many are booked, and how many advertisers can still book.</summary>
public sealed record ScheduleSummary(int Slots, int Capacity, int Booked, int Open, IReadOnlyList<StateCount> ByState);

public sealed record UpcomingBooking(Guid Id, Guid SlotId, DateTimeOffset StartsAt, Guid RateCardId, BookingState State,
    DateTimeOffset? HoldUntil, string? Note, Guid? OrderId, long? OrderNumber);

public sealed record CardRef(Guid Id, string Name, AdKind Kind, bool Active, decimal Price, Guid[] Bots);

public sealed record Schedule(AdShopSettings Settings, ScheduleSummary Next30, IReadOnlyList<PatternRow> Patterns,
    IReadOnlyList<BlockRow> Blocks, IReadOnlyList<UpcomingBooking> Upcoming, IReadOnlyList<CardRef> Cards,
    DateTimeOffset HorizonEnd);

/// <summary>The ad shop in the panel: its rules, its rate cards, and the calendar (patterns, slots, blocks, bookings).</summary>
public static class AdShopEndpoints
{
    public static void MapAdShop(this RouteGroupBuilder api)
    {
        // The shop's cards, calendar and rules are workspace-wide.
        var manage = WorkspaceEndpoints.FullPolicy;
        var shop = api.MapGroup("/ad-shop");

        shop.MapGet("/settings", async (SponsorBotDbContext db, CancellationToken ct) => Results.Ok(await AdShopStore.GetAsync(db, ct)));

        shop.MapPut("/settings", async (SettingsInput input, SponsorBotDbContext db, AdCalendar calendar, HttpContext http,
            TimeProvider clock, CancellationToken ct) =>
        {
            var errors = new FieldErrors()
                .Check("horizonDays", AdShopRules.CheckHorizon(input.HorizonDays))
                .Check("leadHours", AdShopRules.CheckLead(input.LeadHours))
                .Check("maxSlotsPerOrder", AdShopRules.CheckMaxPerOrder(input.MaxSlotsPerOrder))
                .Check("reviewHours", OrderRules.CheckReviewHours(input.ReviewHours ?? AdShopSettings.Default.ReviewHours));
            if (input.LeadHours is { } lead && input.HorizonDays is { } horizon && lead >= horizon * 24)
                errors.Check("leadHours", Words.T("That's longer than the whole horizon.", "این از کل بازهٔ رزرو بیشتر است."));
            if (errors.Any) return errors.ToResult();
            var settings = new AdShopSettings(input.HorizonDays!.Value, input.LeadHours!.Value, input.MaxSlotsPerOrder,
                input.ReviewHours ?? AdShopSettings.Default.ReviewHours);
            await AdShopStore.SetAsync(db, settings, clock.GetUtcNow(), ct);
            Audit.Add(db, http, clock, "adshop.settings", data: settings);
            await db.SaveChangesAsync(ct);
            await calendar.SyncAsync(null, ct);
            return Results.Ok(settings);
        }).RequireAuthorization(manage);

        // ── Rate cards ──

        shop.MapGet("/cards", async (SponsorBotDbContext db, AdCalendar calendar, TimeProvider clock, CancellationToken ct) =>
        {
            var cards = await db.RateCards.AsNoTracking().OrderBy(c => c.Position).ThenBy(c => c.CreatedAt).ToListAsync(ct);
            return Results.Ok(new RateCardList(await CardRowsAsync(db, calendar, clock, cards, ct), await PostChannelsAsync(db, ct),
                await AdShopStore.GetAsync(db, ct)));
        });

        shop.MapPost("/cards", (RateCardInput input, RateCardService service, AdCalendar calendar, AdCommands commands,
            Outbox outbox, SponsorBotDbContext db, HttpContext http, TimeProvider clock, CancellationToken ct) => BotsEndpoints.Run(async () =>
        {
            var errors = await service.CheckAsync(input, null, ct);
            if (errors.Any) return errors.ToResult();
            var card = await service.CreateAsync(input, ct);
            Audit.Add(db, http, clock, "adshop.card.create", target: card.Id.ToString(), data: new { card.Name, card.Kind, card.Price, card.Coin, card.MaxBlocks });
            await commands.SyncAsync(card.BotIds, ct);
            await db.SaveChangesAsync(ct);
            await outbox.FlushAsync(ct);
            return Results.Ok((await CardRowsAsync(db, calendar, clock, [card], ct))[0]);
        })).RequireAuthorization(manage);

        shop.MapPut("/cards/{id:guid}", (Guid id, RateCardInput input, RateCardService service, AdCalendar calendar,
            AdCommands commands, Outbox outbox, SponsorBotDbContext db, HttpContext http, TimeProvider clock,
            CancellationToken ct) => BotsEndpoints.Run(async () =>
        {
            var card = await db.RateCards.SingleOrDefaultAsync(c => c.Id == id, ct);
            if (card is null) return CardNotFound();
            var errors = await service.CheckAsync(input, card, ct);
            if (errors.Any) return errors.ToResult();
            var before = card.BotIds;
            await service.UpdateAsync(card, input, ct);
            Audit.Add(db, http, clock, "adshop.card.update", target: id.ToString(), data: new { card.Name, card.Price, card.Coin, card.MaxBlocks, card.Active });
            await commands.SyncAsync(before.Union(card.BotIds), ct);
            await db.SaveChangesAsync(ct);
            await outbox.FlushAsync(ct);
            return Results.Ok((await CardRowsAsync(db, calendar, clock, [card], ct))[0]);
        })).RequireAuthorization(manage);

        // Just the switch: a card whose channel went away can always be taken out of the shop.
        shop.MapPut("/cards/{id:guid}/active", async (Guid id, ActiveInput input, AdCalendar calendar, AdCommands commands,
            Outbox outbox, SponsorBotDbContext db, HttpContext http, TimeProvider clock, CancellationToken ct) =>
        {
            var card = await db.RateCards.SingleOrDefaultAsync(c => c.Id == id, ct);
            if (card is null) return CardNotFound();
            card.Active = input.Active;
            card.UpdatedAt = clock.GetUtcNow();
            Audit.Add(db, http, clock, input.Active ? "adshop.card.on" : "adshop.card.off", target: id.ToString(), data: new { card.Name });
            await db.SaveChangesAsync(ct);
            await commands.SyncAsync(card.BotIds, ct);
            await db.SaveChangesAsync(ct);
            await outbox.FlushAsync(ct);
            return Results.Ok((await CardRowsAsync(db, calendar, clock, [card], ct))[0]);
        }).RequireAuthorization(manage);

        shop.MapDelete("/cards/{id:guid}", (Guid id, RateCardService service, AdCommands commands, Outbox outbox,
            SponsorBotDbContext db, HttpContext http, TimeProvider clock, CancellationToken ct) => BotsEndpoints.Run(async () =>
        {
            var card = await db.RateCards.SingleOrDefaultAsync(c => c.Id == id, ct);
            if (card is null) return CardNotFound();
            await service.DeleteAsync(card, ct);
            Audit.Add(db, http, clock, "adshop.card.delete", target: id.ToString(), data: new { card.Name });
            await db.SaveChangesAsync(ct);
            await commands.SyncAsync(card.BotIds, ct);
            await db.SaveChangesAsync(ct);
            await outbox.FlushAsync(ct);
            return Results.NoContent();
        })).RequireAuthorization(manage);

        shop.MapPut("/card-order", async (CardOrderInput input, SponsorBotDbContext db, HttpContext http, TimeProvider clock,
            CancellationToken ct) =>
        {
            var ids = input.Ids ?? [];
            var cards = await db.RateCards.ToListAsync(ct);
            // Listed ones first in the order given, the rest after them as they were.
            var ordered = ids.Select(id => cards.FirstOrDefault(c => c.Id == id)).OfType<RateCard>()
                .Concat(cards.Where(c => !ids.Contains(c.Id)).OrderBy(c => c.Position)).ToList();
            for (var i = 0; i < ordered.Count; i++) ordered[i].Position = i;
            Audit.Add(db, http, clock, "adshop.card.order");
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }).RequireAuthorization(manage);

        // ── The calendar ──

        shop.MapGet("/schedule", ScheduleAsync);
        shop.MapGet("/calendar", CalendarAsync);

        shop.MapPost("/patterns", (PatternInput input, AdCalendar calendar, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) => BotsEndpoints.Run(async () =>
        {
            var zone = WorkspaceClock.Zone((await WorkspaceStore.GetAsync(db, ct)).TimeZone);
            var today = AdShopRules.DayOf(clock.GetUtcNow(), zone);
            var errors = await CheckPatternAsync(db, input, today, ct);
            if (errors.Any) return errors.ToResult();
            var now = clock.GetUtcNow();
            var pattern = new SlotPattern { CreatedAt = now };
            Apply(pattern, input, today, now);
            db.SlotPatterns.Add(pattern);
            Audit.Add(db, http, clock, "adshop.pattern.create", target: pattern.Id.ToString(),
                data: new { pattern.Weekdays, pattern.Times, pattern.Capacity });
            await db.SaveChangesAsync(ct);
            await calendar.SyncAsync(pattern.Id, ct);
            return Results.Ok((await PatternRowsAsync(db, clock, [pattern], ct))[0]);
        })).RequireAuthorization(manage);

        shop.MapPut("/patterns/{id:guid}", (Guid id, PatternInput input, AdCalendar calendar, SponsorBotDbContext db,
            HttpContext http, TimeProvider clock, CancellationToken ct) => BotsEndpoints.Run(async () =>
        {
            var pattern = await db.SlotPatterns.SingleOrDefaultAsync(p => p.Id == id, ct);
            if (pattern is null) return PatternNotFound();
            var zone = WorkspaceClock.Zone((await WorkspaceStore.GetAsync(db, ct)).TimeZone);
            var today = AdShopRules.DayOf(clock.GetUtcNow(), zone);
            var errors = await CheckPatternAsync(db, input, pattern.StartsOn < today ? pattern.StartsOn : today, ct);
            if (errors.Any) return errors.ToResult();
            Apply(pattern, input, pattern.StartsOn, clock.GetUtcNow());
            Audit.Add(db, http, clock, "adshop.pattern.update", target: id.ToString(),
                data: new { pattern.Weekdays, pattern.Times, pattern.Capacity });
            await db.SaveChangesAsync(ct);
            await calendar.SyncAsync(pattern.Id, ct);
            return Results.Ok((await PatternRowsAsync(db, clock, [pattern], ct))[0]);
        })).RequireAuthorization(manage);

        shop.MapDelete("/patterns/{id:guid}", async (Guid id, AdCalendar calendar, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) =>
        {
            if (!await db.SlotPatterns.AnyAsync(p => p.Id == id, ct)) return PatternNotFound();
            await calendar.DeletePatternAsync(id, ct);
            Audit.Add(db, http, clock, "adshop.pattern.delete", target: id.ToString());
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }).RequireAuthorization(manage);

        shop.MapPost("/slots", (SlotsInput input, AdCalendar calendar, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) => BotsEndpoints.Run(async () =>
        {
            var errors = new FieldErrors()
                .Check("starts", input.Starts is null || input.Starts.Length == 0 ? Words.T("Pick at least one time.",
                    "دست‌کم یک زمان انتخاب کنید.") :
                    input.Starts.Length > AdShopRules.MaxSlotsAtOnce ? Words.T($"At most {AdShopRules.MaxSlotsAtOnce} slots at once.",
                        $"هر بار حداکثر {AdShopRules.MaxSlotsAtOnce} جایگاه.") : null)
                .Check("capacity", AdShopRules.CheckCapacity(input.Capacity))
                .Check("cards", await CheckCardsAsync(db, input.Cards, ct));
            if (errors.Any) return errors.ToResult();
            var result = await calendar.AddSlotsAsync(input.Starts!, input.Capacity!.Value, input.Cards!.Distinct().ToArray(), ct);
            Audit.Add(db, http, clock, "adshop.slots.add", data: new { Added = result.Added.Count, result.Skipped });
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { added = await SlotRowsAsync(db, result.Added, ct), skipped = result.Skipped });
        })).RequireAuthorization(manage);

        shop.MapPut("/slots/{id:guid}", (Guid id, SlotUpdate input, AdCalendar calendar, SponsorBotDbContext db,
            HttpContext http, TimeProvider clock, CancellationToken ct) => BotsEndpoints.Run(async () =>
        {
            var slot = await db.AdSlots.SingleOrDefaultAsync(s => s.Id == id, ct);
            if (slot is null) return SlotNotFound();
            var errors = new FieldErrors();
            if (input.Capacity is not null) errors.Check("capacity", AdShopRules.CheckCapacity(input.Capacity));
            if (input.Cards is not null) errors.Check("cards", await CheckCardsAsync(db, input.Cards, ct));
            if (errors.Any) return errors.ToResult();
            var result = await calendar.UpdateSlotAsync(slot, input.Capacity, input.Cards?.Distinct().ToArray(), input.StartsAt,
                input.Restore, ct);
            Audit.Add(db, http, clock, "adshop.slot.update", target: id.ToString(),
                data: new { result.StartsAt, result.Capacity, Moved = result.Id != id });
            await db.SaveChangesAsync(ct);
            return Results.Ok((await SlotRowsAsync(db, [result], ct))[0]);
        })).RequireAuthorization(manage);

        shop.MapDelete("/slots/{id:guid}", (Guid id, AdCalendar calendar, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) => BotsEndpoints.Run(async () =>
        {
            var slot = await db.AdSlots.AsNoTracking().SingleOrDefaultAsync(s => s.Id == id, ct);
            if (slot is null) return SlotNotFound();
            await calendar.RemoveSlotAsync(slot, ct);
            Audit.Add(db, http, clock, "adshop.slot.remove", target: id.ToString(), data: new { slot.StartsAt });
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        })).RequireAuthorization(manage);

        shop.MapPost("/slots/{id:guid}/reserve", (Guid id, ReserveInput input, AdCalendar calendar, SponsorBotDbContext db,
            HttpContext http, TimeProvider clock, CancellationToken ct) => BotsEndpoints.Run(async () =>
        {
            var errors = new FieldErrors()
                .Check("cardId", input.CardId is null ? Words.T("Pick the rate card it's for.",
                    "تعرفه‌ای را که برایش است انتخاب کنید.") : null)
                .Check("note", AdShopRules.CheckNote(input.Note));
            if (errors.Any) return errors.ToResult();
            if (!await db.AdSlots.AnyAsync(s => s.Id == id, ct)) return SlotNotFound();
            var booking = (await calendar.HoldAsync([id], input.CardId!.Value, BookingState.Reserved, null, null, input.Note,
                byOwner: true, ct))[0];
            Audit.Add(db, http, clock, "adshop.slot.reserve", target: id.ToString(), data: new { booking.Id, booking.RateCardId, booking.Note });
            await db.SaveChangesAsync(ct);
            var slot = await db.AdSlots.AsNoTracking().SingleAsync(s => s.Id == id, ct);
            return Results.Ok((await SlotRowsAsync(db, [slot], ct))[0]);
        })).RequireAuthorization(manage);

        shop.MapDelete("/bookings/{id:guid}", (Guid id, AdCalendar calendar, SponsorBotDbContext db, HttpContext http,
            TimeProvider clock, CancellationToken ct) => BotsEndpoints.Run(async () =>
        {
            var booking = await db.AdBookings.AsNoTracking().SingleOrDefaultAsync(b => b.Id == id && b.ReleasedAt == null, ct);
            if (booking is null) return ApiResults.Error(404, "not_found", Words.T("That booking was already freed.",
                "این رزرو قبلاً آزاد شده است."));
            if (booking.State != BookingState.Reserved)
                throw new BotProblem(409, "order", Words.T("It belongs to an advertiser's order. Handle it in Orders.",
                    "این مال سفارش یک تبلیغ‌دهنده است. در بخش سفارش‌ها به آن رسیدگی کنید."));
            await calendar.ReleaseAsync(id, ReleaseReason.Freed, ct);
            Audit.Add(db, http, clock, "adshop.booking.free", target: id.ToString(), data: new { booking.SlotId, booking.Note });
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        })).RequireAuthorization(manage);

        shop.MapPost("/blocks", async (BlockInput input, SponsorBotDbContext db, HttpContext http, TimeProvider clock,
            CancellationToken ct) =>
        {
            var errors = new FieldErrors()
                .Check("endsAt", AdShopRules.CheckBlock(input.StartsAt, input.EndsAt))
                .Check("endsAt", input.EndsAt is { } end && end <= clock.GetUtcNow() ? Words.T("That's already over.",
                    "این زمان گذشته است.") : null)
                .Check("note", AdShopRules.CheckNote(input.Note));
            if (errors.Any) return errors.ToResult();
            var block = new AdBlock
            {
                StartsAt = input.StartsAt!.Value.ToUniversalTime(),
                EndsAt = input.EndsAt!.Value.ToUniversalTime(),
                Note = string.IsNullOrWhiteSpace(input.Note) ? null : input.Note.Trim(),
                CreatedAt = clock.GetUtcNow(),
            };
            db.AdBlocks.Add(block);
            Audit.Add(db, http, clock, "adshop.block.add", target: block.Id.ToString(), data: new { block.StartsAt, block.EndsAt, block.Note });
            await db.SaveChangesAsync(ct);
            return Results.Ok(new BlockRow(block.Id, block.StartsAt, block.EndsAt, block.Note));
        }).RequireAuthorization(manage);

        shop.MapDelete("/blocks/{id:guid}", async (Guid id, SponsorBotDbContext db, HttpContext http, TimeProvider clock,
            CancellationToken ct) =>
        {
            var block = await db.AdBlocks.SingleOrDefaultAsync(b => b.Id == id, ct);
            if (block is null) return ApiResults.Error(404, "not_found", Words.T("That block was already lifted.",
                "این مسدودی قبلاً برداشته شده است."));
            db.AdBlocks.Remove(block);
            Audit.Add(db, http, clock, "adshop.block.remove", target: id.ToString(), data: new { block.StartsAt, block.EndsAt });
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }).RequireAuthorization(manage);
    }

    // ── Reading ──────────────────────────────────────────────────────────────────────────────────────────────────

    private static async Task<IResult> ScheduleAsync(SponsorBotDbContext db, AdCalendar calendar, TimeProvider clock,
        CancellationToken ct)
    {
        var (settings, _) = await calendar.ContextAsync(ct);
        var now = clock.GetUtcNow();
        var month = now.AddDays(30);
        var lead = AdShopRules.LeadEnd(settings, now);
        var horizon = AdShopRules.HorizonEnd(settings, now);

        var patterns = await db.SlotPatterns.AsNoTracking().OrderBy(p => p.CreatedAt).ToListAsync(ct);
        var blocks = await db.AdBlocks.AsNoTracking().Where(b => b.EndsAt > now).OrderBy(b => b.StartsAt).ToListAsync(ct);
        var soon = await db.AdSlots.AsNoTracking()
            .Where(s => !s.Removed && s.StartsAt > now && s.StartsAt <= month)
            .Select(s => new { s.StartsAt, s.Capacity, s.Taken }).ToListAsync(ct);
        var open = soon.Where(s => s.StartsAt >= lead && s.StartsAt <= horizon && !blocks.Any(b => b.Covers(s.StartsAt)))
            .Sum(s => Math.Max(0, s.Capacity - s.Taken));

        var active = from b in db.AdBookings
                     join s in db.AdSlots on b.SlotId equals s.Id
                     where b.ReleasedAt == null && s.StartsAt > now
                     select new { b, s.StartsAt };
        var byState = (await active.Where(x => x.StartsAt <= month).GroupBy(x => x.b.State)
                .Select(g => new { State = g.Key, Count = g.Count() }).ToListAsync(ct))
            .Select(g => new StateCount(g.State, g.Count)).OrderBy(g => g.State).ToList();
        var next = await active.OrderBy(x => x.StartsAt).Take(8).ToListAsync(ct);
        var numbers = await OrderNumbersAsync(db, next.Select(x => x.b.OrderId), ct);
        var upcoming = next.Select(x => new UpcomingBooking(x.b.Id, x.b.SlotId, x.StartsAt, x.b.RateCardId, x.b.State,
            x.b.HoldUntil, x.b.Note, x.b.OrderId, x.b.OrderId is { } o ? numbers.GetValueOrDefault(o) : null)).ToList();
        var cards = await db.RateCards.AsNoTracking().OrderBy(c => c.Position).ThenBy(c => c.CreatedAt)
            .Select(c => new CardRef(c.Id, c.Name, c.Kind, c.Active, c.Price, c.BotIds)).ToListAsync(ct);

        return Results.Ok(new Schedule(settings,
            new ScheduleSummary(soon.Count, soon.Sum(s => s.Capacity), soon.Sum(s => s.Taken), open, byState),
            await PatternRowsAsync(db, clock, patterns, ct),
            blocks.Select(b => new BlockRow(b.Id, b.StartsAt, b.EndsAt, b.Note)).ToList(),
            upcoming, cards, horizon));
    }

    private static async Task<IResult> CalendarAsync(DateTimeOffset? from, DateTimeOffset? to, SponsorBotDbContext db,
        AdCalendar calendar, TimeProvider clock, CancellationToken ct)
    {
        var (settings, _) = await calendar.ContextAsync(ct);
        var now = clock.GetUtcNow();
        var start = (from ?? now.AddDays(-7)).ToUniversalTime();
        var end = (to ?? now.AddDays(35)).ToUniversalTime();
        if (end <= start || (end - start).TotalDays > 62)
            return ApiResults.Error(400, "invalid", Words.T("Ask for at most two months at a time.",
                "هر بار حداکثر دو ماه بخواهید."));

        var slots = await db.AdSlots.AsNoTracking().Where(s => s.StartsAt >= start && s.StartsAt < end)
            .OrderBy(s => s.StartsAt).ToListAsync(ct);
        var blocks = await db.AdBlocks.AsNoTracking().Where(b => b.EndsAt > start && b.StartsAt < end)
            .OrderBy(b => b.StartsAt).ToListAsync(ct);
        return Results.Ok(new CalendarRange(await SlotRowsAsync(db, slots, ct, blocks),
            blocks.Select(b => new BlockRow(b.Id, b.StartsAt, b.EndsAt, b.Note)).ToList(), now,
            AdShopRules.LeadEnd(settings, now), AdShopRules.HorizonEnd(settings, now)));
    }

    internal static async Task<List<SlotRow>> SlotRowsAsync(SponsorBotDbContext db, IReadOnlyList<AdSlot> slots,
        CancellationToken ct, IReadOnlyList<AdBlock>? blocks = null)
    {
        if (slots.Count == 0) return [];
        var ids = slots.Select(s => s.Id).ToList();
        var active = await db.AdBookings.AsNoTracking().Where(b => ids.Contains(b.SlotId) && b.ReleasedAt == null)
            .OrderBy(b => b.CreatedAt).ToListAsync(ct);
        var numbers = await OrderNumbersAsync(db, active.Select(b => b.OrderId), ct);
        var bookings = active.ToLookup(b => b.SlotId);
        if (blocks is null)
        {
            var first = slots.Min(s => s.StartsAt);
            var last = slots.Max(s => s.StartsAt);
            blocks = await db.AdBlocks.AsNoTracking().Where(b => b.EndsAt > first && b.StartsAt <= last).ToListAsync(ct);
        }
        return slots.Select(s => new SlotRow(s.Id, s.PatternId, s.StartsAt, s.Capacity, s.Taken, s.RateCardIds, s.Edited,
            s.Removed, blocks.Any(b => b.Covers(s.StartsAt)),
            bookings[s.Id].Select(b => new BookingRow(b.Id, b.RateCardId, b.State, b.HoldUntil, b.OrderId,
                b.OrderId is { } o ? numbers.GetValueOrDefault(o) : null, b.Note, b.CreatedAt)).ToList())).ToList();
    }

    private static async Task<Dictionary<Guid, long?>> OrderNumbersAsync(SponsorBotDbContext db, IEnumerable<Guid?> orderIds,
        CancellationToken ct)
    {
        var ids = orderIds.OfType<Guid>().Distinct().ToList();
        if (ids.Count == 0) return [];
        return await db.AdOrders.AsNoTracking().Where(o => ids.Contains(o.Id))
            .ToDictionaryAsync(o => o.Id, o => (long?)o.Number, ct);
    }

    private static async Task<List<PatternRow>> PatternRowsAsync(SponsorBotDbContext db, TimeProvider clock,
        IReadOnlyList<SlotPattern> patterns, CancellationToken ct)
    {
        if (patterns.Count == 0) return [];
        var now = clock.GetUtcNow();
        var ids = patterns.Select(p => (Guid?)p.Id).ToList();
        var counts = await db.AdSlots.AsNoTracking()
            .Where(s => ids.Contains(s.PatternId) && !s.Removed && s.StartsAt > now)
            .GroupBy(s => s.PatternId)
            .Select(g => new { Id = g.Key!.Value, Slots = g.Count(), Booked = g.Sum(s => s.Taken) })
            .ToDictionaryAsync(x => x.Id, ct);
        return patterns.Select(p => new PatternRow(p.Id, p.Weekdays.Order().ToArray(), p.Times.Order().ToArray(), p.Capacity,
            p.RateCardIds, p.StartsOn, p.EndsOn, counts.GetValueOrDefault(p.Id)?.Slots ?? 0,
            counts.GetValueOrDefault(p.Id)?.Booked ?? 0, p.CreatedAt)).ToList();
    }

    /// <summary>Cards with what they're worth right now: slots ahead, free places, upcoming bookings, and what stops them.</summary>
    internal static async Task<List<RateCardRow>> CardRowsAsync(SponsorBotDbContext db, AdCalendar calendar,
        TimeProvider clock, IReadOnlyList<RateCard> cards, CancellationToken ct)
    {
        if (cards.Count == 0) return [];
        var (settings, _) = await calendar.ContextAsync(ct);
        var now = clock.GetUtcNow();
        var lead = AdShopRules.LeadEnd(settings, now);
        var horizon = AdShopRules.HorizonEnd(settings, now);
        var channelIds = cards.Where(c => c.ChannelId is not null).Select(c => c.ChannelId!.Value).ToList();
        var channels = await db.Channels.AsNoTracking().Where(c => channelIds.Contains(c.Id)).ToDictionaryAsync(c => c.Id, ct);
        var bots = await db.Bots.AsNoTracking().ToDictionaryAsync(b => b.Id, ct);
        var slots = await db.AdSlots.AsNoTracking()
            .Where(s => !s.Removed && s.StartsAt > now && s.StartsAt <= horizon)
            .Select(s => new { s.StartsAt, s.Capacity, s.Taken, s.RateCardIds }).ToListAsync(ct);
        var blocks = await db.AdBlocks.AsNoTracking().Where(b => b.EndsAt > now && b.StartsAt <= horizon).ToListAsync(ct);
        var cardIds = cards.Select(c => c.Id).ToList();
        var booked = await (from b in db.AdBookings
                            join s in db.AdSlots on b.SlotId equals s.Id
                            where b.ReleasedAt == null && s.StartsAt > now && cardIds.Contains(b.RateCardId)
                            group b by b.RateCardId into g
                            select new { Id = g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Id, x => x.Count, ct);

        return cards.Select(card =>
        {
            var mine = slots.Where(s => s.RateCardIds.Contains(card.Id)).ToList();
            var free = mine.Where(s => s.StartsAt >= lead && !blocks.Any(b => b.Covers(s.StartsAt)))
                .Sum(s => Math.Max(0, s.Capacity - s.Taken));
            var channel = card.ChannelId is { } cid ? channels.GetValueOrDefault(cid) : null;
            var poster = channel is null ? null : bots.GetValueOrDefault(channel.BotId)?.Username;
            return new RateCardRow(card.Id, card.Name, card.Description, card.Price, card.Coin, card.MaxBlocks, card.Kind, card.BotIds, card.ChannelId,
                card.ChatId, channel?.Title ?? card.ChatTitle, channel?.Username ?? card.ChatUsername, poster,
                channel?.HasPhoto ?? false, card.StaysHours, card.PinHours, card.Days, card.Joins, card.TextNeed,
                card.TextLimit, card.MediaNeed, card.AllowPhoto, card.AllowVideo, card.LinkNeed,
                AdShopRules.ReadQuestions(card.Questions), card.Active, card.Position, mine.Count, free,
                booked.GetValueOrDefault(card.Id), Problem(card, channel, poster, bots), card.CreatedAt);
        }).ToList();
    }

    /// <summary>What keeps a card from running as sold, in words; null when nothing does.</summary>
    private static string? Problem(RateCard card, Channel? channel, string? poster, Dictionary<Guid, Bot> bots)
    {
        var sellers = card.BotIds.Select(bots.GetValueOrDefault).OfType<Bot>().ToList();
        if (sellers.Count == 0) return Words.T("None of its bots is connected any more.", "هیچ‌کدام از ربات‌هایش دیگر وصل نیست.");
        if (sellers.All(b => b.Status != BotStatus.Active)) return Words.T("None of its bots is running.",
            "هیچ‌کدام از ربات‌هایش اجرا نمی‌شود.");
        if (card.Kind != AdKind.ChannelPost) return null;
        if (channel is null)
            return card.ChatTitle is { } title
                ? Words.T($"{title} was removed from the panel. Pick another channel.",
                    $"{title} از پنل حذف شده است. کانال دیگری انتخاب کنید.")
                : Words.T("Its channel was removed from the panel. Pick another.",
                    "کانالش از پنل حذف شده است. کانال دیگری انتخاب کنید.");
        if (channel.CampaignId is not null) return Words.T($"{channel.Title} is a sponsor's channel now.",
            $"{channel.Title} حالا کانال یک اسپانسر است.");
        return Stored.Show(RateCardService.ChannelProblem(channel, poster ?? "the bot", card.StaysHours is not null, card.PinHours is not null));
    }

    private static async Task<List<PostChannel>> PostChannelsAsync(SponsorBotDbContext db, CancellationToken ct)
    {
        var rows = await (from c in db.Channels
                          join b in db.Bots on c.BotId equals b.Id
                          where c.CampaignId == null
                          orderby c.Title, b.Username
                          select new { Channel = c, b.Username }).AsNoTracking().ToListAsync(ct);
        return rows.Select(r => new PostChannel(r.Channel.Id, r.Channel.BotId, r.Username, r.Channel.ChatId, r.Channel.Title,
            r.Channel.Username, r.Channel.HasPhoto, r.Channel.MemberCount, r.Channel.IsAdmin && r.Channel.CanPostMessages,
            r.Channel.CanDeleteMessages, Stored.Show(RateCardService.ChannelProblem(r.Channel, r.Username, timed: false)),
            r.Channel.CanPinMessages)).ToList();
    }

    // ── Checks ───────────────────────────────────────────────────────────────────────────────────────────────────

    private static async Task<FieldErrors> CheckPatternAsync(SponsorBotDbContext db, PatternInput input, DateOnly earliest,
        CancellationToken ct)
    {
        var startsOn = input.StartsOn ?? earliest;
        return new FieldErrors()
            .Check("weekdays", AdShopRules.CheckWeekdays(input.Weekdays))
            .Check("times", AdShopRules.CheckTimes(input.Times))
            .Check("capacity", AdShopRules.CheckCapacity(input.Capacity))
            .Check("cards", await CheckCardsAsync(db, input.Cards, ct))
            .Check("startsOn", startsOn < earliest ? Words.T("It can't start in the past.",
                "نمی‌تواند در گذشته شروع شود.") : null)
            .Check("endsOn", AdShopRules.CheckPatternDates(startsOn, input.EndsOn));
    }

    private static async Task<string?> CheckCardsAsync(SponsorBotDbContext db, Guid[]? cards, CancellationToken ct)
    {
        if (AdShopRules.CheckCards(cards) is { } error) return error;
        var ids = cards!.Distinct().ToList();
        return await db.RateCards.CountAsync(c => ids.Contains(c.Id), ct) == ids.Count
            ? null
            : Words.T("One of those rate cards doesn't exist any more.", "یکی از آن تعرفه‌ها دیگر وجود ندارد.");
    }

    private static void Apply(SlotPattern pattern, PatternInput input, DateOnly defaultStart, DateTimeOffset now)
    {
        pattern.Weekdays = input.Weekdays!.Distinct().Order().ToArray();
        pattern.Times = input.Times!.Distinct().Order().ToArray();
        pattern.Capacity = input.Capacity!.Value;
        pattern.RateCardIds = input.Cards!.Distinct().ToArray();
        pattern.StartsOn = input.StartsOn ?? defaultStart;
        pattern.EndsOn = input.EndsOn;
        pattern.UpdatedAt = now;
    }

    private static IResult CardNotFound() => ApiResults.Error(404, "not_found", Words.T("That rate card doesn't exist any more.",
        "این تعرفه دیگر وجود ندارد."));

    private static IResult PatternNotFound() => ApiResults.Error(404, "not_found", Words.T("That weekly pattern doesn't exist any more.",
        "این الگوی هفتگی دیگر وجود ندارد."));

    private static IResult SlotNotFound() => ApiResults.Error(404, "not_found", Words.T("That slot doesn't exist any more.",
        "این جایگاه دیگر وجود ندارد."));
}
