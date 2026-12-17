---
id: memspine-control-plane-v1
title: memspine is a control plane over existing stores
status: locked
repos: [memspine]
supersedes: []
tags: [memspine, product]
created: 2026-07-28
updated: 2026-07-28
links:
  - type: grill
    path: ~/.grill_sessions/memspine-vault-force-graph.json
  - type: architecture
    path: docs/architecture.md
---

## Decision

memspine is a **local-first control plane** for durable decision locks and notes — not a greenfield second brain that re-stores claude-mem, transcripts, AGENTS.md, or CBM.

Authority rank: **code/CBM > locked decision > AGENTS.md prefs > chat residue**.

System of record for process/product decisions is the **vault** (`~/MemspineVault`).

## Why

Scattered agent memory needs one pane and a forced read path. Duplicating stores creates a seventh dump without retrieval discipline.

## Related

See [[memspine-cbm-boundary-v1]], [[memspine-mcp-read-path-v1]], [[welcome]].