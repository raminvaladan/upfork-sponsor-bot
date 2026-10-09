# Sponsor Bot

A Telegram "uploader" bot (ربات آپلودر) with a web admin panel. Channel posts link into the bot. The bot asks visitors
to join the sponsor channels, checks that they did, and then delivers the content, either for good or for a limited
time. The panel runs any number of bots and their content, sponsor campaigns, statistics and broadcasts.

- **Backend:** ASP.NET Core (.NET 10), EF Core, PostgreSQL, Redis
- **Panel:** Next.js 16, React 19, Tailwind CSS 4
- **Deploy:** docker compose with Caddy for HTTPS, self-hosted

No bot tokens ship with the project. You create your bots with @BotFather and paste their tokens into the panel. The
bot server has to run somewhere `api.telegram.org` is reachable, which rules out servers in Iran.

The build plan and its progress are in [docs/plan.md](docs/plan.md).

Sold on [upfork.dev](https://upfork.dev).
