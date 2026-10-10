# Backups

Every night the `backup` service in `deploy/docker-compose.yml` runs `deploy/backup.sh`. It saves two files into
`deploy/backups/daily/`:

- `sponsorbot-<time>.dump`: the whole database (`pg_dump`, custom format, compressed).
- `keys-<time>.tar.gz`: the key ring that encrypts the bot tokens, the TronGrid key, the session cookies and the
  two-step keys.

**Keep the two together.** A dump without its keys restores everything except the secrets in it: every bot would need
its token again, the TronGrid key would have to be entered again, and two-step sign-in would have to be set up again
for everyone. The keys rarely change, so any recent archive will do, but the one taken with the dump is always right.

Sunday's pair is also copied to `deploy/backups/weekly/`. By default the service keeps 7 daily and 4 weekly pairs and
removes older ones. Change the time and how many are kept in `.env`:

```
BACKUP_AT=03:30          # UTC
BACKUP_KEEP_DAILY=7
BACKUP_KEEP_WEEKLY=4
```

Settings → Backups in the panel shows when the last backup ran, whether it worked, its size and how many are kept.

## Copy them off the server

A backup on the same disk as the database doesn't help if you lose the server. Copy `deploy/backups` somewhere else
on a schedule of your own, for example from your own computer (as root: the files are readable only by root on the
server, because the key archive opens the dump's secrets):

```bash
rsync -a --delete root@server:/path/to/sponsorbot/deploy/backups/ ./sponsorbot-backups/
```

Keep the copies just as private.

## Back up now

Before an upgrade or a risky change:

```bash
docker compose run --rm backup once
```

## Restore

The same steps work on the same server or a new one. On a new server, install Sponsor Bot first with the same
`DOMAIN` and copy the backup pair into `deploy/backups/`. Pick the pair to restore; the commands below use
`STAMP` for its time, for example `2026-10-10T033000Z`.

1. Stop the API and the worker, so nothing writes while you restore:

   ```bash
   docker compose stop api worker
   ```

2. Put the key ring back. The host runs as user 1654, so it has to own the files:

   ```bash
   docker run --rm -v sponsorbot_keys:/data -v "$PWD/backups:/backups:ro" alpine sh -c \
     "mkdir -p /data/keys && rm -f /data/keys/*.xml && tar -xzf /backups/daily/keys-STAMP.tar.gz -C /data/keys && chown -R 1654:1654 /data"
   ```

3. Put the database back. `--clean --if-exists` drops what's there first, so the result is exactly the backup:

   ```bash
   docker compose exec -T postgres pg_restore -U sponsorbot -d sponsorbot --clean --if-exists --no-owner \
     < backups/daily/sponsorbot-STAMP.dump
   ```

4. Start everything again:

   ```bash
   docker compose up -d
   ```

5. Open the panel. The Overview should show the API, the database and the worker up, and every bot connected.
   People who were signed in stay signed in, because their sessions and the keys for their cookies came back with the
   backup.

If the domain changed, Telegram still sends each bot's updates to the old address: on each bot's page, switch it to
polling and back to webhook, which tells Telegram the new one.

### Check a backup without restoring it

```bash
docker compose exec -T postgres pg_restore --list < backups/daily/sponsorbot-STAMP.dump | head
tar -tzf backups/daily/keys-STAMP.tar.gz
```

The first lists what the dump holds; the second should list one or more `key-….xml` files.
