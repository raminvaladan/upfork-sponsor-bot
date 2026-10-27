# Installing Sponsor Bot

From a fresh server to a bot that gates your content behind your channels, in about half an hour. This guide covers
the server, the first sign-in, **owner access** (how you become and stay the panel's owner), connecting bots
and channels, payments, updates, backups and troubleshooting. How to use the panel day to day is in
[guide.md](guide.md). (In Persian: [install.fa.md](install.fa.md) and [guide.fa.md](guide.fa.md).)

## What you need

| What | Details |
| --- | --- |
| **A server outside Iran** | Ubuntu 22.04 or 24.04, or Debian 12; root access. The bots talk to `api.telegram.org`, which is blocked in Iran. A VPS in Europe is a good choice: Telegram's servers are there, so the bots answer faster. |
| **Size** | 2 CPU cores and 2 GB of memory at least (4 and 4 are comfortable), 20 GB of disk. |
| **A domain or subdomain** | For the panel, such as `panel.example.com`, whose DNS you can change. Telegram also delivers updates to it (webhooks), over HTTPS. |
| **Ports 80 and 443 free** | Caddy, the web server in the stack, takes both to get and renew the HTTPS certificate. Use a server that doesn't already run a website. |
| **A Telegram account** | To create bots with @BotFather and to make them admins of your channels. |
| **For the ad shop's payments** (optional) | A TRON wallet address you control, and a free TronGrid API key from trongrid.io. |

Nothing else: the installer adds Docker, and everything else (PostgreSQL, the API, the worker, the panel, Caddy and
the backups) runs in containers.

## 1. Point the domain at the server

At your DNS provider, add an **A record** for the panel's name (`panel` in `panel.example.com`) with the server's IPv4
address. If you use Cloudflare, leave the cloud **grey ("DNS only")** for this record: Caddy gets the HTTPS certificate
itself, and Cloudflare's proxy would get in its way. It can take a few minutes to take effect; `ping
panel.example.com` from your computer shows when it has.

## 2. Install

Copy the release to the server and run the installer as root:

```bash
scp sponsor-bot-1.1.0.zip root@your-server:
ssh root@your-server
apt-get install -y unzip && unzip sponsor-bot-1.1.0.zip && cd sponsor-bot
sudo bash install.sh --domain panel.example.com
```

The installer:

1. checks that the server can reach Telegram, that the domain points at it, that it has enough memory, and that no
   other web server holds ports 80 and 443;
2. installs Docker if it isn't there (with Docker's official script);
3. writes `deploy/.env` with your domain, a new random database password and a **setup code** (keep this file: the
   backups' restore steps need it);
4. opens ports 80 and 443 if the `ufw` firewall is on;
5. builds and starts everything: PostgreSQL, the api, a worker, the panel, Caddy (HTTPS) and the nightly backups;
6. prints the panel's address and the **setup code**.

The first build takes a few minutes. Running it again is safe: it keeps the settings and data it finds.

| Option | What it does |
| --- | --- |
| `--domain panel.example.com` | The panel's address. Asked for if you leave it out. |
| `--proxy socks5://host:port` | Only when the server can reach Telegram only through a proxy (an `http://` proxy works too). |
| `--yes` | Answers yes to every question, for scripted installs. |

## 3. First sign-in

Open `https://panel.example.com`. The first visit is the **setup**:

1. **Setup code**: the code the installer printed at the end (four groups of four letters and digits, like
   `k7pm-x3qa-9fde-2hwn`; capitals, spaces and dashes don't matter). Lost it? On the server, in the `sponsor-bot`
   folder: `sudo ./manage.sh setup-code`.
2. **Workspace name** (your brand or your channels) and **time zone**. Every schedule, calendar and statistic uses the
   time zone; both can be changed later in Settings → Workspace.
3. **Your owner account**: your name, e-mail and a password of at least 10 characters.

Then, in **Settings → Two-step sign-in**, turn on codes from an authenticator app (Google Authenticator, Authy,
1Password…) and keep the ten recovery codes somewhere safe: the panel holds your bots' tokens and your payment settings.

## 4. Owner access

The panel has exactly **one owner**, the account that controls everything, including the team and its admins. As the
person who installs it, that account is yours, and the server gives you the last word over it: whoever can run commands on the server
can always take the owner role back, create a new owner or reset a password. None of this needs e-mail.

**Why setup asks for a code.** A new panel is open to whoever reaches its address first. Certificate logs make new
domains public within minutes, so a stranger could get there before you. The setup code, made by the installer and
kept in `deploy/.env`, proves that whoever finishes setup has the server. Once the owner exists, the code opens
nothing.

All of these run on the server, as root, in the `sponsor-bot` folder:

| Command | What it does |
| --- | --- |
| `sudo ./manage.sh setup-code` | Prints the setup code (until the owner exists). |
| `sudo ./manage.sh list-users` | Lists every panel account: e-mail, name, role, two-step on or off, last sign-in, locked or not. The owner comes first. |
| `sudo ./manage.sh make-owner you@example.com` | Makes this e-mail the owner. If it has no account yet, one is made and its one-off password is printed (add `--name "Your name"` to name it). An existing member is raised to owner, with every bot. **Whoever was owner before becomes an admin**, whom you can then remove under Team. Recorded in the audit log. |
| `sudo ./manage.sh reset-password you@example.com` | Prints a new one-off password for that account, unlocks it and signs it out everywhere. Add `--two-step-off` if the phone and the recovery codes are lost too. |

What to do when:

| Situation | Do this |
| --- | --- |
| Someone else (a developer, a friend, the person who installed it for you) set up the panel | `sudo ./manage.sh make-owner you@example.com`, sign in with the printed password, choose your own under Settings → Password, then remove or downgrade them under Team. |
| You don't want to use the setup page at all | `sudo ./manage.sh make-owner you@example.com` before the first visit. The workspace is then called "My workspace" in UTC until you change it in Settings → Workspace. |
| You forgot the owner's e-mail | `sudo ./manage.sh list-users` |
| You forgot the password | `sudo ./manage.sh reset-password you@example.com` |
| You lost the phone with the authenticator and the recovery codes | `sudo ./manage.sh reset-password you@example.com --two-step-off`, then turn two-step sign-in on again. |
| Too many wrong passwords locked the account | Wait 15 minutes, or reset the password as above (it unlocks too). |
| You sold the workspace or hand it to a partner | `sudo ./manage.sh make-owner their@example.com`: you become an admin and they can remove you. |

Team members (admins, operators and viewers) are invited from **Team** with a one-time link (valid 7 days); they
choose their own passwords. The owner can sign anyone out, turn their two-step sign-in off or remove them; an admin can
do the same for operators and viewers.

## 5. Connect a bot

1. In Telegram, open **@BotFather**, send `/newbot`, and pick a name and a username ending in `bot`. BotFather answers
   with the bot's **token** (`123456789:AA…`). Anyone with the token controls the bot: paste it only into the panel.
2. Optional, in BotFather: `/setuserpic` for its photo, `/setdescription` for the text people see before they start
   it, `/setabouttext` for its profile. Don't set its commands there: the panel manages the bot's menu (it shows
   `/ads` and `/orders` while the bot sells ads).
3. In the panel, **Bots → Connect a bot**: paste the token; the panel asks Telegram and shows the bot. Choose:
   - **Webhook** (recommended on a server): Telegram sends each update to `https://your-domain/tg/<bot>` the moment it
     happens. **Long polling** works too: the worker keeps asking Telegram, with no public address needed.
   - **The bot's language**: English or Persian. It decides the bot's default texts, dates and menu; every text can be
     rewritten under the bot's **Messages**.
4. Press **Connect**. The bot's page shows its people, queues, connection and uploaders.

Run as many bots as you like; each is connected the same way. A bot's token can be replaced later (after `/revoke` in
BotFather) with **Replace the token** on its page.

## 6. Add your channels

The gate asks visitors to join your channels before they get the content, so **the bot must be an admin of each
channel**:

1. In the channel: **Administrators → Add admin**, search for your bot's username, and give it at least **Invite users
   via link**. Add **Post messages** for channel posts and ads, and **Delete messages** if you want ads taken down on
   time.
2. In the panel: **Channels → Add a channel**, pick the bots, then either type the channel's `@username` (or a
   `t.me` link, or a post link from a private channel) and press **Check**, or choose **Forward a post**: the panel
   makes a one-time link (15 minutes); open it in Telegram and forward any post of the channel to the bot.
3. The check shows the bot's rights. **Add to the gate** when they're right; the gate's settings are on the same page.

Sponsors' channels work the same way: the sponsor adds your bot as an admin with "Invite users via link", and you
create a **campaign** for them under **Campaigns**.

## 7. Upload content

On the bot's page, **Uploaders → Invite** makes a one-time link (valid 30 minutes) with a QR code. Open it in Telegram
from the account that will upload and tap **Start**. From then on, every video, file, photo or album that account sends
the bot becomes content with its own link (`https://t.me/<bot>?start=<code>`) and a ready channel post with a ▶️ Watch
button. `/pack` collects several messages into one content (`/done` saves it, `/cancel` drops it), `/list` shows the
latest, `/help` lists the commands. **Content** in the panel lists everything and sets how each one is handed out.

## 8. Payments for the ad shop (optional)

Advertisers pay in **USDT or TRX on TRON**, straight to your own wallet; the panel checks every payment on the
blockchain and never needs the wallet's private key.

1. **Your TRON address**: a wallet you control (TronLink, Trust Wallet, a hardware wallet). Not an exchange deposit
   address: exchanges can change or share them, and refunds go out from your own wallet.
2. **A TronGrid API key**: sign up at trongrid.io, create a key, copy it.
3. In the panel: **Payments → Set up payments**: the address, the network (**TRON mainnet**; the **Nile testnet** is
   for trying the whole shop with test coins first), the key, and **Test TronGrid**. Under Coins, **Take TRX too** is
   on by default; TRX is priced at the market (locked when you approve an order) or at a fixed rate you set. The time
   to pay (15 minutes by default) and the time for the rest after a part payment (48 hours by default) are there too.

Then add **Rate cards** and times in the **Calendar**; advertisers order with `/ads` in your bot. The whole flow is in
[guide.md](guide.md), "The ad shop".

## 9. The team

**Team → Invite someone**: the e-mail, the role (admin, operator or viewer) and optionally the bots they may see. The
panel makes a one-time link (nothing is e-mailed); pass it on, and they choose their own password. Roles are explained
in [guide.md](guide.md), "Team and roles".

## Updating

When a new release comes out, copy its ZIP next to the folder and run:

```bash
cd sponsor-bot
sudo ./update.sh ../sponsor-bot-1.2.0.zip
```

It makes a backup first, replaces the files (keeping `deploy/.env` and `deploy/backups`), rebuilds, restarts and
updates the database. People stay signed in.

## Backups

Every night at 03:30 UTC the server saves the database and the key ring into `deploy/backups` and keeps the last 7
days and 4 Sundays. Settings → Backups shows the last one. **Copy them off the server** now and then; how, and how to
restore: [backups.md](backups.md). Back up right now with `cd deploy && docker compose run --rm backup once`.

## Bigger loads

One api and one worker handle about 200 updates a second on 4 cores ([load-test.md](load-test.md)). For more, or when
the server is far from Telegram:

```bash
cd sponsor-bot/deploy
docker compose up -d --scale worker=2
```

## When something's wrong

| What | What to do |
| --- | --- |
| The panel doesn't open, or the browser warns about the certificate | The domain must point at the server (grey cloud on Cloudflare) and ports 80 and 443 must be open. `cd deploy && docker compose logs caddy` says why the certificate wasn't issued. |
| Setup says the code is wrong | `sudo ./manage.sh setup-code` prints the right one. If `deploy/.env` has none, run `sudo ./install.sh` again, or skip setup with `sudo ./manage.sh make-owner you@example.com`. |
| Setup says the workspace is already set up, and it wasn't you | `sudo ./manage.sh make-owner you@example.com` (section 4). |
| A bot doesn't answer | Its page in the panel shows Telegram's view of the webhook and the last error. From the server, `curl -I https://api.telegram.org` must answer; if it doesn't, set `TELEGRAM_PROXY` in `deploy/.env` and run `sudo ./install.sh` again. |
| "Telegram refused this bot's token" | The token was revoked in @BotFather: get the new one there and use **Replace the token** on the bot's page. |
| A channel shows a problem | The bot lost its admin rights there, or a right it needs; give them back and press **Check again**. Campaigns paused for it resume on their own within a minute. |
| Forgot the password, or lost the phone | `sudo ./manage.sh reset-password you@example.com` (add `--two-step-off` for the phone). |
| The status pill says "Worker offline" | `cd deploy && docker compose ps`, then `docker compose logs --tail 200 worker`. |
| Anything else | `cd deploy && docker compose logs --tail 200 api worker` |

## Removing it

`cd deploy && docker compose down` stops everything and keeps the data. `docker compose down -v` also **deletes the
database and the key ring**: only after copying a backup off the server.
