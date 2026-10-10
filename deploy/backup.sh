#!/bin/sh
# Nightly backups for Sponsor Bot: the database (pg_dump, custom format) and the key ring that encrypts the bot tokens
# and the TronGrid key. One without the other is not a backup: the tokens in the dump can't be read without the keys.
#
# Runs in the "backup" service of docker-compose.yml (the postgres image, so pg_dump matches the server):
#   backup.sh          wait for BACKUP_AT (UTC) every day, back up, keep KEEP_DAILY dailies and KEEP_WEEKLY Sundays
#   backup.sh once     back up now and stop (docker compose run --rm backup once)
#
# Each run writes its result to the app_settings row "backup", which Settings → Backups shows.
# Restoring: docs/backups.md.

set -u
# Dumps hold the encrypted tokens and the key archives the keys: readable by root alone.
umask 077

BACKUP_DIR="${BACKUP_DIR:-/backups}"
KEYS_DIR="${KEYS_DIR:-/keys}"
BACKUP_AT="${BACKUP_AT:-03:30}"
KEEP_DAILY="${KEEP_DAILY:-7}"
KEEP_WEEKLY="${KEEP_WEEKLY:-4}"

log() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $*"; }

# Keeps the newest $2 dumps in folder $1, with their key archives; removes the rest.
prune() {
  ls -1t "$1"/sponsorbot-*.dump 2>/dev/null | tail -n +"$(($2 + 1))" | while read -r old; do
    stamp=$(basename "$old" .dump | sed 's/^sponsorbot-//')
    rm -f "$old" "$1/keys-$stamp.tar.gz"
    log "removed $(basename "$old")"
  done
}

# Writes how the last backup went where the panel reads it (quotes doubled for SQL). Never fails the backup itself.
record() {
  json=$(printf '%s' "$1" | sed "s/'/''/g")
  psql -q -v ON_ERROR_STOP=1 -c "INSERT INTO app_settings (key, value, updated_at)
    VALUES ('backup', '$json'::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at" >/dev/null 2>&1 \
    || log "couldn't record the result in the database"
}

backup_once() {
  stamp=$(date -u +%Y-%m-%dT%H%M%SZ)
  daily="$BACKUP_DIR/daily"
  weekly="$BACKUP_DIR/weekly"
  mkdir -p "$daily" "$weekly"
  partial="$daily/.sponsorbot-$stamp.partial"

  if ! pg_dump --format=custom --compress=9 --file="$partial"; then
    rm -f "$partial"
    log "pg_dump failed"
    record "{\"at\": \"$(date -u +%Y-%m-%dT%H:%M:%SZ)\", \"ok\": false, \"error\": \"pg_dump failed\"}"
    return 1
  fi
  mv "$partial" "$daily/sponsorbot-$stamp.dump"
  if ! tar -C "$KEYS_DIR" -czf "$daily/keys-$stamp.tar.gz" .; then
    log "couldn't archive the key ring"
    record "{\"at\": \"$(date -u +%Y-%m-%dT%H:%M:%SZ)\", \"ok\": false, \"error\": \"the key ring could not be archived\"}"
    return 1
  fi

  # Sundays are kept longer.
  if [ "$(date -u +%u)" = "7" ]; then
    cp "$daily/sponsorbot-$stamp.dump" "$daily/keys-$stamp.tar.gz" "$weekly/"
  fi
  prune "$daily" "$KEEP_DAILY"
  prune "$weekly" "$KEEP_WEEKLY"

  bytes=$(wc -c < "$daily/sponsorbot-$stamp.dump" | tr -d ' ')
  kept=$(ls -1 "$daily"/sponsorbot-*.dump "$weekly"/sponsorbot-*.dump 2>/dev/null | wc -l | tr -d ' ')
  log "backed up sponsorbot-$stamp.dump ($bytes bytes), $kept kept"
  record "{\"at\": \"$(date -u +%Y-%m-%dT%H:%M:%SZ)\", \"ok\": true, \"file\": \"sponsorbot-$stamp.dump\", \"bytes\": $bytes, \"kept\": $kept, \"keepDaily\": $KEEP_DAILY, \"keepWeekly\": $KEEP_WEEKLY, \"time\": \"$BACKUP_AT\"}"
}

if [ "${1:-}" = "once" ]; then
  backup_once
  exit $?
fi

log "backups every day at $BACKUP_AT UTC into $BACKUP_DIR, keeping $KEEP_DAILY daily and $KEEP_WEEKLY weekly"
while true; do
  now=$(date -u +%s)
  next=$(date -u -d "$BACKUP_AT" +%s)
  [ "$next" -le "$now" ] && next=$((next + 86400))
  sleep $((next - now))
  backup_once || log "this backup failed; the next one is tomorrow"
  sleep 60
done
