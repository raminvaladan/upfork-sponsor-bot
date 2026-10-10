# Installing Sponsor Bot

From a fresh server to a bot that gates your content behind your channels, in about half an hour. You need:

- **A server outside Iran** (the bots talk to `api.telegram.org`, which is blocked there): Ubuntu 22.04 or 24.04, or
  Debian 12, with 2 CPU cores and 2 GB of memory at least (4 and 4 are comfortable), 20 GB of disk, and root access.
  Any VPS provider in Europe is a good choice: Telegram's servers are there, so the bot answers faster.
- **A domain or subdomain** for the panel, such as `panel.example.com`, whose DNS you can change.
- **A Telegram account**, to create bots with @BotFather.
- For the ad shop's payments (optional): **a TRON wallet address** that receives USDT, and **a TronGrid API key**.

## 1. Point the domain at the server

At your DNS provider, add an **A record** for the panel's name (`panel` in `panel.example.com`) with the server's IPv4
address. If you use Cloudflare, leave the cloud grey ("DNS only") for this record: Caddy gets the HTTPS certificate
itself. It can take a few minutes to take effect; `ping panel.example.com` from your computer shows when it has.

## 2. Install

Copy the release to the server and run the installer as root:

```bash
scp sponsor-bot-1.0.0.zip root@your-server:
ssh root@your-server
apt-get install -y unzip && unzip sponsor-bot-1.0.0.zip && cd sponsor-bot
bash install.sh --domain panel.example.com
```

The installer:

- checks that the server can reach Telegram, that the domain points at it, that it has enough memory and that no
  other web server holds ports 80 and 443 (Caddy needs them: use a server that doesn't run a website already);
- installs Docker if it isn't there (with Docker's official script);
- writes `deploy/.env` with your domain and a new random database password (keep this file: it's in the backups'
  restore steps);
- opens ports 80 and 443 if the `ufw` firewall is on;
- builds and starts everything: PostgreSQL, the api, a worker, the panel, Caddy (HTTPS) and the nightly backups.

The first build takes a few minutes. Running it again is safe: it keeps the settings and data it finds.

If the server can only reach Telegram through a proxy, add `--proxy socks5://host:port` (or an `http://` proxy).

## 3. First sign-in

Open `https://panel.example.com`. The first visit asks for the workspace's name, its time zone (every schedule,
calendar and statistic uses it) and your owner account. Then, in **Settings → Two-step sign-in**, turn on codes from
your phone: the panel holds your bots' tokens and your payment settings.

## 4. Connect a bot

1. In Telegram, open **@BotFather**, send `/newbot`, and pick a name and a username ending in `bot`. BotFather answers
   with the bot's **token** (`123456789:AA…`). Anyone with the token controls the bot: paste it only into the panel.
2. Optional, in BotFather: `/setuserpic` for its photo, `/setdescription` for the text people see before they start
   it.
3. In the panel, **Bots → Connect a bot**, paste the token and keep **Webhook** (Telegram sends updates to your server
   at once). The panel checks the token and shows the bot.

Run as many bots as you like; each is connected the same way.

## 5. Add your channels

The gate asks visitors to join your channels before they get the content, so the bot must be an **admin** of each:

1. In the channel, open **Administrators → Add admin**, search for your bot's username and add it with at least
   **Invite users via link**. Add **Post messages** for channel posts and **Delete messages** if you want posts taken
   down on time (the ad shop does).
2. In the panel, **Channels → Add a channel**, type its `@username` (or paste its link, or forward one of its posts to
   the bot). The panel checks the bot's rights and shows what's missing, if anything.

Sponsors' channels work the same way: the sponsor adds your bot as an admin, and you create a **campaign** for them
under **Campaigns**.

## 6. Upload content

On the bot's page, **Invite** under Uploaders gives a link (and a QR code). Open it in Telegram from the account that will
upload, tap Start, and send the bot videos, files or albums. Each upload becomes content with its own link and a
ready-made channel post; **Content** lists them, and **Channel posts** publishes a post with a Watch button for you.

## 7. Payments for the ad shop (optional)

Advertisers pay in USDT on TRON, straight to your wallet; the panel checks each payment on the blockchain.

1. Your **TRON address**: any wallet you control (TronLink, Trust Wallet, an exchange deposit address is *not*
   suitable). The bot never needs its private key.
2. A **TronGrid API key**: sign up at trongrid.io, create a key, copy it.
3. In the panel, **Payments → Set up payments**: the network (**TRON mainnet**; **Nile testnet** is for trying the
   shop end to end with test USDT first), the address, the key, and **Test TronGrid** to check it.

Then add rate cards under **Rate cards** and times under **Calendar**; advertisers order with `/ads` in your bot.

## 8. The team

**Team → Invite someone** makes a one-time link for each person (admin, operator or viewer, optionally limited to
some bots). Pass it on; they choose their own password.

## Updating

When a new release comes out, copy its ZIP next to the folder and run:

```bash
cd sponsor-bot
bash update.sh ../sponsor-bot-1.1.0.zip
```

It makes a backup first, replaces the files (keeping `deploy/.env` and `deploy/backups`), rebuilds, restarts and
updates the database. People stay signed in.

## Backups

Every night at 03:30 UTC the server saves the database and the key ring into `deploy/backups` and keeps the last 7
days and 4 Sundays. Settings → Backups shows the last one. **Copy them off the server** now and then; how, and how to
restore: [backups.md](backups.md).

## Bigger loads

One api and one worker handle about 200 updates a second on 4 cores ([load-test.md](load-test.md)). For more, or
when the server is far from Telegram:

```bash
cd sponsor-bot/deploy
docker compose up -d --scale worker=2
```

## When something's wrong

| What | What to do |
| --- | --- |
| The panel doesn't open, or the browser warns about the certificate | The domain must point at the server and ports 80 and 443 must be open. `cd deploy && docker compose logs caddy` says why the certificate wasn't issued. |
| A bot doesn't answer | Its page in the panel shows Telegram's view of the webhook and the last error. From the server, `curl -I https://api.telegram.org` must answer; if it doesn't, set `TELEGRAM_PROXY` in `deploy/.env` and run `bash install.sh` again. |
| "Telegram refused this bot's token" | The token was revoked in @BotFather: get the new one there and use **Replace the token** on the bot's page. |
| A channel shows a problem | The bot lost its admin rights there, or a right it needs; give them back and press **Check again**. |
| Forgot the password | `cd deploy && docker compose exec api dotnet SponsorBot.Host.dll reset-password you@example.com` prints a new one (add `--two-step-off` if the phone is lost too). |
| Anything else | `cd deploy && docker compose logs --tail 200 api worker` |

## Removing it

`cd deploy && docker compose down` stops everything and keeps the data. `docker compose down -v` also **deletes the
database and the key ring**: only after copying a backup off the server.
