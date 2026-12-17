---
id: memspine-graph-canvas-paint-v1
title: Graph canvas paint, mode, and node budget
status: locked
repos: [memspine]
supersedes: []
tags: [memspine, graph, ui]
created: 2026-07-28
updated: 2026-07-28
links:
  - type: transcript
    path: agent-transcripts/976080fe-295c-4edb-bad7-2ffdc039c9c8
---

## Decision

**Canvas mode** (`memspine.graph.canvasMode`, default `cbm`):

| Value | Behavior |
|--------|----------|
| `cbm` | Always dark void `#0b0f14` + full CBM bloom/glow |
| `follow` | Canvas/link/label tokens follow Light/Dark appearance; softer bloom |

Control lives in **Graph → Display** next to 2D/3D.

**3D override:** When `memspine.graph.mode` is `3d`, canvas is **always** CBM dark void (both Light and Dark appearance). Follow theme is **disabled** in 3D.

**Paint (2D + 3D):** CBM-style glow/bloom on both renderers (3D via UnrealBloomPass / post-processing; 2D via radial glow halos). Colors: lock amber / note violet; muted teal edges. Bloom/emissive **must not wash out** the WebGL clear/scene background — tune threshold/intensity and keep clear color dark enough that the void stays readable.

**Node budget** (client-side only, after filters): preference `memspine.graph.nodeBudget` (default `500`). Keep top N by degree (title tie-break); edges only among kept nodes; banner when truncated. Not a rebuild-time / `graph.json` cap.

## Why

Match the CBM reference galaxy without fighting Light|Dark shell chrome; user chose an explicit CBM-void vs Follow-theme toggle, then forced dark void in 3D after Light+3D still looked wrong; bloom blowout was a real bug.

## Related

See [[memspine-graph-v1-scope]], [[memspine-graph-stack-v1]], [[memspine-appearance-tokens-v1]], [[memspine-graph-perms-v1]].
