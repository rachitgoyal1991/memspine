---
id: memspine-vault-capture-v2
title: Vault capture v2 — adapters, promote, notes, graph enrichments
status: locked
repos: [memspine]
supersedes: []
tags: [memspine, vault, adapters, graph]
created: 2026-08-01
updated: 2026-08-01
links:
  - type: spec
    path: docs/superpowers/specs/2026-08-01-vault-capture-v2-design.md
  - type: plan
    path: docs/superpowers/plans/2026-08-01-vault-capture-v2.md
  - type: grill
    path: ~/.grill_sessions/memspine-vault-capture-v2.json
---

## Decision

Vault capture v2 completes the control-plane loop:

- **Adapters (read-only):** grill, AGENTS.md Learned sections (memspine + global), Cursor transcript stubs (cap 10/scan). claude-mem / CBM ADR via manual export bridge (P2b).
- **Inbox → promote:** manual only; default status `proposed`; archive on promote/dismiss; never overwrite `locked` without supersede flow.
- **Notes:** list/read pane; note nodes in `rebuild_graph` (`kind: note`, `status: n/a`); note→lock wikilink edges only.
- **Repos:** separate nav pane; browse `repos/<name>/` markdown (no graph nodes).
- **Lock lifecycle:** status dropdown in Locks reader (`proposed|locked|superseded`).
- **Settings:** vault root in app config (`~/Library/Application Support/memspine/settings.json` on macOS); `MEMSPINE_VAULT` env overrides for MCP.
- **Graph v2:** `repos` on nodes + client repo filter; `supersedes` edges; orphan wikilink warnings in detail pane.
- **Adapter state:** `vault/.memspine/adapter-state.json`.

Frontmatter-only editing — no L1/L2 form layers.

## Why

Grill `memspine-vault-capture-v2` locked the full capture roadmap without violating [[memspine-control-plane-v1]] or [[memspine-cbm-boundary-v1]].

## Related

[[memspine-adapters-consume-v1]], [[memspine-entities-p2-v1]], [[memspine-graph-entities-v1]], [[memspine-lock-status-v1]]
