#!/usr/bin/env bash
# Check that every release download link on the live site and in the READMEs returns a file.
# Usage: scripts/check-links.sh [site-url]
# Exit status is 1 if any link is broken or if a page uses releases/latest/download
# (which silently breaks whenever a different release, such as an MCP-only one, becomes "latest").
set -uo pipefail
cd "$(dirname "$0")/.."

SITE="${1:-https://rachitgoyal1991.github.io/memspine}"
REPO_URL="https://github.com/rachitgoyal1991/memspine"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

fail=0
note() { printf '%s\n' "$*"; }

fetch() { curl -fsSL --max-time 40 --retry 3 --retry-delay 2 "$1" -o "$2"; }

note "Fetching $SITE"
fetch "$SITE/" "$TMP/index.html" || { note "FAIL: cannot fetch $SITE/"; exit 1; }
fetch "$SITE/main.js" "$TMP/main.js" || { note "FAIL: cannot fetch $SITE/main.js"; exit 1; }

# Files that contain download links: the live page and script, plus the READMEs in this checkout.
SOURCES=("$TMP/index.html" "$TMP/main.js" README.md mcp/README.md)

if grep -q "releases/latest/download" "${SOURCES[@]}"; then
  note "FAIL: a page links to releases/latest/download. Pin links to a tag instead:"
  grep -n "releases/latest/download" "${SOURCES[@]}" | cut -c1-160
  fail=1
fi

# The site builds some URLs in JavaScript from a base plus file names, so expand those too.
base=$(grep -oE 'const B = "[^"]+"' "$TMP/main.js" | head -1 | sed -E 's/const B = "([^"]+)"/\1/')
{
  grep -hoE "$REPO_URL/releases/[^\"') <>]+" "${SOURCES[@]}"
  if [ -n "$base" ]; then
    grep -oE '"memspine[-_][^"]+\.(dmg|exe|msi|deb|rpm|AppImage|mcpb)"' "$TMP/main.js" | tr -d '"' | sed "s#^#$base#"
  fi
} | sort -u > "$TMP/urls.txt"

total=$(wc -l < "$TMP/urls.txt" | tr -d ' ')
note "Checking $total release links"

# GitHub's CDN keeps the connection open for ~20s after sending the bytes, so read the
# status code from a 1-byte range request and give up waiting after 8s. Up to 8 run at once.
check_one() {
  url="$1"
  case "$url" in */) exit 0 ;; esac   # a bare directory prefix, not a file
  for attempt in 1 2 3; do
    code=$(curl -sL --max-time 8 -r 0-0 -o /dev/null -w '%{http_code}' "$url" 2>/dev/null; true)
    case "$code" in 200|206) echo "ok $code $url"; exit 0 ;; esac
    case "$code" in 404|403|410) break ;; esac   # definitive; do not retry
    sleep 2
  done
  echo "FAIL $code $url"
}
export -f check_one
xargs -P 8 -I{} bash -c 'check_one "$1"' _ {} < "$TMP/urls.txt" > "$TMP/results.txt"
if grep -q '^FAIL' "$TMP/results.txt"; then
  grep '^FAIL' "$TMP/results.txt" | while read -r _ code url; do note "FAIL $code  $url"; done
  fail=1
fi

# Every installer the site offers should come from one release tag.
tags=$(grep -oE '/releases/download/[^/]+/' "$TMP/urls.txt" | sort -u | grep -v mcp-v || true)
if [ "$(printf '%s\n' "$tags" | grep -c .)" -gt 1 ]; then
  note "FAIL: installers are linked from more than one release tag:"; printf '%s\n' "$tags"; fail=1
fi

if [ "$fail" -eq 0 ]; then note "OK: all $total links resolve"; fi
exit "$fail"
