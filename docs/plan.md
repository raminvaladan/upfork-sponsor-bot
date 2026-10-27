# Sponsor Bot: the plan

First written 2026-10-09, rewritten the same day after Ramin added the ad shop, chose English for the whole project and
supplied the design direction. This is a Telegram "uploader" bot with a web admin panel, listed on upfork.dev (free, MIT) as a
full-stack project. Whoever installs it does so on their own server and pastes their own bot tokens and TronGrid key into the
panel. We test with our own and ship with none. The build runs in **13 phases, one per session**.

## Where it stands

| Phase | What                                                                     | State | Commit    |
| ----- | ------------------------------------------------------------------------ | ----- | --------- |
| 0     | Repo, README, this plan                                                  | Done  | `df7ed49` |
| 1     | Foundation and the design system                                         | Done  | `702758c` |
| 2     | Bots: tokens, update intake, bot users, a fake Telegram for tests        | Done  | `9bd8ce1` |
| 3     | Content: upload through Telegram, deep links, delivery, timed views      | Done  | `fd4a358` |
| 4     | Channels and the forced-join gate                                        | Done  | `99e4914` |
| 5     | Sponsor campaigns: caps, attribution, watchdog, sponsor reports          | Done  | `ab68840` |
| 6     | Ad shop 1: rate cards and the availability calendar                      | Done  | `f71243f` |
| 7     | Ad shop 2: ordering in the bot and the review queue                      | Done  | `c3b4eab` |
| 8     | Ad shop 3: TRON payments and running the ads                             | Done  | `c03b8cd`  |
| 9     | Statistics                                                               | Done  | `4c8b408` |
| 10    | Users, broadcasts and channel posts                                      | Done  | `a442731` |
| 11    | Team and security                                                        | Done  | `0c3e538` |
| 12    | Scale and ship                                                           | Done  | `7eecc9f` |

## What the product does

**The gate.** A channel post says something like "to watch this film, tap *Watch*". The button is a deep link,
`https://t.me/<bot>?start=<code>`. In the bot:

1. If the visitor is already in every required channel, the bot sends the content at once.
2. Otherwise it sends one message with a *Join* button for each channel still missing and a final *I've joined* button.
3. *I've joined* checks again. Channels they have joined drop off the message. When none are left, the bot deletes the
   gate message and sends the content.
4. The content stays for good, or it is deleted after a set time (a timed view).

**The money.** The owner earns by selling the sponsor slots in step 2, and by selling ads in their channels. Both are
sold two ways:

- **By hand** (phase 5): the owner makes a campaign in the panel for a sponsor they agreed with elsewhere.
- **Self-service, the ad shop** (phases 6–8): an advertiser opens the bot's ad shop, picks a rate card, hands over the
  ad (text, photo or video, destination link, and anything else the rate card asks for), picks free times in a
  calendar, and sends it for review. The owner approves it, or rejects it with a reason the bot passes on. Once
  approved, the bot shows the TRON wallet address and its QR code and gives a payment window, 15 minutes for example.
  The advertiser pays in USDT and sends the transaction hash. The system checks it with TronGrid. If the amount is
  short, they get 48 hours to send the rest. Once it's paid in full, the ad joins the run queue and runs on its own at
  the booked times.

## Decisions (Ramin, 2026-10-09)

- **Own repo**: `myclover-win/upfork-sponsor-bot`, private, built on this laptop at
  `C:\Ramin\upfork-sponsor-bot\upfork-sponsor-bot`.
- **English** everywhere: the panel, the code, the docs and the default bot texts. Every bot text stays editable, so
  owners can run their bots in any language. *Changed 2026-10-11:* the panel is becoming bilingual, English and
  Persian (right to left), each person choosing theirs; the code and the docs stay English. See
  [languages.md](languages.md).
- **Whoever installs it brings the secrets**: bot tokens and the TronGrid API key go in through the panel. Nothing secret ships.
- **Multi-bot**: one install runs any number of bots from one panel.
- **Full ads desk**, plus the self-service **ad shop** paid in USDT on TRON.
- **How many times one advertiser can book in one order is up to the owner**: from one slot up to every free slot.
- **Design**: the Vertex language from Ramin's prompt (`C:\Ramin\irinlayer\prompt.txt`), applied to an admin panel
  rather than a landing page. See "Design language" below. The UI has to be clean, clear, professional and striking.
  The availability calendar, for example, must be a modern, flexible, beautiful calendar.
- **Self-hosted**: no phone-home and no licence server.

Still open, for Ramin to settle before the phase that needs them:

- The product's name on upfork.dev and in the panel (before phase 12). "Sponsor Bot" is the working name.
- Price and plan on upfork.dev (before phase 12).
- Whether a partial payment that never completes is refunded automatically or by hand. Phase 8 built it **by hand**:
  the order shows "refund due", and the owner marks it refunded. Automatic refunds would need the bot to hold the
  wallet's private key, which it never does.

## Telegram and TRON facts that shape the design

- **The bot must be an admin of every sponsor channel.** `getChatMember` only reliably answers about other users when
  the bot is an administrator. Adding a sponsor therefore means "make the bot an admin with the *invite users*
  right", and the panel checks this when the sponsor is added and keeps checking afterwards. The same goes for an
  advertiser who buys a gate sponsorship in the ad shop: the bot asks them to add it as admin before the order can be
  sent for review.
- **Attribution comes from invite links.** For each campaign the bot creates its own named invite link
  (`createChatInviteLink`). With `chat_member` in `allowed_updates`, every join and leave in that channel reaches the
  bot, along with the invite link used. That is how a join is credited to a campaign, and how "joined, took the film,
  left an hour later" is counted.
- **File size is not a limit.** Files never pass through the Bot API's 50 MB upload. An admin sends the file to the bot
  from a normal Telegram app, the bot keeps the `file_id` and the message reference, and delivery uses `copyMessage`
  with `protect_content`.
- **Timed views and timed channel ads last at most 48 hours**, because a bot can only delete messages younger than that.
  Ads meant to stay longer are marked "stays" and are never deleted.
- **Deep link payloads** are at most 64 characters of `A-Z a-z 0-9 _ -`. Codes are short, and a source tag can follow
  them (`<code>-<src>`).
- **Rate limits**: about 30 messages a second per bot and about 1 a second to the same chat. All sends go through a
  per-bot queue. Gate replies outrank ad-shop messages, which outrank broadcasts.
- **The bot server has to run outside Iran**, where `api.telegram.org` is blocked. TronGrid is reachable from the same
  server.
- **TRON payments** are USDT (TRC-20) to the owner's own address. A transaction hash counts only if all of these hold:
  it succeeded, it is a transfer of the configured USDT contract, it went to the configured address, it happened after
  the order was approved, it has enough confirmations, and it hasn't been used before. Several hashes can add up to one
  order. The network (mainnet or the Nile testnet) is a setting, and the tests run on Nile. UpFork already verifies
  payments this way (`irinlayer/backend`), so phase 8 reuses that experience.

## Architecture

```
Telegram ──webhook──▶ Host (api) ──▶ inbox (PostgreSQL) ──▶ Host (worker) ──▶ per-bot send queue ──▶ Telegram
                       ▲                                       │
Panel (Next.js) ──/api─┘                                       ├──▶ TronGrid (payment checks)
                                                               └──▶ PostgreSQL (state, events, schedule)
```

- **Backend: ASP.NET Core on .NET 10**, EF Core 10 with Npgsql, the same stack as UpFork.
  - `SponsorBot.Host`: one executable with a `--role api|worker|all` switch. The **api** role serves the panel's REST
    API under `/api` and the webhook at `/tg/{botId}`. The webhook checks the secret header, writes the raw update to
    the inbox and answers at once, so Telegram never waits on business logic. The **worker** role runs the bot logic
    and every background job. Small installs run `all` in one container, and large ones run one api and several
    workers.
  - `SponsorBot.Core`: the domain and the bot logic, with no web or database dependencies.
  - `SponsorBot.Data`: EF Core, the configurations and the migrations. Migrations run at startup behind a PostgreSQL
    advisory lock, so several instances can start together.
  - `SponsorBot.Telegram`: the Bot API client, plus a **fake Telegram** (an in-process stand-in for the Bot API) so
    every phase is tested without real tokens; development can run on it too.
  - `SponsorBot.Tron` (phase 8): the TronGrid client, plus a fake for tests.
- **PostgreSQL only, no Redis.** Telegram caps each bot at about 30 messages a second, which PostgreSQL handles easily,
  so the work queues live in PostgreSQL:
  - the inbox and the job tables use `FOR UPDATE SKIP LOCKED`, and `LISTEN/NOTIFY` wakes the workers at once;
  - each bot's send queue is owned by exactly one worker at a time through a lease, so the per-bot rate limit holds
    without any shared counter;
  - the membership cache lives in each worker's memory.

  That leaves one moving part fewer for anyone to install and keep running. If phase 12's load test ever shows a need,
  the queue sits behind an interface, so Redis can be added then.
- **Long polling** is the fallback for installs without a domain, and it is what development uses. It is chosen per bot
  and feeds the same inbox.
- **Panel: Next.js 16, React 19, Tailwind CSS 4**, the same versions as UpFork, plus TanStack Query, Radix primitives,
  `motion`, `lucide-react` and `sonner`. It is a client-rendered admin app. The panel and the API share one origin
  (Next rewrites `/api` in development, Caddy routes it in production), so the session cookie is `SameSite=Strict`
  and `HttpOnly`, and there is no CORS.
- **Deploy: docker compose** with postgres, host (api), host (worker), panel and Caddy (automatic HTTPS for the
  webhook). One `install.sh` for Ubuntu asks for the domain, generates every secret and starts it all.
- **Secrets at rest** (bot tokens, the TronGrid key) are encrypted with ASP.NET Data Protection, using a key ring on a
  mounted volume. The panel only ever shows the last 4 characters.
- **Time**: everything is stored in UTC. The workspace has a time zone (chosen at setup), and the calendar, the
  schedules and the bot's messages use it.

## Design language

The panel takes the look of Ramin's Vertex prompt: the tokens, type, components and motion, not the landing page.

- **Palette.** Light: white background, `#0a0a0a` text, `#6b7280` muted text, `#ececec` hairlines, blue `#2563eb` for
  primary actions, links and charts, soft blue `#eff6ff` for tints, and green `#10b981` for success and progress. Dark:
  `#0a0a0a` background, `#111` cards, `#1f1f1f` hairlines, `#fafafa` text, `#a1a1aa` muted text. Light, dark and auto
  (follows the system).
- **Type.** Newsreader as the display serif (the open stand-in for Tiempos Headline) for page titles and big numbers,
  with very tight tracking and line height near 1. Geist for the UI and Geist Mono for codes, ids, hashes and
  amounts. The font files ship with the panel, nothing is fetched from Google.
- **Structure.**
  - Hairline rules instead of boxes: the content column has 1px rules on both sides from top to bottom.
  - Bento grids of cells split by 1px rules, with `+` crosshair marks at the outer corners.
  - Hatch dividers (45° hairline stripes) between major sections.
  - Very soft, low shadows, and only on floating things: menus, dialogs, the active card.
- **Components.**
  - Buttons: a black primary button (it turns white in dark mode), blue for approve and pay, ghost buttons that only
    show a border on hover.
  - Segmented controls with a white indicator that slides between options.
  - Dark tooltips with an arrow. Soft-blue badges with status dots.
  - Stat cells with a 1px accent bar down their left edge.
  - Segmented progress bars made of short dashes.
  - Mini calendar chips (a weekday strip over a big day number).
  - Blue line charts with a gradient fill that draw themselves in.
  - Monospace `[+]`/`[−]` disclosure markers. Skeletons while loading. Empty states that say what to do next.
- **Motion.** Small and purposeful: reveal on first view (fade, 16px rise, 4px blur clearing), sliding indicators,
  spring layout changes, a 1px hover lift on buttons. All of it is off under `prefers-reduced-motion`.
- **Ramin's standing rules.**
  - Wide pages without big side margins.
  - Themed dropdowns, never a native select.
  - Clickable table rows.
  - Menus close on an outside click.
  - Neutral placeholders.
  - No visible seams, box edges or abrupt motion.
  - Every state handled: loading, empty, error, partial.

## The phases

Each phase ends with: build green, tests green, a migration if the schema changed, the panel checked in the browser in
light and dark mode, and a commit pushed to `main`. Each phase is one session. Live tests use our own tokens and keys,
kept in `C:\Ramin\upfork-sponsor-bot\secrets\`, outside the repo.

### Phase 1: Foundation and the design system

- The .NET solution described above (`Host`, `Core`, `Data`, tests), central package versions, nullable on, warnings
  as errors.
- The first migration: panel users, workspace settings, the audit log.
- Auth:
  - First-run setup: workspace name, time zone, the owner's account.
  - Sign in and sign out with a cookie session.
  - Lockout after repeated failures and a rate limit on sign-in.
  - Changing the password signs out every other session.
- `/api/health` checks the database.
- The panel shell in the design language:
  - fonts and tokens; light, dark and auto;
  - a sidebar with every section the plan will build, and a top bar;
  - the core kit: buttons, fields, a searchable themed select, segmented control, badges, tooltip, dialog, sheet,
    toasts, table, stat cells, hatch divider, empty state, skeleton.
- Pages: setup, sign in, Overview (a getting-started checklist and the stat grid), Settings (workspace, account,
  security, appearance), and a UI kit page for reviewing the components.
- Docker files and `docker-compose.yml` written (checked for real in phase 12, since this laptop has no Docker). A
  script starts a local development PostgreSQL.

**Done 2026-10-09.** What phase 1 delivered beyond the list above, or differently:

- **Checks.** 45 backend tests: rules and naming, plus the auth flows against a real PostgreSQL (setup only once,
  every field error, sign-in and sign-out, lockout and its expiry, password change ending other sessions, e-mail change
  needing the password, reset-password). The panel passes `tsc`, ESLint and `next build`. Every page was checked in
  headless Chrome at 1440 px in light and dark, and at 390 px with no sideways scroll.
- **`/api/auth/me` answers `null` when nobody is signed in** instead of 401, so the browser console stays clean on
  every sign-in page.
- **A `reset-password <e-mail>` server command.** A self-hosted install has no e-mail to reset passwords with, so
  whoever runs the server prints a new one-off password with it. It also unlocks the account and ends every session.
- **The Overview** has a 24-hour "today" track under the workspace clock. Phase 6 puts booked slots on it.
- **The UI kit** is at `/ui-kit`, linked from Settings → Appearance. It is removed from the release build in
  phase 12.
- **Docker** files and `deploy/docker-compose.yml` with Caddy are written but not run yet: this laptop has no Docker.
  Phase 12 runs them on a real server. Caddy serves HTTP/1.1 and HTTP/2 only, because QUIC is dropped on many Iranian
  networks.
- `docs/development.md` explains how to run, test and migrate locally.

### Phase 2: Bots

- Add a bot by pasting its token. The panel calls `getMe`, shows the bot's name and photo, stores the token
  encrypted, and sets the webhook with a secret and the right `allowed_updates` (including `chat_member` and
  `my_chat_member`), or switches the bot to long polling.
- The inbox: webhook and polling intake, deduplicated by `update_id`, then processed by the workers with retries and a
  dead-letter state.
- Bot users: recorded on `/start`, and marked blocked or unblocked from `my_chat_member`.
- The fake Bot API server, used by every test from here on.
- The Bots pages: a list, then a detail page with status, webhook health, last update, pause and resume, remove.
- A bot switcher in the top bar. Each page shows all bots or one.

**Done 2026-10-09.** What phase 2 delivered beyond the list above, or differently:

- **The outbox and the per-bot sender, built now rather than later.** The architecture planned it, and the first
  reply needed it. Everything a bot says goes into `outbox`. The worker holding the bot's `send:{bot}` lease sends
  it:
  - at 25 messages a second at most, and 3 a second to any one chat;
  - interactive replies first;
  - waiting out Telegram's `retry_after`;
  - marking people blocked when Telegram says so.
- **The inbox keeps each person's updates in order.** One update per person at a time, any number of people in
  parallel, across any number of workers. Failures back off over 5 s, 30 s, 2 min, 10 min and 1 h, and are then set
  aside as dead. The bot's page can queue the dead ones again.
- **Leases.** `poll:{bot}` and `send:{bot}` are renewed every 10 s and expire after 30 s, so a dead worker's bots move
  to another one within half a minute.
- **The janitor** drops handled updates and sent messages after 3 days, and failures after 30.
- **The fake Telegram is also a development mode.** Telegram is blocked from Iran, and so from this laptop. With
  `Telegram:UseFake` the host answers every Bot API call itself. With `Telegram:FakeTraffic`, made-up visitors start
  each polling bot every few seconds. The connect dialog then offers "Use a demo token". Production refuses to start
  with the fake switched on.
- **`Telegram:Proxy`** (http or socks5) and **`Telegram:ApiBaseUrl`** (a self-hosted Bot API server) are settings.
  **`PublicUrl`** turns webhooks on; without it the panel offers long polling only and says why.
- **`bot_chats`** records every channel or group the bot is added to, with its admin rights (from `my_chat_member`).
  Phase 4's channel picker starts from this list, and the bot's page already shows it.
- **The Overview** shows real numbers: people and new people today, a "New people" chart per day in the workspace
  time zone (with hover values), and the second getting-started step ticks itself.
- **The bot switcher** in the top bar picks all bots or one, remembered in the browser.
- **Checks.** 81 backend tests, run twice in a row with no flakes. They cover:
  - connecting and its errors;
  - webhook secret and deduplication;
  - polling;
  - blocking and channel rights;
  - pause and resume;
  - a revoked token being replaced;
  - mode switches;
  - rate limits;
  - removal;
  - the Overview's day buckets.

  The panel was checked in headless Chrome at 1440 px light and dark and at 390 px, by connecting two demo bots
  through the dialog and watching visitors arrive.
- **Live test, 2026-10-09**, with Ramin's two test bots and the channel @upfork_sponsor, through a VPN:
  - both bots connected over the real Bot API with long polling;
  - each `/start` was recorded (name, username, language) and answered with the welcome;
  - updates were handled in 22–142 ms.

  It found two problems, both fixed and covered by tests:
  - **Bot tokens were being logged.** HttpClient's default logging writes every request URL, and the Bot API puts the
    token in it. The Telegram client now has no HTTP loggers (`d19801f`). A test fails if a token appears in any log
    line at any level.
  - **First replies took 3–6 s.** A cold TLS connection to Telegram costs ~2.5 s on that route. Senders now open
    their connection as they start, and connections stay open for 15 minutes of quiet (`f56ddcc`). A test holds
    update-to-reply under 0.9 s.

  Telegram doesn't report channels a bot was made admin of before it was connected, so phase 4 adds channels by
  @username with a live `getChatMember` check.

### Phase 3: Content

- Bot admins, listed by Telegram user id, send files, albums or text to the bot in a private chat. The bot saves them
  as content and replies with the deep link and a ready-made channel post.
- Packs: several files under one code, delivered in order.
- Delivery with `copyMessage` and `protect_content`. A timed view schedules a deletion (at most 48 hours, survives
  restarts) and sends a "this will be deleted in N minutes" note.
- The content library: search, filters, edit, copy the link, generate the post text.

**Done 2026-10-09.** What phase 3 delivered, and where it differs from the list above:

- **Uploaders join by invite, not by typing ids.** The panel makes a one-time link (`t.me/<bot>?start=up_XXXXXXXX`,
  valid 30 minutes) with a QR code. Whoever opens it becomes an uploader, and the dialog notices on its own. Uploaders
  are listed and removable on the bot's page.
- **Delivery sends by file_id** (sendVideo, sendPhoto, sendMediaGroup…), not by copying the uploader's message. The
  link keeps working even if the uploader clears their chat.
  - Albums go out as albums again, 10 per call.
  - Captions and their formatting are kept.
  - `protect_content` is on by default.
- **Uploading in the bot.**
  - A file, photo, video or album becomes a content at once; the rest of an album joins the content its first item
    made.
  - Plain text only counts inside `/pack … /done`, so a stray message doesn't become content.
  - `/list` shows the latest links, `/help` the commands.
  - After an upload the bot sends the link, then a ready post with a ▶️ Watch button to forward to the channel.
- **Links.**
  - Codes are 8 characters from an alphabet without look-alikes.
  - `code-tag` links record a source tag per delivery; the content page builds them per channel and shows deliveries
    by tag.
  - Payloads that were never codes (`?start=promo`) get the welcome, with their source remembered, instead of
    "not active".
- **Timed views.** A delivery stores its delete time; the sent message ids are recorded as Telegram confirms them. A
  sweeper queues `deleteMessages` when the time is up, and keeps doing so after restarts. Views are capped at 47
  hours, inside Telegram's 48-hour limit.
- **One transaction per update.** Everything an update does (person, delivery, outbox) is saved together or not at
  all, so a retry never delivers twice.
- **The library.**
  - The list has search, a Live/Off/Timed switch, categories, pages and copy-link.
  - Each content's page has its settings (title, category with "create", stays or disappears with presets, protection,
    live, ends), the link and per-channel tags, the post preview with copyable text, deliveries per day and by tag,
    and the items in order.
- **The Overview** shows deliveries today, the chart switches between new people and deliveries, and the third
  getting-started step ticks itself.
- **Checks.** 115 backend tests, including:
  - invites (once only, expiry);
  - upload → link → post → protected delivery;
  - albums;
  - packs and their order;
  - text needing a pack;
  - switched-off and unknown links;
  - strangers unable to upload;
  - a timed view deleted only when its time is up;
  - the library API.

### Phase 4: Channels and the gate

- Channels: add one by `@username`, an invite link or a forwarded post. The panel checks the bot is an admin with the
  right permissions and shows exactly what is missing if it isn't.
- The gate flow from "What the product does": skip it when everything is already joined, show only what is missing,
  update the message in place, then delete it and deliver.
- The membership cache, how many sponsors show at once, and the rotation order.
- Every bot text is editable per bot, with variables and a live Telegram-style preview.
- Optional re-gate for visitors who left a sponsor after taking content.

**Done 2026-10-09.** What phase 4 delivered, and where it differs from the list above:

- **Channels belong to a bot.** Each bot checks membership with its own admin rights and has its own invite link, so
  a channel two bots use is added to both (one dialog, both bots ticked) and has a row, a status and stats per bot.
- **Adding a channel**, checked live with getChat and getChatMember before anything is saved:
  - by `@username`, a `t.me` link, a private post link (`t.me/c/…`, which names the channel by id) or a numeric id;
  - by forwarding a post: the panel makes a one-time `ch_` link with a QR code, whoever opens it forwards the bot any
    post from the channel, and the dialog notices on its own (the forwarded post is never taken as an upload);
  - from the chats Telegram already told the bot about (`bot_chats`), offered as one-click suggestions.

  The check shows each bot's rights (admin, invite users, post, delete) and says exactly what to do when one is
  missing. A channel can be added before the bot is an admin; it joins the gate the moment Telegram reports the new
  rights.
- **Health, kept current.** Ready, not an admin, no way to join (private without the invite right), or gone. It changes
  at once on `my_chat_member`, a failed membership check marks it too, and a watch job re-checks every channel every
  3 hours (one worker, by lease). The gate only uses ready channels; one the bot can't check never holds visitors up.
- **Join links.** The bot makes its own named invite link ("Gate · @bot") where it may, else the public link; the owner
  can set their own link (a join-request link, say) and the button text per channel. Removing a channel revokes the
  bot's link.
- **The gate.**
  - A visitor already in every channel gets the content at once; nobody sees a gate they don't need.
  - Otherwise one message lists only the missing channels, each with a Join button, then "I've joined".
  - "I've joined" checks again: too early, a pop-up names what's missing and the message shrinks to it (edited in
    place); all joined, the message is deleted and the content follows. Every tap is answered.
  - Each gate is stored (`gates`), and each join it caused (`channel_joins`): the channels page shows asks, joins and
    the share that joined, per channel and per day.
  - Content can be taken out of the gate (teasers, free samples), and the gate can be switched off per bot.
- **Channels per visit and order.** All, or 1–6 per visit, with pinned channels always on top. "In order" takes the
  first ones; "Spread" gives each visitor a steady share so every channel is shown equally often (and a returning
  visitor sees the same ones); "Random" picks afresh each visit. The order is drag and drop.
- **The membership cache** remembers "joined" for 5 minutes per worker (`Gate:MemberCacheSeconds`), forgets it as soon
  as a `chat_member` update says the person left, and never remembers "not joined". Telegram being unreachable makes
  the update wait and retry rather than let everyone through.
- **Re-gating.** Off, remind, or remove: someone who took content and leaves a gate channel within N hours (up to 47)
  gets a message with the Join button, and with "remove" the files the bot sent them are deleted.
- **Bot texts are the owner's**, per bot: welcome, gate, Join button, "I've joined", the not-joined pop-up, link not
  active, the timed-view note, and the two re-gate messages. Telegram's HTML is checked on save (allowed tags, nesting,
  link addresses, variables, length) and stray `<`, `>` and `&` are escaped when sent, so a typo can't make Telegram
  refuse a message. The editor has formatting buttons, variable chips, a live preview with sample names, and handles
  right-to-left text. The uploader's texts stay fixed: they're for the owner's own team.
- **The panel.** The Channels page per bot (stats, the drag-ordered list with switches, the settings, and "What
  visitors see" updating live), all bots at once, the add dialog, a channel's dialog (joins per day, rights, join link,
  button, check again, remove), the bot's Messages page, a Gate box on the bot page, "Behind the gate" on content, and
  real gate joins plus the fourth getting-started step on the Overview.
- **Checks.** 171 backend tests, including: text rules and rendering, channel references, the picker's fairness,
  adding channels and their errors, the whole gate (too early, shrinking, passing, a late extra tap), skipping it,
  channels per visit with pins, owner texts in Persian, re-gating with removal, lost rights by update and by failed
  check, the forwarded-post claim, and ordering. The panel was checked in headless Chrome at 1440 px light and dark and
  at 390 px, clicking through settings, a switch, a drag reorder and a text save against a demo database.
- **Not done here:** join-request links are accepted as a channel's join link, but a pending request doesn't count as
  joined yet (phase 5 handles `chat_join_request`). There was no live test with the real Telegram this session.

### Phase 5: Sponsor campaigns

- A campaign: a sponsor channel, a join target, a start and an end, a price, a priority, and targeting (which bots,
  which content categories).
- A named invite link for each campaign. Joins and leaves are credited from `chat_member` updates.
- Campaigns finish on their own when the target or the end is reached, and scheduled ones start on their own.
- A watchdog: if the bot loses its admin rights, the campaign pauses and the panel raises an alert.
- The sponsor report: a private link, no sign-in needed, showing joins over time, how many stayed after 1 and 7 days,
  and progress to the target.
- The campaign list, with progress bars, revenue, and duplicate, pause and stop.

**Done 2026-10-10.** What phase 5 delivered, and where it differs from the list above:

- **A campaign** is a sponsor's channel in the gate of one or more bots, with a name, a start (now or later), a join
  target and/or an end date (whichever comes first), an optional daily cap, a price in USDT, USD, TON or Toman, a
  priority, and content categories it shows for (empty: all). Making one checks the channel live and adds it to each
  chosen bot that doesn't have it yet.
- **In the gate only while it runs.** A sponsor's channel row points at its campaign; the gate takes it only while the
  campaign runs, hasn't hit today's cap (in the workspace's day), and the content's category matches. When it ends,
  the channel stays listed but out of the gate; "Keep it in the gate" makes it one of the owner's own.
- **Priority** weighs the gate's picks when only some channels show per visit: first in "in order", more often in
  "spread" (a weighted ring) and "random" (weighted sampling), roughly in proportion 1 : 2 : 3.
- **Attribution.** Each campaign gets its own named invite link per bot, used as the Join button while it runs. A
  join is credited when a `chat_member` update carries that link, or when someone joins while the gate asks; each
  person counts once per campaign, however many bots or routes report it (one SQL statement with a unique key).
  Leaves are noted from `chat_member`; coming back undoes the leave. "Count only people who stay" makes the target
  net of leaves.
- **Join requests** (from phase 4's open question): a channel can be set to count them. The bot's links (and the
  campaign's) are made again to ask to join, a `chat_join_request` is recorded, and asking counts as joined for the
  gate and for the campaign, so visitors get their file without waiting to be accepted.
- **The clock** (every 30 s, one worker by lease) starts scheduled campaigns, ends them at their end date, finishes
  them at their target (also on the spot, as the last join is credited), revokes the links of finished ones, and
  retries links Telegram couldn't make.
- **The watchdog** is the same clock: a running campaign whose bot can no longer check members (the channel's health
  isn't ready) pauses with "lost rights", and resumes on its own when the rights are back. The sidebar shows a red
  count, and the Campaigns page and the Overview say which.
- **The sponsor's report** is a public page at `/r/<token>` (24 random characters, rate-limited, renewable): the
  channel, joins against the target, pace, joins per day, who is still in, and who stayed a day and a week. It shows
  no bot names and no price, and refreshes every minute.
- **The panel.** The Campaigns list (open, finished, all) with progress dashes, pace, schedule, joins today and price,
  plus running, joins today, booked in 30 days and needing attention; a campaign's page (progress hero with pace, the
  report link with QR, joins today, leaves, retention, cost per join, joins per day, links per bot, how people
  joined, terms); the form for new, changed and "run it again" campaigns with a themed date-and-time picker in the
  workspace's time zone; campaign chips on the Channels page and a sponsor's card in the channel dialog.
- **Checks.** 186 backend tests, including: one count per person through link and gate, leaving and coming back,
  links from elsewhere ignored, the target finishing it and its link revoked, scheduled start and end, the watchdog
  pausing and resuming, owner pause, resume, stop and freeing the channel, daily caps and categories, the public
  report (and nothing private on it), join requests counted, priority weights. The panel was checked in headless
  Chrome at 1440 px light and dark and at 390 px, creating, pausing and resuming a campaign through the form against a
  demo database.
- **Not done here:** retention counts leaves only while the bot is an admin of the sponsor's channel; a sponsor who
  removes the bot afterwards looks better than they are. There was no live test with the real Telegram this session.

### Phase 6: Ad shop 1, rate cards and the calendar

- **Rate cards.** Each has a name, a description and a price in USDT. Each is one of three kinds:
  - a **channel post**: which of the owner's channels it goes in, how long it stays (1–48 hours, or "stays"), and
    whether it is pinned and for how long;
  - a **gate sponsorship**: a number of days or a number of joins;
  - a **broadcast to bot users**.

  Each card also says what the advertiser must supply (text and its length limit, photo or video optional or required,
  a destination link), extra questions of the owner's own, and whether it is active and in what order it is listed.
- **The availability calendar**, the centrepiece of this phase. A modern month and week calendar in the design
  language:
  - weekly patterns ("every day at 10:00, 14:00 and 21:00"), each slot with a capacity;
  - one-off extra slots;
  - blocked days and times;
  - drag to create, click to edit;
  - every booking shown on it, coloured by state.

  The owner also sets how far ahead people can book (for example 2 months) and the **booking limit per order**, from 1
  up to every free slot.
- The slot model underneath: slots, holds and bookings, with a database constraint so two orders can never take the
  same capacity.

**Done 2026-10-10.** What phase 6 delivered, and where it differs from the list above:

- **Rate cards** are a channel post, a gate sponsorship or a broadcast, priced in USDT (two decimals), sold in the shops
  of chosen bots, switched on or off, and listed in the owner's order (drag to arrange).
  - A **channel post** goes in one of the owner's own channels (not a sponsor's), through the bot that is admin there. It
    stays for 1–47 hours or for good: 47, not 48, so the deletion never misses Telegram's 48-hour limit. It can be
    pinned for a while, never longer than it stays up. Saving checks that the bot may post there, and may delete when
    the post is timed. A card whose channel is removed or loses those rights says so.
  - A **gate sponsorship** runs for a number of days or until a number of joins; it asks for no text or picture, only
    the advertiser's channel (phase 8 makes it a campaign with `CampaignService.CreateAsync`).
  - A **broadcast** goes to everyone who started the card's bots.
  - **What the advertiser sends**: text (required, optional or not asked, with a length limit that drops to 1,024 when
    a picture may go with it, Telegram's caption limit), a photo and/or video, a link shown as a button, and up to
    8 questions of the owner's own (required or not, short or long). The editor shows the card as the bot's `/ads` will
    list it.
- **The booking rules** (one setting for the whole shop): how far ahead people book (1–365 days, 60 by default), how
  close to a slot bookings close (the **lead time**, 0–168 hours, 6 by default, added here so there's time to review
  and be paid), and how many slots one order may take (1–50, or every free slot). The owner's own reservations skip
  the first two.
- **The calendar**:
  - **Weekly patterns** (days, times in 5-minute steps, ads per slot, the cards they're for, a first and an optional last
    day) become real slot rows up to the horizon. They're filled again every 10 minutes and whenever a pattern, the
    horizon or the workspace's time zone changes. Times are wall-clock: "10:00" stays 10:00 through daylight saving
    and a time-zone change.
  - **Changing a pattern** replaces its free future slots and leaves booked ones where they are, as slots of their own.
    A slot changed by hand keeps its change; one taken out of a pattern stays out (a hidden tombstone) and can be put
    back.
  - **Slots of their own**, added by drag or click, skip times that already have a slot for the same cards. A free slot
    can be moved; a pattern's slot that moves leaves its pattern.
  - **Blocks** (whole days, or a time range on each picked day, with a note only the owner sees) keep slots out of the
    shop; bookings already there stay.
  - **Month and week views** in the workspace's time: places drawn as bars coloured by booking state (in review, awaiting
    payment, paid, reserved by you), the past shaded, the stretch beyond the horizon hatched, blocks hatched in rose,
    "now" as a blue line. Drag across days (and hours, in the week view) to add slots, make them weekly, or block the
    time; click a slot to see its places, reserve one by hand, change, move or remove it. A rail lists the weekly
    patterns, the next bookings and the blocks. Phones get dots in the month and a sideways-scrolling week.
- **No double booking, in the database.** `ad_slots.taken` counts the places held, and a CHECK constraint
  (`taken <= capacity`) refuses anything over capacity. A booking takes its place with one conditional
  `UPDATE … SET taken = taken + 1 WHERE taken < capacity`; an order's slots are held all or none, in a fixed order so two
  orders never wait on each other. Removals and pattern changes delete a slot only in the same statement that sees it
  unbooked.
- **Bookings** have a state (review, payment, paid, reserved), an optional hold time after which the clock releases them
  (`expired`), and stay as history once released. The owner can reserve a place by hand (with a note) and free it
  again; bookings that belong to orders are handled in Orders (phase 7). `AdCalendar.HoldAsync`, `ReleaseAsync` and
  `FreeSlotsAsync` are what phase 7 orders with.
- **The Overview's day track** shows today's slots (hollow when free, filled by state when booked), and the fifth
  getting-started step ticks itself once a card has open places.
- **Checks.** 209 backend tests, including:
  - weekly patterns into Tehran and Berlin wall-clock times, daylight saving included;
  - the shop's rules for when a slot can be booked;
  - every card rule (channel ownership and rights, stays and pins, days or joins, text limits);
  - a pattern filling the horizon and moving with the days;
  - changing and deleting patterns around bookings;
  - removed slots staying removed;
  - **twenty orders racing for a three-place slot: exactly three win, and a raw UPDATE past capacity is refused by the
    database**;
  - all-or-none holds and the per-order limit;
  - holds running out;
  - blocks, the lead time and the horizon;
  - one-off slots and moves;
  - reservations versus orders;
  - deleting cards;
  - time-zone changes;
  - the Overview's slots.

  The panel passes `tsc`, ESLint and `next build`. It was checked in headless Chrome at 1440 px light and dark and at
  390 px against the seeded demo database: a rate card made through its dialog (refused without a price, then saved),
  nine slots made by dragging across three days, a slot's dialog, the pattern editor.
- **Not done here:** the bot's side of the shop (phase 7), and pinning rights: Telegram's "edit messages" right isn't
  tracked yet, so a card that pins only says what the bot needs.

### Phase 7: Ad shop 2, ordering in the bot and the review queue

- In the bot, an ad shop entry (`/ads` and a menu button):
  - the rate cards;
  - a step-by-step order: the ad text, then photo or video, then the link, then the owner's extra questions, each with
    validation and a way back;
  - an inline-keyboard calendar showing only free days and times, within the booking limit;
  - a preview of the ad exactly as it will look, then confirm.
- Submitting holds the chosen slots. An order still waiting for review after N hours (a setting) expires and frees
  them.
- In the panel, the review queue:
  - each order shown with its ad preview, the advertiser, the slots and the price;
  - approve, or reject with a reason, which the bot sends to the advertiser and which frees the slots;
  - the owner can change an order's slots before approving.
- The advertiser's "My orders" in the bot, with each order's state.

**Done 2026-10-10.** What phase 7 delivered, and where it differs from the list above:

- **The shop in the bot.** `/ads` (and `t.me/<bot>?start=ads`) lists the cards this bot sells that can be booked right
  now: active, runnable (a post's bot can still post in its channel), with a free slot. A card opens in place with its
  terms and a Book button. `/ads` and `/orders` are in the bot's menu (`setMyCommands`) while it sells something, and
  taken out when it sells nothing.
- **An order, step by step.** The steps follow the card:
  - a sponsorship asks for the advertiser's channel (by @username, link or a forwarded post), checked live: every bot
    of the card must be an admin there with "Invite users via link";
  - a post or broadcast asks for the text (its length checked, its formatting kept as Telegram's entities), the photo
    or video (only the kinds the card allows), and the link (read leniently: `example.com` becomes
    `https://example.com/`, plain words are refused);
  - then each of the owner's questions.

  Every step has Back and Cancel, and Skip where the card makes it optional; a mistake is answered with the step's
  buttons, so Skip or Back is right there. A photo or video sent with a caption at the text step answers both steps.
  If both text and picture were skipped, the order goes back for one of them. `/cancel` drops the order in the making.
  Buttons from an earlier step do nothing (each carries its step).
- **The calendar in the bot.** Only free days (pages of 12, three to a row), then a day's free times to tick, up to the
  per-order limit (a pop-up says so beyond it), in the workspace's time with the zone named. Times taken meanwhile drop
  out on their own.
- **The preview** is the ad exactly as it will run: the photo or video with the text as its caption and the link as a
  button, or the text alone; for a sponsorship, the bot's gate with the advertiser's channel as its Join button. Then
  the order with its times and total, and Send, Start over, Back, Cancel.
- **Send** holds every slot at once through `AdCalendar.HoldAsync` (inside the update's transaction, behind a
  savepoint): all or none. If one was taken meanwhile, the advertiser is told and goes back to the calendar with the
  rest still picked. The order gets a number (#1001 and up) and is held until the review deadline.
- **Every word the advertiser reads is editable** per bot on its Messages page (four new groups: ordering, mistakes,
  decisions, buttons and the menu, with previews), so a bot can run its shop in Persian. What stays English: dates
  ("Wed, Oct 14"), the lines describing what a card sells, and the channel problems Telegram reports.
- **The review queue** (Orders): to review, awaiting payment, closed, all; the time left on each, red under three
  hours; what's in review is worth; a badge in the menu and a banner on the Overview.
- **An order's page**: the ad drawn as it will run (the picture is fetched from Telegram once and kept; a video shows
  its thumbnail), the advertiser's answers, the review deadline counting down, the times with their states, the
  advertiser (with a link to their Telegram) and the total.
  - **Approve**: the times stay held, now as "awaiting payment", and the bot tells the advertiser, with the times and
    the total.
  - **Reject** with a reason (four ready ones to start from): the times are freed and the bot passes the reason on.
  - **Change times** before approving: any future time of the card with room (the owner isn't held to the lead time or
    the horizon); the new ones are held, the old ones freed, and the total follows.
- **Deadlines.** The shop's rules gain "time to review" (1–168 hours, 24 by default). An order nobody reviewed in time
  expires on the clock, its times are freed and the advertiser is told. Drafts left alone for a day are dropped.
- **My orders** (`/orders`) lists the advertiser's last ten orders with their state; one still in review can be
  withdrawn, which frees its times.
- **The calendar links to orders**: a booking that belongs to an order says "Order #1042" and opens it.
- **Removing a bot** gives back the places its orders held before its orders go (the bookings stay as history).
- **Checks.** 231 backend tests, including the whole conversation through the fake Telegram:
  - every step, with its errors, Back and Skip;
  - the calendar with the per-order limit, then the preview and Send;
  - the panel's queue, the order's page and its picture;
  - approve, change times, reject with a reason;
  - expiry, a time taken meanwhile, `/cancel` and withdrawing;
  - a sponsorship's channel check;
  - the skip rules;
  - the menu and the deep link;
  - the steps, links, answers and Telegram's formatting into HTML (bold, links, nesting, crossing entities, emoji
    offsets).

  The panel passes `tsc`, ESLint and `next build`. It was checked in headless Chrome at 1440 px light and dark and at
  390 px against demo orders, approving one and rejecting another through the order page.
- **Not done here:** the payment itself (phase 8: an approved order waits, its times held, with no deadline yet), and
  a live test with the real Telegram.

### Phase 8: Ad shop 3, TRON payments and running the ads

- Payment settings: the owner's TRON address, the TronGrid API key (encrypted), the network (mainnet or Nile), the
  payment window (15 minutes by default) and the partial-payment grace (48 hours by default).
- After approval, the bot sends the amount, the address (tap to copy), its QR code and the deadline. The advertiser
  sends a transaction hash, and the system checks it against every rule under "Telegram and TRON facts":
  - **paid in full**: the order is booked;
  - **paid in part**: a 48-hour window for the rest, with reminders;
  - **window over with nothing paid**: the order expires and the slots are freed;
  - **window over with a partial payment**: the order expires, the slots are freed, and the order shows "refund due".
- The run queue:
  - channel posts go out at the booked time, are pinned or unpinned on schedule, and are deleted at the end of their
    time (at most 48 hours);
  - gate sponsorships become campaigns (phase 5);
  - broadcasts join the broadcast queue (phase 10).
- After each run the advertiser gets a short report: the post link and its views where Telegram exposes them.
- In the panel:
  - orders with every payment and its transaction link on Tronscan;
  - revenue;
  - "refund due" and "mark refunded".

**Done 2026-10-10.** What phase 8 delivered, and where it differs from the list above:

- **Payment settings** (a new Payments page under Revenue): the owner's TRON address (checked to its last character by
  its Base58Check checksum), mainnet or the Nile testnet, the TronGrid key (sent once, encrypted with the install's key
  ring, only its last four characters ever shown; "Test TronGrid" reaches the network with it before it's saved), the
  time to pay (15 minutes by default) and the time for the rest (48 hours). Orders can't be approved before there's an
  address: the Orders page and the order's page say so and link there.
- **Approval sends the payment details**: the approval text, then the address's QR code with the amount, the address
  (tap to copy), the network and the deadline as its caption. The address is kept on the order, so changing it later
  doesn't strand anyone. **The deadline never passes the order's first time** (an ad can't run unpaid), and an order
  whose first time is under five minutes away can't be approved. The review deadline follows the same rule now: the
  review time, or the first time if that's sooner.
- **Transaction hashes in the bot**: anyone with an order awaiting payment can send its hash on its own or inside a
  Tronscan link. The bot says it's checking; a quick loop (every 5 seconds, woken at once by a new hash) looks it up on
  TronGrid. It counts only if it's confirmed (the solidity node knows it) and successful, moved the network's official
  USDT contract (tokens calling themselves USDT don't count), to the order's address, after the approval, and was
  never used before (a unique index). Unknown or unconfirmed hashes are looked at every 10 seconds for a quarter of an
  hour, then turned down. Each reason has its own editable text. Someone with two orders to pay is asked which one,
  with a button per order. Anything else they send gets a reminder of how to pay. `/orders` gains Pay buttons, and an
  approved order with nothing paid can still be withdrawn.
- **Paid in part**: the bot says what came in and what's left; the first part payment starts the time for the rest
  (never past the first time either), with reminders a day and three hours before it ends. **Paid in full**: the
  order is booked, its bookings become "paid", and each booked time becomes a run. Paying more than the total books
  it and owes the difference back. A payment sent in time but confirmed after the deadline still counts: expiry waits
  for payments being looked up.
- **Expiry and refunds**: an order not paid in time expires and frees its times; if part was paid, that's **owed back**
  ("refund due"). The same goes for a part-paid order the owner rejects, for overpaying, and for a paid time that
  couldn't run. The owner sends the refund from their wallet and marks it on the order (with an optional note, like
  its hash); the bot tells the advertiser. Refunds stay by hand, as the plan assumed. A payment sent before the
  approval is turned down, but the owner can count it by hand from the order's page.
- **The run queue** (`AdRunService`, on the same quick loop):
  - a **channel post** goes out through the posting bot's own send queue at its time (photo or video with caption and
    formatting, or text, with the link button), is pinned quietly for the card's hours and unpinned, and deleted when
    its hours are up; one that stays is done once its pin ends. The pin right ("Edit messages of others" in a channel)
    is now stored on channels and checked when a pinned card is saved;
  - a **gate sponsorship** becomes a campaign (phase 5) from its time, for the card's days or until its joins, in the
    card's bots' gates; it's over when the campaign finishes;
  - a **broadcast** goes, behind everything else (broadcast priority), to everyone who started one of the card's bots
    and hasn't blocked it, once per person; it's over when the last message is sent. Phase 10's broadcast tools are
    separate.
  - The card's terms are copied onto each run when the order is paid, so editing a card later doesn't change a sold ad.
  - A time that can't start (a bot lost its rights, the channel was removed, a bot is paused) keeps trying, with the
    reason on the order's page and a "Try again" button, for two hours (a day for a sponsorship), then fails: its share
    is owed back and the advertiser is told.
- **Reports to the advertiser**: the post's link when it goes up (Telegram doesn't let bots read view counts, but the
  link shows them under the post); a sponsorship's report page link when it starts and its joins when it ends; a
  broadcast's reach; and "run in full" when every time has run. All of these are editable texts.
- **In the panel**: the Payments page (received all time and this month, what approved orders still owe, refunds due,
  a 30-day chart, the address with its QR code, and every payment with its Tronscan link and state); the Orders page
  gains Awaiting payment, Booked and Refunds due, time left to pay, part-paid amounts and a refunds banner; an order's
  page gains Payment (paid of total, deadline, each transaction and what TRON said), Refund due (one click to mark it
  refunded) and Running (each time: up, pinned, down, joins, reach, or what holds it up). The Overview warns about
  paid ads that can't run and refunds due; the sidebar badges Payments while refunds are due. The Messages page gains
  three groups (paying, payments turned down, running) with previews, the payment details drawn with their QR code.
- **Checks.** 248 backend tests (17 new): the TRON address and hash rules, every payment rule, the TronGrid client
  against a fake TronGrid (confirmed, unconfirmed, failed, fake tokens, the key header, the networks), deadlines and
  reminders; end to end through the fake Telegram and the fake TronGrid: settings and the secret key, paying in full
  then the post going up, pinned, unpinned and deleted on time, part payments with reminders then expiry with a
  refund due and marking it refunded, every way a payment is turned down and counting one by hand, expiry that waits
  for a payment being checked, two orders and "which one", overpaying, a sponsorship becoming a campaign and its
  report, a broadcast's reach, and a time that can't run failing with its share owed back. The client was also run
  against the real Nile testnet (read-only lookups of real USDT transfers: amounts and confirmations matched). The
  panel passes `tsc`, ESLint and `next build`, and was checked in headless Chrome at 1440 px light and dark and at
  390 px against seeded demo payments and runs, approving an order and marking a refund through the panel.
- **Not done here:** a live payment with the real Telegram and a Nile wallet (phase 12's end-to-end test, or earlier
  with Ramin's VPN), and the Dockerfile's restore step was fixed (it missed the Telegram project) but compose still
  hasn't run.

### Phase 9: Statistics

- An events pipeline: the workers write events in batches and an hourly job rolls them up.
- The dashboard, for all bots or one, over any date range:
  - users: total, new, active, blocked;
  - the gate funnel: start → gate → all joined → delivered;
  - campaigns: joins, cost per join, retention;
  - content: top items;
  - sources;
  - ad shop revenue and occupancy;
  - an hour × weekday heatmap.
- CSV export from every table.

**Done 2026-10-10 (`4c8b408`).** What phase 9 delivered, and where it differs from the list above:

- **Events, written with the update that caused them.** A new `stat_events` table gets one row per thing that happened:
  a start, a new person (with the source tag of the link that brought them), a person active this hour, a content link
  opened, the gate shown, the gate passed, a delivery, a channel joined through the gate, a block and an unblock.
  `StatsLog` adds them to the update's own unit of work, so they go out with its `SaveChanges` in one batch and in
  the same transaction: a retried update never counts twice and a failed one counts nothing (a buffer in memory would
  have been quicker to write but could double-count retries and lose events in a crash). A send that fails because
  the person blocked the bot notes the block and its event in one statement. "Active" is written once per person and
  workspace hour, using a new `bot_users.active_hour` column, so the table grows with people-hours, not messages.
  Button taps count as activity too (and now move "last seen").
- **The hourly roll-up** (`StatsRollup`, on the worker, by lease and an advisory lock): once a workspace hour is over
  (plus two minutes for events still in a transaction), its events are counted into `stat_hours` per bot, metric and
  key: each kind's total, plus opens, gates and deliveries per content, people/opens/gates/passes/deliveries per
  source tag, and joins per channel. Active people per workspace day go to `user_days`, so "active over a range"
  counts each person once. Hours are the workspace's own: in Tehran they start at :30 UTC. Changing the time zone
  rolls everything the events table still holds up again on the new hours. Events go after 90 days once rolled up;
  the counts stay for good. **The dashboard is never an hour behind:** it reads the rolled-up hours and, after them,
  the raw events, inside one repeatable-read snapshot so a roll-up finishing mid-read can't count an hour twice.
- **History.** The migration fills the events from what the earlier tables kept: first visits (with their source
  tag), deliveries, gates (90 days of them) and passes, gate joins and blocks. Starts and active hours before phase 9
  were never recorded, so each person's first and last visits stand in for them.
- **The Statistics page** (`/statistics`, for all bots or the one in the top bar): a range picker with presets (today,
  7, 30 or 90 days, this or last month, this year, 12 months) and two months to pick any range of up to 1,100 days,
  arrows that step a whole range back or forward, and the range in the address so a view can be bookmarked. Eight
  numbers with the change against the range before (new people, active people, delivered, USDT received, everyone
  now, blocked with unblocks, gate joins, sponsor joins); a day-by-day chart of any of six series; the gate funnel
  (opened a link → saw the gate → joined everything → got the content, each step's rate, and how many went straight
  through); sources; a weekday × hour heatmap of active people, deliveries or new people with a live readout; top
  content; gate joins by channel; sponsor campaigns (joins in the range, still in, stayed a day and a week counted
  only for joins old enough, the whole run's joins, cost per join from the campaign's price); ad shop occupancy
  (places in the range: sold, reserved by hand, held for review or payment, free; blocked times left out) and USDT
  received by rate card. Every state is handled: loading, no bots, an error with "Try again", and each table's own
  empty text. The Overview's "Ad revenue, 30 days" now shows the real figure (it said 0) and links here.
- **CSV from every table.** Each table on the page downloads with every row (`/api/statistics/export/{table}`), and
  so do the panel's other tables, whole rather than a page at a time: content (with each link and its deliveries),
  campaigns, orders and payments (`/api/export/...`), and everyone who started a bot (on the bot's page, for owners
  and admins only: it holds names and Telegram ids). Files are UTF-8 with a byte order mark so Excel keeps Persian
  titles, times are in the workspace's zone, and text that a spreadsheet would run as a formula (=, +, -, @ at the
  start) is made plain text; usernames go without their @ for the same reason. Every export is written to the audit
  log.
- **Checks.** 269 backend tests (21 new): the range rules, workspace hours in Tehran, Kathmandu and across a DST change,
  local midnights, the CSV rules; end to end through the fake Telegram: the funnel, people, sources, content, channels
  and heatmap reading the same live, after the roll-up and after more events; active once an hour on the workspace
  clock and each person once over a range; blocks and unblocks counted once; a time zone change re-rolling the hours;
  campaigns, revenue and occupancy from their own records; every export, its file name, byte order mark and audit
  entry, a bad range and a missing table; and the janitor keeping events until they're rolled up. The panel passes
  `tsc`, ESLint and `next build`, and was checked in headless Chrome at 1440 px light and dark and at 390 px (no
  sideways scroll), against the demo database with a month of seeded activity: the range picker, stepping ranges,
  the CSV link following the range, and the heatmap readout.
- **Not done here:** per-post view counts (Telegram doesn't give bots those), broadcasts' own statistics (phase 10
  builds broadcasts), and a users table to export from (phase 10's Users page should reuse `/api/export/users`).

### Phase 10: Users, broadcasts and channel posts

- Users: search, a profile (sources, content taken, channels joined, ad orders), ban and unban.
- Broadcasts: compose with text, media and buttons, preview, then send to everyone or a segment through a throttled
  queue that yields to gate replies. Live progress, pause, cancel and schedule.
- Channel posts: publish a post with the *Watch* button to one of the owner's channels, now or on a schedule.

**Done 2026-10-10 (`a442731`).** What phase 10 delivered, and where it differs from the list above:

- **Users** (`/users`, for all bots or the one in the top bar): search by name, @username or Telegram id; All, New this
  week, Active this week, Blocked and Banned, each with its count; newest, last seen or by name; 50 a page; every row
  opens the person. The bot page's "Newest people" rows open them too, and the people CSV (phase 9) gained the ban.
- **A person's profile** (`/users/<bot>/<id>`): name, @username, Telegram id (copy), language and Premium; content
  taken, gates passed and channels joined through them, sponsor joins, days around, starts; the last 30 days as a
  strip; where they came from (the link's tag, an untagged link, the ad shop, no link), first and last seen, the other
  bots they use (each linking to its own profile); what they took, which channels they joined (through the gate or a
  sponsor's link, and whether they left again), and their ad orders. **Ban** (with a reason only the team sees, here
  or in every bot they use) and **Unban**; a banned person's /start gets only the new editable "Banned" text (on the
  Messages page), anything else gets nothing, a tap on a button is answered without a word, and broadcasts leave them
  out. **Message** sends them one formatted message now ({first_name} filled in), refused if they blocked the bot.
  Bans and messages are audited.
- **Broadcasts** (`/broadcasts`): drafts, scheduled, going out and sent, each with its reach. The composer: a name, the
  bots (each person hears it once, through the first bot they use), who gets it (everyone, or new in the last N days,
  active in the last N days, away for N+ days, came from source tags or untagged links, took a given content,
  speaking given languages, Telegram Premium; never anyone who blocked the bot or is banned), with the count right
  now and per bot; the message in Telegram's HTML with {first_name} (filled per person and escaped), a picture, MP4
  video or GIF (dropped or picked, 10 or 20 MB), up to six link buttons, silent and protected options and a speed
  (5 to 25 a second per bot). The preview on the right is the message as people see it. **Send a test** to one
  person (searched), **schedule** for a time, or **send now** (after a confirm showing the count). Scheduled ones can
  be changed or unscheduled until their time.
- **How a broadcast goes out** (`BroadcastService`, `BroadcastRunner` once a second on one worker): its audience is
  worked out when it starts and stored per person (`broadcast_recipients`); each second every bot is handed its next
  few people (up to its speed, never more than three seconds' worth waiting in the send queue), at broadcast
  priority. The sender now takes at most 10 broadcast messages in a batch, so a reply to someone using the bot waits
  behind 10 at most. What the queue did is read back into each person's state (sent, blocked the bot, failed, skipped
  because they blocked or were banned since, cancelled) and the broadcast's counts. **Pause** holds what's already
  queued (a new `Held` state in the outbox) and queues nothing new; **resume** releases it; **cancel** drops what's
  queued (`Cancelled`) and everyone not reached yet. A picture or video is uploaded with the first message through
  each bot and the rest use the file id Telegram gave back; three failures in a row pause it with Telegram's reason.
  A scheduled broadcast whose bots aren't running waits paused, with the reason. Recipients are claimed with
  `SKIP LOCKED` and counts are added in SQL, so two ticks at once can't send twice or lose a number. The live view
  shows reached of audience, the bar by outcome, time left at its pace, per-bot progress, and Pause, Resume, Cancel,
  Duplicate and Delete.
- **Ad shop broadcasts** (phase 8) now run as broadcasts: they show on the Broadcasts page with their order, can be
  followed, paused or cancelled there, and the order's run reads its reach from them. Ones started before keep the
  old way until they finish.
- **Channel posts** (`/channel-posts`, and "Post it" on a content's page): pick the content, one of the bot's own
  channels (each shown with what stops the bot posting there, if anything), the text (the content's title by
  default), the button ("▶️ Watch" by default), the source tag on the link (the channel's username by default, so
  Statistics show what the post brought), an optional cover picture, pin, silent, and now or a time. A scheduled post
  can be changed or cancelled. At its time it's checked (the bot runs, may post there, the content is on), handed to
  the bot's queue, then marked posted with its link and pinned if asked; a post that can't go out keeps trying for two
  hours, then fails with the reason.
- **Checks.** 302 backend tests (33 new): the broadcast and post rules, file ids from Telegram's answers, safe file
  names; end to end through the fake Telegram: search and filters, a profile, bans (here and everywhere) and unbans,
  a message; a broadcast's audience by segment, once per person across bots, names and buttons, done with its counts;
  a few a second, pausing that holds the queue (during a Telegram slow-down), resuming, cancelling; a picture uploaded
  once and sent by its file id; schedules, unscheduling and a stopped bot; a test; ad shop broadcasts on the page;
  channel posts now with the Watch link and pin, scheduled then changed and cancelled, one that can't go out failing
  after two hours, and a cover. The panel passes `tsc`, ESLint and `next build`, and was driven in headless Chrome at
  1440 px light and dark and 390 px against the demo database: a broadcast written with a picture, a segment and a
  button, sent to 4,814 people in about two minutes, followed live.
- **Not done here:** per-post view counts (Telegram doesn't give bots those); broadcasts don't write statistics events
  of their own (their numbers are on the broadcast); a channel post's picture is a cover only (the content itself
  stays behind the gate); an ad's picture uploaded in one bot still can't be sent through another bot's broadcast.

### Phase 11: Team and security

- Roles: owner, admin, operator (content and orders), viewer (statistics), each optionally limited to some bots.
- Two-step sign-in (TOTP) with recovery codes, and a page for the audit log.
- Rate limits across the API, security headers, and a session list with "sign out everywhere".
- Backups: a nightly `pg_dump` with rotation, plus a restore guide.

**Done 2026-10-10 (`0c3e538`).** What phase 11 delivered, and where it differs from the list above:

- **Roles.** Owner and admin run everything; **operators** handle content (and uploaders), ad orders and channel posts
  and see the rest without changing it; **viewers** see the Overview and Statistics only. Owners and admins without a
  bot limit are the only ones who change workspace-wide things: the workspace, connecting and removing bots, the ad
  shop's cards and calendar, payments, the team, the audit log and backups. The server works it out once
  (`MePermissions`: manage, operate, staff, everything) and the panel shows only what works: the sidebar hides pages a
  role can't open, buttons that would fail aren't there, and the Overview's alerts and setup steps follow the role.
- **Limited to some bots.** Anyone can be limited to some bots. For the whole request the model's queries see only
  those bots and what belongs to them (EF query filters on every bot-owned table, fed by `BotScope`, which the
  middleware sets from the session), so lists, pages (another bot's page is a 404), numbers, CSVs and the raw SQL of
  the Overview and Statistics agree. The bot switcher offers only their bots.
- **The team** (`/team`): members with role, bots, two-step on or off, last sign-in and open sessions. **Invite** by
  e-mail with a role and bots: nothing is e-mailed, the owner gets a link (`/join?token=…`) to pass on, which works
  once for seven days (only its hash is stored); the newcomer picks a name and password and is signed in. Change
  someone's role or bots (it counts on their very next request: each request reads the role afresh), sign them out
  everywhere, turn off their two-step sign-in (a lost phone), or remove them. The owner manages everyone else; an
  admin manages operators and viewers; nobody changes themselves there.
- **Two-step sign-in** (Settings): password, then a QR code (and the key, for typing) for any authenticator app, then
  a first code turns it on and shows ten recovery codes once (copy, download, "I've saved them"); every other browser
  is signed out. Signing in then asks for a code after the password (a 10-minute step that a password change ends);
  a code works once (the used time step is kept), a recovery code works once, ten wrong codes in 15 minutes stop
  checking for a while, and Persian or Arabic digits are fine. New recovery codes and turning it off need the password
  (and a code to turn it off). The key is encrypted with the key ring; recovery codes are stored as SHA-256 hashes.
  `reset-password <e-mail> --two-step-off` is the server's way out when phone and codes are both lost.
- **Sessions.** Each sign-in is a row (`panel_sessions`: created, last used, expiry, address, browser), checked on
  every request; Settings → Sessions lists them with this browser first, signs out any one, or "everywhere else".
  Signing out, a password change, removal and a two-step reset end them on the server, not just the cookie.
- **The audit log** (`/audit`): everything audited so far plus the team's and accounts' actions (invites, joins,
  changes, removals, sign-outs, two-step on and off, recovery codes, sessions, wrong codes), newest first, 50 a page;
  search actions, targets and addresses; filter by kind (with counts) and by person; download as CSV. Details now
  name roles and states ("operator", not 2); entries written before keep their numbers.
- **Rate limits and headers.** Every `/api` call counts against its caller (the signed-in user, otherwise the address):
  600 a minute by default (`RateLimits:ApiPerMinute`). Sensitive actions have smaller limits: test sends, one-off
  messages and every CSV export 20 a minute (`RateLimits:SensitivePerMinute`), joining 10 a minute per address
  (`RateLimits:JoinPerMinute`), sign-in as before. The host sends `nosniff`, `X-Frame-Options: DENY`, no referrer, a
  locked-down CSP, same-origin opener and resource policies, and `Cache-Control: no-store` on the API; the panel sends
  its own CSP (only its own scripts, styles, fonts and pictures), and Caddy adds HSTS and fills in what an answer
  lacks.
- **Backups.** A `backup` service in `deploy/docker-compose.yml` (the postgres image, so `pg_dump` matches) runs
  `deploy/backup.sh` every night at `BACKUP_AT` (UTC): a compressed custom-format dump plus a tarball of the key ring
  (without it the dump's tokens can't be read), readable by root only, 7 daily and 4 Sunday pairs kept by default.
  Each run writes its result where Settings → Backups shows it (when, size, how many kept; late after 26 hours; the
  error if it failed). `docker compose run --rm backup once` makes one now. [backups.md](backups.md) is the restore
  guide: stop the API and worker, put the key ring back, `pg_restore --clean --if-exists`, start again.
- **Checks.** 352 backend tests (50 new): the RFC 6238 test vectors, drift and replay, digits in other scripts,
  recovery code format, who manages whom; end to end: sessions listed, ended one by one and everywhere else, expiry;
  two-step on (password, first code, other browsers out, nothing stored in the clear), sign-in with a code that works
  once, recovery codes once and replaced, the step expiring, ten wrong codes, turning it off, the server command;
  invites (used once, withdrawn, expired, no duplicates), what each role may open, a role change on the next request,
  removal signing out, an admin unable to touch the owner or make admins, signing someone out and resetting their two
  steps; a bot-limited admin seeing only their bot in lists, pages, people, the Overview's raw SQL and CSVs and
  unable to change workspace-wide things, and a limit changed on the next request; the audit page (kinds, search,
  CSV), the headers, 429s over the general and the sensitive limits, and the backup status. The backup script was run
  against the demo database (three runs, two kept, the key ring archived, the status recorded). The panel passes
  `tsc`, ESLint and `next build`, and was driven in headless Chrome at 1440 px and 390 px, light and dark, against
  the demo database.
- **Not done here:** sessions started before this phase have no server row, so everyone signs in once more after the
  upgrade; invites aren't e-mailed (there is no mail server); the audit log is never pruned; backups stay on the
  server's disk unless copied off (the guide shows how), and Docker itself still hasn't run (phase 12).

### Phase 12: Scale and ship

- A load test against the fake Telegram:
  - a sustained update rate (target: 200 updates a second on a 4-core VPS);
  - several workers;
  - per-bot send limits that hold across workers.

  Measured and written down.
- `install.sh`, Caddy, an update script, and the install guide (server outside Iran, BotFather, making the bot a
  channel admin, TronGrid key).
- A live end-to-end test with our own tokens, test channels and a Nile payment.
- The release: remove the UI kit page from the build, make a tokenless ZIP under 95 MB, take screenshots, record a
  short video, and write `LISTING.md` for upfork.dev.

**Done 2026-10-10 (`7eecc9f`).** What phase 12 delivered, and where it differs from the list above:

- **The load test** ([load-test.md](load-test.md)): `scripts/load-test.ps1` and the `SponsorBot.LoadTest` tool run an
  api and N workers on the fake Telegram (with a set round trip, 40 or 80 ms) against their own database, set up 10
  bots with gate channels and content through the API and webhooks, warm up, then send made-up visitors through the
  webhooks at a steady rate and read back from the database how fast updates were handled, how long people waited
  for the answer and how many messages each bot sent a second, with CPU per process. **Result: 200 updates a second
  sustained, the answer sent within 0.7 s for 95% of people, on a 4-core laptop that also ran PostgreSQL and the load
  generator**, with an api and one worker. The per-bot limit held across workers (busiest bot-second 26 to 29 counted
  at completion, against 25 a second at the start). A second worker covers more, or Telegram 80 ms away.
- **What the load test found and fixed** (the first run fell behind at 100 a second): statements prepared once and at
  most 50 connections a process (`DatabaseConnection`; compose lets PostgreSQL take 200); updates handled
  continuously, 32 at a time, instead of in batches of 8; a claim query that reads in order and stops (two small
  partial indexes) instead of sorting the whole queue, 113 ms down to 2 ms with 3,000 waiting; **a race that let two
  workers handle the same update** (the lock step now checks the status again); queue wake-ups gathered every 5 ms
  (`Notifier`) instead of one notifying transaction per update; **foreign keys checked at commit**
  (`DEFERRABLE INITIALLY DEFERRED` on the tables every update writes, migration `LoadTuning`), because transactions
  that last as long as their calls to Telegram held share locks on the same bot and content rows (half a million
  multixact reads in a run); and each bot sends to 4 chats at once, in order within a chat.
- **The fake Telegram** grew a round-trip delay, a cap on what it remembers, channels known up front (several
  processes, one database), and, at start-up in development, every channel the database knows. Before that, each
  restart made every demo channel "Gone" and paused the campaigns in them.
- **Installing** ([install.md](install.md)): `install.sh` checks the server (Telegram reachable, the domain pointing
  here, memory, ports 80 and 443 free), installs Docker with its official script if needed, writes `deploy/.env` (the domain, a random
  database password, the proxy, the backup times), opens 80 and 443 in ufw, builds and starts everything and waits for
  the api. `update.sh <release.zip>` backs up first, puts the new files in place keeping `.env` and the backups,
  rebuilds and restarts. The guide covers DNS, the install, first sign-in and two-step, BotFather, making the bot a
  channel admin with the right rights, uploading, TRON payments with a TronGrid key, the team, updates, backups,
  scaling and what to do when something's wrong. Caddy was already in place (phase 1), with the headers of phase 11.
- **The release**: `bash scripts/release.sh` makes `dist/sponsor-bot-1.0.0.zip` from the repository (365 files,
  under 1 MB: no build output, the installer's server builds it), without the plan, the handoff and the listing
  (`.gitattributes` export-ignore), with LF line endings, and refuses to finish if one of our bot tokens, the TronGrid
  key, the dev owner's password or anything shaped like a token is in it, or if it's over 95 MB. The UI kit page is
  `page.dev.tsx`, built only in development. The version is 1.0.0. `docs/development.md` was rewritten for whoever installs it (our
  own notes moved to the handoff), and the README says what the product does and how to install it.
- **Screenshots and a video** (in `dist/`, not committed): 32 screenshots of the demo database (15 pages light and
  dark at 1440×900, two phone shots) and a 40-second tour, `sponsor-bot-tour.mp4` (1440×900, 1.9 MB), both made with
  headless Chrome; the video converted with ffmpeg. `LISTING.md` has every field for upfork.dev and the description.
- **Live**: with the real Telegram (VPN on), version 1.0.0 ran against the two real test bots: both reachable, each
  with its sender and poller alive, no errors.
- **Docker, on a real server**: the release was installed on the UpFork server (Ubuntu 24.04, 6 cores, in France)
  for a temporary `sponsorbot-test.upfork.dev` behind Cloudflare, then removed. UpFork's nginx holds port 443 there, so
  Caddy served plain HTTP on 127.0.0.1 behind it (a compose override named in `.env`'s `COMPOSE_FILE`), Docker ran
  capped at 3 cores and 6 GB, and the installer's ufw step was only written down; the rest was the installer's steps.
  `install.sh` installed Docker, built the images and started everything in 3 minutes. Through Cloudflare: the health
  check, the sign-in page and its headers; first-run setup; the worker reporting in; a backup, also in Settings →
  Backups; [backups.md](backups.md)'s restore after every volume was deleted (the session from before came back signed
  in); and two runs of `update.sh`, one with a code change (56 s, only the api and the worker restarted, still signed
  in). The api took the visitor's address from Caddy's `X-Forwarded-For`, and set the session cookie `Secure` when
  told the connection was HTTPS. UpFork answered every check meanwhile (its origin in 0.21 s at most), and afterwards
  the server matched a snapshot taken before: packages, firewall, kernel modules, network and files.
- **What the installs found and fixed**: `update.sh` looked for the release one folder too shallow in its ZIP, so
  every update stopped with "That ZIP isn't a Sponsor Bot release" (`b13afde`, which also makes `install.sh` warn
  when another web server holds 80 and 443); Npgsql's GSS encryption attempt wrote
  `Error: libgssapi_krb5.so.2: cannot open shared object file` to the log at every start (turned off, `401e721`);
  and, in a WSL distro first, `.env.example` came out of the ZIP with Windows line endings, so the empty password
  line read as filled (the release forces LF and checks; the installer strips `\r` from `.env`).
- **Checks.** 353 backend tests (one new: a bot sends to several chats at once and each chat's messages stay in order;
  the other tests keep one at a time); the panel passes `tsc`, ESLint and `next build` (23 pages, no UI kit).
- **Not done here:** the live end-to-end test with a second Telegram account, the test channel and a Nile payment
  needs Ramin (handoff); Caddy getting its own Let's Encrypt certificate and Telegram's webhooks reaching the server
  weren't part of the server test (Caddy sat behind UpFork's nginx, and no bot was connected).

## After the plan

Ideas that wait until the product is listed: Telegram Stars payments, more TRON tokens, paid broadcasts
(`allow_paid_broadcast`), a hosted demo panel with seeded data for the listing, and referral rewards for bot users.
