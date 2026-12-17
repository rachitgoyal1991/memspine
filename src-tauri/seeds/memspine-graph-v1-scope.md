---
id: memspine-graph-v1-scope
title: Graph v1 — vault decisions, 2D|3D, filters
status: locked
repos: [memspine]
supersedes: []
tags: [memspine, graph]
created: 2026-07-28
updated: 2026-07-28
links:
  - type: spec
    path: docs/superpowers/specs/2026-07-28-vault-force-graph-design.md
  - type: plan
    path: docs/superpowers/plans/2026-07-28-vault-force-graph.md
  - type: grill
    path: ~/.grill_sessions/memspine-vault-force-graph.json
---

## Decision

Graph v1 visualizes **vault decision locks** only (not CBM code symbols).

**In scope**
- Enriched `graph.json` nodes: `id`, `title`, `kind`, `status`, `path`
- Interactive force graph with user-selectable **2D | 3D** (preference `memspine.graph.mode`, default `2d`)
- Filters: kind, status, edge kind, show labels, search, folder tree from `path` (Filters / Kind / Status / Edge / Display chrome)
- Client-side **node budget** after filters (`memspine.graph.nodeBudget`, default 500) — see [[memspine-graph-canvas-paint-v1]]
- Canvas paint mode **CBM void | Follow theme** (`memspine.graph.canvasMode`); 3D always forces CBM void — see [[memspine-graph-canvas-paint-v1]]
- Click → detail pane; **Open in Locks** for full view
- Rebuild regenerates graph from locks; Refresh reloads without rewrite
- Layout: filters | canvas | detail; reuse memspine CSS tokens; CBM layout *ideas* only

**Out of scope (v1)**
- CBM / code-symbol graph, dead-code coloring, multi-repo overlays
- Editing wikilinks from the canvas
- Note nodes in rebuild (locks-only until `list_notes` exists)
- External task-tracker sync for Graph work
- RBAC, Platform Settings masters, L1/L2 forms
- Server-side / rebuild-time node capping

## Why

User chose vault-only galaxy UX with both renderers and CBM-like filters, without embedding Codebase Memory. Node budget and canvas paint landed the same day as the CBM shell theme pass.

## Related

See [[memspine-graph-stack-v1]], [[memspine-graph-entities-v1]], [[memspine-graph-perms-v1]], [[memspine-graph-bootstrap-v1]], [[memspine-graph-canvas-paint-v1]], [[memspine-cbm-boundary-v1]].
