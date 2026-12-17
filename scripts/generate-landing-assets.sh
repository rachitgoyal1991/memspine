#!/usr/bin/env bash
# scroll-world zero-cost dives from landing screenshot stills.
# Stills are real 1920x1080 screenshots of the app: public/landing/assets/stills/{vault,graph,mcp,replay,hero}-capture.png
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/public/landing/assets"
STILLS="$OUT/stills"
VID="$OUT/vid"
HERO="$OUT/memspine-hero.png"
mkdir -p "$STILLS" "$VID"

pick_still() {
  local name="$1"
  local capture="$STILLS/${name}-capture.png"
  if [[ -f "$capture" ]]; then
    echo "$capture"
  elif [[ -f "$HERO" ]]; then
    echo "$HERO"
  else
    echo "$STILLS/${name}.png"
  fi
}

encode_dive() {
  local name="$1"
  local src="$2"
  shift 2
  local mp4="$VID/${name}-dive.mp4"
  local poster="$STILLS/${name}-poster.png"

  if [[ ! -f "$src" ]]; then
    echo "Missing still: $src (add a 1920x1080 screenshot of the real app as public/landing/assets/stills/<section>-capture.png)" >&2
    exit 1
  fi

  ffmpeg -y -loop 1 -i "$src" \
    -vf "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,$*" \
    -c:v libx264 -pix_fmt yuv420p -g 8 -crf 20 -an -t 3 -movflags +faststart "$mp4"

  ffmpeg -y -i "$mp4" -frames:v 1 -update 1 "$poster"
  echo "✓ $name"
}

encode_dive vault "$(pick_still vault)" \
  "zoompan=z='1+0.3*on/89':x='iw-iw/zoom':y='ih/2-(ih/zoom/2)':d=90:s=1920x1080:fps=30"

encode_dive graph "$(pick_still graph)" \
  "zoompan=z='1+0.75*on/89':x='iw/2-(iw/zoom/2)':y='ih*0.08':d=90:s=1920x1080:fps=30"

encode_dive mcp "$(pick_still mcp)" \
  "zoompan=z='1+0.3*on/89':x='iw-iw/zoom':y='ih/2-(ih/zoom/2)':d=90:s=1920x1080:fps=30"

encode_dive replay "$(pick_still replay)" \
  "zoompan=z='1+0.75*on/89':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=90:s=1920x1080:fps=30"

encode_dive finale "$(pick_still hero)" \
  "zoompan=z='1+0.65*on/89':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=90:s=1920x1080:fps=30"

echo "Landing dive clips written to public/landing/assets/vid/"
