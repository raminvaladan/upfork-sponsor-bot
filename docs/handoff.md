# Handoff

Where the build stands and how to pick it up. Updated at the end of each session. The plan itself, with every phase's
details and what each delivered, is in [plan.md](plan.md).

## State on 2026-10-09 (end of the second session)

| Phase | What                                              | State                    | Commit    |
| ----- | ------------------------------------------------- | ------------------------ | --------- |
| 0     | Repo and plan                                     | Done                     | `df7ed49` |
| 1     | Foundation and the design system                  | Done                     | `702758c` |
| 2     | Bots (tokens, intake, queues, fake Telegram)      | Done, tested live        | `9bd8ce1` |
| —     | Live-test fixes: no tokens in logs, warm sends    | Done                     | `d19801f`, `f56ddcc`, `fb68abe` |
| 3     | Content (uploads, links, delivery, timed views)   | Done, **not tested live** | `fd4a358` |
| 4     | Channels and the forced-join gate                 | Done, **not tested live** | see `git log` |
| 5     | Sponsor campaigns                                 | **Next**                 |           |
| 6–12  | Ad shop ×3, statistics, users and broadcasts, team and security, scale and ship | To do | |

The backend has 171 tests, all passing. The panel passes `tsc`, ESLint and `next build`.

## Start the next session here

Open a session in `C:\Ramin\upfork-sponsor-bot\upfork-sponsor-bot` and say "phase 5". Before writing code:

1. Read the phase 5 section of [plan.md](plan.md), then the "What phase 5 needs to know" list below.
2. Start the dev database with `pwsh scripts/dev-db.ps1`. It isn't a service and stops when the laptop restarts.
3. Run the backend tests once, to confirm the base is green.

### What phase 5 needs to know (learned so far)

- **A campaign is a gate channel with terms.** Channels already live in `channels` (one row per bot), with health,
  pinning, order and a per-bot invite link named "Gate · @bot". A campaign should point at a channel row (or several,
  one per bot it runs on) rather than keep its own copy of the chat.
- **Attribution needs one invite link per campaign.** Today each channel has a single bot-made link. Phase 5 creates a
  named link per campaign (`createChatInviteLink`, name ≤ 32 characters) and uses it as that channel's join URL while
  the campaign runs. `ChannelService.EnsureInviteLinkAsync` is the place it's made now.
- **`chat_member` updates are already handled** in `GateService.OnChatMemberAsync`: joins warm the membership cache,
  leaves clear it and drive re-gating. The update carries `invite_link` when someone joined through one, which is how
  a join gets credited to a campaign. `channel_joins` already records joins the gate caused (with the gate id).
- **`chat_join_request` updates arrive and are stored but not handled.** Channels with join-request links can be in
  the gate, but a pending request doesn't count as joined yet. Phase 5 should decide: approve automatically, or count
  a request as joined for the gate.
- **The watchdog is half there.** Health flips at once on `my_chat_member` and on failed checks, and `ChannelWatch`
  re-checks every 3 hours. Phase 5 adds pausing the campaign and an alert in the panel when a channel stops being
  ready.
- **The gate picks channels in `GateRules.Pick`** (pinned first, then "per visit" by in-order, spread or random).
  Campaign priority and "least progress first" belong there.
- **Stats already kept:** `gates` (who was asked to join what, kept 90 days) and `channel_joins` (kept for good). The
  sponsor report can be built on them plus per-campaign leaves.

## Not done yet, or waiting on Ramin

- **Live tests, both waiting on the VPN** (start `sponsorbot-api-live`, then):
  - *Phase 3, content:* in the panel, Content → "Invite an uploader to @Upfork_sponser_bot"; open the link in Telegram
    and tap Start; send the bot a short video; it answers with the link and a post.
  - *Phase 4, the gate:* Channels → Add a channel → `@upfork_sponsor` (both bots are admins there). Then, from a
    Telegram account that is **not** in the channel, open the content link: the gate should list Upfork Sponsor with a
    Join button. Tap "I've joined" before joining (a pop-up), join, tap again: the gate disappears and the video
    arrives. Optional: Settings → "When someone leaves" → Remove files, then leave the channel: the video is deleted
    and a reminder arrives.
- **Rotate the two test tokens.** Both appeared in a dev log before `d19801f`. Ramin should `/revoke` them in
  @BotFather and paste the new ones on each bot's page under "Replace the token"; this also tests that feature live.
- **Docker compose has never been run** (this laptop has no Docker). That's phase 12, on a server outside Iran, where
  webhooks get tested too.
- **Product decisions for Ramin:**
  - the name on upfork.dev ("Sponsor Bot" is the working name);
  - the price and plan;
  - whether expired partial ad-shop payments are refunded by hand (the plan assumes yes).

## Running it

| What | How |
| --- | --- |
| Dev database | `pwsh scripts/dev-db.ps1`: PostgreSQL 18 on port 5434, data in `C:\Ramin\upfork-sponsor-bot\dev-db` |
| API, fake Telegram | launch config `sponsorbot-api` (port 5470): simulated visitors, demo tokens in the connect dialog |
| API, fake Telegram, demo data | launch config `sponsorbot-api-demo`: the `sponsorbot_demo` database, seeded with two demo bots, five channels and two weeks of gate history |
| API, real Telegram | launch config `sponsorbot-api-live`: needs Ramin's system-wide VPN (X-VPN) on, because Telegram is blocked from Iran |
| Panel | launch config `sponsorbot-panel` (port 4700), proxies `/api` to 5470 |
| Panel sign-in | `C:\Ramin\upfork-sponsor-bot\secrets\dev-owner.json`, outside the repo (the same account in both databases) |
| Test bots and TronGrid key | `C:\Ramin\upfork-sponsor-bot\telegram_bot.txt` and `tron_api.txt`, outside the repo. Never print them. |

The main dev database holds only the two real test bots in polling mode and Ramin's own /start; keep fake traffic out
of it (use the demo launch config for screenshots). The launch configs live in the UpFork repo's `.claude/launch.json`
(feat/next).

## Lessons so far

- **Tests while the API runs:** a running host locks its DLLs. Stop it, or build the tests elsewhere:
  `dotnet test backend/SponsorBot.slnx --artifacts-path <scratch folder>`.
- **Desktop screenshots:** the preview pane is only 640 px wide, and emulating a larger size just crops it. Use
  headless Chrome through `puppeteer-core` from `C:\Ramin\irinlayer\irinlayer\builder\node_modules`, at 1440 px and
  390 px, light and dark. In Git Bash set `MSYS_NO_PATHCONV=1`, or "/" arguments turn into Windows paths.
- **Shell quoting:** bash heredocs that contain apostrophes, or `\n` inside Python strings, can break the tool's
  shell. Write edits as a Python script with the file tool, then run it.
- **Raw SQL with `unnest`:** `FROM gates, unnest(...) AS id` makes `id` ambiguous; name the column
  (`AS m(channel_id)`).
- **Telegram from Iran:** blocked without the VPN. The UpFork server has `AllowTcpForwarding no` on purpose, so don't
  tunnel through it; one-off read-only checks over `ssh upfork` are fine. TronGrid answers directly from Iran.
- **Security, already fixed:** HttpClient's default logging wrote Bot API URLs, and with them tokens, to the log. The
  Telegram client has `RemoveAllLoggers()`, and a test fails if a token reaches any log line. Keep both when adding
  HTTP clients for Telegram.
- **Live latency:** a cold TLS connection to Telegram costs ~2.5 s through the VPN. Senders warm up with `getMe`, and
  connections stay open for 15 minutes.
