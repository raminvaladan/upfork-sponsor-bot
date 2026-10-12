#!/usr/bin/env bash
# Updates an installed Sponsor Bot to a new release. It backs up first, puts the new files in place (deploy/.env and
# deploy/backups stay as they are), rebuilds and restarts; the database is brought up to date when the api starts.
#
#   sudo ./update.sh sponsor-bot-1.1.0.zip      # a release ZIP
#   sudo ./update.sh                            # an install made from git: pulls the branch it's on
#
# People who were signed in stay signed in. Restoring the backup it makes: docs/backups.md.

set -euo pipefail

cd "$(dirname "$(readlink -f "$0")")"
ROOT=$(pwd)
DEPLOY="$ROOT/deploy"

step() { printf '\n\033[1;34m==>\033[0m \033[1m%s\033[0m\n' "$*"; }
fail() { printf '\033[1;31mx\033[0m %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || fail "Run it as root: sudo ./update.sh sponsor-bot-<version>.zip"
[ -f "$DEPLOY/.env" ] || fail "deploy/.env is missing: install first with ./install.sh."
ZIP="${1:-}"
[ -n "$ZIP" ] || [ -d "$ROOT/.git" ] || fail "Give the new release: sudo ./update.sh sponsor-bot-<version>.zip"
[ -z "$ZIP" ] || [ -f "$ZIP" ] || fail "$ZIP doesn't exist."
[ -z "$ZIP" ] || ZIP=$(readlink -f "$ZIP")

before=$(cd "$DEPLOY" && docker compose logs api 2>/dev/null | grep -o 'Sponsor Bot [^ ]*' | tail -n1 || true)

step "Backing up first"
(cd "$DEPLOY" && docker compose run --rm backup once) || fail "The backup failed, so nothing was changed."

if [ -n "$ZIP" ]; then
  step "Unpacking $(basename "$ZIP")"
  command -v unzip >/dev/null || { apt-get update -qq && apt-get install -y -qq unzip >/dev/null; }
  command -v rsync >/dev/null || { apt-get update -qq && apt-get install -y -qq rsync >/dev/null; }
  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  unzip -q "$ZIP" -d "$work"
  # sponsor-bot/deploy/docker-compose.yml in a release, deploy/docker-compose.yml if it was zipped without the folder.
  source_dir=$(find "$work" -mindepth 2 -maxdepth 3 -name docker-compose.yml -path '*/deploy/*' -printf '%h\n' | head -n1)
  [ -n "$source_dir" ] || fail "That ZIP isn't a Sponsor Bot release (no deploy/docker-compose.yml in it)."
  source_dir=$(dirname "$source_dir")
  # Everything is replaced except the settings and the backups (and git, if there is one).
  rsync -a --delete --exclude '/deploy/.env' --exclude '/deploy/backups/' --exclude '/.git/' "$source_dir/" "$ROOT/"
  chmod +x "$ROOT/install.sh" "$ROOT/update.sh" "$ROOT/manage.sh" "$DEPLOY/backup.sh"
else
  step "Pulling the new version"
  git -C "$ROOT" pull --ff-only
fi

step "Rebuilding and restarting"
cd "$DEPLOY"
docker compose up -d --build --remove-orphans
for _ in $(seq 1 90); do
  docker compose logs --since 3m api 2>/dev/null | grep -q "started as Api" && break
  sleep 2
done
docker compose logs --since 3m api 2>/dev/null | grep -q "started as Api" \
  || fail "The api didn't start again. See: cd deploy && docker compose logs api (the backup is in deploy/backups)."
docker image prune -f >/dev/null

after=$(docker compose logs api 2>/dev/null | grep -o 'Sponsor Bot [^ ]*' | tail -n1)
printf '\nUpdated: %s → %s\n' "${before:-the previous version}" "$after"
