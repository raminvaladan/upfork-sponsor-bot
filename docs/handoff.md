# Handoff

Where the build stands and how to pick it up. Updated at the end of each session. The plan itself, with every phase's
details and what each delivered, is in [plan.md](plan.md).

## State on 2026-10-09 (end of the first session)

| Phase | What                                              | State                    | Commit    |
| ----- | ------------------------------------------------- | ------------------------ | --------- |
| 0     | Repo and plan                                     | Done                     | `df7ed49` |
| 1     | Foundation and the design system                  | Done                     | `702758c` |
| 2     | Bots (tokens, intake, queues, fake Telegram)      | Done, tested live        | `9bd8ce1` |
| —     | Live-test fixes: no tokens in logs, warm sends    | Done                     | `d19801f`, `f56ddcc`, `fb68abe` |
| 3     | Content (uploads, links, delivery, timed views)   | Done, **not tested live** | `fd4a358` |
| 4     | Channels and the forced-join gate                 | **Next**                 |           |
| 5–12  | Campaigns, ad shop ×3, statistics, users and broadcasts, team and security, scale and ship | To do | |

The backend has 115 tests, all passing. The panel passes `tsc`, ESLint and `next build`.

## Start the next session here

Open a session in `C:\Ramin\upfork-sponsor-bot\upfork-sponsor-bot` and say "phase 4". Before writing code:

1. Read the phase 4 section of [plan.md](plan.md), then the "What phase 4 needs to know" list below.
2. Start the dev database with `pwsh scripts/dev-db.ps1`. It isn't a service and stops when the laptop restarts.
3. Run the backend tests once, to confirm the base is green.

### What phase 4 needs to know (learned so far)

- **The bot must be an admin of a sponsor channel to check membership.** `getChatMember` only works reliably when the
  bot is an administrator. Phase 4's "add channel" must call `getChat` and `getChatMember(bot)`, then show exactly which
  right is missing. The right that matters is `can_invite_users`.
- **Telegram doesn't report channels the bot became admin of before it was connected.** `bot_chats` only fills from
  `my_chat_member` updates after connection. So channels are added by `@username`, an invite link or a forwarded post,
  and the live check is the source of truth. `bot_chats` is only a convenience list.
- **`callback_query` updates already arrive, are stored, and are marked done with no action** (`UpdateHandler`). The gate's
  "I've joined" button is the first callback to handle. Answer every callback with `answerCallbackQuery` through the
  outbox (the per-chat limit skips it), or Telegram shows a spinner.
- **The gate goes in front of `DeliveryService.DeliverAsync`.** Today a `/start <code>` delivers immediately. Phase 4
  checks the required channels first, shows only the missing ones, then delivers.
- **Bot texts are constants in `BotTexts.cs`.** Phase 4 makes them editable per bot (welcome, gate, not-available,
  timed note) with variables and a live Telegram-style preview.
- **The test channel** is @upfork_sponsor ("Upfork Sponsor", id -1004469119378). Both test bots are admins there with
  invite, post and delete rights. Use it for the live gate test: someone not in the channel opens a link, gets the
  gate, joins, taps "I've joined", and receives the file.

## Not done yet, or waiting on Ramin

- **Phase 3 live test.** It's waiting on the internet and VPN, and on Ramin sending the file from his own account:
  1. In the panel, Content → "Invite an uploader to @Upfork_sponser_bot".
  2. Open the link in Telegram and tap Start.
  3. Send the bot a short video. The bot answers with the link and a post.
  4. Forward the post to @upfork_sponsor and tap Watch. The video should arrive protected.
  5. Optional: set "Disappears → 5 min" on that content and check that it is deleted.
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
| API, real Telegram | launch config `sponsorbot-api-live`: needs Ramin's system-wide VPN (X-VPN) on, because Telegram is blocked from Iran |
| Panel | launch config `sponsorbot-panel` (port 4700), proxies `/api` to 5470 |
| Panel sign-in | `C:\Ramin\upfork-sponsor-bot\secrets\dev-owner.json`, outside the repo |
| Test bots and TronGrid key | `C:\Ramin\upfork-sponsor-bot\telegram_bot.txt` and `tron_api.txt`, outside the repo. Never print them. |

The dev database holds the two real test bots in polling mode, and Ramin's own /start as their first person. The launch
configs live in the UpFork repo's `.claude/launch.json` (feat/next).

## Lessons from this session

- **Tests while the API runs:** a running host locks its DLLs. Build the tests elsewhere:
  `dotnet test backend/SponsorBot.slnx --artifacts-path <scratch folder>`.
- **Desktop screenshots:** the preview pane is only 640 px wide, and emulating a larger size just crops it. Use
  headless Chrome through `puppeteer-core` from `C:\Ramin\irinlayer\irinlayer\builder\node_modules`, at 1440 px and
  390 px, light and dark. In Git Bash set `MSYS_NO_PATHCONV=1`, or "/" arguments turn into Windows paths.
- **Shell quoting:** bash heredocs that contain apostrophes can break the tool's shell. Write edits as a Python script
  with the file tool, then run it.
- **Telegram from Iran:** blocked without the VPN. The UpFork server has `AllowTcpForwarding no` on purpose, so don't
  tunnel through it; one-off read-only checks over `ssh upfork` are fine. TronGrid answers directly from Iran.
- **Security, already fixed:**
  - HttpClient's default logging wrote Bot API URLs, and with them tokens, to the log. The Telegram client now has
    `RemoveAllLoggers()`, and a test fails if a token reaches any log line.
  - Keep both protections when adding new HTTP clients for the Telegram client: no request logging, and the log test.
- **Live latency:** a cold TLS connection to Telegram costs ~2.5 s through the VPN. Senders warm up with `getMe`, and
  connections stay open for 15 minutes.
