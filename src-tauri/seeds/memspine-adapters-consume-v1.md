---
id: memspine-adapters-consume-v1
title: Adapters consume existing stores read-only
status: locked
repos: [memspine]
supersedes: []
tags: [memspine, adapters]
created: 2026-07-28
updated: 2026-07-28
links:
  - type: source
    path: ~/.grill_sessions/memspine-p2-p5.json
---

## Decision

Consume (read-only adapters): AGENTS.md / continual-learning, `~/.grill_sessions`, claude-mem, CBM ADRs, Cursor transcripts.

Configure anew in memspine only: vault path + MCP. Promotions land in `inbox/` then manual promote to locks — never silent overwrite of locked decisions.

## Why

Control plane over stores, not a seventh dump.

## Related

[[memspine-control-plane-v1]], [[memspine-entities-p2-v1]]
