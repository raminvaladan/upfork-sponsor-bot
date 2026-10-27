# Handoff

Where the build stands and how to pick it up. Updated at the end of each session. The plan itself, with every phase's
details and what each delivered, is in [plan.md](plan.md).

## The panel in Persian (started 2026-10-11)

The panel is becoming bilingual, English and Persian (right to left), in 9 phases of its own:
[languages.md](languages.md) has the plan, how it works, the Persian words to keep using, and Ramin's open questions.
**Phases 1 to 8 are done** (1: the language choice, the Persian font and calendar, the shell, the sign-in pages, the
Overview, Settings → Appearance; 2: bots, the connect dialog, the Messages editor, content; 3: channels, the gate,
campaigns, the sponsor report; 4: rate cards and the calendar, weeks from Saturday; 5: orders, an order's page,
payments; 6: statistics, users, broadcasts, channel posts, and Gregorian dates in Persian too; 7: team, the audit log,
the rest of Settings, the UI kit, and Western digits on Persian pages; 8: the API's messages in the panel's language,
a language per bot with Persian default texts, English for anyone who hasn't picked); **phase 9 is done too**: the
release 1.1.0 (see below).

## Release 1.1.0 (2026-10-12): owner access, the guides, the listing

Ramin asked for the listing: the full guide in the ZIP and on the site, and a sure way for whoever installs it to make themselves
the owner. What was built:

- **Setup code.** First-run setup used to be open to whoever reached the panel first (new domains show up in
  certificate logs within minutes). Now `install.sh` writes `SETUP_CODE` into `deploy/.env` and prints it; compose
  passes it as `Setup__Code`; `SetupCode` (Host/Features/Setup) checks it in constant time, ignoring case, spaces and
  dashes. `GET /api/setup` says `needsCode`; `POST /api/setup/code` checks it alone (the panel's first step asks for it
  before the workspace); `POST /api/setup` refuses without it and reveals no other field. A production api started
  without a code makes one per start and logs it; Development and the tests (environment `Testing`) need none.
- **Server commands.** `make-owner <e-mail> [--name "…"]` (MakeOwnerCommand: raises a member or creates the account
  with a printed one-off password, every bot, unlocks; the previous owner becomes an admin; audit `account.owner-set`;
  holds the setup lock) and `list-users` (ListUsersCommand, owner first), next to `reset-password`. `manage.sh` at the
  release root wraps them (`docker compose exec -T api …`, or `run --rm` when the api is down) and adds `setup-code`.
  Team rules keep one owner; the owner can't be changed from the panel, only here.
- **Guides**: `docs/install.md` rewritten (section 4 "Owner access" with the what-to-do-when table) and
  `docs/guide.md`, the full user guide (every page, bot commands, the ad shop end to end, roles, limits and defaults,
  questions); both in Persian too (`install.fa.md`, `guide.fa.md`, wrapped in `<div dir="rtl">`). README points at
  all four. The site's description (LISTING.md) has "Setup and owner access" and "After you buy".
- **Content page fix** (Ramin's screenshot): Title and Category ran under the Link card. A `<fieldset>`'s min-content
  width pushed the form out of its column; `FieldRow` now goes by its own width (`@container`, two columns from 640 px)
  instead of the screen's, so it stacks in a narrow card. Checked at 1100, 1276, 1440 and 1900 px, English and Persian.
- **Listing media**: Ramin's screenshots and screen recording in `dist/listing/` (originals in `source/`); the video
  re-encoded without its silent audio (137 MB → 6.4 MB) with the ffmpeg that ships in Python's `imageio_ffmpeg`.
- Version 1.1.0 (Directory.Build.props, panel package.json); `dist/sponsor-bot-1.1.0.zip`; 4 new tests
  (Integration/OwnerAccessTests).
- Not tried on a real server yet: `install.sh`'s new lines and `manage.sh` (syntax-checked; the commands themselves
  are covered by the tests).

## State on 2026-10-10 (the plan is done, and the release installed on a real server)

| Phase | What                                              | State                    | Commit    |
| ----- | ------------------------------------------------- | ------------------------ | --------- |
| 0     | Repo and plan                                     | Done                     | `df7ed49` |
| 1     | Foundation and the design system                  | Done                     | `702758c` |
| 2     | Bots (tokens, intake, queues, fake Telegram)      | Done, tested live        | `9bd8ce1` |
| —     | Live-test fixes: no tokens in logs, warm sends    | Done                     | `d19801f`, `f56ddcc`, `fb68abe` |
| 3     | Content (uploads, links, delivery, timed views)   | Done, **not tested live** | `fd4a358` |
| 4     | Channels and the forced-join gate                 | Done, **not tested live** | `99e4914` |
| 5     | Sponsor campaigns                                 | Done, **not tested live** | `ab68840` |
| 6     | Ad shop 1: rate cards and the calendar            | Done, **not tested live** | `f71243f` |
| 7     | Ad shop 2: ordering in the bot and the review queue | Done, **not tested live** | `c3b4eab` |
| 8     | Ad shop 3: TRON payments and running the ads      | Done, **not tested live** | `c03b8cd` |
| 9     | Statistics                                        | Done, **not tested live** | `4c8b408` |
| 10    | Users, broadcasts and channel posts               | Done, **not tested live** | `a442731` |
| 11    | Team and security                                 | Done                     | `0c3e538` |
| 12    | Scale and ship                                    | Done, smoke-tested live  | `7eecc9f` |
| —     | Real-server install: update.sh, ports, GSS log fixes | Done, installed on a server | `b13afde`, `401e721` |

The backend has 353 tests, all passing. The panel passes `tsc`, ESLint and `next build`. The release is
`dist/sponsor-bot-1.0.0.zip` (`bash scripts/release.sh`), not yet listed on upfork.dev.

## What the product does today

- **Panel and accounts (phase 1).** First-run setup (workspace, time zone, owner), sign-in with lockout and rate limits,
  password change that ends other sessions, a `reset-password` server command, light, dark and auto themes, and the
  Vertex design system (kit at `/ui-kit`).
- **Bots (phase 2).** Connect any number of bots by token (stored encrypted), webhook or long polling, pause, resume,
  replace the token, remove. Updates go through a PostgreSQL inbox (in order per person, retries, dead letters) and
  everything the bot says through a per-bot outbox within Telegram's rate limits. People who start a bot are
  recorded; the Overview shows people and deliveries per day.
- **Content (phase 3).** Uploaders join by a one-time invite (with QR) and upload by sending the bot files, albums or
  `/pack`. Each content gets a link and a ready channel post; delivery by file id, protected by default, optionally
  deleted after a set time. The library pages edit titles, categories, timed views, protection, expiry and the gate.
- **The gate (phase 4).** Channels per bot, added by username, link, post link, forwarded post or the bot's own chats,
  checked live and kept current. Visitors join only what they're missing, the gate message shrinks and then deletes
  itself, and the content follows. Channels per visit (in order, spread, random) with pins, re-gating people who leave,
  and every visitor-facing text editable per bot with a live preview.
- **Sponsor campaigns (phase 5).** A sponsor's channel in the gate from a start to a target or an end date, with daily
  caps, priority, categories and a price; its own invite link credits each person once; leaves tracked; join requests
  can count; a clock starts, ends and pauses campaigns (lost admin rights); a private report page for the sponsor.
- **Ad shop 1 (phase 6).** Rate cards (channel post, gate sponsorship, broadcast) with prices in USDT, the bots that
  sell them, and what the advertiser sends (text and its limit, photo or video, link, the owner's questions), shown as
  the bot will list them. Booking rules (horizon, lead time, slots per order). The calendar: weekly patterns that fill
  it up to the horizon, slots of their own, blocks, month and week views with drag to create, bookings coloured by
  state, reservations by hand. A database CHECK keeps every slot within its capacity. Today's slots on the Overview.
- **Ad shop 2 (phase 7).** `/ads` in the bot (and in its menu): the cards on sale, then a step-by-step order (a
  sponsorship's channel checked live, or the ad's text, picture and link; the owner's questions), each step with Back,
  Cancel and Skip where allowed; an inline calendar of free days and times within the per-order limit; a preview of
  the ad exactly as it will run; Send holds the times. `/orders` lists the advertiser's orders and withdraws one in
  review. The panel's Orders: the review queue with deadlines, an order's page with the ad drawn as it will run,
  approve, reject with a reason the bot passes on, change times. Orders not reviewed in time expire. Every word the
  advertiser reads is editable per bot.
- **Ad shop 3 (phase 8).** Payments page: TRON address, mainnet or Nile, the TronGrid key (encrypted), the time to pay
  and for the rest, revenue and every payment with its Tronscan link. Approval sends the QR code and amount; the
  advertiser sends the transaction hash and it's checked on TRON (confirmed, the real USDT, the right address, after
  approval, used once). Part payments get time for the rest with reminders; unpaid orders expire; money owed back
  shows as "refund due" until marked refunded. Paid times run on their own: posts go up, pin, unpin and come down;
  sponsorships become campaigns; broadcasts go to every user once. The advertiser hears when it's up and how it went.
- **TRX payments (2026-10-11, Ramin's ask: an order under a dollar isn't worth a USDT transfer's fee).** Payments →
  Settings → Coins: "Take TRX too" (on by default) and the TRX price, the market's or a fixed one. Prices stay in USDT.
  An order approved while TRX is taken locks a rate (`ad_orders.trx_rate`): the market's now (`TrxRates`, CoinGecko
  → Kraken → Binance, kept 5 minutes) or the fixed one; the bot then says "15 USDT or 50 TRX" (`{or_trx}` in the
  payment, part paid, how to pay and reminder texts; the TRX figure is rounded up to the cent). A TRX payment is a
  plain TransferContract to the same address, read from `walletsolidity/gettransactionbyid`; it counts at the order's
  rate (`ad_payments.amount` stays the USDT value the revenue adds up; `coin` and `coin_amount` say what moved), and
  paying the TRX figure shown settles the order whatever the rounding. No price at approval: the order is quoted in
  USDT only, and TRX sent anyway waits until a price comes ("TRX's price couldn't be fetched"), then locks it. USDT
  wins if one transaction moves both. Owners' rewritten texts without `{or_trx}` just don't mention TRX; TRX still
  counts. Migration `TrxPayments` (old payments: USDT).
- **Prices in TRX, sponsorships by the block (2026-10-11, Ramin's ask: "30 TRX for every 1,000 joins").** A rate card
  is priced in USDT or TRX (`rate_cards.coin`); an order keeps its card's coin (`ad_orders.coin`) and every sum on it
  (price, total, paid, refund due) is in that coin. The other coin is quoted at the locked rate both ways (`{or_coin}`,
  "30 TRX or 9.04 USDT"), and a payment in it counts at that rate (`PaymentRules.Convert`); `ad_payments.amount` stays
  the USDT value, so revenue and the order summaries add up in USDT (open TRX orders without a rate at the market's).
  A sponsorship by joins can be sold by the block (`rate_cards.max_blocks`, 2–100): `joins` is one block, the price is
  per block, and after the channel the bot asks how many (`ads_ask_blocks`, choices 1, 2, 3, 5, 10… up to the most);
  the order keeps `blocks` and `joins` (block × blocks), its total is price × blocks, and its campaign closes once that
  many joined. Texts name their coin with `{coin}` (and `{unit}`: "a slot" or "per 1,000 joins"). Migration
  `PriceCoinsAndBlocks` (old cards and orders: USDT, one block; owners' rewritten "{price} USDT" → "{price} {coin}",
  `{or_trx}` → `{or_coin}`).
- **Money per coin, cards as messages (2026-10-11, Ramin's review of the live run).** Sums are never converted any more:
  `Money(Usdt, Trx)` carries both, and every figure shows the coin that actually came in (payments by their
  `coin_amount`, order sums in the order's coin): the payments page, the orders queue, the overview, statistics (its
  chart and CSV per coin), a person's profile. The panel leads with the coin held, or the shop's own (`useShopCoin`:
  most listed cards') when both or neither. The payments table is searchable (hash, sending address, order number,
  channel, advertiser, card), filtered by state, coin, period and bot scope, 25 a page, with the order's channel and
  its picture (`/ad-shop/orders/{id}/channel-photo`: a post's channel, or the advertiser's, asked of Telegram once and
  kept in memory) and the payment's date. In the bot, `/ads` sends the intro, then every card as its own message with a
  single "Book" button (`ads_book_button` no longer carries the price); the joins question lists the choices with their
  sums in the text (`{choices}`) and the buttons carry just the number; `ads_ask_channel` names every bot of the card
  (`{bots}`), since each must be admin. Switching the panel's language (`PUT /bots/language`) moves every bot's default
  texts along, for whoever may manage bots.
- **Statistics (phase 9).** Every update writes its events in its own transaction (starts, new people with their
  source tag, active once an hour, links opened, gates shown and passed, deliveries, gate joins, blocks); an hourly
  roll-up counts them per workspace hour, and the page reads the roll-up plus the live events after it. The
  Statistics page: any range (presets, a two-month picker, step back and forward, in the address), eight numbers
  against the range before, a day-by-day chart, the gate funnel, sources, a weekday × hour heatmap, top content, gate
  joins by channel, sponsor campaigns with retention and cost per join, ad shop occupancy and revenue by rate card.
  Every table in the panel downloads as CSV, whole.
- **Users, broadcasts and channel posts (phase 10).** Users: search, filters with counts, a profile per person (where
  they came from, what they took and joined, their orders, the last 30 days, their other bots), ban (here or in every
  bot, with a reason) and unban, and a one-off message. Broadcasts: a composer with bots, a segment and its live count,
  formatted text with {first_name}, a picture, video or GIF, link buttons, speed, silent and protected, a test to one
  person, schedule or send now; it goes out a few a second per bot behind the bot's replies, with live progress,
  pause, resume and cancel. Ad shop broadcasts run the same way. Channel posts: a content's Watch post in one of the
  bot's channels, with a source tag, an optional cover and pin, now or later.
- **Team and security (phase 11).** Roles: owner, admin, operator (content, orders, channel posts), viewer (Overview
  and Statistics), each optionally limited to some bots, which then fences every list, page, number and CSV. The Team
  page invites by a one-time link (seven days), changes roles and bots (at once), signs people out, resets their
  two-step sign-in and removes them. Two-step sign-in with any authenticator app and ten recovery codes; sessions per
  browser with "sign out everywhere else"; the audit log page with search, kinds, people and CSV; rate limits on the
  whole API (smaller for sends, exports and joining) and security headers on the host, the panel and Caddy; nightly
  backups of the database and the key ring with rotation, their status in Settings, and a restore guide
  ([backups.md](backups.md)).
- **Scale and ship (phase 12).** A load test (200 updates a second on a 4-core laptop with one worker,
  [load-test.md](load-test.md)) and the fixes it led to; `install.sh` and `update.sh`; the install guide
  ([install.md](install.md)); version 1.0.0, the release script and its ZIP; screenshots, a video and `LISTING.md`.

## What's left

All 13 phases are built. What's left is outside the plan, and mostly Ramin's:

1. **The live end-to-end test** with a second Telegram account, the test channel and a Nile payment ("Not done yet"
   below lists every step). Only the bots' connection was checked live in phase 12.
2. **Caddy's certificate and the webhooks on a server of their own.** The release was installed and checked on the
   UpFork server (plan.md, phase 12: install, setup, worker, backup, restore, update), but there Caddy sat behind
   UpFork's nginx and no bot was connected. A VPS outside Iran where Caddy holds 80 and 443 itself would show the Let's
   Encrypt certificate and Telegram's webhooks; item 1 can run on it.
3. **Listing it on upfork.dev** with `LISTING.md`, `dist/sponsor-bot-1.1.0.zip` and the media in `dist/listing/`; the
   name and the price are still open.
4. The ideas in plan.md's "After the plan".

## Start the next session here

Open a session in `C:\Ramin\upfork-sponsor-bot\upfork-sponsor-bot` and say which of the above. Before anything:

1. Read "Not done yet, or waiting on Ramin" below, and for a server, [install.md](install.md).
2. Start the dev database with `pwsh scripts/dev-db.ps1`. It isn't a service and stops when the laptop restarts (it now
   allows 200 connections; a cluster started before phase 12 picks that up on its next start).
3. Run the backend tests once, to confirm the base is green.
4. For a new release: raise `<Version>` in `backend/Directory.Build.props` (and `panel/package.json`), commit, then
   `bash scripts/release.sh`.

### What phase 12 needed to know (kept for reference)

- **Docker hadn't run** the setup yet (it has since, on the UpFork server: all of this passed), and phase 11 added to it: the `backup` service (the postgres image running
  `deploy/backup.sh`, which relies on BusyBox `date -d HH:MM` for its daily wait), Caddy's `?` header defaults, and the
  backup settings in `.env.example`. On the server: `docker compose run --rm backup once`, check Settings → Backups,
  then rehearse [backups.md](backups.md)'s restore once on a scratch copy.
- **`install.sh`** should write `BACKUP_AT` and the keep counts into `.env`, create `deploy/backups` (root only), and
  say where backups go. The release ZIP must leave out `deploy/backups` and any `data/keys`.
- **Client addresses behind Caddy.** The join limit and the "who" of every audit entry and session use the client's
  address: check that `Http__TrustProxy` makes `RemoteIpAddress` the visitor's, not Caddy's, or every visitor shares
  one join limit. (Checked on the server: the audit log recorded the address Caddy forwarded.)
- **Rate limits** are per user or address: 600 API calls a minute by default (`RateLimits:ApiPerMinute`). Telegram's
  webhooks (`/tg/...`) aren't limited, so the load test isn't affected; a panel left open polls a few endpoints every
  5 to 30 seconds, far below it.
- **Upgrading an install from before phase 11** signs everyone out once (old cookies have no session row). (Nobody
  has an install from before 1.0.0, so the guide doesn't mention it.)

### What phase 11 needed to know (kept for reference)

- **Roles today**: `PanelRole` already lists Owner, Admin, Operator and Viewer, but only the first two exist in practice;
  every changing endpoint uses `WorkspaceEndpoints.ManagePolicy` (owner or admin), reads are open to anyone signed in. Phase 11's operator and viewer roles, and "limited to some
  bots", touch every endpoint group: Users (`/api/users`), Broadcasts (`/api/broadcasts`), Channel posts
  (`/api/channel-posts`), Statistics and the exports (`/api/statistics`, `/api/export`; the people CSV is manage-only
  now), plus everything from phases 2 to 8. Lists already take an optional `bot`; a bot-limited role should force it.
- **The audit log** already gets: sign-ins, workspace and bot changes, channels, campaigns, the ad shop, payments,
  every export (`export.*`), bans and unbans (`user.ban`, `user.unban`), one-off messages (`user.message`, without the
  text), broadcasts (`broadcast.create/schedule/send/pause/resume/cancel/test/duplicate/delete`) and channel posts
  (`channel-post.*`). The page phase 11 builds can group by these prefixes.
- **Uploads** go through `HttpRequest.ReadFormAsync` (broadcast media, channel post covers), not `IFormFile` binding,
  so there's no antiforgery middleware to set up; the session cookie is `SameSite=Strict`. Sizes are checked in
  `BroadcastRules` (10 MB pictures, 20 MB video and GIFs); Kestrel's 30 MB body limit is the backstop.
- **Rate limits**: only sign-in and the public sponsor report have them. Sending tests and one-off messages should get
  one in phase 11 (they reach Telegram users).

### What phase 10 needed to know (kept for reference)

- **Users.** `bot_users` has everyone who started a bot (first and last seen, first source payload, starts, blocked,
  and now `active_hour`). Statistics already know each person's history as events in `stat_events` (90 days) and
  their active days in `user_days` (for good), keyed by bot and Telegram id: a profile's "visits", "content taken"
  and "channels joined" can read `deliveries`, `channel_joins` and `campaign_joins`, and its activity `user_days`.
- **Exports.** `/api/export/users?bot=` already writes everyone as CSV (owners and admins, audited): the Users page's
  table should use it. Use `Csv` (`Infrastructure/Csv.cs`) for any new export; it handles the byte order mark,
  quoting, workspace times and formula-like text.
- **Broadcasts and statistics.** Ad-shop broadcasts already go straight into the send queues (see "Known gaps"). When
  phase 10 builds broadcasts, a block noticed while sending is already counted (`BotSender.MarkBlockedAsync` writes
  the event); a "broadcast" event kind would need adding to `StatKind`, `StatMetric` and the roll-up's `Buckets` if
  the page should chart them.
- **Recording something new.** Inject `StatsLog` and call `Add` inside the update's transaction; for a kind counted by
  a dimension, extend `StatMetric` (the roll-up and the dashboard read it from there). Tests switch the roll-up off
  (`Statistics:Rollup=false`) and run it with `StatsRollup.RollUpAsync`.

### What phase 9 needed to know (kept for reference)

- **Where the numbers already live.** People: `bot_users` (first and last seen, first source, blocked). Deliveries:
  `deliveries`. The gate: `gates` (each visit, which channels were missing, when they got through; kept 90 days by the
  janitor) and `channel_joins`. Campaigns: `campaign_joins` (joined, left). The ad shop: `ad_payments` (state
  `Credited`, `amount`, `decided_at`: money in; they outlive their order and bot), `ad_orders` (`refund_due`,
  `refunded_at`), `ad_runs` (each paid time: posted, pinned, reach of a broadcast) and `ad_bookings` for occupancy.
  The `outbox` and `inbox` are emptied after 3 days: never read statistics from them.
- **Revenue so far** is `/api/ad-shop/payments/revenue` (all time, this month, the last 30 days by day in the
  workspace's zone, awaiting, refunds due). Phase 9's dashboard can grow from it rather than repeat it.
- **Days are workspace days**: `WorkspaceClock` and the `FillDays` helper in `OverviewEndpoints` turn UTC into the
  workspace's dates; the Overview and the campaign pages already chart with `ActivityChart`
  (`components/overview/activity-chart.tsx`, which now spaces its date labels by width).
- **Bot scope**: every list takes an optional `bot` (the top bar's "All bots" picker, `useBotScope()` in the panel).
- **Tests**: `ApiFactory` has the fake Telegram and the fake TronGrid; the clocks are ticked by hand
  (`AdShopClock.TickAsync`, `AdShopRunner.TickAsync`, `CampaignClock.TickAsync`).
- **Demo data**: `sponsorbot_demo` has payment settings on Nile (a made-up address, no key) and orders in every
  state: #1002 approved through the panel on 2026-10-10 and left unpaid, so it expires 15 minutes later; #1003 part
  paid (20 of 38.50, the rest due 2026-10-12); #1005 unpaid (due 2026-10-10 11:23 Tehran, so expired by the next
  session); #1004 and #1006 rejected; #1007 expired with a 20 USDT refund, marked refunded; #1008 paid, its first post
  up since 2026-10-09 21:00 and its second due 2026-10-10 10:00. The demo host's clock and runner run for real, so
  these move on with the time (expect #1002 and #1005 expired, #1008 done). Payments and runs were written by SQL with
  made-up hashes; a fresh payment can't be checked there (no real Telegram to send a hash from).

## Known gaps, carried forward

Things that work as built but that a later phase, or a decision, may change:

- **What the advertiser reads that isn't editable yet**: dates and times ("Wed, Oct 14 · 10:00"), the lines describing
  what a card sells, time left ("15 minutes"), the network's name, and the channel problems Telegram reports. Every
  sentence around them is an editable text.
- **Post views**: Telegram doesn't let bots read a post's view count, so the advertiser gets the post's link (the views
  show under the post) rather than a number.
- **Ad broadcasts** run as broadcasts since phase 10. An ad's picture comes from the bot it was ordered in, so a card
  sold in several bots still can't send that picture through the others (their sends fail); upload the picture again
  per bot if that's ever needed.
- **Cancelling an ad shop broadcast** finishes its run with the reach so far; nothing is owed back automatically.
- **Broadcast and channel post texts** aren't per-language: write one per audience (the language filter helps).
- **A paid order can't be cancelled from the panel**: reject works up to payment; after that, a time that can't run
  fails on its own (two hours, a day for a sponsorship) and its share is owed back. If the owner needs "cancel and
  refund" for a paid order, that's a small addition.
- **Several sponsorship times for the same channel**: the next campaign can't start while the channel's previous one
  is still open, so that run waits (up to a day) for it to finish.
- **A new transaction hash wakes the payment loop only in the same process**; with separate api and worker processes
  it's looked up within 5 seconds instead of at once.
- **Refunds are by hand** (the bot never holds a wallet's private key) and so are payments sent before approval (the
  owner can count them on the order's page).
- **Statistics count from phase 9 on**: starts and active hours before the migration were never recorded, so the
  back-filled history uses each person's first and last visits for them. Gates older than 90 days had already gone.
- **A time zone change** rolls the statistics up again on the new hours, but only as far back as the events go (90
  days); older hours keep the old zone's hour boundaries (a difference of the zones' offset at day edges).
- **Ad broadcasts and channel posts aren't charted** on the Statistics page: their reach and links are on each order.
- **Raw SQL is outside the bot limits.** The EF query filters fence every bot-owned table for limited members, but a
  new raw query has to apply `BotScope.Effective(bot)` itself, as the Overview and Statistics do.
- **Invites aren't e-mailed** (there's no mail server): the owner passes the link on. The audit log is never pruned.
- **Audit entries from before phase 11** show roles and states as numbers in their details; new ones use names.

## Not done yet, or waiting on Ramin

- **Live tests, all waiting on the VPN** (start `sponsorbot-api-live`, then):
  - *Phase 3, content:* in the panel, Content → "Invite an uploader to @Upfork_sponser_bot"; open the link in Telegram
    and tap Start; send the bot a short video; it answers with the link and a post.
  - *Phase 4, the gate:* Channels → Add a channel → `@upfork_sponsor` (both bots are admins there). From a Telegram
    account that is **not** in the channel, open the content link: the gate lists Upfork Sponsor. Tap "I've joined"
    before joining (a pop-up), join, tap again: the gate disappears and the video arrives.
  - *Phase 5, a campaign:* Campaigns → New campaign → `@upfork_sponsor`, a target of 3. Join through the gate from a
    second account: the campaign shows 1 join "through its invite link", and the report link opens without signing
    in. Leave the channel: "Left again" goes to 1.
- **Rotate the two test tokens.** Both appeared in a dev log before `d19801f`. Ramin should `/revoke` them in
  @BotFather and paste the new ones on each bot's page under "Replace the token"; this also tests that feature live.
- **The server test is done and gone.** On 2026-10-10 the release ran on the UpFork server under
  `sponsorbot-test.upfork.dev` (plan.md, phase 12), and was then removed: the DNS record, the nginx file, Docker with
  its firewall rules, and the test's folders; the server was compared with a snapshot taken before. The WSL distro
  `sponsorbot-test` was unregistered too.
- **Phase 7's conversation hasn't met the real Telegram.** Live test (VPN on, `sponsorbot-api-live`): put a card on
  sale for @Upfork_sponser_bot with a slot, then from a second account send `/ads`, order it through every step with a
  photo, send it, and approve or reject it in the panel; check `/orders` and the menu.
- **Phase 8 hasn't met the real Telegram or a real payment.** Live test (VPN on, `sponsorbot-api-live`): on Payments,
  set Nile, a Nile wallet address and the TronGrid key from `tron_api.txt`, and "Test TronGrid"; order a post from a
  second account, approve it, pay test USDT from a Nile wallet (test USDT from nileex.io) and send the hash to the bot;
  check the order books, then that the post goes up, pins and comes down on time. The TronGrid client itself was
  already run read-only against the real Nile testnet.
- **Phase 10 hasn't met the real Telegram.** Live test (VPN on, `sponsorbot-api-live`): a broadcast with a picture and
  a button to both bots, sent to your own accounts (a segment by source tag, or a test first); pause and resume it;
  ban your second account and /start the bot from it; post a content to @upfork_sponsor with pin on, and check the
  Watch button opens it with the tag.
- **Try two-step sign-in with your phone.** The tests and the headless run computed the codes themselves; scan the QR
  code once with Google Authenticator (Settings → Two-step sign-in on the demo panel), sign out and in with a code and
  then with a recovery code, and turn it off again: the scripts sign in to the dev owner with a password alone.
- **Phase 9 hasn't met the real Telegram.** Live test (VPN on, `sponsorbot-api-live`): open a content link from a
  second account, go through the gate, and check that Statistics counts the open, the gate, the pass, the join and the
  delivery within seconds (they're read live until the hour is rolled up), under the link's source tag.
- **The listing** (`LISTING.md`): upload `dist/sponsor-bot-1.0.0.zip`, `dist/sponsor-bot-tour.mp4` as the cover video
  and pictures from `dist/screenshots/` (`dist/` isn't in git: `bash scripts/release.sh` remakes the ZIP; the
  screenshots and video were made from the demo database with headless Chrome and need the check servers to remake).
- **Product decisions for Ramin:**
  - the name on upfork.dev ("Sponsor Bot" is the working name);
  - the price and plan;
  - refunds stay by hand (built that way: the owner sends them and marks them refunded); say if they should ever be
    automatic;
  - whether the sponsor's report should show "behind pace" (it does now: honest, but some owners may prefer not).

## Running it

| What | How |
| --- | --- |
| Ramin's launcher | `C:\Ramin\upfork-sponsor-bot\start-sponsor-bot-demo.cmd` (demo database, fake Telegram) or `start-sponsor-bot-live.cmd` (real Telegram, VPN on): the database, then the API and the panel in windows of their own, then the browser on :4700. Outside the repo, next to `secrets\` |
| Dev database | `pwsh scripts/dev-db.ps1`: PostgreSQL 18 on port 5434, data in `C:\Ramin\upfork-sponsor-bot\dev-db` |
| API, fake Telegram | launch config `sponsorbot-api` (port 5470): simulated visitors, demo tokens in the connect dialog |
| API, fake Telegram, demo data | launch config `sponsorbot-api-demo`: the `sponsorbot_demo` database, seeded with two demo bots, channels, gate history, five campaigns and the ad shop (cards, patterns, blocks, bookings) |
| API, real Telegram | launch config `sponsorbot-api-live`: needs Ramin's system-wide VPN (X-VPN) on, because Telegram is blocked from Iran |
| Panel | launch config `sponsorbot-panel` (port 4700), proxies `/api` to 5470. If another session's `next dev` already holds 4700 and its CSS looks stale, build and serve a copy: `npm --prefix panel run build`, then `npx next start -p 4710` in `panel` (same `/api` proxy) |
| Panel sign-in | Demo database: `C:\Ramin\upfork-sponsor-bot\secrets\dev-owner.json`, outside the repo. Both databases: `demo` / `demo`, an owner written by SQL because the app requires 10 characters (local only). On 2026-10-10 the main database was emptied for Ramin's step-by-step live test: only `demo` and the workspace ("Upfork Sponsor", Asia/Tehran) are left, no bots |
| Sponsor report | `http://localhost:4700/r/<token>`, no sign-in; the link is on each campaign's page |
| Test bots and TronGrid key | `C:\Ramin\upfork-sponsor-bot\telegram_bot.txt` and `tron_api.txt`, outside the repo. Never print them. |

The main dev database holds only the two real test bots in polling mode and Ramin's own /start; keep fake traffic out
of it (use the demo launch config for screenshots).

### The demo database (moved here from development.md, which now ships in the ZIP)

- `sponsorbot-api-demo` (and `sponsorbot-api-check` on :5480, with `sponsorbot-panel-check`, a built panel on :4710)
  run the host with the fake Telegram on `sponsorbot_demo`, so screenshots and click-throughs never add made-up
  visitors to the main dev database. The dev owner account (`secrets/dev-owner.json`) signs in to both; keep two-step
  sign-in off on it (scripts sign in with the password alone).
- Its channels were added before the fake's channel ids came from their names, so their ids are random; since phase 12
  the host tells the fake every channel the database knows (id, username, title) when it starts, so they stay
  healthy across restarts. Before that fix every demo channel had gone "Gone" and five campaigns had paused; Check
  again brought them back (2026-10-10).
- The ad shop (rate cards, patterns, blocks, reservations) was seeded through the API; the orders (#1002–#1008) were
  written straight into `ad_orders` and `ad_bookings`, with pictures in `ad_order_media`, because nothing outside the
  host can send updates to the in-process fake. Payments, refunds and runs (#1003, #1005, #1007, #1008) were written by
  SQL with made-up hashes and a made-up Nile address; its payment settings have no key.
- A month of made-up activity was added on 2026-10-10 (about 2,300 people with ids from 7000000001, nine more pieces of
  content, 3,600 deliveries and their events), and a test broadcast ("Weekend picks", 4,814 people) was sent through
  the fake. Fake-traffic spikes put 3,000+ "new people today" on some days.
- To start it over, drop and recreate `sponsorbot_demo` and sign up again with the dev owner's account.
- The load test uses its own database, `sponsorbot_load` (`scripts/load-test.ps1 -Fresh` recreates it). The demo database has a few duplicate channel rows from before the
fake's channel ids became stable; drop and recreate it if they get in the way. The launch configs live in the UpFork
repo's `.claude/launch.json` (feat/next).

## Lessons so far

- **EF formats raw SQL**: `SqlQueryRaw`/`ExecuteSqlRaw` run it through `string.Format`, so a regex's `{6,16}` in the SQL
  silently became a parameter name (no error, no matches). Keep braces out of raw SQL, or double them.
- **`IsModified = false` puts the old value back**: after adding to a count in SQL, set the property's `OriginalValue`
  to the new value instead, or the entity reads 0 again.
- **A height-capped CSS grid squashes `overflow-hidden` children** to nothing (their minimum size is 0): scroll an
  outer block and put the grid inside it.
- **Telegram slow-downs make good pause tests**: `FakeTelegram.FailNext(..., 429, retryAfter: 3)` keeps queued
  messages pending for three seconds, long enough to pause and see them held.

- **EF's SQL-injection analyzer (EF1002) is an error here** (warnings are errors): SQL put together from code constants
  goes in a `static readonly string` first and is passed by name; anything a request carries stays a parameter.
- **`date_trunc('hour', at, zone)`** (PostgreSQL 16+) gives the workspace's hours; with half-hour zones they start at
  :30 UTC, and `HourStart` in C# must agree (now minus the local minutes and seconds).
- **A test that moves the clock 100 days** outlives the session cookie: sign in again before calling the API.
- **Usernames in CSV go without the @**: a formula guard that prefixes `'` to cells starting with `@` would otherwise
  show `'@name` in every spreadsheet.

- **Tests while the API runs:** a running host locks its DLLs. Stop it, or build the tests elsewhere:
  `dotnet test backend/SponsorBot.slnx --artifacts-path <scratch folder>`.
- **Frozen test clocks:** every row made in a test shares one timestamp, so "the newest" isn't a way to find
  something; look it up by what makes it unique (a file id, a name).
- **Desktop screenshots:** the preview pane is only 640 px wide, and emulating a larger size just crops it. Use
  headless Chrome through `puppeteer-core` from `C:\Ramin\irinlayer\irinlayer\builder\node_modules`, at 1440 px and
  390 px, light and dark. Full-page shots leave scroll-in (`Reveal`) cells blank below the fold; that isn't a bug. In
  Git Bash set `MSYS_NO_PATHCONV=1`, or "/" arguments turn into Windows paths.
- **Shell quoting:** bash heredocs that contain apostrophes, or `\n` inside Python strings, can break the tool's
  shell. Write edits as a Python script with the file tool, then run it.
- **Raw SQL with `unnest`:** `FROM gates, unnest(...) AS id` makes `id` ambiguous; name the column
  (`AS m(channel_id)`). Counting "insert or update" in one statement: `RETURNING (xmax = 0)` is true for inserts.
- **Telegram from Iran:** blocked without the VPN. The UpFork server has `AllowTcpForwarding no` on purpose, so don't
  tunnel through it; one-off read-only checks over `ssh upfork` are fine. TronGrid answers directly from Iran.
- **Security, already fixed:** HttpClient's default logging wrote Bot API URLs, and with them tokens, to the log. The
  Telegram client has `RemoveAllLoggers()`, and a test fails if a token reaches any log line. Keep both when adding
  HTTP clients for Telegram. Public pages (the sponsor report) go through a rate limit and never show bots or prices.
- **Calendar holds inside a bot update**: the update is one transaction, so `AdCalendar` runs holds and releases
  behind a savepoint there (`AtomicallyAsync`); a failed hold rolls back alone and the update goes on to explain.
- **Escaping for Telegram's HTML**: `MessageTexts.Escape` (only `& < > "`). `WebUtility.HtmlEncode` turned `·` and `é`
  into `&#183;` and `&#233;`.
- **JSON names that differ only by case collide**: a record with `UserName` and `Username` made System.Text.Json
  throw (a 500). The order row calls the advertiser's name `Name`.
- **Bot conversation tests**: wait for the queued update's own id to be handled (`inbox.update_id`, status Done), not
  for an empty inbox, which is empty before the poller even fetched it. And look orders up by `Number`, never by
  "newest" (the test clock is frozen).
- **psql from scripts**: pass `PGPASSWORD` and `-w` (or it waits for a password forever), and feed long SQL through
  stdin (`-f -`): a command line has a length limit.
- **Raw interpolated strings and SQL braces**: in `$"""…"""` a literal `{{` isn't allowed as content; write
  `ARRAY['chat_id']` instead of `'{chat_id}'` for a JSON path.
- **`System` inside `SponsorBot.Host.Features`** resolves to the `Features.System` namespace: write
  `global::System.Security…` there.
- **A test that compares times must use the app's clock**: an endpoint that took `DateTimeOffset.UtcNow` disagreed with
  the frozen test clock. Inject `TimeProvider` everywhere.
- **Uploading a file through the outbox**: a payload field `{"attach": base64, "name": …}` (`TelegramApi.Attachment`)
  makes the client send multipart form data; the fake reads it back as JSON (`{"uploaded": name, "bytes": n}`).
- **Another session's `next dev` can serve stale Tailwind CSS**: new arbitrary classes were missing on :4700. For
  screenshots, `npm run build` then `npx next start -p 4710` (it proxies `/api` to 5470 the same way), and check there.
- **Grids with a tall left cell**: put the right-hand cells in a column of their own
  (`flex flex-col gap-px bg-border [&>*:last-child]:flex-1`) instead of a row span, so no grey shows under them.
- **The panel's lint is React Compiler aware:** `Date.now()` in a render is refused (`react-hooks/purity`); pass a `now`
  from a `useNow()` state instead.
- **Phones and nested grids:** a CSS grid without explicit columns sizes to its content, so one wide segmented control
  or badge pushes a dialog past a 390 px screen. Give dialog grids `grid-cols-[minmax(0,1fr)]` and let wide segmented
  controls scroll sideways.
- **Hairline grids (`gap-px bg-border`) show grey through anything see-through**: give cells solid colours (`bg-muted`,
  not `bg-muted/35`), and finish uneven last rows with filler cells. And `cn()` (tailwind-merge) takes `bg-hatch` for a
  colour: `cn("bg-background bg-hatch")` drops the background, so put the hatch on an inner element.
- **Buttons centre their content vertically**: a tall absolutely positioned `<button>` (a block on the week grid) needs
  `flex flex-col justify-start` to put its label at the top.
- **Headless drag tests** have to happen inside the visible part of a scrolling grid (scroll it into view first), and
  must not start on an existing slot, which takes the click.
- **A time-limited data protector checks the machine's clock**, not `TimeProvider`: tests on a frozen clock can't
  expire it, and a frozen clock behind real time expires it at once. Put the expiry in the protected text and check it
  against the app's clock (the two-step challenge does).
- **The fake Telegram stamps updates with the real date**: a test that counts by day, on the frozen test clock, must
  pass `at: api.Clock.GetUtcNow()` to `Updates.Start` and friends.
- **Radix menus open on pointer events**: in headless runs click the trigger with puppeteer's `click`, not
  `element.click()` in the page.
- **`HttpContent.ReadAsStringAsync` drops the byte order mark**: read a CSV's bytes to check it's there.
- **GNU tar in Git Bash takes `C:` for a host name** ("Cannot connect to C:"): give it relative paths.
- **Wide tables on phones**: fold secondary columns into the first cell below `sm` (the Team and Audit pages do), or
  the actions end up off screen.
- **Load tests on a laptop**: measure after a warm-up (the first minute of a .NET process recompiles hot code, about
  0.8 cores a process), and count CPU per process and for PostgreSQL apart; `pg_stat_statements` (restart the dev
  cluster with `-o "-c shared_preload_libraries=pg_stat_statements"`) and sampling `pg_stat_activity` every 2 s found
  every bottleneck in phase 12. A thread-time trace (dotnet-trace's only profile on Windows) mostly shows idle threads;
  `dotnet-counters` (JIT time, compiled methods) was what showed the warm-up.
- **PostgreSQL under concurrency**: transactions that `NOTIFY` commit one at a time (gather notifications); a foreign
  key check share-locks the parent row until the transaction ends, so long transactions on one hot row (a bot, a
  popular content) pile up multixacts (make the key deferrable); `FOR UPDATE SKIP LOCKED` only rechecks the
  conditions written in that same step, so recheck the status there or two workers take the same row; an ordered
  `LIMIT` over a partial index only stops early if nothing (a join, an OR) makes the planner sort first.
- **Git for Windows writes CRLF into `git archive`** for text files without an explicit `eol`, even with autocrlf off
  (`core.eol` is native): `release.sh` passes `-c core.eol=lf`. And Git Bash's `grep` doesn't see `\r`: count with
  `tr -cd '\r' | wc -c`.
- **WSL as a Docker test bench**: `wsl --install Ubuntu-24.04 --name sponsorbot-test --no-launch` gives a distro where
  `-u root` needs no password (the everyday Ubuntu needs one); `get.docker.com` installs Docker there. WSL's service
  wedged once after heavy use (`wsl --shutdown` hung, needs an administrator or a restart). Image downloads through
  the VPN (~100 KB/s, long downloads cut off) made it impractical for building.
- **Testing on a server that already runs something** (how the UpFork server stayed untouched): Docker publishes ports
  past ufw, so `/etc/docker/daemon.json` had `"ip": "127.0.0.1"` before Docker's first start; `"cgroup-parent"` plus a
  `Slice=` drop-in for docker and containerd put dockerd, the containers and the image builds in one capped slice
  (`CPUQuota=300%`, `MemoryMax=6G`); `COMPOSE_FILE=docker-compose.yml:<override>` in `deploy/.env` adds an override
  to every compose command and survives `update.sh` (a `docker-compose.override.yml` in `deploy/` would not: the
  update replaces the folder); a `ufw` stand-in early on `PATH` kept the installer's `ufw allow`; and
  `NEEDRESTART_SUSPEND=1` kept apt from restarting services. Purging Docker leaves its iptables chains, empty `nat`
  and `raw` tables, `docker0`, `ip_forward=1`, `/run/runc` and the `docker` group: remove them by hand and compare with
  a snapshot taken before.
- **Live latency:** a cold TLS connection to Telegram costs ~2.5 s through the VPN. Senders warm up with `getMe`, and
  connections stay open for 15 minutes.
