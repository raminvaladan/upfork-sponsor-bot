using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Gating;
using SponsorBot.Data;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Host.Features.AdShop;

/// <summary>
/// A rate card as the panel sends it: always whole, so a null means "none" (a post that stays, no pin, no limit) rather
/// than "unchanged".
/// </summary>
/// <param name="Coin">The price's coin; left out: USDT.</param>
/// <param name="MaxBlocks">A sponsorship by joins sold by the block: up to this many blocks. Null: one block.</param>
public sealed record RateCardInput(string? Name, string? Description, decimal? Price, AdKind? Kind, Guid[]? Bots,
    Guid? ChannelId, int? StaysHours, int? PinHours, int? Days, int? Joins, Need? TextNeed, int? TextLimit,
    Need? MediaNeed, bool? AllowPhoto, bool? AllowVideo, Need? LinkNeed, List<AdQuestion>? Questions, bool? Active,
    PayCoin? Coin = null, int? MaxBlocks = null);

/// <summary>Making, changing and removing rate cards, and checking that what a card sells can actually run.</summary>
public sealed class RateCardService(SponsorBotDbContext db, AdCalendar calendar, TimeProvider clock)
{
    public async Task<FieldErrors> CheckAsync(RateCardInput input, RateCard? existing, CancellationToken ct)
    {
        var errors = new FieldErrors()
            .Check("name", AdShopRules.CheckName(input.Name))
            .Check("description", AdShopRules.CheckDescription(input.Description))
            .Check("price", AdShopRules.CheckPrice(input.Price));
        if (input.Kind is not { } kind)
        {
            errors.Check("kind", Words.T("Pick what it sells.", "انتخاب کنید چه می‌فروشد."));
            return errors;
        }
        if (existing is not null && existing.Kind != kind &&
            (await db.AdBookings.AnyAsync(b => b.RateCardId == existing.Id, ct) ||
             await db.AdOrders.AnyAsync(o => o.RateCardId == existing.Id && o.Status != OrderStatus.Draft, ct)))
            errors.Check("kind", Words.T("It has bookings, so what it sells can't change. Make a new card instead.",
                "رزرو دارد، پس چیزی که می‌فروشد تغییر نمی‌کند. به جایش تعرفهٔ تازه‌ای بسازید."));
        if (existing is null && await db.RateCards.CountAsync(ct) >= AdShopRules.MaxCards)
            errors.Check("name", Words.T($"At most {AdShopRules.MaxCards} rate cards.", $"حداکثر {AdShopRules.MaxCards} تعرفه."));

        var bots = input.Bots?.Distinct().ToArray() ?? [];
        if (bots.Length == 0) errors.Check("bots", Words.T("Pick the bots whose shop sells it.",
            "ربات‌هایی را که فروشگاهشان آن را می‌فروشد انتخاب کنید."));
        else if (await db.Bots.CountAsync(b => bots.Contains(b.Id), ct) != bots.Length)
            errors.Check("bots", Words.T("One of those bots isn't connected any more.", "یکی از آن ربات‌ها دیگر وصل نیست."));

        switch (kind)
        {
            case AdKind.ChannelPost:
                errors.Check("channelId", await CheckChannelAsync(input, ct))
                    .Check("staysHours", AdShopRules.CheckStays(input.StaysHours))
                    .Check("pinHours", AdShopRules.CheckPin(input.PinHours, input.StaysHours));
                break;
            case AdKind.GateSponsorship:
                errors.Check(input.Joins is not null && input.Days is null ? "joins" : "days",
                    AdShopRules.CheckSponsorship(input.Days, input.Joins));
                errors.Check("maxBlocks", AdShopRules.CheckBlocks(input.MaxBlocks, kind, input.Days is null ? input.Joins : null));
                break;
        }

        if (kind != AdKind.GateSponsorship)
        {
            var media = input.MediaNeed ?? Need.None;
            errors.Check("textLimit", AdShopRules.CheckTextLimit(input.TextLimit ?? AdShopRules.CaptionLimit, media))
                .Check("mediaNeed", AdShopRules.CheckMedia(media, input.AllowPhoto ?? false, input.AllowVideo ?? false))
                .Check("textNeed", AdShopRules.CheckContent(kind, input.TextNeed ?? Need.None, media));
        }
        errors.Check("questions", AdShopRules.CheckQuestions(AdShopRules.CleanQuestions(input.Questions)));
        return errors;
    }

    /// <summary>A post goes in one of the owner's own channels, through a bot that may post (and delete, if it's timed) there.</summary>
    private async Task<string?> CheckChannelAsync(RateCardInput input, CancellationToken ct)
    {
        if (input.ChannelId is not { } id) return Words.T("Pick the channel it posts in.",
            "کانالی را که در آن پست می‌شود انتخاب کنید.");
        var channel = await db.Channels.AsNoTracking().SingleOrDefaultAsync(c => c.Id == id, ct);
        if (channel is null) return Words.T("That channel isn't in the panel any more.", "این کانال دیگر در پنل نیست.");
        if (channel.CampaignId is not null) return Words.T($"{channel.Title} is a sponsor's channel. Pick one of your own.",
            $"{channel.Title} کانال یک اسپانسر است. یکی از کانال‌های خودتان را انتخاب کنید.");
        var bot = await db.Bots.Where(b => b.Id == channel.BotId).Select(b => b.Username).SingleAsync(ct);
        return Stored.Show(ChannelProblem(channel, bot, input.StaysHours is not null, input.PinHours is not null));
    }

    /// <summary>
    /// What stops a bot from running posts in a channel, in words, or null when nothing does. In English, as an ad's
    /// time stores it; <see cref="Stored.Show"/> puts it in the reader's language.
    /// </summary>
    public static string? ChannelProblem(Channel channel, string botUsername, bool timed, bool pinned = false) =>
        channel.Health == ChannelHealth.Gone ? Stored.BotLeftChannel.Write(botUsername, channel.Title) :
        !channel.IsAdmin || !channel.CanPostMessages ? Stored.CantPost.Write(botUsername, channel.Title) :
        timed && !channel.CanDeleteMessages ? Stored.CantDelete.Write(botUsername, channel.Title) :
        pinned && !channel.CanPinMessages ? Stored.CantPin.Write(botUsername, channel.Title)
            : null;

    public async Task<RateCard> CreateAsync(RateCardInput input, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var card = new RateCard
        {
            Name = "",
            Position = (await db.RateCards.MaxAsync(c => (int?)c.Position, ct) ?? -1) + 1,
            CreatedAt = now,
        };
        await ApplyAsync(card, input, ct);
        db.RateCards.Add(card);
        await db.SaveChangesAsync(ct);
        return card;
    }

    public async Task UpdateAsync(RateCard card, RateCardInput input, CancellationToken ct)
    {
        await ApplyAsync(card, input, ct);
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Copies the checked input onto the card, dropping what its kind doesn't use.</summary>
    private async Task ApplyAsync(RateCard card, RateCardInput input, CancellationToken ct)
    {
        var kind = input.Kind!.Value;
        card.Name = input.Name!.Trim();
        card.Description = string.IsNullOrWhiteSpace(input.Description) ? null : input.Description.Trim();
        card.Price = input.Price!.Value;
        card.Coin = input.Coin ?? PayCoin.Usdt;
        card.Kind = kind;
        card.BotIds = input.Bots!.Distinct().ToArray();
        card.Active = input.Active ?? card.Active;
        card.UpdatedAt = clock.GetUtcNow();

        var channel = kind == AdKind.ChannelPost
            ? await db.Channels.AsNoTracking().SingleAsync(c => c.Id == input.ChannelId, ct)
            : null;
        card.ChannelId = channel?.Id;
        card.ChatId = channel?.ChatId;
        card.ChatTitle = channel?.Title;
        card.ChatUsername = channel?.Username;
        card.StaysHours = channel is null ? null : input.StaysHours;
        card.PinHours = channel is null ? null : input.PinHours;
        card.Days = kind == AdKind.GateSponsorship ? input.Days : null;
        card.Joins = kind == AdKind.GateSponsorship && input.Days is null ? input.Joins : null;
        card.MaxBlocks = card.Joins is not null ? input.MaxBlocks : null;

        // A sponsorship asks for the advertiser's channel, never for a text or a picture.
        var sponsorship = kind == AdKind.GateSponsorship;
        card.TextNeed = sponsorship ? Need.None : input.TextNeed ?? Need.None;
        card.MediaNeed = sponsorship ? Need.None : input.MediaNeed ?? Need.None;
        card.LinkNeed = sponsorship ? Need.None : input.LinkNeed ?? Need.None;
        card.TextLimit = card.TextNeed == Need.None ? AdShopRules.CaptionLimit : input.TextLimit ?? AdShopRules.CaptionLimit;
        card.AllowPhoto = card.MediaNeed != Need.None && (input.AllowPhoto ?? false);
        card.AllowVideo = card.MediaNeed != Need.None && (input.AllowVideo ?? false);
        card.Questions = AdShopRules.SerializeQuestions(AdShopRules.CleanQuestions(input.Questions));
    }

    /// <summary>
    /// Deletes a card that was never booked, and takes it off the calendar (patterns and slots only it used go too).
    /// A card with bookings stays, switched off, so its history keeps its name.
    /// </summary>
    public async Task DeleteAsync(RateCard card, CancellationToken ct)
    {
        if (await db.AdBookings.AnyAsync(b => b.RateCardId == card.Id, ct) ||
            await db.AdOrders.AnyAsync(o => o.RateCardId == card.Id && o.Status != OrderStatus.Draft, ct))
            throw new BotProblem(409, "in_use", Words.T("It has bookings, so it stays for the record. Switch it off instead: it leaves the shop.",
                "رزرو دارد، پس برای سابقه می‌ماند. به جایش خاموشش کنید: از فروشگاه بیرون می‌رود."));
        // Orders still being put together for it just stop.
        await db.AdOrders.Where(o => o.RateCardId == card.Id && o.Status == OrderStatus.Draft).ExecuteDeleteAsync(ct);
        await calendar.ForgetCardAsync(card.Id, ct);
        db.RateCards.Remove(card);
        await db.SaveChangesAsync(ct);
    }
}
