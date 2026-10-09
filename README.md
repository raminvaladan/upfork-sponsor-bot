# Sponsor Bot

A Telegram "uploader" bot (ربات آپلودر) with a web admin panel. Channel posts link into the bot. The bot asks visitors
to join the sponsor channels, checks that they did, and then delivers the content, either for good or for a limited
time. The panel runs any number of bots and their content, sponsor campaigns, a self-service ad shop paid in
USDT on TRON, statistics and broadcasts.

- **Backend:** ASP.NET Core (.NET 10), EF Core, PostgreSQL
- **Panel:** Next.js 16, React 19, Tailwind CSS 4
- **Deploy:** docker compose with Caddy for HTTPS, self-hosted

No bot tokens ship with the project. You create your bots with @BotFather and paste their tokens into the panel. The
bot server has to run somewhere `api.telegram.org` is reachable, which rules out servers in Iran.

## Layout

| Folder     | What                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------ |
| `backend/` | The .NET solution: `SponsorBot.Host` (API and worker), `SponsorBot.Core`, `SponsorBot.Data`, tests |
| `panel/`   | The Next.js admin panel                                                                    |
| `deploy/`  | `docker-compose.yml`, the Caddyfile and `.env.example`                                     |
| `scripts/` | Development helpers, such as the local PostgreSQL                                          |
| `docs/`    | [The plan](docs/plan.md), [the handoff](docs/handoff.md) and [development notes](docs/development.md) |

The build plan and its progress are in [docs/plan.md](docs/plan.md).

Sold on [upfork.dev](https://upfork.dev).
