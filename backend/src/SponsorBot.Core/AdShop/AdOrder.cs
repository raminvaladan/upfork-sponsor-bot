namespace SponsorBot.Core.AdShop;

/// <summary>Where an ad order stands. Only Review and Payment hold places in the calendar.</summary>
public enum OrderStatus
{
    /// <summary>Being put together in the bot. Nothing is held yet.</summary>
    Draft,

    /// <summary>Sent; waiting for the owner's review. Its slots are held until <see cref="AdOrder.ReviewBy"/>.</summary>
    Review,

    /// <summary>Approved; waiting for the advertiser's payment, until <see cref="AdOrder.PayBy"/>. Its slots stay held.</summary>
    Payment,

    /// <summary>Paid in full: its times are booked and run on their own.</summary>
    Paid,

    /// <summary>The owner said no, with a reason the bot passed on. Its slots were freed.</summary>
    Rejected,

    /// <summary>The advertiser withdrew it, or gave up on the draft.</summary>
    Cancelled,

    /// <summary>Not reviewed, or not paid, in time. Its slots were freed.</summary>
    Expired,

    /// <summary>Every one of its times has run (or failed).</summary>
    Done,
}

/// <summary>An advertiser's answer to one of the owner's questions, with the question as it was asked.</summary>
public sealed record AdAnswer(string Id, string Label, string? Answer);

/// <summary>
/// One order from a bot's ad shop: a rate card, the ad (text, photo or video, link, or for a sponsorship the
/// advertiser's channel), the answers to the owner's questions, and the slots it books. Put together step by step in
/// the bot as a draft, then sent for review, which holds its slots.
/// </summary>
public sealed class AdOrder
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    /// <summary>A short number people can quote, like #1042.</summary>
    public long Number { get; set; }

    /// <summary>The bot whose shop took the order, and that talks to the advertiser.</summary>
    public Guid BotId { get; set; }

    /// <summary>The advertiser's Telegram user id.</summary>
    public long UserId { get; set; }

    public required string UserName { get; set; }

    public string? Username { get; set; }

    public Guid RateCardId { get; set; }

    /// <summary>The card as it was when ordered: its name, kind and price per slot in USDT.</summary>
    public required string CardName { get; set; }

    public AdKind Kind { get; set; }

    public decimal Price { get; set; }

    public OrderStatus Status { get; set; }

    /// <summary>What the bot waits for while it's a draft: card, channel, text, media, link, q:&lt;id&gt;, slots, preview.</summary>
    public string? Step { get; set; }

    public string? Text { get; set; }

    /// <summary>The text's formatting, as Telegram's entities (JSON).</summary>
    public string? Entities { get; set; }

    /// <summary>photo or video.</summary>
    public string? MediaKind { get; set; }

    public string? MediaFileId { get; set; }

    /// <summary>A still for the panel: the photo itself, or the video's thumbnail.</summary>
    public string? PreviewFileId { get; set; }

    public string? Link { get; set; }

    /// <summary>A sponsorship's channel, checked live when it was given.</summary>
    public long? ChannelChatId { get; set; }

    public string? ChannelTitle { get; set; }

    public string? ChannelUsername { get; set; }

    /// <summary>The answers, as a JSON array of <see cref="AdAnswer"/>.</summary>
    public string Answers { get; set; } = "[]";

    /// <summary>The slots picked. While a draft, just a choice; once sent, its bookings hold them.</summary>
    public Guid[] SlotIds { get; set; } = [];

    public int SlotCount { get; set; }

    /// <summary>Price × slots, in USDT.</summary>
    public decimal Total { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }

    public DateTimeOffset? SubmittedAt { get; set; }

    /// <summary>The review has to happen before this, or the order expires and its slots are freed.</summary>
    public DateTimeOffset? ReviewBy { get; set; }

    public DateTimeOffset? DecidedAt { get; set; }

    /// <summary>The panel user who approved or rejected it.</summary>
    public Guid? DecidedBy { get; set; }

    public string? RejectReason { get; set; }

    /// <summary>When it was rejected, withdrawn or expired.</summary>
    public DateTimeOffset? ClosedAt { get; set; }

    /// <summary>
    /// While waiting for payment: when it has to be paid by, or it expires and its slots are freed. The payment window
    /// after approval, then the grace for the rest once part is paid; never after its first time.
    /// </summary>
    public DateTimeOffset? PayBy { get; set; }

    /// <summary>The address the payment details showed, so a later change of address doesn't strand a payment.</summary>
    public string? PayTo { get; set; }

    /// <summary>
    /// The price of 1 TRX in USDT, locked when the order was approved while the shop takes TRX (or when its first TRX
    /// payment came): what the bot quotes in TRX, and what a TRX payment counts as. Null: USDT only.
    /// </summary>
    public decimal? TrxRate { get; set; }

    /// <summary>USDT counted so far, from its payments (TRX ones at <see cref="TrxRate"/>).</summary>
    public decimal Paid { get; set; }

    /// <summary>When the last payment was counted.</summary>
    public DateTimeOffset? LastPaidAt { get; set; }

    /// <summary>When it was paid in full.</summary>
    public DateTimeOffset? PaidAt { get; set; }

    /// <summary>How many payment reminders went out.</summary>
    public int Reminders { get; set; }

    /// <summary>
    /// USDT the owner owes back: a part payment of an order that expired or was rejected, what was paid above the
    /// total, or the share of a time that couldn't run. Null: nothing.
    /// </summary>
    public decimal? RefundDue { get; set; }

    public DateTimeOffset? RefundedAt { get; set; }

    public Guid? RefundedBy { get; set; }

    /// <summary>The owner's note on the refund, like its transaction hash.</summary>
    public string? RefundNote { get; set; }

    /// <summary>When its last time finished running.</summary>
    public DateTimeOffset? DoneAt { get; set; }

    /// <summary>Still holding places in the calendar.</summary>
    public bool Holds => Status is OrderStatus.Review or OrderStatus.Payment;

    /// <summary>What's still to pay.</summary>
    public decimal Due => PaymentRules.Due(Total, Paid);

    /// <summary>What's still to pay in TRX, when the order quotes TRX.</summary>
    public decimal? DueTrx => TrxRate is { } rate ? PaymentRules.TrxFor(Due, rate) : null;

    /// <summary>A refund is owed and not yet marked done.</summary>
    public bool OwesRefund => RefundDue is > 0 && RefundedAt is null;
}

/// <summary>A still of an order's picture, fetched from Telegram once and kept for the panel.</summary>
public sealed class AdOrderMedia
{
    public Guid OrderId { get; set; }

    public required byte[] Data { get; set; }

    public required string ContentType { get; set; }

    public DateTimeOffset FetchedAt { get; set; }
}
