namespace SponsorBot.Core.AdShop;

/// <summary>
/// A weekly pattern of slots: "every Monday, Wednesday and Friday at 10:00 and 21:00, two ads each, for these rate
/// cards". Times are the workspace's wall clock. The calendar turns it into <see cref="AdSlot"/>s up to the booking
/// horizon, and keeps them in step when it changes.
/// </summary>
public sealed class SlotPattern
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    /// <summary>ISO weekdays: 1 is Monday, 7 is Sunday.</summary>
    public int[] Weekdays { get; set; } = [];

    /// <summary>Minutes after midnight, in the workspace's time zone.</summary>
    public int[] Times { get; set; } = [];

    /// <summary>How many ads each of its slots takes.</summary>
    public int Capacity { get; set; } = 1;

    /// <summary>The rate cards its slots can be booked for.</summary>
    public Guid[] RateCardIds { get; set; } = [];

    public DateOnly StartsOn { get; set; }

    /// <summary>The last day it makes slots on. Null: no end.</summary>
    public DateOnly? EndsOn { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }
}

/// <summary>
/// A time an ad can start, and how many can: from a weekly pattern, or added on its own. <see cref="Taken"/> counts the
/// bookings on it, and the database refuses any change that would take it over <see cref="Capacity"/>, so two orders
/// can never get the same place.
/// </summary>
public sealed class AdSlot
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    /// <summary>The pattern that made it. Null: added by hand, or kept after its pattern changed because it was booked.</summary>
    public Guid? PatternId { get; set; }

    public DateTimeOffset StartsAt { get; set; }

    public int Capacity { get; set; } = 1;

    /// <summary>Bookings holding a place in it right now.</summary>
    public int Taken { get; set; }

    /// <summary>The rate cards it can be booked for.</summary>
    public Guid[] RateCardIds { get; set; } = [];

    /// <summary>Changed by hand: its pattern leaves its capacity and cards alone from then on.</summary>
    public bool Edited { get; set; }

    /// <summary>Taken out of its pattern by hand. Kept (hidden from the shop) so the pattern doesn't put it back.</summary>
    public bool Removed { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }

    public int Free => Math.Max(0, Capacity - Taken);
}

/// <summary>A stretch of time when no ad may be booked: a holiday, a day off, a few hours of something else.</summary>
public sealed class AdBlock
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public DateTimeOffset StartsAt { get; set; }

    public DateTimeOffset EndsAt { get; set; }

    public string? Note { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public bool Covers(DateTimeOffset at) => at >= StartsAt && at < EndsAt;
}

/// <summary>Where a booking stands. Every one of them holds its place in the slot until it is released.</summary>
public enum BookingState
{
    /// <summary>Its order waits for the owner's review (phase 7). Held until <see cref="AdBooking.HoldUntil"/>.</summary>
    Review,

    /// <summary>Approved, waiting for the advertiser's payment (phase 8). Held until <see cref="AdBooking.HoldUntil"/>.</summary>
    Payment,

    /// <summary>Paid in full: it runs at its time.</summary>
    Paid,

    /// <summary>Taken by the owner by hand, for a deal made outside the shop.</summary>
    Reserved,
}

public enum ReleaseReason
{
    /// <summary>Its hold ran out: the review or the payment didn't come in time.</summary>
    Expired,

    Rejected,

    Cancelled,

    /// <summary>The owner freed it.</summary>
    Freed,
}

/// <summary>One place in a slot, held by an order or the owner. Released bookings stay as history.</summary>
public sealed class AdBooking
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public Guid SlotId { get; set; }

    public Guid RateCardId { get; set; }

    public BookingState State { get; set; }

    /// <summary>When an unpaid hold runs out and the place is freed. Null: until it is released.</summary>
    public DateTimeOffset? HoldUntil { get; set; }

    /// <summary>The ad order holding it (phase 7). Null for the owner's own reservations.</summary>
    public Guid? OrderId { get; set; }

    public string? Note { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }

    public DateTimeOffset? ReleasedAt { get; set; }

    public ReleaseReason? ReleasedFor { get; set; }

    public bool IsActive => ReleasedAt is null;
}

/// <summary>
/// The shop's rules: how far ahead people can book, how close to the time, how many slots one order takes, and how
/// long an order may wait for review before its slots are freed.
/// </summary>
public sealed record AdShopSettings(int HorizonDays, int LeadHours, int? MaxSlotsPerOrder, int ReviewHours = 24)
{
    public const string Key = "adshop";

    public static readonly AdShopSettings Default = new(60, 6, 3, 24);
}
