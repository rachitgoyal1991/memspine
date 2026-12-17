---
id: memspine-graph-stack-v1
title: Graph stack — react-force-graph 2D+3D
status: locked
repos: [memspine]
supersedes: []
tags: [memspine, graph, stack]
created: 2026-07-28
updated: 2026-07-28
links:
  - type: plan
    path: docs/superpowers/plans/2026-07-28-vault-force-graph.md
---

## Decision

Use **`react-force-graph-2d`** and **`react-force-graph-3d`** over one enriched `VaultGraph` model. Swap renderer by mode; filters and selection stay in React state.

3D always-on labels use **`three-spritetext`**. Color by kind; superseded dimmed via opacity; muted teal edges.

Canvas background and CBM-style bloom/glow follow [[memspine-graph-canvas-paint-v1]] (CBM void vs Follow theme; 3D always CBM void; bloom must not wash out WebGL clear/scene background).

Rejected for v1: custom Three.js+d3-force rewrite; cytoscape-only 2D.

## Why

Closest to the Codebase Memory look with one data model and the least custom WebGL.

## Related

See [[memspine-graph-v1-scope]], [[memspine-graph-canvas-paint-v1]].
