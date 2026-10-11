namespace SponsorBot.Core.AdShop;

/// <summary>What a rate card sells.</summary>
public enum AdKind
{
    /// <summary>A post in one of the owner's channels at a booked time, kept for some hours or for good, maybe pinned.</summary>
    ChannelPost,

    /// <summary>The advertiser's channel in the gate for some days or until some joins. It runs as a campaign (phase 5).</summary>
    GateSponsorship,

    /// <summary>A message to everyone who started the card's bots.</summary>
    Broadcast,
}

/// <summary>Whether the advertiser must hand something over, may, or isn't asked for it.</summary>
public enum Need
{
    None,
    Optional,
    Required,
}

/// <summary>One of the owner's own questions, asked when someone orders. <see cref="Long"/> answers take a paragraph.</summary>
public sealed record AdQuestion(string Id, string Label, bool Required, bool Long);

/// <summary>
/// Something the bot's ad shop sells, at a price in USDT or TRX: a channel post, a gate sponsorship or a broadcast, with
/// what the advertiser has to hand over for it. The calendar's slots say when it can run. A sponsorship by joins can be
/// sold by the block: so much per 1,000 joins, the advertiser picking how many.
/// </summary>
public sealed class RateCard
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public required string Name { get; set; }

    public string? Description { get; set; }

    /// <summary>In <see cref="Coin"/>: per slot, and per block of <see cref="Joins"/> when sold by the block.</summary>
    public decimal Price { get; set; }

    /// <summary>The coin the price is in.</summary>
    public PayCoin Coin { get; set; }

    public AdKind Kind { get; set; }

    /// <summary>The bots whose ad shop sells it. A sponsorship runs in their gates; a broadcast goes to their users.</summary>
    public Guid[] BotIds { get; set; } = [];

    /// <summary>
    /// A channel post's channel: one of the owner's own channels, as the row of the bot that posts there. Null once that
    /// channel is removed (the card then says so, and isn't sold).
    /// </summary>
    public Guid? ChannelId { get; set; }

    /// <summary>The channel as it was when picked, so the card still says where it posted if the channel goes.</summary>
    public long? ChatId { get; set; }

    public string? ChatTitle { get; set; }

    public string? ChatUsername { get; set; }

    /// <summary>A channel post is deleted this many hours after it goes out (1–48). Null: it stays.</summary>
    public int? StaysHours { get; set; }

    /// <summary>A channel post is pinned for this many hours. Null: not pinned.</summary>
    public int? PinHours { get; set; }

    /// <summary>A gate sponsorship lasting this many days.</summary>
    public int? Days { get; set; }

    /// <summary>A gate sponsorship lasting until this many people joined (one block, when sold by the block).</summary>
    public int? Joins { get; set; }

    /// <summary>
    /// A sponsorship by joins sold by the block: the advertiser picks how many blocks of <see cref="Joins"/> (1 up to
    /// this), the price is per block, and the campaign ends once all of them joined. Null: one block, as it is.
    /// </summary>
    public int? MaxBlocks { get; set; }

    /// <summary>Sold by the block: the advertiser picks how many blocks of joins.</summary>
    public bool ByBlock => Kind == AdKind.GateSponsorship && Joins is not null && MaxBlocks is > 1;

    public Need TextNeed { get; set; } = Need.Required;

    /// <summary>The most characters the ad's text may have: 1024 when it can go with a photo or video (a caption).</summary>
    public int TextLimit { get; set; } = AdShopRules.CaptionLimit;

    public Need MediaNeed { get; set; } = Need.Optional;

    public bool AllowPhoto { get; set; } = true;

    public bool AllowVideo { get; set; } = true;

    /// <summary>A destination link, shown as a button under the ad.</summary>
    public Need LinkNeed { get; set; } = Need.Optional;

    /// <summary>The owner's own questions, as a JSON array of <see cref="AdQuestion"/>.</summary>
    public string Questions { get; set; } = "[]";

    /// <summary>Listed in the shop. Switching it off keeps its slots and bookings.</summary>
    public bool Active { get; set; } = true;

    /// <summary>Order in the shop, lowest first.</summary>
    public int Position { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }
}
