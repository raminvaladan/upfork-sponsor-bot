# Development

How to run Sponsor Bot on a Windows laptop without Docker. Production runs from `deploy/docker-compose.yml` instead.

## What you need

- .NET SDK 10
- Node.js 22
- PostgreSQL 18 installed. Only its programs are used; the script below runs its own cluster.

## Run it

```powershell
pwsh scripts/dev-db.ps1                                   # PostgreSQL on port 5434, data in ..\dev-db
dotnet run --project backend/src/SponsorBot.Host          # the host on http://localhost:5470 (api and worker)
npm --prefix panel run dev                                # the panel on http://localhost:4700
```

Open http://localhost:4700. A new database asks for first-run setup: the workspace name, the time zone and the owner's
account. The panel forwards `/api` to the host, so the session cookie stays on one origin, as it does behind Caddy in
production.

In the UpFork repo's `.claude/launch.json`, the same two servers are `sponsorbot-api` and `sponsorbot-panel`.

`sponsorbot-api-demo` runs the host with the fake Telegram on a separate database, `sponsorbot_demo`, so screenshots
and click-throughs never add made-up visitors to the bots in the main dev database. Create it once with
`CREATE DATABASE sponsorbot_demo OWNER sponsorbot` (as `postgres` on port 5434); the host sets it up on start. With
the fake, any public `@username` is a channel where every bot is a full admin, which is enough to try the gate pages;
its id comes from the name, so it stays the same across restarts. To start the demo over, drop and recreate
`sponsorbot_demo` and sign up again with the dev owner's account.

Campaigns run on a clock in the worker (every 30 s). Tests switch it off (`Campaigns:Clock=false`) and tick it by hand
through `CampaignClock.TickAsync`.

The ad shop has a clock of its own (every 30 s orders nobody reviewed in time expire and other holds that ran out are
released; every 10 minutes it fills the weekly patterns up to the booking horizon). Tests switch it off too
(`AdShop:Clock=false`) and tick it through `AdShopClock.TickAsync(sync)`. The demo database's ad shop (rate cards,
patterns, blocks, reservations) was seeded through the API; its orders (#1002–#1007) were written straight into
`ad_orders` and `ad_bookings`, with their pictures in `ad_order_media`, because the demo bots talk to the in-process
fake Telegram, which nothing outside the host can send updates to.

Orders are made in the bot. To try the conversation in development, use the integration tests
(`AdOrderTests` drives every step through the fake Telegram), or the real Telegram with `sponsorbot-api-live`.

Payments and the run queue go round on a quicker loop of their own (`AdShopRunner`, every 5 seconds, woken at once by a
new transaction hash): it looks payments up on TRON and runs the paid times. Tests switch it off with the same
`AdShop:Clock=false` and tick it through `AdShopRunner.TickAsync`. TronGrid is the real one in development (it answers
from Iran without a VPN), on whichever network the Payments page says; tests use `FakeTronGrid`, where
`Pay(network, from, to, amount, at)` makes a transfer and returns its hash. To try a real payment, set Nile on the
Payments page with a Nile wallet's address and the TronGrid key, get test USDT from nileex.io, and send the hash to the
bot (this needs the real Telegram). The demo database's payments, refunds and runs (#1003, #1005, #1007, #1008) were
written by SQL with made-up hashes and a made-up Nile address, and its payment settings have no key.

Statistics are written as events in the same transaction as each update (`StatsLog`) and rolled up every hour by
`StatsRollup` on the worker (it looks every 5 minutes; an hour is rolled up two minutes after it ends). The page reads
the rolled-up hours and the raw events after them, so it's never behind. Tests switch the roll-up off
(`Statistics:Rollup=false`) and run it through `StatsRollup.RollUpAsync`. To make the roll-up start over (after
writing events by hand, say), delete the `stats` row from `app_settings` and empty `stat_hours` and `user_days`: the
next run rolls up everything the events table holds. The demo database got a month of made-up activity on 2026-10-10
(about 2,300 people with ids from 7000000001, nine more pieces of content, 3,600 deliveries and their events) so the
Statistics page has something to show; it was written by SQL, like the demo's orders.

Broadcasts and channel posts go round on their own loop (`BroadcastRunner`, once a second, by lease): it starts
scheduled broadcasts, hands each bot its next few people, reads back what the send queue did, and posts channel
posts at their time. Tests switch it off (`Broadcasts:Runner=false`) and call `BroadcastRunner.TickAsync`, where each
call stands for a second. On 2026-10-10 the demo database got a test broadcast ("Weekend picks", 4,814 people) sent
through the fake Telegram.

Every table's CSV comes from the API (`/api/statistics/export/{table}` and `/api/export/{list}`), never from the
browser, so a file always has every row.

The local owner account used for checks is in `C:\Ramin\upfork-sponsor-bot\secrets\dev-owner.json`, outside the repo.
Keep two-step sign-in off on it: scripts sign in with the password alone. To try two-step sign-in or the other roles,
invite someone on the Team page (any made-up address; open the link in a private window), and remove them after.

## Team, sessions and limits

Sign-ins are rows in `panel_sessions`, checked on every request, so a role, a bot limit or a removal counts on the
next click. Cookies from before phase 11 carry no session and are refused: sign in once more after upgrading.

A member limited to some bots works inside them for the whole request: `BotScope.Current` (set by `UseBotScope` after
authentication) feeds the EF query filters on every bot-owned table. Raw SQL is outside those filters: pass
`BotScope.Effective(bot)` to it, as the Overview and Statistics do. Background jobs run with no scope and see
everything.

The API's rate limits come from configuration: `RateLimits:ApiPerMinute` (600), `RateLimits:SensitivePerMinute`
(20: test sends, one-off messages, exports), `RateLimits:JoinPerMinute` (10) and `RateLimits:SignInPerMinute`. The
tests raise them (`ApiFactory`) and turn them down again where they check them.

## Backups

`deploy/backup.sh` runs in the `backup` service of the Docker setup; [backups.md](backups.md) is the guide. To try it
here against the demo database (Git Bash, PostgreSQL's programs on the path; relative folders, because GNU tar takes
`C:` for a remote host):

```bash
PGHOST=localhost PGPORT=5434 PGUSER=sponsorbot PGPASSWORD=sponsorbot_dev PGDATABASE=sponsorbot_demo \
  BACKUP_DIR=backups KEYS_DIR=keys KEEP_DAILY=2 sh backup.sh once
```

run from a scratch folder holding a copy of the script and of `backend/src/SponsorBot.Host/data/keys`. Each run writes
the `backup` row of `app_settings`, which Settings → Backups reads; delete it afterwards.

## Telegram in development

Telegram is blocked from Iran, so `appsettings.Development.json` points the host at the **fake Telegram**
(`Telegram:UseFake`). It answers every Bot API call in-process, accepts any token-shaped value as a new bot, and with
`Telegram:FakeTraffic` invents visitors who start each polling bot every few seconds. The connect dialog offers
"Use a demo token" while it's on. Production refuses to start with it.

To use the real Telegram from here, start the host with the `live` launch profile (`sponsorbot-api-live` in the
UpFork repo's launch.json), which switches the fake off. With a system-wide VPN on, that's all. With a local proxy
instead, set it too:

```powershell
$env:Telegram__UseFake = "false"
$env:Telegram__Proxy = "socks5://127.0.0.1:1080"
dotnet run --project backend/src/SponsorBot.Host
```

Webhooks need the panel's public HTTPS address (`PublicUrl`, set from `DOMAIN` in production). Without it, bots run
on long polling, which works anywhere.

## Tests and checks

```powershell
dotnet test backend/SponsorBot.slnx                       # unit tests, plus integration tests on the dev database
npm --prefix panel run typecheck
npm --prefix panel run lint
npm --prefix panel run build
```

Each integration test class creates its own database (`sponsorbot_test_<guid>`) on the dev server and drops it
afterwards. To point the tests at another server, set `SPONSORBOT_TEST_ADMIN_DB` to a superuser connection string.

Stop the host before running the tests: a running host locks the DLLs the test build needs to replace.

## Database changes

Migrations are EF Core's. The host applies them at startup, behind an advisory lock.

```powershell
cd backend
dotnet tool restore
dotnet ef migrations add <Name> --project src/SponsorBot.Data --startup-project src/SponsorBot.Data --output-dir Migrations
```

## Server commands

```powershell
dotnet run --project backend/src/SponsorBot.Host -- reset-password someone@example.com
```

This prints a new one-off password, unlocks the account, and signs that user out everywhere. Add `--two-step-off` when
they lost their phone and their recovery codes too. In production, run the same command inside the api container:

```bash
docker compose exec api dotnet SponsorBot.Host.dll reset-password someone@example.com
```

## Roles

The host starts with `--role all` by default. `--role api` serves `/api` and the Telegram webhooks; `--role worker` runs
the bots and the background jobs. Every worker writes a heartbeat, which the panel's top bar and Overview read.
