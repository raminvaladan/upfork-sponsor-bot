# Sponsor Bot on UpFork

What to enter in Admin → New product for Sponsor Bot, and where its files come from. (Not in the release ZIP:
`.gitattributes` leaves this file out.)

| Field | Value |
| --- | --- |
| Kind | Full-stack (`fullstack`) |
| Title | Sponsor Bot — Telegram Uploader Bot with Forced Channel Join, Ad Shop and Admin Panel |
| URL name | `telegram-uploader-bot-forced-join` |
| Summary | A self-hosted Telegram uploader bot: content links that ask visitors to join your sponsor channels first, sponsor campaigns with reports, an ad shop paid in USDT or TRX on TRON, statistics, broadcasts and a team, run from one modern admin panel. ASP.NET Core, PostgreSQL and Next.js, installed with one script. |
| Categories | Your call from the site's list (bots, admin panels, dashboards fit) |
| Tags | telegram-bot, uploader-bot, forced-join, sponsor-channels, admin-panel, usdt, tron, aspnet-core, nextjs, postgresql |
| Plan and price | Your call |
| Files | `dist/sponsor-bot-1.0.0.zip`, made by `bash scripts/release.sh` (365 files, under 1 MB: no tokens, keys or passwords in it, checked by the script) |
| Cover video | `dist/sponsor-bot-tour.mp4` (40 s, 1440×900, 1.9 MB): Overview, Statistics, Channels, Content, a campaign, the calendar, an order, a broadcast, Users, Team |
| Pictures | `dist/screenshots/` (made from the demo database): the sign-in page, Overview, Statistics, Channels, Content, a campaign, the calendar, an order, Payments, Users, a profile, a broadcast, a bot, Team and rate cards, each light and dark at 1440×900 (2x), and two phone shots |

The title leads with what people search for ("Telegram uploader bot", "forced channel join", "admin panel"); the first
48 characters carry them. The URL name stays when the title changes.

## Description

```markdown
Sponsor Bot is the Telegram "uploader bot" business, built properly. You post content links in your channels; when someone opens one, the bot asks them to join your sponsor channels first, checks that they did, and then delivers the video or files, for good or for a limited time. Sponsors pay you for those joins, advertisers book posts in your channels through the bot, and everything is run from a fast, modern admin panel on your own server.

## What it does

- **Any number of bots** from one panel, each with its own content, channels, texts and statistics. Webhooks or long polling, with queues that keep every bot inside Telegram's limits.
- **Uploading through Telegram.** Uploaders join by a one-time link and send the bot videos, files or albums; each upload gets its own link and a ready channel post. Deliveries can be protected from forwarding and can delete themselves after a set time.
- **The forced-join gate.** Visitors see only the channels they haven't joined yet, the gate shrinks as they join and disappears, and people who leave later are asked again. Every word the bot says is editable, with a live preview.
- **Sponsor campaigns.** Put a sponsor's channel in the gate until a target number of joins or a date, with daily caps and priorities. Each campaign has its own invite link, so a join is credited once and leaves are counted; the sponsor gets a private live report page.
- **A self-service ad shop.** Rate cards for channel posts, gate sponsorships and broadcasts, priced in USDT or TRX, with sponsorships sold by the block if you like (30 TRX per 1,000 joins); a booking calendar with weekly patterns; advertisers order with /ads in the bot, step by step, and see the ad exactly as it will run. You approve or reject with a reason, they pay in USDT or TRX on TRON, the payment is checked on the blockchain, and the post goes up, pins and comes down on time.
- **Statistics.** New and active people, sources, the gate funnel, a weekday × hour heatmap, top content, joins per channel, campaign retention and cost per join, ad revenue; any date range, every table as CSV.
- **People and broadcasts.** Search everyone who used your bots, see each person's history, ban and unban; send broadcasts to segments (new, active, away, by source, by language…) with pictures, video and buttons, paced and followed live.
- **A team.** Owner, admins, operators and viewers, each optionally limited to some bots; two-step sign-in with an authenticator app; sessions you can end; an audit log of every change.

## Built to run for real

One script installs it on an Ubuntu or Debian server: Docker, PostgreSQL, the API, a worker, the panel and automatic HTTPS with Caddy, plus nightly backups of the database and its keys with a restore guide. One api and one worker handled 200 updates a second on a 4-core machine in our load test (included, with the numbers). Bot tokens and keys are encrypted at rest, the API is rate limited and sends strict security headers, and updates are handled in order per person, once, with retries. Light and dark themes, and it works on a phone.

## What's included

- The full source: the ASP.NET Core backend (API and worker), the Next.js admin panel, and 350+ automated tests
- `install.sh` and `update.sh`, the Docker Compose setup, the Caddy configuration and the backup service
- Guides: installing (from DNS to your first gated post), backups and restoring, development, and the load test
- A fake Telegram for development and tests, so you can work on it without real bots

## Stack and requirements

- .NET 10 (ASP.NET Core, EF Core), PostgreSQL 18, Next.js 16, React 19, Tailwind CSS 4
- A server outside Iran that can reach api.telegram.org (2 cores and 2 GB of memory at least), and a domain
- Your own bot tokens from @BotFather; for payments, your own TRON wallet address and a TronGrid API key
```

## Before publishing

- The live end-to-end test with the real Telegram and a Nile payment (handoff: "Not done yet") hasn't been run on a
  server yet; the listing's claims all come from the tests, the load test and the demo database.
- Pick the name: "Sponsor Bot" is the working name throughout the panel and the docs.
