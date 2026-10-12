#!/usr/bin/env bash
# Owner and account commands for an installed Sponsor Bot. Run them on the server, in the Sponsor Bot folder:
#
#   sudo ./manage.sh setup-code                              the code the panel's first-run setup asks for
#   sudo ./manage.sh list-users                              every panel account, the owner first
#   sudo ./manage.sh make-owner you@example.com [--name "Your name"]
#                                                            makes this e-mail the owner (a new e-mail gets an account
#                                                            and a one-off password; the old owner becomes an admin)
#   sudo ./manage.sh reset-password you@example.com [--two-step-off]
#                                                            a new one-off password; --two-step-off when the phone and
#                                                            the recovery codes are lost too
#
# The guide: docs/install.md, "Owner access" (in Persian: docs/install.fa.md).

set -euo pipefail

cd "$(dirname "$(readlink -f "$0")")"
DEPLOY="$(pwd)/deploy"
ENV_FILE="$DEPLOY/.env"

fail() { printf '\033[1;31mx\033[0m %s\n' "$*" >&2; exit 1; }
usage() {
  sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'
  exit "${1:-0}"
}

command="${1:-}"
case "$command" in
  ""|-h|--help) usage 0 ;;
esac

[ "$(id -u)" = 0 ] || fail "Run it as root: sudo ./manage.sh $*"
[ -f "$ENV_FILE" ] || fail "deploy/.env is missing: install first with sudo ./install.sh --domain panel.example.com"

case "$command" in
  setup-code)
    code=$(grep -E '^SETUP_CODE=' "$ENV_FILE" | head -n1 | cut -d= -f2- | tr -d '\r' || true)
    [ -n "$code" ] || fail "deploy/.env has no SETUP_CODE. Run sudo ./install.sh again to make one, or skip setup with: sudo ./manage.sh make-owner you@example.com"
    printf '%s\n' "$code"
    printf 'It works until the owner account exists. After that: sudo ./manage.sh list-users\n' >&2
    ;;
  list-users|make-owner|reset-password)
    cd "$DEPLOY"
    # In the running api when there is one; otherwise in a one-off container (it starts the database if it's down).
    if docker compose ps --status running --services 2>/dev/null | grep -qx api; then
      exec docker compose exec -T api dotnet SponsorBot.Host.dll "$@"
    else
      exec docker compose run --rm -T api "$@"
    fi
    ;;
  *)
    printf 'Unknown command: %s\n\n' "$command" >&2
    usage 2
    ;;
esac
