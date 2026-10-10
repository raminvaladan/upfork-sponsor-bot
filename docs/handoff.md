# Handoff

Where the build stands and how to pick it up. Updated at the end of each session. The plan itself, with every phase's
details and what each delivered, is in [plan.md](plan.md).

## State on 2026-10-10 (end of the fifth session)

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
| 8     | Ad shop 3: TRON payments and running the ads      | **Next**                 |           |
| 9–12  | Statistics, users and broadcasts, team and security, scale and ship | To do |   |

The backend has 231 tests, all passing. The panel passes `tsc`, ESLint and `next build`.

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

## What's left

| Phase | What | In short |
| ----- | ---- | -------- |
| 8 | Ad shop 3: TRON payments and running ads | Payment settings (address, TronGrid key, network, windows); TXID checks; partial payments with 48 h; expiry and "refund due"; the run queue (posts on time, pins, deletions, gate sponsorships as campaigns, broadcasts); reports to advertisers; revenue |
| 9 | Statistics | Events and hourly roll-ups; the dashboard (users, gate funnel, campaigns, content, sources, ad revenue, heatmap); CSV export |
| 10 | Users, broadcasts, channel posts | User search and profiles, ban; broadcasts with segments, throttling, progress, schedule; posting to the owner's channels |
| 11 | Team and security | Roles limited to bots, two-step sign-in, the audit log page, API rate limits and headers, sessions, nightly backups |
| 12 | Scale and ship | Load test on the fake Telegram, `install.sh`, Caddy, update script, install guide, a live end-to-end test with a Nile payment, the tokenless ZIP under 95 MB, screenshots, a video and `LISTING.md` |

## Start the next session here

Open a session in `C:\Ramin\upfork-sponsor-bot\upfork-sponsor-bot` and say "phase 8". Before writing code:

1. Read the phase 8 section of [plan.md](plan.md), then the "What phase 8 needs to know" list below.
2. Start the dev database with `pwsh scripts/dev-db.ps1`. It isn't a service and stops when the laptop restarts.
3. Run the backend tests once, to confirm the base is green.

### What phase 8 needs to know (learned so far)

- **Approval is where payment starts.** `AdOrderService.ApproveAsync` moves the order to `Payment` and its bookings to
  `BookingState.Payment` with no hold time. Phase 8 adds the payment window there: set the bookings' `HoldUntil`
  (`AdCalendar.SetOrderStateAsync(orderId, state, holdUntil)`), keep a deadline on the order, and send the payment
  message (address, amount, QR) after the approval text (`ads_approved` already says "The payment details follow
  here"). `RejectAsync` already works in `Payment` too (it frees the times).
- **The order clock** is `AdOrderService.TickAsync`, run by `AdShopClock` every 30 s before the calendar's own chores:
  payment deadlines (and the 48-hour partial window) belong there, next to review expiry. Bookings of orders are never
  released by the calendar's `ExpireHoldsAsync`; only orders release their own.
- **Statuses**: `OrderStatus` has `Paid` already; partial payments and "refund due" need new states (or flags) and
  their words for the advertiser (`ads_status_*` texts, plus the panel's labels in `lib/orders.ts`).
- **TXIDs arrive as messages**: the bot's `UpdateHandler` hands any message from someone with a draft to `AdDesk`;
  payment is after the draft (the order is in `Payment`), so a TXID needs its own route (for example "the person has an
  order in `Payment`, and the message looks like a 64-hex hash").
- **Running the ad**: `AdDesk.AdMessage(order, profile, chatId)` builds the exact Bot API call for a post or
  broadcast (photo or video with caption and entities, or text, with the link button); the run queue can send it to a
  channel's chat id. A sponsorship order carries the advertiser's channel (`ChannelChatId`, title, username) for
  `CampaignService.CreateAsync` (bots = the card's bots, start at the slot, end after the card's days or at its joins).
- **New bot texts** go in `MessageTexts` (keys `ads_*`), and into the panel's Messages page groups and preview
  (`components/bots/texts-view.tsx`: `groups`, `adButtonHosts`, `adScene`); new variables need a sample in
  `lib/telegram-html.tsx` and in `MessageTexts.Samples`.
- **Demo data**: `sponsorbot_demo` has orders #1002–#1007 (in review, awaiting payment, rejected, expired) written
  by SQL with made-up file ids; their pictures are kept in `ad_order_media`, so the panel shows them without Telegram.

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
- **Docker compose has never been run** (this laptop has no Docker). That's phase 12, on a server outside Iran, where
  webhooks get tested too.
- **Phase 7's conversation hasn't met the real Telegram.** Live test (VPN on, `sponsorbot-api-live`): put a card on
  sale for @Upfork_sponser_bot with a slot, then from a second account send `/ads`, order it through every step with a
  photo, send it, and approve or reject it in the panel; check `/orders` and the menu.
- **Pinning rights aren't checked.** Telegram's "Edit messages of others" right (needed to pin in a channel) isn't stored
  on channel rows yet, so a pinned-post card only says what the bot needs. Phase 8 (the run queue) should check it.
- **Product decisions for Ramin:**
  - the name on upfork.dev ("Sponsor Bot" is the working name);
  - the price and plan;
  - whether expired partial ad-shop payments are refunded by hand (the plan assumes yes);
  - whether the sponsor's report should show "behind pace" (it does now: honest, but some owners may prefer not).

## Running it

| What | How |
| --- | --- |
| Dev database | `pwsh scripts/dev-db.ps1`: PostgreSQL 18 on port 5434, data in `C:\Ramin\upfork-sponsor-bot\dev-db` |
| API, fake Telegram | launch config `sponsorbot-api` (port 5470): simulated visitors, demo tokens in the connect dialog |
| API, fake Telegram, demo data | launch config `sponsorbot-api-demo`: the `sponsorbot_demo` database, seeded with two demo bots, channels, gate history, five campaigns and the ad shop (cards, patterns, blocks, bookings) |
| API, real Telegram | launch config `sponsorbot-api-live`: needs Ramin's system-wide VPN (X-VPN) on, because Telegram is blocked from Iran |
| Panel | launch config `sponsorbot-panel` (port 4700), proxies `/api` to 5470 |
| Panel sign-in | `C:\Ramin\upfork-sponsor-bot\secrets\dev-owner.json`, outside the repo (the same account in both databases) |
| Sponsor report | `http://localhost:4700/r/<token>`, no sign-in; the link is on each campaign's page |
| Test bots and TronGrid key | `C:\Ramin\upfork-sponsor-bot\telegram_bot.txt` and `tron_api.txt`, outside the repo. Never print them. |

The main dev database holds only the two real test bots in polling mode and Ramin's own /start; keep fake traffic out
of it (use the demo launch config for screenshots). The demo database has a few duplicate channel rows from before the
fake's channel ids became stable; drop and recreate it if they get in the way. The launch configs live in the UpFork
repo's `.claude/launch.json` (feat/next).

## Lessons so far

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
- **Live latency:** a cold TLS connection to Telegram costs ~2.5 s through the VPN. Senders warm up with `getMe`, and
  connections stay open for 15 minutes.
