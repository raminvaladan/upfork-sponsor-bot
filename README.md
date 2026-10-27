# Sponsor Bot

A Telegram "uploader" bot (ربات آپلودر) with a web admin panel in English and Persian. Channel posts link into the
bot. The bot asks visitors to join the sponsor channels, checks that they did, and then delivers the content, either
for good or for a limited time. The panel runs any number of bots and their content, sponsor campaigns, a
self-service ad shop paid in USDT or TRX on TRON, statistics, broadcasts and a team with roles.

> **راهنمای فارسی:** نصب و دسترسی مالک در [docs/install.fa.md](docs/install.fa.md)، کار با پنل و ربات در
> [docs/guide.fa.md](docs/guide.fa.md).

- **Backend:** ASP.NET Core (.NET 10), EF Core, PostgreSQL
- **Panel:** Next.js 16, React 19, Tailwind CSS 4; English and Persian (right to left), light and dark
- **Deploy:** docker compose with Caddy for HTTPS and nightly backups, self-hosted; `install.sh` sets it up

No bot tokens ship with the project. You create your bots with @BotFather and paste their tokens into the panel. The
bot server has to run somewhere `api.telegram.org` is reachable, which rules out servers in Iran.

## Start here

1. **Install** on an Ubuntu or Debian server outside Iran, with a domain pointing at it:

   ```bash
   sudo bash install.sh --domain panel.example.com
   ```

2. **Open the panel** at that address. The first visit asks for the **setup code** the installer printed, then your
   workspace and your owner account.
3. **Owner access** stays on the server: `sudo ./manage.sh list-users`, `make-owner <e-mail>`,
   `reset-password <e-mail>` and `setup-code`. Whoever runs the server can always take the owner role back.

| Guide | What's in it |
| --- | --- |
| [docs/install.md](docs/install.md) ([فارسی](docs/install.fa.md)) | The server, DNS, installing, first sign-in, **owner access**, connecting bots and channels, payments, updating, backups, troubleshooting |
| [docs/guide.md](docs/guide.md) ([فارسی](docs/guide.fa.md)) | Every page of the panel, the bot's commands, the ad shop from order to payment, roles, limits and defaults |
| [docs/backups.md](docs/backups.md) | What the nightly backups hold, copying them off the server, restoring |
| [docs/load-test.md](docs/load-test.md) | How much one server handles, and how it was measured |
| [docs/development.md](docs/development.md) | Running and changing it on your own computer |

## What it does

- **Bots**: any number, by token, on webhooks or long polling, with queues that keep within Telegram's limits; each
  bot speaks English or Persian.
- **Content**: uploaders send the bot videos, files or albums; each gets a link, a ready channel post and optional
  timed views (the messages delete themselves).
- **The gate**: visitors join your channels before they get the content; the gate shrinks as they join and deletes
  itself; people who leave are asked again.
- **Sponsor campaigns**: a sponsor's channel in the gate until a target or a date, with caps, priorities, its own
  invite link per campaign and a private report page for the sponsor.
- **The ad shop**: rate cards priced in USDT or TRX (sponsorships also by the block, like 30 TRX per 1,000 joins), a
  booking calendar, ordering in the bot with `/ads`, a review queue, payment in either coin on TRON checked on the
  blockchain (the other coin at the rate locked when the order is approved), and the paid posts, sponsorships and
  broadcasts run on time.
- **Statistics**: visitors, sources, the gate funnel, content, channels, campaigns and revenue, any date range,
  every table as CSV.
- **People and broadcasts**: users with profiles and bans, broadcasts to segments with live progress, channel posts
  with a Watch button.
- **Team and security**: owner, admins, operators and viewers (optionally limited to some bots), two-step sign-in,
  sessions, an audit log, rate limits, a setup code for the first visit, and nightly backups with a restore guide.

## Layout

| Folder     | What                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------ |
| `backend/` | The .NET solution: `SponsorBot.Host` (API and worker), `SponsorBot.Core`, `SponsorBot.Data`, `SponsorBot.Telegram`, `SponsorBot.Tron`, tests, and the load-test tool |
| `panel/`   | The Next.js admin panel                                                                    |
| `deploy/`  | `docker-compose.yml`, the Caddyfile, `.env.example` and the backup script                  |
| `scripts/` | The local PostgreSQL for development, the load test and the release                        |
| `docs/`    | The guides above, in English and Persian                                                   |

`install.sh` installs, `update.sh` updates to a new release, `manage.sh` handles owner access and accounts.

Free on [upfork.dev](https://upfork.dev), under the MIT license: see [`LICENSE`](LICENSE).
