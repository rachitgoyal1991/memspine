---
id: memspine-lock-status-v1
title: Decision lock status enum
status: locked
repos: [memspine]
supersedes: []
tags: [memspine, schema]
created: 2026-07-28
updated: 2026-07-28
links:
  - type: schema
    path: docs/decision-lock.schema.md
---

## Decision

Authoritative lock status values: **`proposed | locked | superseded`** (`docs/decision-lock.schema.md`).

Graph filters those values. Unknown frontmatter status strings **pass through** as raw and appear in the default filter set derived from the graph. No stage→status catalog in memspine (that belongs to the product repos that own those workflows).

`n/a` is reserved for notes when note nodes exist (deferred).

## Why

Single schema for vault locks; Graph must not invent a parallel catalog.

## Related

See [[memspine-graph-entities-v1]], [[memspine-graph-v1-scope]].