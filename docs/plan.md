# Sponsor Bot: the plan

Written 2026-10-09. This is a Telegram "uploader" bot (ربات آپلودر) with a web admin panel, sold on upfork.dev as a
full-stack project. The buyer installs it on their own server and pastes their own bot tokens into the panel. We test
with our own tokens and ship with none. The build runs in **10 phases, one per session**, starting with phase 1.

## Where it stands (2026-10-09)

| Phase | What                                                              | State   | Commit |
| ----- | ----------------------------------------------------------------- | ------- | ------ |
| 0     | Repo, README, this plan                                           | Done    |        |
| 1     | Foundation: solution, database, docker compose, panel shell, login | Next   |        |
| 2     | Bots: setup wizard, tokens, webhook/polling intake, bot users      |         |        |
| 3     | Content: upload through Telegram, deep links, delivery, timed views |        |        |
| 4     | The forced-join gate                                               |         |        |
| 5     | Campaigns: the full sponsor and ads desk                           |         |        |
| 6     | Statistics: events, rollups, dashboards, exports                   |         |        |
| 7     | Users, broadcasts and channel posts                                |         |        |
| 8     | Team and security: roles, 2FA, audit log, backups                  |         |        |
| 9     | Scale and ship: load test, installer, live test, release ZIP, listing |      |        |

## What the product does

1. The owner of a channel posts something like "to watch this film, tap «مشاهده»". The button is a deep link:
   `https://t.me/<bot>?start=<code>`.
2. The user lands in the bot. If they are already in every required channel, the bot sends the content at once.
3. Otherwise the bot sends one message with a «عضویت» button for each channel they still need to join and a final
   «عضو شدم» button.
4. When they tap «عضو شدم», the bot checks again. Channels they have joined drop off the message. When none are left,
   the bot deletes the gate message and sends the content.
5. The content stays for good, or it is deleted after a set time (the "timed view").
6. The owner makes money by selling the sponsor slots in step 3. The panel runs those sales: caps, schedules, prices,
   per-sponsor reports, and proof the joins were real.

## Decisions (Ramin, 2026-10-09)

- **Own repo**: `myclover-win/upfork-sponsor-bot`, private. Not a folder in upfork-products.
- **The buyer brings the tokens.** Nothing secret ships. Tokens go in through the panel, never a config file.
- **Multi-bot**: one install runs any number of bots from one panel, each with its own content, sponsors, texts and
  stats, plus combined stats.
- **Full ads desk** (phase 5): campaigns with join caps, start and end dates, price, priority, targeting, automatic
  finish, attribution through the sponsor's own invite link, leave tracking, and a shareable report for each sponsor.
- **Self-hosted**. No phone-home and no licence server unless Ramin decides otherwise before phase 9.

Still open, to settle before the phase that needs them:

- The product's visible name on upfork.dev and in the panel (before phase 9; "Sponsor Bot" is the working name).
- Panel languages: assumed **Persian (RTL) first, plus English**. Bot texts are fully editable per bot either way.
- Price and plan on upfork.dev.

## Telegram facts that shape the design

- **The bot must be an admin of every sponsor channel.** `getChatMember` only reliably answers for other users when the
  bot is an administrator. Adding a sponsor therefore means "add the bot as admin with the *invite users* right". The
  panel checks this when the sponsor is added and keeps checking afterwards.
- **Attribution comes from invite links.** For each campaign the bot creates its own named invite link with
  `createChatInviteLink`. With `chat_member` in `allowed_updates`, every join and leave in that channel reaches the
  bot, and the update carries the invite link that was used. That is how a join is credited to a campaign, and how
  "joined, took the film, left an hour later" gets counted.
- **File size is not a limit.** Files are never uploaded through the Bot API, which caps uploads at 50 MB. An admin
  sends the file to the bot (or posts it in a private storage channel) from a normal Telegram app, and the bot keeps
  the `file_id` and the message reference. Delivery uses `copyMessage`, which has no size limit, with
  `protect_content` so the file can't be forwarded or saved.
- **Timed views last up to 48 hours.** A bot can only delete messages younger than 48 hours, so that is the longest
  timed view the panel allows.
- **Deep link payloads** are at most 64 characters of `A-Z a-z 0-9 _ -`. Codes stay short. A source tag can ride
  along (`<code>-<src>`) so the stats can tell which channel post a visit came from.
- **Rate limits.** Roughly 30 messages a second per bot overall and about 1 a second to the same chat. Every send goes
  through a per-bot queue with a token bucket. Broadcasts never starve gate replies: replies have priority.
- **The bot server must run outside Iran**, because `api.telegram.org` is blocked there. The install guide says so on
  its first page.

## Architecture

```
Telegram ──webhook──▶ Api ──▶ Redis stream "updates:<bot>" ──▶ Worker(s) ──▶ send queue ──▶ Telegram
                       │                                          │
Panel (Next.js) ──REST─┘                                          ├─▶ PostgreSQL (state, events)
                                                                  └─▶ Redis (cache, locks, rate limits)
```

- **Backend: ASP.NET Core on .NET 10**, the same stack as UpFork, with EF Core and Npgsql.
  - `SponsorBot.Api`: the panel's REST API and the webhook endpoint `/tg/{botId}`. The webhook checks
    `X-Telegram-Bot-Api-Secret-Token`, drops duplicate `update_id`s, pushes the raw update to Redis and answers
    200 within milliseconds. Telegram never waits on business logic.
  - `SponsorBot.Worker`: reads the update streams through consumer groups, runs the bot logic, the send queues, timed
    deletions, campaign watchdogs, stats rollups and broadcasts. Any number of workers can run side by side.
  - `SponsorBot.Core` (domain and bot logic), `SponsorBot.Data` (EF Core, migrations), `SponsorBot.Telegram` (client,
    fake server for tests).
  - A single image with a `--role api|worker|all` switch. Small installs run `all` in one container, large ones split.
- **Long polling** as a fallback for installs without a domain, and for development. It is chosen per bot in the
  panel and feeds the same Redis stream.
- **PostgreSQL** holds the state. The `events` table is partitioned by month.
- **Redis** holds the update streams, send queues, membership cache, rate-limit buckets and locks.
- **Panel: Next.js 16 + React 19 + Tailwind 4**, the same versions as UpFork. RTL-first, light/dark/auto, wide pages,
  themed dropdowns (never a native select), clickable table rows, menus that close on an outside click.
- **Deploy: docker compose** with postgres, redis, api, worker, panel and Caddy (automatic HTTPS for the webhook). One
  `install.sh` for Ubuntu asks for the domain, generates every secret and starts the stack.
- **Tokens** are encrypted at rest with ASP.NET Data Protection, using a key ring on a mounted volume. The panel only
  ever shows the last 4 characters.

## Data model (first draft, fixed in phase 1)

- `panel_users`, `audit_log`
- `bots`: Telegram id, username, encrypted token, webhook secret, mode (webhook/polling), status, settings and texts
  (`jsonb`)
- `bot_admins`: Telegram user ids allowed to upload content to a bot
- `tg_users`: one row per bot × Telegram user, with first seen, last seen, blocked at (from `my_chat_member`),
  language and first source
- `content` (code, title, category, view mode, view seconds, protect, expiry, active) and `content_items` (the
  files and messages in a pack, in order)
- `channels`: the buyer's own required channels and sponsor channels, plus the bot's admin status and when it was
  last checked
- `campaigns`: channel, target joins, joins so far, start, end, price, currency, priority, status, invite link,
  report token, targeting (bots, categories)
- `memberships`: channel × user, with joined at, the campaign credited, and left at
- `deliveries`: what was sent to whom, the message ids, and when to delete them
- `events` (start, gate shown, check failed, check passed, delivered, joined, left, blocked, …), partitioned by
  month, plus `stats_hourly` rollups
- `broadcasts` and their progress

## The phases

Each phase ends with: build green, tests green, migration added if the schema changed, committed and pushed to
`main`. Each phase is one session. Live tests use our own tokens, kept outside the repo in `secrets/` (ignored by git).

### Phase 1: Foundation

- The .NET 10 solution with the projects above, `Directory.Build.props`, nullable on, warnings as errors.
- The EF Core model and the first migration for the tables above, with the monthly `events` partitioning.
- `docker-compose.dev.yml` with postgres and redis for development.
- The Next.js panel shell: layout with a side menu, RTL, the fa/en switch, light/dark/auto, a typed API client.
- First-run setup: when there are no users, the panel asks for the owner's account. After that, normal sign-in with
  an httpOnly cookie session.
- `/health` for the API and the worker. The test project uses xUnit.
- **Done when** `docker compose up` gives a running panel where the owner can sign in, and the tests pass.

### Phase 2: Bots

- Add a bot by pasting its token. The panel calls `getMe`, shows the bot's name and photo, stores the token encrypted,
  and sets the webhook with a secret and the right `allowed_updates` (including `chat_member` and `my_chat_member`).
- Webhook intake: secret check, `update_id` dedupe, push to Redis. Polling intake for bots set to polling.
- The worker's consumer loop, with retries and a dead-letter stream.
- `tg_users`: recorded on `/start`, marked blocked or unblocked from `my_chat_member`.
- **A fake Bot API server** (`SponsorBot.Telegram.Fake`) that implements the methods we use, so every later phase is
  tested without real tokens.
- Bot list and bot detail pages: status, webhook health, last update, pause and resume, remove.

### Phase 3: Content

- Bot admins (listed by Telegram user id) send files, albums or text to the bot in a private chat. The bot saves them
  as content and replies with the deep link and a ready-made channel post.
- Packs: several files under one code (a series, a course), delivered in order.
- Delivery with `copyMessage` and `protect_content` (on by default). The timed view schedules a deletion (at most 48
  hours, worker-driven, survives restarts) and sends a "this will be deleted in N minutes" note, whose text is
  editable.
- The panel's content library: search, filters, edit title, category, view mode, expiry and active, copy the link,
  generate the post text.

### Phase 4: The gate

- Channels: add one by `@username`, an invite link or a forwarded post. The panel checks the bot is an admin with the
  *invite users* right and shows exactly what is missing if it isn't.
- The gate flow from "What the product does": skip it when everything is already joined, show only the missing
  channels, «عضو شدم» re-checks, the message updates in place, then delete and deliver.
- Membership cache in Redis (positive results only, minutes, configurable), so pressing «عضو شدم» repeatedly is cheap.
- How many sponsors show at once (for example at most 4) and the rotation order.
- Every bot text is editable per bot, with variables (`{first_name}`, `{title}`, …) and a live preview.
- Optional re-gate: anyone who left a sponsor after taking content must join again on their next request.

### Phase 5: Campaigns (the ads desk)

- A campaign is a sponsor channel plus target joins, start and end, price and currency, priority, and targeting
  (which bots, which content categories).
- Each campaign gets its own invite link (`createChatInviteLink`, named after the campaign). Joins through that link
  are credited to it from `chat_member` updates, and leaves are recorded too.
- Automatic finish when the target or the end date is reached. Scheduled campaigns start by themselves.
- Watchdog: if the bot loses admin rights or the channel disappears, the campaign pauses and the panel raises an
  alert.
- The sponsor report: a private link (token, no sign-in) that shows the sponsor's joins over time, how many stayed
  after 1 and 7 days, and progress to the target. Owners send it to the people who buy ads.
- Campaign list with progress bars, revenue so far, and duplicate, pause and stop.

### Phase 6: Statistics

- An events pipeline: the worker writes events in batches and an hourly job rolls them up.
- Dashboard for all bots or one bot, over any date range:
  - users: total, new, daily/weekly/monthly active, blocked;
  - the funnel: start → gate shown → all joined → delivered;
  - per campaign: joins, cost per join, retention;
  - per content: requests and deliveries, top items;
  - sources (the `-src` tag);
  - an hour × weekday heatmap.
- Charts that read as one system in both themes. CSV export from every table.

### Phase 7: Users, broadcasts, channel posts

- Users: search, profile (sources, content taken, channels joined), ban and unban.
- Broadcast: compose (text, media, buttons), preview, send to all users or a segment, a throttled send queue that
  yields to gate replies, live progress, pause, cancel, schedule. Blocked users are marked as they are found.
- Channel posts: publish a post with the «مشاهده» button straight to one of the owner's own channels where the bot is
  an admin, now or on a schedule.

### Phase 8: Team and security

- Roles: owner, admin, operator (content only), viewer (stats only), each optionally limited to some bots.
- TOTP two-step sign-in with recovery codes. An audit log of every change.
- Rate limits on sign-in and the API. Security headers on the panel.
- Backups: a nightly `pg_dump` with rotation, plus a restore guide.

### Phase 9: Scale and ship

- A load test against the fake Bot API: a sustained update rate (target: 200 updates a second on a 4-core VPS), two
  workers, per-bot send limits that hold across workers, measured and written down.
- `install.sh` and Caddy for HTTPS, an update script, and the install guide in Persian and English (server outside
  Iran, BotFather steps, making the bot a channel admin).
- A live end-to-end test with our own tokens and test channels, the whole flow on a real phone.
- The release: a tokenless ZIP under 95 MB, screenshots, a short video, and `LISTING.md` for upfork.dev.

## After the plan

Ideas that wait until the product is listed: per-sponsor self-service ordering and payment, paid broadcasts
(`allow_paid_broadcast`), a hosted demo panel with seeded data for the listing, and a referral system for bot users.
