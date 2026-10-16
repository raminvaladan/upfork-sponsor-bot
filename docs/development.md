# Development

How to run Sponsor Bot on your own computer, to change it. Servers run it from `deploy/docker-compose.yml` instead
([install.md](install.md)).

## What you need

- .NET SDK 10
- Node.js 22
- PostgreSQL 18. On Windows, `scripts/dev-db.ps1` runs a cluster of its own from the installed programs (port 5434,
  data next to the project folder); elsewhere, any PostgreSQL 18 with a `sponsorbot` role and database will do: set
  `ConnectionStrings__Postgres`.

## Run it

```powershell
pwsh scripts/dev-db.ps1                                   # PostgreSQL on port 5434 (Windows)
dotnet run --project backend/src/SponsorBot.Host          # the host on http://localhost:5470 (api and worker)
npm --prefix panel run dev                                # the panel on http://localhost:4700
```

Open http://localhost:4700. A new database asks for first-run setup: the workspace name, the time zone and the owner's
account. (A production server asks for its setup code first, `Setup:Code`; development runs without one.) The panel forwards `/api` to the host, so the session cookie stays on one origin, as it does behind Caddy in
production. The UI kit, every component in both themes, is at http://localhost:4700/ui-kit (development only: the
release doesn't build it).

## The fake Telegram

In development (`appsettings.Development.json`) the host talks to the **fake Telegram** (`Telegram:UseFake`): it
answers every Bot API call in-process, takes any token-shaped value as a new bot, and with `Telegram:FakeTraffic`
invents visitors who start each polling bot every few seconds. The connect dialog offers "Use a demo token" while it's
on. Any public `@username` is a channel where every bot is a full admin, which is enough to try the gate pages; its id
comes from the name, so it stays the same across restarts. Production refuses to start with the fake.

To keep made-up visitors out of a database you care about, run the host on a second one for trying things out:
`--ConnectionStrings:Postgres="Host=localhost;Port=5434;Database=sponsorbot_demo;Username=sponsorbot;Password=…"`
(create it once with `CREATE DATABASE sponsorbot_demo OWNER sponsorbot`; the host sets it up on start).

To use the real Telegram, start the host with the `live` launch profile (`launchSettings.json`), which switches the
fake off. If Telegram is only reachable through a proxy, set it too:

```powershell
$env:Telegram__UseFake = "false"
$env:Telegram__Proxy = "socks5://127.0.0.1:1080"
dotnet run --project backend/src/SponsorBot.Host
```

Webhooks need the panel's public HTTPS address (`PublicUrl`, set from `DOMAIN` in production). Without it, bots run
on long polling, which works anywhere.

## A public demo

`Demo:Enabled` turns a server into a public demo (UpFork runs one at sponsorbot-demo.upfork.dev): the fake Telegram runs
in production (`Telegram:UseFake`, with `Telegram:FakeTraffic` slowed by `FakeTrafficMinSeconds`/`MaxSeconds`), the
sign-in page offers the shared account (`Demo:Email`, `Demo:Password`) and a banner says the data goes back to the start
every `Demo:ResetMinutes`. Everyone shares that account, so the demo closes what would lock others out or keep their
files: the account's own settings, the team and its invites, first-run setup, the backup download and uploads
(`DemoGuard`). Resetting the data is the server's job (a copy of a seed database, its dates moved up to today).

The seed is a month of a made-up workspace that the app builds itself: `DemoSeed` in the tests drives the API, the fake
Telegram and the fake TRON with a clock that walks the month (bots, channels, uploads, visitors through the gate,
sponsors, ad orders and payments, a broadcast, a team), so every chart and list agrees. It runs only when asked:

```powershell
$env:SPONSORBOT_DEMO_SEED = "sponsorbot_demo_seed"    # the database to write, kept afterwards
$env:SPONSORBOT_DEMO_KEYS = "C:/path/to/demo/keys"     # the key ring the demo host will use for the bots' tokens
dotnet test backend/tests/SponsorBot.Tests --filter DemoSeed
```

## What runs in the background

The worker role runs these loops; tests switch each off and tick it by hand.

- **Updates** come in through the webhook (or the poller) into the `inbox` table and are handled by
  `InboxProcessor`, 32 at a time (`Worker:Concurrency`), one at a time per person. Everything a bot says goes through
  the `outbox` and its sender (one per bot, by lease), at most 25 messages a second, to 4 chats at once
  (`Telegram:SendConcurrency`).
- **Campaigns** run on a clock (every 30 s): `Campaigns:Clock=false`, then `CampaignClock.TickAsync`.
- **The ad shop** has a clock of its own (every 30 s orders nobody reviewed in time expire and holds that ran out are
  released; every 10 minutes it fills the weekly patterns up to the booking horizon): `AdShop:Clock=false`, then
  `AdShopClock.TickAsync(sync)`. Orders are made in the bot; `AdOrderTests` drives every step through the fake
  Telegram.
- **Payments and paid times** go round on a quicker loop (`AdShopRunner`, every 5 seconds, woken at once by a new
  transaction hash): it looks payments up on TRON and runs the paid times. Same switch, then
  `AdShopRunner.TickAsync`. TronGrid is the real one in development, on whichever network the Payments page says;
  tests use `FakeTronGrid`, where `Pay(network, from, to, amount, at)` makes a transfer and returns its hash. To try a
  real payment, set Nile on the Payments page with a Nile wallet's address and a TronGrid key, get test USDT from
  nileex.io, and send the hash to the bot (this needs the real Telegram).
- **Statistics** are written as events in the same transaction as each update (`StatsLog`) and rolled up every hour
  by `StatsRollup` (it looks every 5 minutes; an hour is rolled up two minutes after it ends). The page reads the
  rolled-up hours and the raw events after them, so it's never behind: `Statistics:Rollup=false`, then
  `StatsRollup.RollUpAsync`. To make the roll-up start over, delete the `stats` row from `app_settings` and empty
  `stat_hours` and `user_days`: the next run rolls up everything the events table holds.
- **Broadcasts and channel posts** (`BroadcastRunner`, once a second, by lease) start scheduled broadcasts, hand each
  bot its next few people, read back what the send queue did, and post channel posts at their time:
  `Broadcasts:Runner=false`, then `BroadcastRunner.TickAsync`, where each call stands for a second.

Every table's CSV comes from the API (`/api/statistics/export/{table}` and `/api/export/{list}`), never from the
browser, so a file always has every row.

## Team, sessions and limits

Sign-ins are rows in `panel_sessions`, checked on every request, so a role, a bot limit or a removal counts on the
next click.

A member limited to some bots works inside them for the whole request: `BotScope.Current` (set by `UseBotScope` after
authentication) feeds the EF query filters on every bot-owned table. Raw SQL is outside those filters: pass
`BotScope.Effective(bot)` to it, as the Overview and Statistics do. Background jobs run with no scope and see
everything.

The API's rate limits come from configuration: `RateLimits:ApiPerMinute` (600), `RateLimits:SensitivePerMinute`
(20: test sends, one-off messages, exports), `RateLimits:JoinPerMinute` (10) and `RateLimits:SignInPerMinute`. The
tests raise them (`ApiFactory`) and turn them down again where they check them.

To try two-step sign-in or the other roles, invite someone on the Team page (any made-up address; open the link in a
private window).

## Backups

`deploy/backup.sh` runs in the `backup` service of the Docker setup; [backups.md](backups.md) is the guide. To try it
against a local database (Git Bash or Linux, PostgreSQL's programs on the path; on Windows use relative folders,
because GNU tar takes `C:` for a remote host):

```bash
PGHOST=localhost PGPORT=5434 PGUSER=sponsorbot PGPASSWORD=… PGDATABASE=sponsorbot_demo \
  BACKUP_DIR=backups KEYS_DIR=keys KEEP_DAILY=2 sh backup.sh once
```

run from a scratch folder holding a copy of the script and of `backend/src/SponsorBot.Host/data/keys`. Each run writes
the `backup` row of `app_settings`, which Settings → Backups reads.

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

The load test, `scripts/load-test.ps1`, runs an api and some workers against their own database and sends them made-up
visitors at a steady rate; [load-test.md](load-test.md) has the numbers.

## Database changes

Migrations are EF Core's. The host applies them at startup, behind an advisory lock.

```powershell
cd backend
dotnet tool restore
dotnet ef migrations add <Name> --project src/SponsorBot.Data --startup-project src/SponsorBot.Data --output-dir Migrations
```

The foreign keys that every update writes to are `DEFERRABLE INITIALLY DEFERRED` (migration `LoadTuning`), which EF's
model can't express: a migration that drops and recreates one of them must make it deferrable again.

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
the bots and the background jobs (any number of workers can share a database). Every worker writes a heartbeat, which
the panel's top bar and Overview read.
