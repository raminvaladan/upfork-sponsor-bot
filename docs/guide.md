# Sponsor Bot: the guide

How to run Sponsor Bot day to day: every page of the panel, what the bot does in Telegram, and the rules, limits and
defaults behind them. Installing it on a server, and owner access, are in [install.md](install.md). (In Persian:
[guide.fa.md](guide.fa.md).)

## The idea

1. **Uploaders** send files to your bot in Telegram. Each upload becomes **content** with its own link,
   `https://t.me/<bot>?start=<code>`, and a ready channel post with a ▶️ Watch button.
2. You post that in your channels. Someone taps Watch and the bot opens.
3. **The gate** (forced join) asks them to join the channels you chose first, checks that they did, then delivers
   the content, for good or for a limited time.
4. Those gate places are worth money: you sell them to **sponsors** as campaigns, and advertisers buy channel posts,
   gate sponsorships and broadcasts themselves in the bot's **ad shop**, paying in USDT or TRX on TRON.
5. The panel shows who came, from where, what they took and what it earned.

## Your first earning bot

The Overview's "Getting started" card follows the same five steps:

1. **Create your workspace**: done at the first sign-in (install.md, section 3).
2. **Connect a bot**: Bots → Connect a bot (section "Bots" below).
3. **Add content**: invite yourself as an uploader and send the bot a video.
4. **Build the gate**: make the bot an admin of your channel, add it under Channels.
5. **Open the ad shop**: set up Payments, add a rate card, add times in the Calendar.

Then try it as a visitor: from a second Telegram account that isn't in the channel, open the content's link. The gate
lists the channel; tap "I've joined" before joining (it tells you to join first), join, tap again: the gate disappears
and the content arrives.

## The panel at a glance

**Sidebar**: Overview; *Bots*: Bots, Content, Channels; *Revenue*: Campaigns, Rate cards, Calendar, Orders, Payments;
*Audience*: Users, Broadcasts, Channel posts; *Insights*: Statistics; *Workspace*: Team, Audit log; and Settings at the
bottom. Each person sees only what their role allows (see "Team and roles"). Red badges count what waits for you:
paused campaigns, orders to review and refunds due.

**Top bar**:
- **Bot switcher** ("All bots" or one bot): every number and list in the panel follows it. Remembered in this browser.
- **Status pill**: "All systems normal", or what's wrong: the worker offline, the database down, the API unreachable.
- **Theme**: light or dark; "System" follows the device (user menu → Theme, or Settings → Appearance).

**Language**: English or Persian (right to left), from the user menu → Language or Settings → Appearance. Each person
chooses their own; the panel starts in English. Persian pages use the Gregorian calendar with Persian month names,
Western digits and weeks from Saturday. When an owner or admin switches the panel's language, every bot's **default**
texts, dates and menu follow it; texts you rewrote stay as they are. One bot's language can also be set on its own page.

**Overview**: a greeting, cards for what needs you (an order in review, a paid ad that can't run, a refund due, a
paused campaign), four numbers (bot users, deliveries today, gate joins today, ad revenue in 30 days), the "Getting
started" steps, the workspace clock with today's ad slots, the health of the API, database and worker, and a two-week
chart of new people or deliveries.

## Bots

**Connect a bot** (owners and admins without bot limits): paste the token from @BotFather. The panel asks Telegram who
it is, then you choose:

- **Webhook**: Telegram pushes each update to your server the moment it happens. Best for busy bots; needs the
  server's public HTTPS address (the installer sets it).
- **Long polling**: the worker keeps asking Telegram for updates. Works anywhere, with no public address.
- **The bot's language**: English or Persian, for its default texts, dates and menu.

The token is stored encrypted; the panel only ever shows its last four characters.

**A bot's page**: people, new today, people who blocked the bot, messages sent today; the newest people (and
everyone as CSV); the connection (mode, language, Telegram's view of the webhook, sending and polling); **Uploaders**
(invite, remove); the **queues** (updates and messages waiting or failed, with Retry); and the gate's channels.
Actions: Open in Telegram, Pause / Resume (Telegram keeps what people send for up to 24 hours), Edit messages, Read
name and photo again, Switch to webhook / long polling, **Replace the token** (after `/revoke` in BotFather), Remove
bot (its people and history are deleted; the bot itself stays yours in Telegram).

**The bot's menu** shows `/ads` and `/orders` while the bot has a rate card on sale, and nothing otherwise. The panel
sets it, so commands set in BotFather are replaced.

## Content and uploaders

### Uploading

On a bot's page, **Uploaders → Invite** makes a one-time link with a QR code, valid **30 minutes**. Whoever opens it
and taps Start becomes an uploader **of that bot**. Uploaders then simply send the bot what they want to share:

| They send | It becomes |
| --- | --- |
| A video, file, photo, GIF, voice, audio, video note or sticker | One content with one item |
| An album (several at once) | One content; the album goes out as an album |
| `/pack`, then several messages (text allowed), then `/done` | One content with up to **100 items**, in order. `/cancel` drops it |

`/list` shows the bot's latest 8 contents with their links; `/help` lists the commands. Polls, locations and
contacts can't be content.

After each upload the bot answers with the link and, as its next message, **a ready post for your channel**: the title
and a ▶️ Watch button. Forward that post to your channel: the button keeps working.

### The library

**Content** lists everything (search titles and codes; Live, Off, Timed; by category; CSV). There's no upload button
on purpose: uploading happens in Telegram.

**A content's page** sets how it's handed out:

| Setting | Choices | Default |
| --- | --- | --- |
| Title | Shown in the panel and on the channel post, up to 120 characters | The first caption or text line, else the file name |
| Category | Type a name to create one (up to 40 characters); filters the library and campaigns | None |
| Viewing | **Stays**, or **Disappears** after 5, 15 or 30 min, 1 h, 6 h, 1 day, or any time up to **47 hours** (Telegram lets a bot delete its messages for 48 h) | Stays |
| Protection | Stop forwarding and saving (Telegram's `protect_content`) | On |
| Gate | Visitors join the channels first. Turn off for teasers and free samples | On |
| Link | The link is live | On |
| Ends | Never, or in 1 day, 3 days, a week, 30 days | Never |

A timed delivery comes with a note ("⏳ This disappears in …") and both are deleted on time.

**A link per channel**: add a tag (letters, digits and `_`, up to 32) and the panel gives a link ending in `-tag`.
Use a different tag in each channel: the numbers then show which channel brings people. The content's page also shows
14 days of deliveries and the counts per tag, and **Post it** sends the Watch post to one of the bot's channels for you
(see "Channel posts").

## Channels and the gate

### Adding a channel

The bot must be an **admin** of every gate channel, with at least **Invite users via link**. Add **Post messages**
for channel posts and ads, and **Delete messages** so ads come down on time.

**Channels → Add a channel**: choose the bots, then either type the `@username`, a `t.me` link or a post link from a
private channel and press **Check**, or pick **Forward a post**: a one-time link (15 minutes, with a QR code) that you
open in Telegram before forwarding any post of the channel to the bot. The check lists the bot's rights; **Add to the
gate** when they're right. Up to 50 channels per bot; channels and supergroups only.

A channel's dialog shows its joins (14 days), its rights and join link, and three switches: **Visitors must join it**,
**Always show** (pinned: always asked, on top of the per-visit count) and **Join requests count** (for channels that
approve joins: a pending request counts as joined, so the visitor doesn't wait for approval). The button text can be
changed (`{channel}` is the channel's name).

The panel watches the channels: if the bot loses its rights, the channel is flagged ("Bot isn't an admin", "Can't be
reached"…) and left out of the gate, and its sponsor campaign pauses until the rights are back.

### The gate's settings

On the Channels page, per bot (owners and admins):

| Setting | What it does |
| --- | --- |
| **The gate** | On or off for the whole bot. |
| **Channels per visit** | **All**, or 1 to 6. Pinned channels are always added on top. |
| **Which ones** (when not All) | **In order**: by priority, then by your order. **Spread**: each channel shown equally often over time (by weight). **Random**: a fresh weighted pick at each visit. |
| **When someone leaves** | **Nothing**, **Remind** (the bot asks them to join again) or **Remove files** (also deletes what it delivered), for people who got content within the window you set: within an hour, or 3, 6, 12, 24 or 47 hours. |

Drag the channels to set their order. Campaign channels weigh by priority (low 1, normal 2, high 3; your own channels
count as normal).

**What visitors see**: only the channels they haven't joined yet, one Join button each, and "✅ I've joined". The
bot checks each channel live; if some are still missing it says which and shrinks the list; once all are joined the
gate message deletes itself and the content follows. "Joined" answers are trusted for 5 minutes. If the bot can't tell
for a channel (it lost its rights there), that channel doesn't block the visitor. The previews at the bottom of the
page show the gate, "too early" and "left a channel" exactly as the bot will send them.

## Messages: every word the bot says

Bots → a bot → **Edit messages**. Every text a visitor, uploader or advertiser can read is here, in groups: the gate,
getting content, leaving a channel, banned people, and the ad shop (ordering, mistakes, decisions, paying, payments
turned down, running, buttons and menu). Each has a live chat preview in the bot's language, a formatting bar (bold,
italic, underline, strikethrough, monospace, spoiler, quote, link) and its variables as chips (such as `{title}`,
`{channel}`, `{first_name}`). Rewritten texts get a "Yours" badge; **Back to the default** undoes that. Limits:
4,096 characters for messages, 1,024 for the payment caption, 64 for buttons.

## Sponsor campaigns

A campaign puts a sponsor's channel in your gate from a start until a **join target** or an **end date** (whichever
comes first), and credits every join.

**New campaign**: the sponsor's channel (`@sponsor` or a link; your bot must be an admin there with "Invite users via
link"), the bots whose gate shows it, a name ("Sponsor · October"), the goal (target joins and/or an end date; "Count
only people who stay" counts joins minus leaves), start now or later, the terms (price and currency: USDT, TRX, USD,
TON or Toman; for your records and the cost per join), **joins a day, at most** (it sits out the rest of the day in
your time zone once reached), **priority** (low, normal, high) and the content categories it's shown for (none = all).

How joins are credited: each campaign has its **own invite link** per bot, so a person is credited once, whether they
joined through the link, through the gate, or by a join request. Leaves are counted too.

States: Scheduled → Running ↔ Paused → Finished (target reached, end date reached, or ended early). A clock checks
every 30 seconds: it starts, ends and finishes campaigns, and **pauses** one whose bot lost its rights, resuming it on
its own within a minute of the rights coming back.

**The sponsor's report**: a private page at `/r/<token>`, no sign-in needed, refreshed every minute: joins, leaves,
progress, today, the pace against the target, daily joins, and how many stayed a day and a week. It never shows your
bots, price or other sponsors. Copy it, open it, or make a **New link** (the old one stops working).

## The ad shop

Advertisers buy three kinds of ads in your bot, by themselves, with `/ads`:

- **Channel post**: their post in your channel at a time they book, pinned for a while if you like, deleted after a
  set time or kept.
- **Gate sponsorship**: their channel in your gate for a number of days or of joins, sold by the block if you like
  (for example 30 TRX per 1,000 joins, up to 10 blocks).
- **Broadcast**: their message to everyone who started your bots, once each.

### Rate cards

**Rate cards → New rate card** (owners and admins without bot limits):

| Part | Details |
| --- | --- |
| What it sells | Channel post, gate sponsorship or broadcast (fixed once created). |
| The card | Name (60), price in **USDT or TRX** (up to 100,000), description (400), the bots that sell it. |
| The post | The channel; how long it stays (for good, 6, 12, 24 or 47 hours, or another number up to 47); pin it (hours, default 6, up to 168). |
| The sponsorship | Runs for days (default 7, up to 90) or joins (10 to 1,000,000); **sell it by the block**, up to N blocks. |
| What they send | Text (limit 1,024 with a picture or video, else 4,096), photo or video, a link (shown as a button): each required, optional or not asked. |
| Your questions | Up to 8, each up to 120 characters, required or not, short or long answers. |
| In the shop | Listed or not. Up to 50 cards; drag to change their order. |

**Booking rules** (Rate cards → Change the rules):

| Rule | Default | Range |
| --- | --- | --- |
| How far ahead people can book | 60 days | 1–365 |
| How close to the time they can still book | 6 hours | 0–168 |
| Time to review an order | 24 hours | 1–168 |
| Slots in one order | 3 | 1–50, or any number |

### The calendar

Times are **slots**, each with a number of places (ads in the slot). Make them with a **weekly pattern** (days, times,
ads per slot, first and last day: by default every day at 10:00, 14:00 and 21:00, one ad each) or by **dragging across
the calendar** (add slots, or block time, optionally every week from now on). The calendar keeps patterns filled up to
the booking horizon. A slot can be reserved by hand (your rules don't apply to you), freed, moved, removed or put back.
Month and week views, colours by state: free, in review, awaiting payment, paid, reserved by you.

### What the advertiser does in the bot

1. `/ads` (or the menu): the intro, then **every card on sale as its own message** with one **Book** button. A card is
   on sale when it's listed, sold by this bot, has a free slot, and (for posts) the bot can post in its channel.
2. Step by step, each with ‹ Back and ✖ Cancel (and Skip where it's optional): for a sponsorship, their channel
   (checked live: every bot of the card must be its admin) and how many blocks; otherwise the text, the picture or
   video and the link; then your questions.
3. **The calendar**: free days, then times, up to the per-order limit; Done.
4. **The preview**: the ad exactly as it will run, the total, the times. **Send for review** holds the times at once
   (if someone took one meanwhile, they pick again).
5. `/orders` lists their last 10 orders, with **Pay** and **Withdraw** buttons where they apply. `/cancel` drops an
   unfinished order. Unfinished orders are deleted after 24 hours. Order numbers start at #1001.

### Reviewing orders

**Orders** has tabs: To review, Awaiting payment, Booked, Refunds due, Closed, All. On an order's page you see the ad
drawn as it will run, the answers and the times:

- **Approve** (needs Payments set up, and the first time at least 5 minutes away): the bot sends the advertiser the
  amount, a QR code of your address, the network and the deadline. If TRX is taken, the TRX rate is **locked now** and
  the bot quotes both ("15 USDT or 50 TRX").
- **Reject** with a reason (four quick reasons offered): the bot passes it on and the times are freed.
- **Change the times** (while in review): any future slot of the card with room, even outside your booking rules.

An order not reviewed in time **expires** (at its review deadline or its first time, whichever is sooner).

### Getting paid

The advertiser pays to your address and sends the bot the **transaction hash** (a Tronscan link works too). The bot
checks it on TRON at once, then every 10 seconds for up to 15 minutes. A payment counts only if it is:

- confirmed on the chain and not failed;
- **real USDT** (the official TRC-20 contract; look-alike tokens never count) or **TRX** (if you take TRX);
- sent **to your address**, **after the approval**;
- not used before.

The amount isn't a rule: payments add up. A **part payment** gives them time for the rest (48 hours by default, never
past the first slot) with reminders at 24 and 3 hours left. Paid in full, the order is **booked**; anything over
becomes a refund due. Not paid in time, the order **expires**, its times are freed and anything paid becomes a refund
due. **Refunds are by hand**: send the money from your wallet, then press **Mark refunded** (optionally with the
refund's hash) and the bot tells the advertiser. A payment sent before the approval can be counted by hand with
**Count it**.

### Running the ads

Booked times run on their own:

- **Channel post**: posted at its time, the advertiser gets the link; pinned silently for the pin time; unpinned, and
  deleted after its time (unless it stays for good).
- **Gate sponsorship**: becomes a campaign ("Order #N · channel") in the card's bots, and the advertiser gets the
  report link; when it ends they get the result.
- **Broadcast**: goes out to everyone of the card's bots once (it shows under Broadcasts), then the advertiser hears
  how many it reached.

A run that can't start (the bot lost its rights) keeps trying for **2 hours** (a sponsorship for a day), then fails:
its share becomes a refund due and the advertiser is told. The Overview warns you while it's trying.

## Payments

**Payments → Set up payments** (owners and admins without bot limits):

| Setting | Details |
| --- | --- |
| Your TRON address | Starts with T, checked by its checksum. A wallet you control, not an exchange deposit address. |
| Network | **TRON mainnet**, or the **Nile testnet** to try the whole shop with test coins. |
| TronGrid API key | Free at trongrid.io; stored encrypted. **Test TronGrid** checks it. |
| Take TRX too | On by default. TRX priced at the **market** (CoinGecko, then Kraken, then Binance; locked per order at approval) or at a **fixed** rate (USDT per TRX). |
| Time to pay | 15 minutes by default (5 minutes to 24 hours). |
| Time for the rest | After a part payment: 48 hours by default (1 hour to 7 days). |

The page shows what came in (in each coin as it came, never converted), this month, what's awaiting payment, refunds
due, a 30-day chart, and every payment with its order, channel, state and Tronscan link: search by hash, address, order,
channel, advertiser or card, filter by state, coin and period, and download as CSV. A payment "turned down" says why:
not on TRON, never confirmed, failed, not USDT or TRX, another address, before approval, already used, or the order had
closed (owed back).

## Statistics

Any range (today, 7, 30 or 90 days, this or last month, this year, 12 months, or your own up to 1,100 days), compared
with the range before: new people, active people, deliveries, revenue, everyone so far, people who blocked the bot,
gate joins, sponsor joins. Then: day by day; **the gate funnel** (opened a link → saw the gate → joined everything →
got the content); **sources** (the tags in your links); **busy hours** (weekday × hour); top content; gate joins by
channel; sponsor campaigns (joins, retention, cost per join); ad shop occupancy and revenue by rate card. Every table
downloads as CSV. Numbers follow the bot switcher and your time zone.

## Users

Everyone who started your bots (owners and admins): search by name, @username or id; filters for new or active this
week, blocked the bot, banned; CSV. A person's page: where they came from, the last 30 days, the content they took, the
channels they joined, their ad orders. **Message** sends them a one-off message from the bot (`{first_name}` works).
**Ban** (here or in every bot, with a reason) stops the bot answering them, except the "banned" text; **Unban** undoes
it.

## Broadcasts

**New broadcast** (owners and admins): a name and the bots; who gets it: everyone, or some of them (new or active in
the last N days, away for at least N days, by source tag, took a given content, by language, Telegram Premium only);
the message (up to 4,096 characters, 1,024 with media; a picture up to 10 MB, or an MP4 or GIF up to 20 MB;
`{first_name}` works); link buttons; and how it goes out: **speed** (5, 10, 20 or 25 messages a second per bot),
without a sound, protected. **Send a test** to yourself first, then **Send now** or **schedule** it. While it goes out
you see live progress and can **pause**, **resume** or **cancel**; it always waits behind the bot's replies to people
using it. Ad shop broadcasts show here too.

## Channel posts

Post a content's Watch post to one of the bot's channels, now or later (owners, admins and operators): the content, the
channel, the text, the button (default "▶️ Watch"), a **source tag** (so Statistics shows what it brought), an optional
cover picture (under 10 MB), pin it, without a sound. The list shows scheduled, posted and failed posts.

## Team and roles

**Team → Invite someone**: their e-mail, the role and optionally the bots they may see. The one-time link lasts
**7 days**; nothing is e-mailed, you pass it on. Members can be changed, signed out everywhere, have their two-step
sign-in turned off, or removed.

| Role | What they can do |
| --- | --- |
| **Owner** (one) | Everything, including the team and its admins. Changed only on the server (install.md, "Owner access"). |
| **Admin** | Everything except managing other admins and the owner. |
| **Operator** | Content and uploaders, orders (approve, reject, refunds), channel posts; sees bots, channels, campaigns, the ad shop and payments. No users, broadcasts or settings. |
| **Viewer** | The Overview and Statistics. |

**Bot limits**: anyone can be limited to some bots; they then see only those bots' numbers, lists and CSVs, and lose
the workspace-wide pages (connecting bots, the shop's settings, payments settings, the team, the audit log), whatever
their role.

## Settings

| Section | What's there |
| --- | --- |
| Workspace | Name and time zone (owners and admins without bot limits). |
| Account | Your name and e-mail (changing the e-mail asks for your password). |
| Password | At least 10 characters; changing it signs out your other sessions. |
| Two-step sign-in | Codes from an authenticator app, plus 10 one-time recovery codes (copy or download them). New codes or turning it off ask for your password and a code. |
| Sessions | Every browser you're signed in on; sign out one, or everywhere else. |
| Backups | When the last nightly backup ran, whether it worked, its size, how many are kept. |
| Appearance | Language and theme, for this browser. |

Signing in: "Keep me signed in on this device" keeps you in for 30 days, otherwise until the browser closes (at most
12 hours). Eight wrong passwords lock the account for 15 minutes.

## Audit log

Every change, with who, when, what and from which address: accounts, sign-ins, bots, content, channels, the gate,
campaigns, the ad shop, broadcasts, team, workspace and exports. Search, filter by kind and person, download as CSV.

## Bot commands

| Command | Who | What it does |
| --- | --- | --- |
| `/start` | Everyone | The welcome text; with a content link's code, the gate or the content. |
| `/ads` | Everyone | The ad shop: every card on sale, then ordering step by step. |
| `/orders` | Advertisers | Their last 10 orders, with Pay and Withdraw. |
| `/cancel` | Advertisers, uploaders | Drops the unfinished order, or the `/pack` in progress. |
| `/pack`, `/done` | Uploaders | Collect several messages into one content, then save it. |
| `/list` | Uploaders | The bot's latest 8 contents and their links. |
| `/help` | Uploaders | The uploader commands. |

Visitors' other messages get no answer; banned people get only the "banned" text.

## Limits and defaults

| What | Value |
| --- | --- |
| Bots, people, content | No limit in the software |
| Channels per bot | 50 |
| Items in one content | 100 |
| Timed view | 1 minute to 47 hours |
| Uploader invite | One-time, 30 minutes |
| Team invite | One-time, 7 days |
| Private channel link (Forward a post) | One-time, 15 minutes |
| "Joined" remembered | 5 minutes |
| Sending per bot | 25 messages a second overall, 3 a second per chat |
| Broadcast speeds | 5, 10, 20 (default) or 25 a second per bot |
| Rate cards | 50 |
| Booking rules | 60 days ahead, 6 hours before, 24 hours to review, 3 slots an order (defaults) |
| Payment | 15 minutes to pay, 48 hours for the rest, reminders at 24 h and 3 h left (defaults) |
| A run that can't start | Retries 2 hours (sponsorship: 1 day), then becomes a refund due |
| Unfinished ad orders | Deleted after 24 hours |
| Sign-in | 10 tries a minute per address; 8 wrong passwords lock 15 minutes |
| API | 600 requests a minute per person |
| Backups | Nightly at 03:30 UTC, 7 daily and 4 weekly kept |

## Questions

**Can visitors skip the gate?** Not while the bot can check the channels. If it loses its admin rights in one, that
channel stops blocking (so your content keeps flowing) and the panel flags it.

**Do I need the ad shop?** No. Without rate cards the bot is a plain uploader bot with a gate, and `/ads` isn't in
its menu.

**Does the bot hold my wallet?** No. It only reads the blockchain with your TronGrid key. Refunds are sent by you.

**Can I take payments in toman or by card?** Campaigns record any price you agree with a sponsor (toman included), but
the ad shop's automatic payments are USDT and TRX on TRON.

**Can several people run it?** Yes: invite them under Team with the right role, and limit them to some bots if you
like.

**Where does it keep data?** On your server only: PostgreSQL, plus the key ring that encrypts bot tokens and the
TronGrid key. Back up both (install.md, "Backups").
