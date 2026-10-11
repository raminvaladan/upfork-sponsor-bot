using System.Net;
using System.Text;
using System.Text.RegularExpressions;

namespace SponsorBot.Core.Bots;

public enum TextFormat
{
    /// <summary>A message: Telegram's HTML (b, i, u, s, a, code, pre, blockquote, tg-spoiler), up to 4096 characters.</summary>
    Html,

    /// <summary>A button or a pop-up: plain text only.</summary>
    Plain,
}

/// <summary>
/// One text a bot sends that the owner may rewrite, in any language. <see cref="Default"/> is the English one; a Persian
/// bot starts from <see cref="MessageTexts.PersianDefaults"/>.
/// </summary>
public sealed record TextSpec(string Key, string Name, string Hint, TextFormat Format, int Limit, string Default,
    IReadOnlyList<string> Variables);

/// <summary>
/// The bot's editable texts: what each one is, its default, the variables it takes, and the checks and rendering that
/// keep an owner's HTML acceptable to Telegram. Values put into a text are always escaped.
/// </summary>
public static partial class MessageTexts
{
    public const string Welcome = "welcome";
    public const string Gate = "gate";
    public const string JoinButton = "join_button";
    public const string JoinedButton = "joined_button";
    public const string NotJoined = "not_joined";
    public const string NotAvailable = "not_available";
    public const string TimedNote = "timed_note";
    public const string Regate = "regate";
    public const string RegateRemoved = "regate_removed";
    public const string Banned = "banned";

    // The ad shop: what advertisers read while they order, and what they hear back.
    public const string AdsIntro = "ads_intro";
    public const string AdsEmpty = "ads_empty";
    public const string AdsCard = "ads_card";
    public const string AdsAskChannel = "ads_ask_channel";
    public const string AdsAskText = "ads_ask_text";
    public const string AdsAskMedia = "ads_ask_media";
    public const string AdsAskLink = "ads_ask_link";
    public const string AdsAskQuestion = "ads_ask_question";
    public const string AdsAskSlots = "ads_ask_slots";
    public const string AdsAskBlocks = "ads_ask_blocks";
    public const string AdsNoSlots = "ads_no_slots";
    public const string AdsPreview = "ads_preview";
    public const string AdsSent = "ads_sent";
    public const string AdsCancelled = "ads_cancelled";
    public const string AdsTooLong = "ads_too_long";
    public const string AdsNeedText = "ads_need_text";
    public const string AdsNeedMedia = "ads_need_media";
    public const string AdsBadLink = "ads_bad_link";
    public const string AdsBadChannel = "ads_bad_channel";
    public const string AdsSlotsTaken = "ads_slots_taken";
    public const string AdsTooMany = "ads_too_many";
    public const string AdsApproved = "ads_approved";
    public const string AdsRejected = "ads_rejected";
    public const string AdsExpired = "ads_expired";
    public const string AdsOrders = "ads_orders";
    public const string AdsNoOrders = "ads_no_orders";
    public const string AdsWithdrawn = "ads_withdrawn";
    public const string AdsStatusReview = "ads_status_review";
    public const string AdsStatusPayment = "ads_status_payment";
    public const string AdsStatusPaid = "ads_status_paid";
    public const string AdsStatusRejected = "ads_status_rejected";
    public const string AdsStatusCancelled = "ads_status_cancelled";
    public const string AdsStatusExpired = "ads_status_expired";
    public const string AdsBookButton = "ads_book_button";
    public const string AdsSkipButton = "ads_skip_button";
    public const string AdsBackButton = "ads_back_button";
    public const string AdsCancelButton = "ads_cancel_button";
    public const string AdsDoneButton = "ads_done_button";
    public const string AdsDaysButton = "ads_days_button";
    public const string AdsSendButton = "ads_send_button";
    public const string AdsAgainButton = "ads_again_button";
    public const string AdsOrdersButton = "ads_orders_button";
    public const string AdsWithdrawButton = "ads_withdraw_button";
    public const string AdsLinkButton = "ads_link_button";
    public const string AdsCommand = "ads_command";

    // Paying for an approved order, and the ad running.
    public const string AdsPayment = "ads_payment";
    public const string AdsPayChecking = "ads_pay_checking";
    public const string AdsPayPartial = "ads_pay_partial";
    public const string AdsPayPaid = "ads_pay_paid";
    public const string AdsPayNotFound = "ads_pay_not_found";
    public const string AdsPayFailed = "ads_pay_failed";
    public const string AdsPayNoUsdt = "ads_pay_no_usdt";
    public const string AdsPayWrongAddress = "ads_pay_wrong_address";
    public const string AdsPayTooEarly = "ads_pay_too_early";
    public const string AdsPayUsed = "ads_pay_used";
    public const string AdsPayWhich = "ads_pay_which";
    public const string AdsPayHint = "ads_pay_hint";
    public const string AdsPayReminder = "ads_pay_reminder";
    public const string AdsPayExpired = "ads_pay_expired";
    public const string AdsRefundDue = "ads_refund_due";
    public const string AdsRefunded = "ads_refunded";
    public const string AdsRunPost = "ads_run_post";
    public const string AdsRunSponsor = "ads_run_sponsor";
    public const string AdsRunSponsorDone = "ads_run_sponsor_done";
    public const string AdsRunBroadcastDone = "ads_run_broadcast_done";
    public const string AdsRunFailed = "ads_run_failed";
    public const string AdsDone = "ads_done";
    public const string AdsStatusPartial = "ads_status_partial";
    public const string AdsStatusDone = "ads_status_done";
    public const string AdsPayButton = "ads_pay_button";
    public const string AdsPayForButton = "ads_pay_for_button";

    public static readonly IReadOnlyList<TextSpec> All =
    [
        new(Welcome, "Welcome", "Sent on a plain /start, and for links that aren’t content.", TextFormat.Html, 4096,
            "Hi {first_name}!\n\nThis bot hands out the files posted in its channels. Tap a post’s Watch button and the file arrives right here.",
            ["first_name", "last_name", "username", "bot"]),
        new(Gate, "Gate", "Above the Join buttons, while someone still has channels to join.", TextFormat.Html, 4096,
            "🔒 <b>One step to go</b>\n\nJoin the channels below to get <b>{title}</b>, then tap “I’ve joined”.",
            ["first_name", "title", "count", "bot"]),
        new(JoinButton, "Join button", "One per channel. A channel can also have its own text.", TextFormat.Plain, 64,
            "Join {channel}", ["channel"]),
        new(JoinedButton, "I’ve joined button", "The last button under the gate.", TextFormat.Plain, 64,
            "✅ I’ve joined", []),
        new(NotJoined, "Not joined yet", "Pops up when someone taps “I’ve joined” too early.", TextFormat.Plain, 200,
            "Join {missing} first, then tap “I’ve joined” again.", ["missing", "count"]),
        new(NotAvailable, "Link not active", "For a link that was switched off or has ended.", TextFormat.Html, 4096,
            "This link isn’t active any more. Check the channel for a newer post.", ["first_name", "bot"]),
        new(TimedNote, "Timed view note", "Follows content that deletes itself.", TextFormat.Html, 4096,
            "⏳ This disappears in <b>{duration}</b>. Watch it now.", ["duration", "title"]),
        new(Regate, "Left a channel", "When someone leaves a gate channel soon after taking content.", TextFormat.Html, 4096,
            "You left <b>{channel}</b>. Join again to keep getting files from @{bot}.", ["first_name", "channel", "bot"]),
        new(RegateRemoved, "Left a channel, files removed", "The same, when re-gating also removes what they got.",
            TextFormat.Html, 4096,
            "You left <b>{channel}</b>, so the files you got from @{bot} were removed. Join again, then open the post’s link once more.",
            ["first_name", "channel", "bot"]),
        new(Banned, "Banned", "The only answer someone you banned gets, when they start the bot.", TextFormat.Html, 4096,
            "Sorry, you can’t use this bot.", ["first_name", "bot"]),

        new(AdsIntro, "Ad shop", "On /ads, before the rate cards (each a message of its own below it).", TextFormat.Html, 4096,
            "📣 <b>Advertise with @{bot}</b>\n\nHere’s what you can book: tap Book under the one you want.", ["first_name", "bot"]),
        new(AdsEmpty, "Nothing on sale", "On /ads when no rate card is on sale.", TextFormat.Html, 4096,
            "There’s nothing to book right now. Check back soon.", ["first_name", "bot"]),
        new(AdsCard, "A rate card", "Each rate card on /ads, above its Book button.", TextFormat.Html, 4096,
            "<b>{card}</b>\n<b>{price} {coin}</b> {unit}\n\n{terms}\n\n{description}", ["card", "price", "coin", "unit", "terms", "description"]),
        new(AdsAskChannel, "Ask for their channel", "A gate sponsorship’s first step.", TextFormat.Html, 4096,
            "<b>Your channel</b>\n\nAdd {bots} to your channel as admin with “Invite users via link”, then send its @username or link here.",
            ["bot", "bots"]),
        new(AdsAskText, "Ask for the text", "The ad’s text.", TextFormat.Html, 4096,
            "<b>The ad’s text</b>\n\nSend it as it should appear, up to {limit} characters. Bold, italics and links are kept.",
            ["limit"]),
        new(AdsAskMedia, "Ask for a picture", "The ad’s photo or video.", TextFormat.Html, 4096,
            "<b>The {media}</b>\n\nSend the {media} that goes with the ad.", ["media"]),
        new(AdsAskLink, "Ask for the link", "Where the ad’s button goes.", TextFormat.Html, 4096,
            "<b>The link</b>\n\nSend the address people go to when they tap the ad’s button, like https://example.com.", []),
        new(AdsAskQuestion, "Ask a question", "Each of your own questions on the card.", TextFormat.Html, 4096,
            "<b>{question}</b>\n\nAnswer in one message.", ["question", "number", "count"]),
        new(AdsAskBlocks, "Ask how many joins", "A sponsorship sold by the block: above the choice of how many.", TextFormat.Html, 4096,
            "<b>How many joins?</b>\n\nEvery {block} joins cost <b>{price} {coin}</b>:\n\n{choices}\n\nPick how many below.",
            ["block", "price", "coin", "most", "choices", "card"]),
        new(AdsAskSlots, "Pick the times", "Above the calendar of free days and times.", TextFormat.Html, 4096,
            "<b>When</b>\n\nPick a day, then the times: up to {max} in this order. Times are {zone} time.\n\n{picked}",
            ["max", "zone", "picked", "card"]),
        new(AdsNoSlots, "No free times", "When a card has no free time left to book.", TextFormat.Html, 4096,
            "There are no free times for this right now. Check back soon.", ["card"]),
        new(AdsPreview, "Check and send", "Under the preview of the ad, before it goes for review.", TextFormat.Html, 4096,
            "<b>Your order</b>\n\n{card} × {count} = <b>{total} {coin}</b>\n{slots}\n\nThe ad above is how it will look. Send it for review when it’s right.",
            ["card", "count", "total", "coin", "slots"]),
        new(AdsSent, "Sent for review", "Once the order is sent.", TextFormat.Html, 4096,
            "✅ <b>Order #{order} is in review.</b>\n\nYour times are held for {hours} hours while we look at it. You’ll hear back here.",
            ["order", "hours", "card", "first_name"]),
        new(AdsCancelled, "Cancelled", "When someone cancels while ordering.", TextFormat.Html, 4096,
            "Cancelled. Nothing is booked.", []),
        new(AdsTooLong, "Text too long", "When the ad’s text or an answer is too long.", TextFormat.Html, 4096,
            "That’s {length} characters; this takes up to {limit}. Shorten it and send it again.", ["length", "limit"]),
        new(AdsNeedText, "Text needed", "When the text step gets something else.", TextFormat.Html, 4096,
            "Send the text as a message.", []),
        new(AdsNeedMedia, "Picture needed", "When the picture step gets something else.", TextFormat.Html, 4096,
            "Send a {media} here.", ["media"]),
        new(AdsBadLink, "Not a link", "When the link step gets something that isn’t one.", TextFormat.Html, 4096,
            "That doesn’t look like a link. Send one that starts with https://", []),
        new(AdsBadChannel, "Channel not ready", "When their channel can’t take part yet.", TextFormat.Html, 4096,
            "That channel can’t take part yet. {problem}", ["problem", "bot"]),
        new(AdsSlotsTaken, "Times just taken", "When someone else booked one of the picked times first.", TextFormat.Html, 4096,
            "Someone just booked one of your times. Pick again: the calendar shows what’s still free.", []),
        new(AdsTooMany, "Too many times", "Pops up when someone picks more times than one order takes.", TextFormat.Plain, 200,
            "Up to {max} times in one order.", ["max"]),
        new(AdsApproved, "Approved", "When you approve an order.", TextFormat.Html, 4096,
            "✅ <b>Order #{order} is approved.</b>\n\n{card} × {count}\n{slots}\n\nTotal: <b>{total} {coin}</b>. The payment details follow here.",
            ["order", "card", "count", "slots", "total", "coin", "first_name"]),
        new(AdsRejected, "Not approved", "When you reject an order, with your reason.", TextFormat.Html, 4096,
            "<b>Order #{order} wasn’t approved.</b>\n\n{reason}\n\nThe times you picked are free again. Send /ads to order something else.",
            ["order", "reason", "card", "first_name"]),
        new(AdsExpired, "Not reviewed in time", "When an order’s review time runs out.", TextFormat.Html, 4096,
            "Order #{order} wasn’t reviewed in time, so its times are free again. Send /ads to order again.",
            ["order", "card", "first_name"]),
        new(AdsOrders, "My orders", "Above their orders, on /orders.", TextFormat.Html, 4096,
            "<b>Your orders</b>\n\n{orders}", ["orders", "first_name"]),
        new(AdsNoOrders, "No orders yet", "On /orders before they ordered anything.", TextFormat.Html, 4096,
            "You haven’t ordered anything yet. Send /ads to see what you can book.", ["first_name"]),
        new(AdsWithdrawn, "Withdrawn", "When they withdraw an order waiting for review.", TextFormat.Html, 4096,
            "Order #{order} was withdrawn, and its times are free again.", ["order"]),

        new(AdsPayment, "Payment details", "The caption under the address’s QR code, right after approval.", TextFormat.Html, 1024,
            "💳 <b>Pay for order #{order}</b>\n\nSend exactly <b>{amount} {coin}{or_coin}</b> on {network} to this address:\n<code>{address}</code>\n\nPay by <b>{deadline}</b> ({left} from now), then send me the payment’s transaction hash (TXID) right here.",
            ["order", "amount", "coin", "or_coin", "address", "network", "deadline", "left", "total", "paid", "card", "first_name"]),
        new(AdsPayChecking, "Checking a payment", "When someone sends a transaction hash.", TextFormat.Html, 4096,
            "🔎 Checking your payment for order #{order} on TRON. This takes up to a minute.", ["order", "txid"]),
        new(AdsPayPartial, "Part paid", "When a payment covers only part of the total.", TextFormat.Html, 4096,
            "Received <b>{paid} {coin}</b> of {total} for order #{order}.\n\nSend the remaining <b>{due} {coin}{or_coin}</b> to the same address by <b>{deadline}</b>, then send its hash here.",
            ["order", "paid", "total", "due", "coin", "or_coin", "deadline", "left", "address"]),
        new(AdsPayPaid, "Paid", "When the order is paid in full.", TextFormat.Html, 4096,
            "💚 <b>Order #{order} is paid.</b>\n\nYour ad is booked for:\n{slots}\n\nYou’ll hear from me here when it runs.",
            ["order", "card", "slots", "paid", "total", "first_name"]),
        new(AdsPayNotFound, "Payment not found", "When TRON doesn’t know the hash, or never confirms it.", TextFormat.Html, 4096,
            "I can’t find this transaction on TRON. Check that you copied the whole hash and paid on the TRON network, then send it again.",
            ["order", "txid"]),
        new(AdsPayFailed, "Payment failed", "When the transaction failed on the chain.", TextFormat.Html, 4096,
            "This transaction failed on TRON, so nothing moved. Check your wallet, then pay again.", ["order", "txid"]),
        new(AdsPayNoUsdt, "Not USDT or TRX", "When the transaction moved none of the coins the order takes.", TextFormat.Html, 4096,
            "This transaction didn’t send {coins} on TRON. Other tokens can’t pay for an order.", ["order", "txid", "coins"]),
        new(AdsPayWrongAddress, "Wrong address", "When the payment went to another address.", TextFormat.Html, 4096,
            "This payment went to <code>{to}</code>, not to the address for order #{order}, so it can’t pay for it.",
            ["order", "to", "txid"]),
        new(AdsPayTooEarly, "Paid before approval", "When the transaction is older than the approval.", TextFormat.Html, 4096,
            "This payment was made before order #{order} was approved, so it can’t count on its own. If it was meant for this order, the shop can still count it by hand.",
            ["order", "txid"]),
        new(AdsPayUsed, "Already used", "When the transaction already paid for an order.", TextFormat.Html, 4096,
            "This transaction has already been used to pay for an order.", ["order", "txid"]),
        new(AdsPayWhich, "Which order?", "When someone with several orders waiting for payment sends a hash.", TextFormat.Html, 4096,
            "Which order is this payment for?", ["txid"]),
        new(AdsPayHint, "How to pay", "When someone with an order waiting for payment sends something else.", TextFormat.Html, 4096,
            "To pay for order #{order}, send <b>{due} {coin}{or_coin}</b> to <code>{address}</code> by <b>{deadline}</b>, then send me the transaction hash (TXID): 64 letters and digits.",
            ["order", "due", "coin", "or_coin", "address", "deadline"]),
        new(AdsPayReminder, "Payment reminder", "Before the time to pay the rest runs out.", TextFormat.Html, 4096,
            "⏰ Order #{order}: <b>{due} {coin}{or_coin}</b> still to pay, by <b>{deadline}</b> ({left} left). Send it to <code>{address}</code>, then its hash here.",
            ["order", "due", "coin", "or_coin", "deadline", "left", "address", "paid", "total"]),
        new(AdsPayExpired, "Not paid in time", "When the time to pay runs out.", TextFormat.Html, 4096,
            "Order #{order} wasn’t paid in time, so its times are free again. Send /ads to order again.", ["order", "card", "first_name"]),
        new(AdsRefundDue, "Refund due", "When money they paid is owed back: a part payment, or more than the total.", TextFormat.Html, 4096,
            "The {amount} {coin} you paid for order #{order} will be sent back to you.", ["order", "amount", "coin"]),
        new(AdsRefunded, "Refunded", "When you mark a refund as sent.", TextFormat.Html, 4096,
            "↩ The {amount} {coin} for order #{order} was sent back to you.\n\n{note}", ["order", "amount", "coin", "note"]),
        new(AdsRunPost, "Post is up", "When their ad goes up in your channel.", TextFormat.Html, 4096,
            "📣 <b>Your ad for order #{order} is up</b> in {channel}:\n{link}", ["order", "channel", "link", "card"]),
        new(AdsRunSponsor, "In the gate", "When their channel joins your gate.", TextFormat.Html, 4096,
            "📣 <b>{channel} is in the gate now</b> for order #{order}. Every join is counted.\n\n{report}",
            ["order", "channel", "report", "card"]),
        new(AdsRunSponsorDone, "Sponsorship report", "When their time in the gate ends.", TextFormat.Html, 4096,
            "📊 Order #{order}: <b>{joins}</b> people joined {channel} through the gate.", ["order", "channel", "joins"]),
        new(AdsRunBroadcastDone, "Broadcast report", "When their broadcast has gone out.", TextFormat.Html, 4096,
            "📊 Order #{order}: your ad reached <b>{sent}</b> people.", ["order", "sent"]),
        new(AdsRunFailed, "Couldn’t run", "When one of their times couldn’t run.", TextFormat.Html, 4096,
            "Your ad for order #{order} couldn’t run at {time}. Its share, {amount} {coin}, will be sent back to you.",
            ["order", "time", "amount", "coin"]),
        new(AdsDone, "All done", "When every time of the order has run.", TextFormat.Html, 4096,
            "✔ <b>Order #{order} has run in full.</b> Thank you! Send /ads to book again.", ["order", "card", "first_name"]),
        new(AdsStatusPartial, "Status: part paid", "In their orders list.", TextFormat.Plain, 64, "💳 Part paid", []),
        new(AdsStatusDone, "Status: done", "In their orders list.", TextFormat.Plain, 64, "✔ Ran", []),
        new(AdsPayButton, "Pay button", "Under an order waiting for payment, in their orders.", TextFormat.Plain, 64,
            "Pay #{order}", ["order"]),
        new(AdsPayForButton, "Which order button", "One per order, when someone has several to pay.", TextFormat.Plain, 64,
            "#{order} · {amount} {coin}", ["order", "amount", "coin"]),
        new(AdsStatusReview, "Status: in review", "In their orders list.", TextFormat.Plain, 64, "⏳ In review", []),
        new(AdsStatusPayment, "Status: approved", "In their orders list.", TextFormat.Plain, 64, "✅ Approved, awaiting payment", []),
        new(AdsStatusPaid, "Status: paid", "In their orders list.", TextFormat.Plain, 64, "💚 Paid, booked", []),
        new(AdsStatusRejected, "Status: not approved", "In their orders list.", TextFormat.Plain, 64, "✖ Not approved", []),
        new(AdsStatusCancelled, "Status: withdrawn", "In their orders list.", TextFormat.Plain, 64, "↩ Withdrawn", []),
        new(AdsStatusExpired, "Status: expired", "In their orders list.", TextFormat.Plain, 64, "⌛ Expired", []),
        new(AdsBookButton, "Book button", "Under a rate card.", TextFormat.Plain, 64, "Book", ["price", "coin"]),
        new(AdsSkipButton, "Skip button", "On steps the card makes optional.", TextFormat.Plain, 64, "Skip", []),
        new(AdsBackButton, "Back button", "On every step.", TextFormat.Plain, 64, "‹ Back", []),
        new(AdsCancelButton, "Cancel button", "On every step.", TextFormat.Plain, 64, "✖ Cancel", []),
        new(AdsDoneButton, "Done button", "Under the calendar, once times are picked.", TextFormat.Plain, 64, "Done · {count}", ["count"]),
        new(AdsDaysButton, "Back to days", "Under a day’s times.", TextFormat.Plain, 64, "‹ Days", []),
        new(AdsSendButton, "Send button", "Under the order, to send it for review.", TextFormat.Plain, 64, "✅ Send for review", []),
        new(AdsAgainButton, "Start over button", "Under the order, to change it.", TextFormat.Plain, 64, "✏️ Start over", []),
        new(AdsOrdersButton, "My orders button", "Under the shop.", TextFormat.Plain, 64, "My orders", []),
        new(AdsWithdrawButton, "Withdraw button", "Under an order waiting for review.", TextFormat.Plain, 64, "Withdraw #{order}", ["order"]),
        new(AdsLinkButton, "The ad’s button", "Under an ad with a link: the button people tap.", TextFormat.Plain, 64, "Learn more", []),
        new(AdsCommand, "Menu: /ads", "The bot’s menu entry for the ad shop.", TextFormat.Plain, 64, "Advertise here", []),
    ];

    /// <summary>What each variable stands for, for the panel.</summary>
    public static readonly IReadOnlyDictionary<string, string> VariableHints = new Dictionary<string, string>
    {
        ["first_name"] = "Their first name",
        ["last_name"] = "Their last name, if they set one",
        ["username"] = "Their @username, without the @",
        ["bot"] = "The bot’s username",
        ["title"] = "The content’s title",
        ["count"] = "How many channels are left to join",
        ["channel"] = "The channel’s name",
        ["missing"] = "The channels still to join",
        ["duration"] = "How long it stays, like “30 minutes”",
        ["card"] = "The rate card’s name",
        ["price"] = "The price of one slot (or one block of joins)",
        ["coin"] = "The coin the price is in: “USDT” or “TRX”",
        ["unit"] = "What the price is for: “a slot”, or “per 1,000 joins” for a card sold by the block",
        ["block"] = "How many joins one block is, like “1,000”",
        ["terms"] = "What the card sells, a line each",
        ["description"] = "The card’s description",
        ["limit"] = "The most characters allowed",
        ["media"] = "“photo”, “video” or “photo or video”",
        ["question"] = "Your question",
        ["number"] = "Which question this is",
        ["max"] = "The most times one order takes",
        ["most"] = "The most joins one order can buy, like “10,000”",
        ["choices"] = "How many joins they can pick and what each comes to, one per line",
        ["bots"] = "Every bot the card runs in, like “@night_owl_bot”, or “@night_owl_bot and @owl_news_bot”",
        ["zone"] = "Your workspace’s time zone",
        ["picked"] = "The times picked so far",
        ["total"] = "The order’s total",
        ["slots"] = "The order’s times, a line each",
        ["order"] = "The order’s number",
        ["hours"] = "How long the review may take",
        ["reason"] = "Your reason",
        ["orders"] = "Their orders, a line each",
        ["problem"] = "What’s wrong with the channel",
        ["length"] = "How long theirs is",
        ["amount"] = "The amount",
        ["or_coin"] = "The same in the other coin, like “ or 150.51 TRX”, when the order takes both; else nothing",
        ["coins"] = "The coins the order takes: “USDT or TRX”, or “USDT”",
        ["address"] = "Your TRON address",
        ["network"] = "“TRON (TRC-20)”, or the Nile testnet",
        ["deadline"] = "When it has to be paid by",
        ["left"] = "How long is left, like “15 minutes”",
        ["paid"] = "What they paid so far",
        ["due"] = "What’s still to pay",
        ["txid"] = "The transaction hash they sent",
        ["to"] = "The address the payment went to",
        ["note"] = "Your note on the refund",
        ["link"] = "The post’s link",
        ["report"] = "The sponsor report’s link",
        ["joins"] = "How many people joined",
        ["sent"] = "How many people it reached",
        ["time"] = "The booked time",
    };

    /// <summary>Stand-ins used to check lengths and to preview.</summary>
    public static readonly IReadOnlyDictionary<string, string?> Samples = new Dictionary<string, string?>
    {
        ["first_name"] = "Sara",
        ["last_name"] = "Ahmadi",
        ["username"] = "sara_a",
        ["bot"] = "night_owl_bot",
        ["title"] = "Interstellar (2014)",
        ["count"] = "2",
        ["channel"] = "Cinema Club",
        ["missing"] = "Cinema Club, Film Facts",
        ["duration"] = "30 minutes",
        ["card"] = "Post in @cinema_club, 24 h",
        ["price"] = "15",
        ["coin"] = "USDT",
        ["unit"] = "a slot",
        ["block"] = "1,000",
        ["terms"] = "• Posted in @cinema_club\n• Up for 24 h, then deleted\n• Pinned for 6 h",
        ["description"] = "Your ad in front of 52,000 film fans for a full day.",
        ["limit"] = "1,024",
        ["media"] = "photo or video",
        ["question"] = "Which product is this for?",
        ["number"] = "1",
        ["max"] = "3",
        ["most"] = "10,000",
        ["choices"] = "• 1,000 joins: 30 TRX\n• 2,000 joins: 60 TRX\n• 5,000 joins: 150 TRX",
        ["bots"] = "@night_owl_bot",
        ["zone"] = "Asia/Tehran",
        ["picked"] = "• Wed, Oct 14 · 10:00\n• Thu, Oct 15 · 21:00",
        ["total"] = "45",
        ["slots"] = "• Wed, Oct 14 · 10:00\n• Thu, Oct 15 · 21:00\n• Fri, Oct 16 · 14:00",
        ["order"] = "1042",
        ["hours"] = "24",
        ["reason"] = "These dates are taken by a launch of ours. Any week in November works.",
        ["orders"] = "#1042 · Post in @cinema_club, 24 h\n⏳ In review",
        ["problem"] = "@night_owl_bot isn’t an admin there yet.",
        ["length"] = "1,180",
        ["amount"] = "45",
        ["or_coin"] = " or 150.51 TRX",
        ["coins"] = "USDT or TRX",
        ["address"] = "TQ5cJ7Xq3fTmRvB2pW8nLk4sYzH6dGa9eU",
        ["network"] = "TRON",
        ["deadline"] = "Wed, Oct 14 · 10:15",
        ["left"] = "15 minutes",
        ["paid"] = "20",
        ["due"] = "25",
        ["txid"] = "7c1f0e9a5b3d2c4e6f8a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e",
        ["to"] = "TGzz8gjYiYRqpfmDwnLxfgPuLVNmpCswVp",
        ["note"] = "Sent back in transaction 9f2c…41ab.",
        ["link"] = "https://t.me/cinema_club/1842",
        ["report"] = "https://panel.example.com/r/k3Jd9fQ2",
        ["joins"] = "1,240",
        ["sent"] = "18,412",
        ["time"] = "Wed, Oct 14 · 10:00",
    };

    public static TextSpec? Find(string key) => All.FirstOrDefault(s => s.Key == key);

    public static TextSpec Spec(string key) => Find(key) ?? throw new ArgumentException($"No text called {key}.", nameof(key));

    /// <summary>
    /// What's wrong with a template, in the panel's words, or null when Telegram will take it. The length is checked
    /// with the stand-ins of the bot's language.
    /// </summary>
    public static string? Check(TextSpec spec, string? template, Lang lang = Lang.En)
    {
        if (string.IsNullOrWhiteSpace(template)) return Words.T("Write something, or reset it to the default.",
            "چیزی بنویسید، یا آن را به متن پیش‌فرض برگردانید.");
        if (template.Length > 8000) return Words.T("That's far too long.", "این خیلی بلند است.");

        var tokens = Scan(template, spec.Format == TextFormat.Html);
        foreach (var name in tokens.Where(t => t.Kind == Kind.Var).Select(t => t.Value).Distinct())
        {
            if (spec.Variables.Contains(name)) continue;
            return spec.Variables.Count == 0
                ? Words.T($"This text takes no variables, so {{{name}}} would show as it is.",
                    $"این متن متغیری نمی‌پذیرد، پس {{{name}}} همان‌طور که هست نمایش داده می‌شود.")
                : Words.T($"There's no {{{name}}} here. You can use {string.Join(", ", spec.Variables.Select(v => $"{{{v}}}"))}.",
                    $"{{{name}}} اینجا وجود ندارد. می‌توانید از {string.Join("، ", spec.Variables.Select(v => $"{{{v}}}"))} استفاده کنید.");
        }

        if (spec.Format == TextFormat.Plain)
        {
            if (spec.Limit <= 64 && template.Contains('\n')) return Words.T("Buttons fit on one line.",
                "دکمه‌ها در یک خط جا می‌شوند.");
        }
        else if (CheckTags(tokens) is { } tagError)
        {
            return tagError;
        }

        var length = VisibleLength(spec, Render(spec, template, SamplesIn(lang), lang));
        if (length > spec.Limit)
            return Words.T($"Too long: Telegram takes up to {spec.Limit} characters here.",
                $"خیلی طولانی است: تلگرام اینجا حداکثر {spec.Limit} نویسه می‌پذیرد.");
        return null;
    }

    /// <summary>
    /// The text ready to send: variables filled in (escaped for HTML), and any stray &lt;, &gt; or &amp; escaped so a
    /// typo can't make Telegram refuse the message. A Persian bot's text also gets the marks that keep left-to-right
    /// bits in place (<see cref="SettleText"/>, <see cref="SettleValue"/>).
    /// </summary>
    public static string Render(TextSpec spec, string template, IReadOnlyDictionary<string, string?> values,
        Lang lang = Lang.En)
    {
        var html = spec.Format == TextFormat.Html;
        var rtl = lang == Lang.Fa;
        var output = new StringBuilder(template.Length + 32);
        var tokens = Scan(template, html);
        for (var i = 0; i < tokens.Count; i++)
        {
            var token = tokens[i];
            switch (token.Kind)
            {
                case Kind.Var when values.TryGetValue(token.Value, out var value):
                    if (rtl) value = SettleValue(value);
                    output.Append(html ? Escape(value) : value ?? "");
                    break;
                case Kind.Var:
                    output.Append('{').Append(token.Value).Append('}');
                    break;
                case Kind.Text:
                    // "@{bot}": the @ is the template's, the name the variable's.
                    var text = !rtl ? token.Value
                        : i + 1 < tokens.Count && tokens[i + 1].Kind == Kind.Var ? SettleText(token.Value + "x")[..^1]
                        : SettleText(token.Value);
                    output.Append(html ? EscapeStray(text) : text);
                    break;
                case Kind.Open when Allowed.Contains(token.Value):
                    output.Append('<').Append(token.Value);
                    if (token.Attr is { Length: > 0 } attr) output.Append(' ').Append(FillAttr(attr, values));
                    output.Append('>');
                    break;
                case Kind.Close when Allowed.Contains(token.Value):
                    output.Append("</").Append(token.Value).Append('>');
                    break;
                default:
                    output.Append(EscapeStray(token.Raw));
                    break;
            }
        }
        return output.ToString();
    }

    /// <summary>The template a bot uses: the owner's, else the default in the bot's language.</summary>
    public static string TemplateFor(string key, IReadOnlyDictionary<string, string> custom, Lang lang = Lang.En) =>
        custom.TryGetValue(key, out var value) && !string.IsNullOrWhiteSpace(value) ? value : DefaultIn(Spec(key), lang);

    /// <summary>How many characters Telegram counts: tags don't, entities count as one.</summary>
    public static int VisibleLength(TextSpec spec, string rendered) =>
        spec.Format == TextFormat.Plain ? rendered.Length : WebUtility.HtmlDecode(AnyTag().Replace(rendered, "")).Length;

    // ── Scanning ────────────────────────────────────────────────────────────────────────────────────────────────

    private enum Kind
    {
        Text,
        Var,
        Open,
        Close,
    }

    private readonly record struct Token(Kind Kind, string Value, string Raw, string? Attr = null);

    private static readonly HashSet<string> Allowed =
        ["b", "strong", "i", "em", "u", "ins", "s", "strike", "del", "a", "code", "pre", "blockquote", "tg-spoiler", "span"];

    [GeneratedRegex(@"\G\{([a-z_]{2,24})\}")]
    private static partial Regex VarAt();

    [GeneratedRegex(@"\G<(/?)([A-Za-z][A-Za-z0-9-]*)((?:\s[^<>]*)?)>")]
    private static partial Regex TagAt();

    [GeneratedRegex(@"\G&(?:lt|gt|amp|quot|#\d{1,7}|#[xX][0-9A-Fa-f]{1,6});")]
    private static partial Regex EntityAt();

    [GeneratedRegex(@"<[^>]*>")]
    private static partial Regex AnyTag();

    [GeneratedRegex(@"^\s*href\s*=\s*(""|')(?<url>[^""']*)\1\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex Href();

    [GeneratedRegex(@"^\s*class\s*=\s*(""|')tg-spoiler\1\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex SpoilerClass();

    [GeneratedRegex(@"^\s*class\s*=\s*(""|')language-[A-Za-z0-9_+#-]{1,24}\1\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex LanguageClass();

    private static List<Token> Scan(string template, bool html)
    {
        var tokens = new List<Token>();
        var text = new StringBuilder();

        void Flush()
        {
            if (text.Length == 0) return;
            tokens.Add(new Token(Kind.Text, text.ToString(), text.ToString()));
            text.Clear();
        }

        var i = 0;
        while (i < template.Length)
        {
            var c = template[i];
            if (c == '{' && VarAt().Match(template, i) is { Success: true } variable)
            {
                Flush();
                tokens.Add(new Token(Kind.Var, variable.Groups[1].Value, variable.Value));
                i += variable.Length;
                continue;
            }
            if (html && c == '<' && TagAt().Match(template, i) is { Success: true } tag)
            {
                Flush();
                var name = tag.Groups[2].Value.ToLowerInvariant();
                tokens.Add(tag.Groups[1].Value == "/"
                    ? new Token(Kind.Close, name, tag.Value, tag.Groups[3].Value.Trim())
                    : new Token(Kind.Open, name, tag.Value, tag.Groups[3].Value.Trim()));
                i += tag.Length;
                continue;
            }
            text.Append(c);
            i++;
        }
        Flush();
        return tokens;
    }

    private static string? CheckTags(List<Token> tokens)
    {
        var open = new Stack<string>();
        foreach (var token in tokens)
        {
            if (token.Kind is not (Kind.Open or Kind.Close)) continue;
            if (!Allowed.Contains(token.Value))
                return Words.T($"Telegram can't show <{token.Value}>. Use <b>, <i>, <u>, <s>, <a>, <code>, <pre>, <blockquote> or <tg-spoiler>.",
                    $"تلگرام <{token.Value}> را نشان نمی‌دهد. از <b>, <i>, <u>, <s>, <a>, <code>, <pre>, <blockquote>, <tg-spoiler> استفاده کنید.");

            if (token.Kind == Kind.Close)
            {
                if (open.Count == 0)
                    return Words.T($"</{token.Value}> closes something that was never opened.",
                        $"</{token.Value}> چیزی را می‌بندد که هیچ‌وقت باز نشده است.");
                if (open.Peek() != token.Value)
                    return Words.T($"Close <{open.Peek()}> before </{token.Value}>.",
                        $"<{open.Peek()}> را پیش از </{token.Value}> ببندید.");
                open.Pop();
                continue;
            }

            var attr = token.Attr ?? "";
            var error = token.Value switch
            {
                "a" when !Href().IsMatch(attr) => Words.T("Links need an address: <a href=\"https://…\">text</a>.",
                    "لینک‌ها نشانی لازم دارند: <a href=\"https://…\">text</a>."),
                "a" when !IsLinkTarget(Href().Match(attr).Groups["url"].Value) =>
                    Words.T("Link addresses start with https://, http:// or tg://.",
                        "نشانی لینک با https://، http:// یا tg:// شروع می‌شود."),
                "a" => null,
                "span" when !SpoilerClass().IsMatch(attr) =>
                    Words.T("Telegram only takes <span class=\"tg-spoiler\">.",
                        "تلگرام فقط <span class=\"tg-spoiler\"> را می‌پذیرد."),
                "blockquote" when attr.Length > 0 && !attr.Equals("expandable", StringComparison.OrdinalIgnoreCase) =>
                    Words.T("<blockquote> takes nothing but “expandable”.", "<blockquote> جز «expandable» چیزی نمی‌پذیرد."),
                "code" when attr.Length > 0 && !LanguageClass().IsMatch(attr) =>
                    Words.T("<code> takes nothing but a language class.", "<code> جز کلاس زبان چیزی نمی‌پذیرد."),
                "span" or "blockquote" or "code" => null,
                _ when attr.Length > 0 => Words.T($"<{token.Value}> doesn't take anything after its name.",
                    $"<{token.Value}> بعد از نامش چیزی نمی‌پذیرد."),
                _ => null,
            };
            if (error is not null) return error;
            open.Push(token.Value);
        }
        return open.Count > 0
            ? Words.T($"<{open.Peek()}> is never closed. Add </{open.Peek()}>.",
                $"<{open.Peek()}> هیچ‌وقت بسته نشده است. </{open.Peek()}> را اضافه کنید.")
            : null;
    }

    private static bool IsLinkTarget(string url)
    {
        var filled = VarInText().Replace(url, m => Samples.GetValueOrDefault(m.Groups[1].Value) ?? "x");
        return filled.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ||
               filled.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
               filled.StartsWith("tg://", StringComparison.OrdinalIgnoreCase);
    }

    [GeneratedRegex(@"\{([a-z_]{2,24})\}")]
    private static partial Regex VarInText();

    private static string FillAttr(string attr, IReadOnlyDictionary<string, string?> values) =>
        VarInText().Replace(attr, m => values.TryGetValue(m.Groups[1].Value, out var v)
            ? WebUtility.HtmlEncode(Uri.EscapeDataString(v ?? ""))
            : m.Value);

    /// <summary>
    /// Escapes a value for Telegram's HTML: only &amp;, &lt;, &gt; and quotes need it; everything else (·, é, emoji, Persian)
    /// goes as it is.
    /// </summary>
    public static string Escape(string? value) =>
        (value ?? "").Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;").Replace("\"", "&quot;");

    /// <summary>Escapes &lt;, &gt; and &amp; that aren't part of a tag or an entity Telegram knows.</summary>
    private static string EscapeStray(string text)
    {
        var output = new StringBuilder(text.Length + 8);
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            switch (c)
            {
                case '<':
                    output.Append("&lt;");
                    break;
                case '>':
                    output.Append("&gt;");
                    break;
                case '&' when EntityAt().Match(text, i) is { Success: true } entity:
                    output.Append(entity.Value);
                    i += entity.Length - 1;
                    break;
                case '&':
                    output.Append("&amp;");
                    break;
                default:
                    output.Append(c);
                    break;
            }
        }
        return output.ToString();
    }
}
