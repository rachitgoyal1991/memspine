---
id: memspine-graph-perms-v1
title: Graph — no RBAC / no Settings masters
status: locked
repos: [memspine]
supersedes: []
tags: [memspine, graph, permissions]
created: 2026-07-28
updated: 2026-07-28
links:
  - type: grill
    path: ~/.grill_sessions/memspine-vault-force-graph.json
---

## Decision

Graph and vault access use **OS file permissions** on `~/MemspineVault` plus **local Tauri / MCP** (stdio/localhost). **No RBAC keys.**

**No Platform Settings / masters** for Graph. Config is vault root plus client `localStorage` only:

- `memspine.appearance` — `light` | `dark` | `system`
- `memspine.graph.mode` — `2d` | `3d`
- `memspine.graph.nodeBudget` — number (default 500)
- `memspine.graph.canvasMode` — `cbm` | `follow`

Graph UI is **read-only** — no create/update/convert of locks on the canvas. Forms / L1–L2 / resolved-config are **N/A**.

## Why

memspine is a personal local decision OS, not a multi-tenant SaaS module.

## Related

See [[memspine-graph-v1-scope]], [[memspine-graph-canvas-paint-v1]], [[memspine-mcp-read-path-v1]].
