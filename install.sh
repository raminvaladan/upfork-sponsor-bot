#!/usr/bin/env bash
# Installs Sponsor Bot on a fresh Ubuntu or Debian server: Docker if it's missing, the settings in deploy/.env, and the
# whole stack (PostgreSQL, the api, a worker, the panel, Caddy for HTTPS, nightly backups). Safe to run again: what's
# already there is kept. The guide is docs/install.md.
#
#   sudo ./install.sh --domain panel.example.com [--proxy socks5://host:port] [--yes]
#
# Run it on a server outside Iran: the bots talk to api.telegram.org, which has to be reachable from here. At the end it
# prints the setup code the panel asks for before anyone can create the owner account (sudo ./manage.sh setup-code
# shows it again).

set -euo pipefail

cd "$(dirname "$(readlink -f "$0")")"
ROOT=$(pwd)
DEPLOY="$ROOT/deploy"
ENV_FILE="$DEPLOY/.env"

DOMAIN=""
PROXY=""
ASSUME_YES=0

bold() { printf '\033[1m%s\033[0m\n' "$*"; }
step() { printf '\n\033[1;34m==>\033[0m \033[1m%s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m!\033[0m %s\n' "$*" >&2; }
fail() { printf '\033[1;31mx\033[0m %s\n' "$*" >&2; exit 1; }

usage() {
  sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'
  exit "${1:-0}"
}

while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="${2:-}"; shift 2 ;;
    --proxy) PROXY="${2:-}"; shift 2 ;;
    --yes|-y) ASSUME_YES=1; shift ;;
    -h|--help) usage 0 ;;
    *) warn "Unknown option: $1"; usage 2 ;;
  esac
done

confirm() {
  [ "$ASSUME_YES" = 1 ] && return 0
  local answer
  read -r -p "$1 [y/N] " answer
  [[ "$answer" =~ ^[Yy] ]]
}

[ "$(uname -s)" = "Linux" ] || fail "This installs on a Linux server (Ubuntu or Debian)."
[ "$(id -u)" = 0 ] || fail "Run it as root: sudo ./install.sh --domain panel.example.com"
[ -f "$DEPLOY/docker-compose.yml" ] || fail "Run it from the Sponsor Bot folder (deploy/docker-compose.yml is missing)."

# ── Settings ─────────────────────────────────────────────────────────────────────────────────────────────────────────

existing() { [ -f "$ENV_FILE" ] && grep -E "^$1=" "$ENV_FILE" | head -n1 | cut -d= -f2- || true; }

if [ -z "$DOMAIN" ]; then DOMAIN=$(existing DOMAIN); fi
if [ -z "$DOMAIN" ] || [ "$DOMAIN" = "panel.example.com" ]; then
  [ "$ASSUME_YES" = 1 ] && fail "Give the panel's address: --domain panel.example.com"
  read -r -p "The panel's address (a domain whose DNS points at this server, e.g. panel.example.com): " DOMAIN
fi
DOMAIN=$(printf '%s' "$DOMAIN" | tr '[:upper:]' '[:lower:]' | sed -e 's#^https\?://##' -e 's#/.*$##')
[[ "$DOMAIN" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] || fail "\"$DOMAIN\" isn't a domain name."
if [ -z "$PROXY" ]; then PROXY=$(existing TELEGRAM_PROXY); fi

# ── Checks ───────────────────────────────────────────────────────────────────────────────────────────────────────────

step "Checking this server"
command -v curl >/dev/null || { apt-get update -qq && apt-get install -y -qq curl ca-certificates >/dev/null; }

telegram_ok=0
if [ -n "$PROXY" ]; then
  curl -s -m 15 -o /dev/null --proxy "$PROXY" https://api.telegram.org && telegram_ok=1
else
  curl -s -m 15 -o /dev/null https://api.telegram.org && telegram_ok=1
fi
if [ "$telegram_ok" = 1 ]; then
  echo "  api.telegram.org answers${PROXY:+ (through the proxy)}."
else
  warn "api.telegram.org doesn't answer from this server${PROXY:+ through $PROXY}. The bots can't work from here:"
  warn "use a server outside Iran, or give a proxy with --proxy socks5://host:port."
  confirm "Install anyway?" || exit 1
fi

public_ip=$(curl -4 -s -m 10 https://api.ipify.org || true)
resolved=$(getent ahostsv4 "$DOMAIN" 2>/dev/null | awk 'NR==1 {print $1}' || true)
if [ -z "$resolved" ]; then
  warn "$DOMAIN doesn't resolve yet. Add an A record for it pointing at ${public_ip:-this server}, then run this again."
  warn "(Caddy can't get an HTTPS certificate until it does.)"
  confirm "Continue anyway?" || exit 1
elif [ -n "$public_ip" ] && [ "$resolved" != "$public_ip" ]; then
  warn "$DOMAIN points at $resolved, but this server is $public_ip."
  confirm "Continue anyway (say yes if a proxy or load balancer sits in front)?" || exit 1
else
  echo "  $DOMAIN points at this server ($resolved)."
fi

mem_mb=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
[ "$mem_mb" -ge 1800 ] || warn "This server has ${mem_mb} MB of memory; 2 GB is the minimum, 4 GB is comfortable."

# Caddy needs 80 and 443 (our own Caddy, from an earlier run, listens through docker-proxy).
holders=$(ss -ltnpH 2>/dev/null | awk '$4 ~ /:(80|443)$/' | grep -v docker-proxy \
  | sed -nE 's/.*users:\(\("([^"]+)".*/\1/p' | sort -u | paste -sd, - || true)
if [ -n "$holders" ]; then
  warn "Caddy needs ports 80 and 443, but $holders already listens there, so the panel won't start."
  warn "Stop it first (for example: systemctl disable --now $(printf '%s' "$holders" | cut -d, -f1))."
  confirm "Continue anyway?" || exit 1
fi

# ── Docker ───────────────────────────────────────────────────────────────────────────────────────────────────────────

if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  step "Installing Docker (the official script from get.docker.com)"
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker >/dev/null 2>&1 || true
docker compose version >/dev/null 2>&1 || fail "Docker Compose isn't available after installing Docker."
echo "  $(docker --version), $(docker compose version | head -n1)"

# ── deploy/.env ──────────────────────────────────────────────────────────────────────────────────────────────────────

step "Writing deploy/.env"
if [ ! -f "$ENV_FILE" ]; then
  cp "$DEPLOY/.env.example" "$ENV_FILE"
  echo "  Made from .env.example."
fi
# Edited on Windows, a file gets CRLF line endings, and docker compose would read every value with the \r.
sed -i 's/\r$//' "$ENV_FILE"
set_env() {
  local key="$1" value="$2"
  if grep -qE "^$key=" "$ENV_FILE"; then
    sed -i "s#^$key=.*#$key=$(printf '%s' "$value" | sed 's/[#&\\]/\\&/g')#" "$ENV_FILE"
  else
    printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
  fi
}
set_env DOMAIN "$DOMAIN"
set_env TELEGRAM_PROXY "$PROXY"
if [ -z "$(existing POSTGRES_PASSWORD)" ]; then
  set_env POSTGRES_PASSWORD "$(od -An -tx1 -N24 /dev/urandom | tr -d ' \n')"
  echo "  A new database password was made (it stays in deploy/.env)."
fi
# The panel's first-run setup asks for this code, so whoever finds the address before you can't claim the panel.
if [ -z "$(existing SETUP_CODE)" ]; then
  raw=$(LC_ALL=C tr -dc 'abcdefghjkmnpqrstuvwxyz23456789' < /dev/urandom 2>/dev/null | head -c 16 || true)
  [ "${#raw}" = 16 ] || fail "Couldn't make a setup code."
  set_env SETUP_CODE "${raw:0:4}-${raw:4:4}-${raw:8:4}-${raw:12:4}"
  echo "  A setup code was made for the panel's first visit (it stays in deploy/.env)."
fi
for pair in BACKUP_AT=03:30 BACKUP_KEEP_DAILY=7 BACKUP_KEEP_WEEKLY=4; do
  key=${pair%%=*}
  [ -n "$(existing "$key")" ] || set_env "$key" "${pair#*=}"
done
chmod 600 "$ENV_FILE"
mkdir -p "$DEPLOY/backups" && chmod 700 "$DEPLOY/backups"
echo "  DOMAIN=$DOMAIN${PROXY:+, TELEGRAM_PROXY=$PROXY}; backups every night at $(existing BACKUP_AT) UTC into deploy/backups."

# ── Firewall ─────────────────────────────────────────────────────────────────────────────────────────────────────────

if command -v ufw >/dev/null && ufw status 2>/dev/null | grep -q "Status: active"; then
  step "Opening ports 80 and 443 in ufw"
  ufw allow 80/tcp >/dev/null && ufw allow 443/tcp >/dev/null
fi

# ── Start ────────────────────────────────────────────────────────────────────────────────────────────────────────────

step "Building and starting (the first time takes a few minutes)"
cd "$DEPLOY"
docker compose up -d --build

step "Waiting for the api"
for _ in $(seq 1 90); do
  if docker compose logs api 2>/dev/null | grep -q "started as Api"; then break; fi
  sleep 2
done
docker compose logs api 2>/dev/null | grep -q "started as Api" \
  || fail "The api didn't start. See: cd deploy && docker compose logs api"
echo "  $(docker compose logs api 2>/dev/null | grep -o 'Sponsor Bot [^ ]* started as Api' | tail -n1)."

health=$(curl -sk -m 20 -o /dev/null -w '%{http_code}' --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/api/health" || true)
if [ "$health" = 200 ]; then
  echo "  https://$DOMAIN/api/health answers."
else
  warn "https://$DOMAIN isn't answering yet (got ${health:-nothing}). Caddy gets the certificate once DNS points here"
  warn "and ports 80 and 443 are open; see: cd deploy && docker compose logs caddy"
fi

needs_setup=$(curl -sk -m 20 --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/api/setup" | grep -o '"needsSetup":[a-z]*' || true)

echo
bold "Sponsor Bot is installed."
if [ "$needs_setup" = '"needsSetup":false' ]; then
  cat <<EOF

  Open https://$DOMAIN and sign in. (The workspace was set up already; accounts: sudo ./manage.sh list-users)
EOF
else
  cat <<EOF

  Open https://$DOMAIN and set up the workspace and your owner account.
  It asks for this setup code first:

      $(existing SETUP_CODE)

  (sudo ./manage.sh setup-code shows it again.)
EOF
fi
cat <<EOF
  Then: connect a bot (its token from @BotFather), add your channels, invite an uploader.
  The full guide: docs/install.md (in Persian: docs/install.fa.md)

  Accounts:   sudo ./manage.sh list-users | make-owner <e-mail> | reset-password <e-mail>
  Settings:   deploy/.env
  Backups:    deploy/backups (every night; restoring: docs/backups.md)
  Logs:       cd deploy && docker compose logs -f api worker
  Update:     sudo ./update.sh sponsor-bot-<version>.zip
EOF
