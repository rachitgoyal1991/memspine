#!/usr/bin/env bash
# Zero-cost scroll-world assets: ffmpeg lavfi stills → zoompan dive clips + webp posters.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"
mkdir -p assets/stills assets/vid

encode_dive() {
  local name="$1"
  local bg="$2"
  local filter="$3"
  local png="assets/stills/${name}.png"
  local out="assets/vid/${name}-dive.mp4"
  local poster="assets/stills/${name}-poster.png"

  ffmpeg -y -f lavfi -i "color=c=${bg}:s=1920x1080:d=1" \
    -vf "$filter" -frames:v 1 -update 1 "$png"

  ffmpeg -y -loop 1 -i "$png" \
    -vf "zoompan=z='1+0.75*on/89':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=90:s=1920x1080:fps=30" \
    -c:v libx264 -pix_fmt yuv420p -g 8 -crf 20 -an -t 3 -movflags +faststart "$out"

  ffmpeg -y -i "$out" -frames:v 1 -update 1 "$poster"
  echo "✓ $name"
}

encode_dive vault "0xF5EDE0" "\
drawbox=x=680:y=420:w=560:h=320:color=0x8FB98A@1:t=fill,\
drawbox=x=780:y=480:w=360:h=180:color=0x6FA068@1:t=fill,\
drawbox=x=900:y=520:w=80:h=100:color=0x241d2b@1:t=fill,\
drawbox=x=860:y=560:w=40:h=30:color=0xF5EDE0@0.9:t=fill"

encode_dive graph "0xF0EBF8" "\
drawbox=x=620:y=380:w=680:h=380:color=0xC4B0DC@0.45:t=fill,\
drawbox=x=720:y=440:w=72:h=72:color=0x9B7EBD@1:t=fill,\
drawbox=x=920:y=400:w=84:h=84:color=0xB89AD4@1:t=fill,\
drawbox=x=1080:y=480:w=64:h=64:color=0x7A5F9E@1:t=fill,\
drawbox=x=860:y=560:w=76:h=76:color=0x9B7EBD@1:t=fill"

encode_dive finale "0xF5EDE0" "\
drawbox=x=810:y=460:w=300:h=220:color=0x241d2b@1:t=fill,\
drawbox=x=870:y=500:w=180:h=140:color=0x3a3144@1:t=fill,\
drawbox=x=930:y=530:w=60:h=80:color=0x9B7EBD@1:t=fill"

echo "Done. Serve this folder locally — file:// blocks video fetch."
