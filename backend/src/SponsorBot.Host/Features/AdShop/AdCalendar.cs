using Microsoft.EntityFrameworkCore;
using Npgsql;
using SponsorBot.Core.AdShop;
using SponsorBot.Data;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Host.Features.Workspace;

namespace SponsorBot.Host.Features.AdShop;

public sealed record SlotsAdded(List<AdSlot> Added, int Skipped);

/// <summary>
/// The calendar under the ad shop. Weekly patterns become slots up to the booking horizon and stay in step with their
/// pattern; slots are added, changed, moved and removed by hand; bookings take a place in a slot and give it back.
/// <para>
/// Nothing here can take a slot over its capacity. A booking takes its place with one conditional
/// <c>UPDATE … SET taken = taken + 1 WHERE taken &lt; capacity</c>, which PostgreSQL runs one at a time per slot, and a
/// CHECK constraint (<c>taken &lt;= capacity</c>) refuses anything that would get past it anyway. Removals and
/// pattern changes only delete a slot in the same statement that sees it unbooked.
/// </para>
/// </summary>
public sealed class AdCalendar(SponsorBotDbContext db, TimeProvider clock, ILogger<AdCalendar> logger)
{
    /// <summary>Pattern syncs (the clock's and the panel's) take turns on this lock, so neither adds a slot twice.</summary>
    private const long SyncLockKey = 7_316_220_061;

    public async Task<(AdShopSettings Settings, TimeZoneInfo Zone)> ContextAsync(CancellationToken ct)
    {
        var settings = await AdShopStore.GetAsync(db, ct);
        var zone = WorkspaceClock.Zone((await WorkspaceStore.GetAsync(db, ct)).TimeZone);
        return (settings, zone);
    }

    // ── Patterns ──────────────────────────────────────────────────────────────────────────────────────────────────

    /// <summary>
    /// Brings one pattern's slots (or every pattern's) in step with it, from now to the horizon: new times get a slot,
    /// times it no longer has lose theirs (a booked one stays where it is, as a slot of its own), and slots nobody
    /// changed by hand take the pattern's capacity and cards. Past slots are history and stay as they are.
    /// </summary>
    public async Task<int> SyncAsync(Guid? patternId, CancellationToken ct)
    {
        var (settings, zone) = await ContextAsync(ct);
        var now = clock.GetUtcNow();
        var horizon = AdShopRules.HorizonEnd(settings, now);
        var from = AdShopRules.DayOf(now, zone);
        var to = AdShopRules.DayOf(horizon, zone);
        var added = 0;

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({SyncLockKey})", ct);
        var patterns = await db.SlotPatterns.AsNoTracking()
            .Where(p => patternId == null || p.Id == patternId).ToListAsync(ct);
        foreach (var pattern in patterns)
        {
            var wanted = AdShopRules.Occurrences(pattern, zone, from, to).Where(at => at > now && at <= horizon).ToHashSet();
            var existing = await db.AdSlots.AsNoTracking()
                .Where(s => s.PatternId == pattern.Id && s.StartsAt > now)
                .Select(s => new { s.Id, s.StartsAt }).ToListAsync(ct);

            var stale = existing.Where(s => !wanted.Contains(s.StartsAt)).Select(s => s.Id).ToList();
            if (stale.Count > 0)
            {
                await db.AdSlots.Where(s => stale.Contains(s.Id) && s.Taken == 0).ExecuteDeleteAsync(ct);
                await db.AdSlots.Where(s => stale.Contains(s.Id)).ExecuteUpdateAsync(u => u
                    .SetProperty(s => s.PatternId, (Guid?)null)
                    .SetProperty(s => s.Edited, true)
                    .SetProperty(s => s.UpdatedAt, now), ct);
            }

            var kept = existing.Where(s => wanted.Contains(s.StartsAt)).Select(s => s.Id).ToList();
            var capacity = pattern.Capacity;
            var cards = pattern.RateCardIds;
            if (kept.Count > 0)
                await db.AdSlots.Where(s => kept.Contains(s.Id) && !s.Edited && !s.Removed).ExecuteUpdateAsync(u => u
                    .SetProperty(s => s.Capacity, s => s.Taken > capacity ? s.Taken : capacity)
                    .SetProperty(s => s.RateCardIds, cards)
                    .SetProperty(s => s.UpdatedAt, now), ct);

            var have = existing.Select(s => s.StartsAt).ToHashSet();
            foreach (var at in wanted.Where(at => !have.Contains(at)))
            {
                db.AdSlots.Add(new AdSlot
                {
                    PatternId = pattern.Id,
                    StartsAt = at,
                    Capacity = capacity,
                    RateCardIds = cards,
                    CreatedAt = now,
                    UpdatedAt = now,
                });
                added++;
            }
        }
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return added;
    }

    /// <summary>Deletes a pattern and its future unbooked slots. Booked ones stay as slots of their own; past ones as history.</summary>
    public async Task DeletePatternAsync(Guid patternId, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({SyncLockKey})", ct);
        await DropFutureSlotsAsync(patternId, now, ct);
        await db.SlotPatterns.Where(p => p.Id == patternId).ExecuteDeleteAsync(ct);
        await transaction.CommitAsync(ct);
    }

    private async Task DropFutureSlotsAsync(Guid patternId, DateTimeOffset now, CancellationToken ct)
    {
        await db.AdSlots.Where(s => s.PatternId == patternId && s.StartsAt > now && s.Taken == 0).ExecuteDeleteAsync(ct);
        await db.AdSlots.Where(s => s.PatternId == patternId && s.StartsAt > now).ExecuteUpdateAsync(u => u
            .SetProperty(s => s.PatternId, (Guid?)null)
            .SetProperty(s => s.Edited, true)
            .SetProperty(s => s.UpdatedAt, now), ct);
    }

    /// <summary>
    /// Takes a rate card off the calendar before it is deleted: off every pattern and slot, and patterns or future
    /// slots that were only for it go.
    /// </summary>
    public async Task ForgetCardAsync(Guid cardId, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({SyncLockKey})", ct);
        await db.Database.ExecuteSqlAsync(
            $"UPDATE slot_patterns SET rate_card_ids = array_remove(rate_card_ids, {cardId}) WHERE {cardId} = ANY(rate_card_ids)", ct);
        await db.Database.ExecuteSqlAsync(
            $"UPDATE ad_slots SET rate_card_ids = array_remove(rate_card_ids, {cardId}) WHERE {cardId} = ANY(rate_card_ids)", ct);
        var empty = await db.SlotPatterns.Where(p => p.RateCardIds.Length == 0).Select(p => p.Id).ToListAsync(ct);
        foreach (var id in empty) await DropFutureSlotsAsync(id, now, ct);
        await db.SlotPatterns.Where(p => empty.Contains(p.Id)).ExecuteDeleteAsync(ct);
        await db.AdSlots.Where(s => s.RateCardIds.Length == 0 && s.StartsAt > now && s.Taken == 0).ExecuteDeleteAsync(ct);
        await transaction.CommitAsync(ct);
    }

    // ── Slots ─────────────────────────────────────────────────────────────────────────────────────────────────────

    /// <summary>
    /// Adds slots of their own at the given times. A time that already has a slot for one of the same cards is skipped:
    /// that slot's capacity is the thing to change.
    /// </summary>
    public async Task<SlotsAdded> AddSlotsAsync(IReadOnlyCollection<DateTimeOffset> starts, int capacity, Guid[] cards,
        CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var times = starts.Select(t => t.ToUniversalTime()).Distinct().Order().ToList();
        if (times.Count == 0) throw new BotProblem(400, "invalid", Words.T("Pick at least one time.",
            "دست‌کم یک زمان انتخاب کنید."), "starts");
        if (times[0] <= now) throw new BotProblem(400, "invalid", Words.T("Slots have to be in the future.",
            "جایگاه‌ها باید در آینده باشند."), "starts");
        var first = times[0];
        var last = times[^1];
        var near = await db.AdSlots.AsNoTracking()
            .Where(s => !s.Removed && s.StartsAt >= first && s.StartsAt <= last)
            .Select(s => new { s.StartsAt, s.RateCardIds }).ToListAsync(ct);

        var added = new List<AdSlot>();
        var skipped = 0;
        foreach (var at in times)
        {
            if (near.Any(s => s.StartsAt == at && s.RateCardIds.Intersect(cards).Any()))
            {
                skipped++;
                continue;
            }
            added.Add(new AdSlot { StartsAt = at, Capacity = capacity, RateCardIds = cards, CreatedAt = now, UpdatedAt = now });
        }
        db.AdSlots.AddRange(added);
        await db.SaveChangesAsync(ct);
        return new SlotsAdded(added, skipped);
    }

    /// <summary>
    /// Changes a future slot: its capacity (never below what is booked), its cards, or its time (only while nothing is
    /// booked on it). A pattern's slot changed by hand keeps the change; moved, it leaves the pattern, and its old time
    /// stays removed so the pattern doesn't fill it again. Returns the slot as it is now (the new one, when moved).
    /// </summary>
    public async Task<AdSlot> UpdateSlotAsync(AdSlot slot, int? capacity, Guid[]? cards, DateTimeOffset? startsAt,
        bool restore, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        if (slot.StartsAt <= now) throw new BotProblem(400, "invalid", Words.T("This slot is past, so it can't change any more.",
            "زمان این جایگاه گذشته، پس دیگر تغییر نمی‌کند."));
        if (restore) slot.Removed = false;
        if (capacity is { } cap && cap != slot.Capacity)
        {
            if (cap < slot.Taken)
                throw new BotProblem(400, "invalid", Words.T($"{slot.Taken} places are booked, so it can't take fewer than {slot.Taken}.",
                    $"{slot.Taken} جا رزرو شده، پس ظرفیت نمی‌تواند کمتر از {slot.Taken} باشد."), "capacity");
            slot.Capacity = cap;
            slot.Edited = slot.PatternId is not null;
        }
        if (cards is not null && !cards.ToHashSet().SetEquals(slot.RateCardIds))
        {
            slot.RateCardIds = cards;
            slot.Edited = slot.PatternId is not null;
        }
        slot.UpdatedAt = now;

        var moved = slot;
        if (startsAt?.ToUniversalTime() is { } at && at != slot.StartsAt)
        {
            if (at <= now) throw new BotProblem(400, "invalid", Words.T("Pick a time in the future.",
                "زمانی در آینده انتخاب کنید."), "startsAt");
            if (await db.AdBookings.AnyAsync(b => b.SlotId == slot.Id && b.ReleasedAt == null, ct))
                throw new BotProblem(400, "invalid", Words.T("It has bookings, so it stays at its time. Free them first, or add another slot.",
                    "رزرو دارد، پس در همان زمان می‌ماند. اول رزروها را آزاد کنید، یا جایگاه دیگری اضافه کنید."), "startsAt");
            if (slot.PatternId is null)
            {
                slot.StartsAt = at;
            }
            else
            {
                moved = new AdSlot
                {
                    StartsAt = at,
                    Capacity = slot.Capacity,
                    RateCardIds = slot.RateCardIds,
                    CreatedAt = now,
                    UpdatedAt = now,
                };
                slot.Removed = true;
                db.AdSlots.Add(moved);
            }
        }
        await SaveCheckedAsync(ct);
        return moved;
    }

    /// <summary>
    /// Takes an unbooked future slot off the calendar: deleted when it was added by hand, kept hidden when a pattern
    /// made it (so the pattern doesn't put it back). Refused while anything is booked on it.
    /// </summary>
    public async Task RemoveSlotAsync(AdSlot slot, CancellationToken ct)
    {
        if (slot.StartsAt <= clock.GetUtcNow()) throw new BotProblem(400, "invalid", Words.T("This slot is past; it stays as history.",
            "زمان این جایگاه گذشته است؛ به عنوان سابقه می‌ماند."));
        var done = slot.PatternId is null
            ? await db.AdSlots.Where(s => s.Id == slot.Id && s.Taken == 0).ExecuteDeleteAsync(ct)
            : await db.AdSlots.Where(s => s.Id == slot.Id && s.Taken == 0).ExecuteUpdateAsync(u => u
                .SetProperty(s => s.Removed, true)
                .SetProperty(s => s.UpdatedAt, clock.GetUtcNow()), ct);
        if (done == 0)
            throw new BotProblem(409, "booked", Words.T("Something is booked in this slot. Free the bookings first, then remove it.",
                "چیزی در این جایگاه رزرو شده است. اول رزروها را آزاد کنید، بعد حذفش کنید."));
    }

    // ── Bookings ──────────────────────────────────────────────────────────────────────────────────────────────────

    /// <summary>
    /// Holds a place in each of the slots for a rate card, all or none: if any of them is gone, blocked or full, nothing
    /// is held. The owner's own reservations skip the shop's lead time, horizon and per-order limit.
    /// </summary>
    public async Task<List<AdBooking>> HoldAsync(IReadOnlyCollection<Guid> slotIds, Guid cardId, BookingState state,
        DateTimeOffset? holdUntil, Guid? orderId, string? note, bool byOwner, CancellationToken ct)
    {
        var (settings, _) = await ContextAsync(ct);
        var now = clock.GetUtcNow();
        var ids = slotIds.Distinct().ToList();
        if (ids.Count == 0) throw new BotProblem(400, "invalid", Words.T("Pick at least one slot.",
            "دست‌کم یک جایگاه انتخاب کنید."));
        if (!byOwner && settings.MaxSlotsPerOrder is { } max && ids.Count > max)
            throw new BotProblem(400, "invalid", Words.T($"At most {max} slots in one order.",
                $"حداکثر {max} جایگاه در یک سفارش."));
        var card = await db.RateCards.AsNoTracking().SingleOrDefaultAsync(c => c.Id == cardId, ct)
                   ?? throw new BotProblem(404, "not_found", Words.T("That rate card doesn't exist any more.",
                       "این تعرفه دیگر وجود ندارد."), "cardId");
        if (!byOwner && !card.Active) throw new BotProblem(409, "inactive", Words.T("That rate card is switched off.",
            "این تعرفه خاموش است."));

        var slots = await db.AdSlots.AsNoTracking().Where(s => ids.Contains(s.Id)).ToListAsync(ct);
        if (slots.Count != ids.Count) throw new BotProblem(404, "not_found", Words.T("That slot doesn't exist any more.",
            "این جایگاه دیگر وجود ندارد."));
        var first = slots.Min(s => s.StartsAt);
        var last = slots.Max(s => s.StartsAt);
        var blocks = await db.AdBlocks.AsNoTracking().Where(b => b.EndsAt > first && b.StartsAt <= last).ToListAsync(ct);
        foreach (var slot in slots)
            if (AdShopRules.WhyNotBookable(slot, cardId, blocks, settings, now, byOwner) is { } why)
                throw new BotProblem(409, "unavailable", why);

        return await AtomicallyAsync(async () =>
        {
            var bookings = new List<AdBooking>();
            // Always in the same order, so two orders after the same slots never wait on each other.
            foreach (var slot in slots.OrderBy(s => s.Id))
            {
                var took = await db.AdSlots.Where(s => s.Id == slot.Id && !s.Removed && s.Taken < s.Capacity)
                    .ExecuteUpdateAsync(u => u
                        .SetProperty(s => s.Taken, s => s.Taken + 1)
                        .SetProperty(s => s.UpdatedAt, now), ct);
                if (took == 0) throw new BotProblem(409, "full", Words.T("Someone just took the last place in that slot.",
                    "کسی همین الان آخرین جای این جایگاه را گرفت."));
                bookings.Add(new AdBooking
                {
                    SlotId = slot.Id,
                    RateCardId = cardId,
                    State = state,
                    HoldUntil = holdUntil,
                    OrderId = orderId,
                    Note = string.IsNullOrWhiteSpace(note) ? null : note.Trim(),
                    CreatedAt = now,
                    UpdatedAt = now,
                });
            }
            db.AdBookings.AddRange(bookings);
            await db.SaveChangesAsync(ct);
            return bookings;
        }, ct);
    }

    /// <summary>Gives a booking's place back to its slot. False when it was already released.</summary>
    public Task<bool> ReleaseAsync(Guid bookingId, ReleaseReason reason, CancellationToken ct) => AtomicallyAsync(async () =>
    {
        var now = clock.GetUtcNow();
        var slotId = await db.AdBookings.Where(b => b.Id == bookingId && b.ReleasedAt == null)
            .Select(b => (Guid?)b.SlotId).SingleOrDefaultAsync(ct);
        if (slotId is null) return false;
        var released = await db.AdBookings.Where(b => b.Id == bookingId && b.ReleasedAt == null).ExecuteUpdateAsync(u => u
            .SetProperty(b => b.ReleasedAt, (DateTimeOffset?)now)
            .SetProperty(b => b.ReleasedFor, (ReleaseReason?)reason)
            .SetProperty(b => b.UpdatedAt, now), ct);
        if (released == 0) return false;
        await db.AdSlots.Where(s => s.Id == slotId).ExecuteUpdateAsync(u => u
            .SetProperty(s => s.Taken, s => s.Taken - 1)
            .SetProperty(s => s.UpdatedAt, now), ct);
        return true;
    }, ct);

    /// <summary>Gives back every place an order holds. Returns how many it held.</summary>
    public async Task<int> ReleaseOrderAsync(Guid orderId, ReleaseReason reason, CancellationToken ct)
    {
        var ids = await db.AdBookings.Where(b => b.OrderId == orderId && b.ReleasedAt == null).Select(b => b.Id).ToListAsync(ct);
        var released = 0;
        foreach (var id in ids)
            if (await ReleaseAsync(id, reason, ct))
                released++;
        return released;
    }

    /// <summary>Moves every place an order holds to a new state (approved: waiting for payment; paid), with its hold time.</summary>
    public Task<int> SetOrderStateAsync(Guid orderId, BookingState state, DateTimeOffset? holdUntil, CancellationToken ct) =>
        db.AdBookings.Where(b => b.OrderId == orderId && b.ReleasedAt == null).ExecuteUpdateAsync(u => u
            .SetProperty(b => b.State, state)
            .SetProperty(b => b.HoldUntil, holdUntil)
            .SetProperty(b => b.UpdatedAt, clock.GetUtcNow()), ct);

    /// <summary>
    /// Runs <paramref name="work"/> all or nothing: in a transaction of its own, or, inside one already open (a bot's
    /// update is handled in one), behind a savepoint that is rolled back if it fails, so the rest of the update goes on.
    /// </summary>
    private async Task<T> AtomicallyAsync<T>(Func<Task<T>> work, CancellationToken ct)
    {
        if (db.Database.CurrentTransaction is { } outer)
        {
            var savepoint = "adshop_" + Guid.NewGuid().ToString("N")[..12];
            await outer.CreateSavepointAsync(savepoint, ct);
            try
            {
                var result = await work();
                await outer.ReleaseSavepointAsync(savepoint, ct);
                return result;
            }
            catch
            {
                await outer.RollbackToSavepointAsync(savepoint, ct);
                foreach (var entry in db.ChangeTracker.Entries<AdBooking>().Where(e => e.State == EntityState.Added).ToList())
                    entry.State = EntityState.Detached;
                throw;
            }
        }
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var value = await work();
        await transaction.CommitAsync(ct);
        return value;
    }

    /// <summary>
    /// Releases holds whose time ran out. Orders' holds are left to the orders' own clock, which also tells the
    /// advertiser. Returns how many.
    /// </summary>
    public async Task<int> ExpireHoldsAsync(CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var due = await db.AdBookings
            .Where(b => b.ReleasedAt == null && b.OrderId == null && b.HoldUntil != null && b.HoldUntil <= now)
            .OrderBy(b => b.HoldUntil).Select(b => b.Id).Take(500).ToListAsync(ct);
        var expired = 0;
        foreach (var id in due)
            if (await ReleaseAsync(id, ReleaseReason.Expired, ct))
                expired++;
        if (expired > 0) logger.LogInformation("Released {Count} ad holds that ran out", expired);
        return expired;
    }

    /// <summary>The slots a rate card can be booked in now, earliest first: within the lead time and horizon, unblocked, with room.</summary>
    public async Task<List<AdSlot>> FreeSlotsAsync(Guid cardId, DateTimeOffset? from, DateTimeOffset? to, CancellationToken ct)
    {
        var (settings, _) = await ContextAsync(ct);
        var now = clock.GetUtcNow();
        var lead = AdShopRules.LeadEnd(settings, now);
        var horizon = AdShopRules.HorizonEnd(settings, now);
        var start = from is { } f && f > lead ? f : lead;
        var end = to is { } t && t < horizon ? t : horizon;
        var slots = await db.AdSlots.AsNoTracking()
            .Where(s => !s.Removed && s.RateCardIds.Contains(cardId) && s.StartsAt >= start && s.StartsAt <= end && s.Taken < s.Capacity)
            .OrderBy(s => s.StartsAt).ToListAsync(ct);
        var blocks = await db.AdBlocks.AsNoTracking().Where(b => b.EndsAt > start && b.StartsAt <= end).ToListAsync(ct);
        return slots.Where(s => !blocks.Any(b => b.Covers(s.StartsAt))).ToList();
    }

    /// <summary>
    /// The clock's work: holds that ran out are released, and (when <paramref name="sync"/>) every pattern is brought
    /// up to the horizon again and old empty slots and blocks are cleared away.
    /// </summary>
    public async Task<int> TickAsync(bool sync, CancellationToken ct)
    {
        var expired = await ExpireHoldsAsync(ct);
        if (!sync) return expired;
        await SyncAsync(null, ct);
        var cutoff = clock.GetUtcNow().AddDays(-30);
        await db.AdSlots.Where(s => s.StartsAt < cutoff && !db.AdBookings.Any(b => b.SlotId == s.Id)).ExecuteDeleteAsync(ct);
        await db.AdBlocks.Where(b => b.EndsAt < cutoff).ExecuteDeleteAsync(ct);
        return expired;
    }

    /// <summary>Saves, turning the database's capacity check into a sentence: a booking landed while the slot changed.</summary>
    private async Task SaveCheckedAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.CheckViolation })
        {
            throw new BotProblem(409, "booked", Words.T("Someone booked this slot just now. Look again and try once more.",
                "کسی همین الان این جایگاه را رزرو کرد. دوباره نگاه کنید و یک بار دیگر امتحان کنید."));
        }
    }
}
