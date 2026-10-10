#!/usr/bin/env bash
# Makes the release ZIP for upfork.dev, dist/sponsor-bot-<version>.zip: the repository at HEAD (or what's staged, with
# --staged, to try a release before committing it), in a sponsor-bot/ folder, without the internal files that
# .gitattributes marks export-ignore. It refuses to finish if the ZIP holds one of our own bot tokens, the TronGrid key
# or the dev owner's password (read from the folder above the repository, or SECRETS_DIR), anything shaped like a bot
# token, or more than 95 MB (upfork.dev's limit behind Cloudflare).
#
#   bash scripts/release.sh [--staged]

set -euo pipefail
cd "$(dirname "$0")/.."

fail() { printf 'x %s\n' "$*" >&2; exit 1; }

version=$(sed -n 's:.*<Version>\(.*\)</Version>.*:\1:p' backend/Directory.Build.props | head -n1)
[ -n "$version" ] || fail "No <Version> in backend/Directory.Build.props."

tree=HEAD
if [ "${1:-}" = "--staged" ]; then
  tree=$(git write-tree)
elif [ -n "$(git status --porcelain)" ]; then
  echo "! There are uncommitted changes: the ZIP is HEAD without them (use --staged to include what's staged)." >&2
fi

mkdir -p dist
out="dist/sponsor-bot-$version.zip"
rm -f "$out"
# LF line endings whatever this checkout uses (Git for Windows writes CRLF for text files otherwise, even with autocrlf
# off): the scripts run on Linux, and docker compose reads a CRLF .env's values with the \r.
git -c core.autocrlf=false -c core.eol=lf archive --format=zip --prefix=sponsor-bot/ -o "$out" "$tree"
[ "$(unzip -p "$out" 'sponsor-bot/deploy/.env.example' | tr -cd '\r' | wc -c | tr -d ' ')" = 0 ] \
  || { rm -f "$out"; fail "CRLF line endings got into the ZIP."; }

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
unzip -q "$out" -d "$work"

# Our own secrets, read here and never printed.
secrets="${SECRETS_DIR:-$(cd .. && pwd)}"
patterns="$work/patterns"
: > "$patterns"
[ -f "$secrets/telegram_bot.txt" ] && { grep -oE '[0-9]{6,12}:[A-Za-z0-9_-]{30,}' "$secrets/telegram_bot.txt" >> "$patterns" || true; }
[ -f "$secrets/tron_api.txt" ] && { grep -oE '[0-9A-Za-z-]{24,}' "$secrets/tron_api.txt" >> "$patterns" || true; }
[ -f "$secrets/secrets/dev-owner.json" ] && { sed -n 's/.*"password"[[:space:]]*:[[:space:]]*"\([^"]\{8,\}\)".*/\1/p' "$secrets/secrets/dev-owner.json" >> "$patterns" || true; }
sed -i '/^[[:space:]]*$/d' "$patterns"
checked=$(wc -l < "$patterns" | tr -d ' ')
if [ "$checked" -gt 0 ] && grep -rlF -f "$patterns" "$work/sponsor-bot" > "$work/hits" 2>/dev/null; then
  echo "x One of our secrets is in these files:" >&2
  sed "s#^$work/##" "$work/hits" >&2
  rm -f "$out"
  exit 1
fi
if grep -rlE '[0-9]{8,10}:AA[A-Za-z0-9_-]{33}' "$work/sponsor-bot" > "$work/shaped" 2>/dev/null; then
  echo "x Something shaped like a bot token is in these files:" >&2
  sed "s#^$work/##" "$work/shaped" >&2
  rm -f "$out"
  exit 1
fi

bytes=$(wc -c < "$out" | tr -d ' ')
[ "$bytes" -lt $((95 * 1024 * 1024)) ] || { rm -f "$out"; fail "The ZIP is $((bytes / 1024 / 1024)) MB, over 95 MB."; }
files=$(find "$work/sponsor-bot" -type f | wc -l | tr -d ' ')
printf '%s: %s files, %s KB. No bot token, key or password found (%s of ours checked).\n' \
  "$out" "$files" "$((bytes / 1024))" "$checked"
