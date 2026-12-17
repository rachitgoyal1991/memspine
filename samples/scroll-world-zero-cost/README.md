# scroll-world — zero-cost path

Build scroll-scrubbed landing pages with **ffmpeg + scrub-engine.js only**. No paid APIs, no external video generators.

## Pipeline

```text
stills (PNG/SVG/screenshots)
    → ffmpeg zoompan  →  *-dive.mp4
    → first-frame PNG posters
index.html + scrub-engine.js + mountScrollWorld(...)
connectors: [null, …]   # crossfade between scenes (no connector clips)
```

## Prerequisites

- `ffmpeg` / `ffprobe` on `$PATH`
- Static file server for local preview (`npx serve`, `python -m http.server`, Vite `public/`)

## Quick start

```bash
cp -r references/scrub-engine.js ./scrub-engine.js
./scripts/generate-assets.sh          # lavfi placeholder stills (demo)
# or, with real UI screenshots:
# LANDING_CAPTURE_URL=http://localhost:3456 node scripts/capture-landing-stills.mjs
# ./scripts/generate-from-stills.sh
npx --yes serve -l 3456 .
```

See `examples/index-template.html` for `mountScrollWorld` config.

## Trade-offs

- **Crossfade seams** instead of continuous fly-over (omit connector MP4s).
- **Ken Burns zoom** on stills is not a true camera flight — good for prototyping and product screenshots.
- For frame-identical connectors, hand-match endpoints in ffmpeg or accept crossfade.

## memspine reference implementation

- Sample demo: `memspine/samples/scroll-world-zero-cost/`
- Production landing: `memspine/landing.html` + `public/landing/` (screenshot capture pipeline)
