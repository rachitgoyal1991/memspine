---
id: memspine-appearance-tokens-v1
title: Appearance tokens (Light/Dark/System)
status: locked
repos: [memspine]
supersedes: []
tags: [memspine, ui, theme]
created: 2026-07-28
updated: 2026-07-28
links:
  - type: spec
    path: docs/superpowers/specs/2026-07-28-cbm-theme-shell-design.md
---

## Decision

App-wide appearance is **Light | Dark | System**, persisted as `memspine.appearance` in localStorage (default `system`). Resolve System with `prefers-color-scheme` and live-update on OS change; apply the resolved value as `data-theme` on `<html>`.

Theme via **CSS variables** only (no third-party theme framework): semantic tokens for `--bg`, `--panel`, `--border`, `--text`, `--muted`, `--accent`, `--graph-canvas`, and related shell/graph chrome. Theme control lives in the **sidebar footer**.

Full shell restyle is CBM-inspired (Locks / Notes / Graph / Adapters share denser chrome). Graph additionally gets denser filter/canvas chrome. Graph-only prefs stay **separate** from appearance: `memspine.graph.mode`, `memspine.graph.nodeBudget`, `memspine.graph.canvasMode` — see [[memspine-graph-canvas-paint-v1]].

This ADR documents the locked decision; it does not block implementation.

## Why

memspine was dark-only and Graph chrome was thinner than the CBM reference. One app-wide preference plus shared tokens keeps Locks/Notes/Adapters and Graph visually coherent without a theme framework or per-pane themes.

## Related

See [[memspine-graph-stack-v1]], [[memspine-graph-canvas-paint-v1]], [[memspine-control-plane-v1]].
