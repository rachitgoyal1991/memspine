---
id: memspine-graph-entities-v1
title: Graph entities — locks-only rebuild v1
status: locked
repos: [memspine]
supersedes: []
tags: [memspine, graph, data]
created: 2026-07-28
updated: 2026-07-28
---

## Decision

Phase 1 graph data model:

- **Source:** `DecisionLock` files under `locks/`
- **Nodes:** `GraphNode` `{ id, title, kind: "lock", status, path }` with vault-relative `path` (e.g. `locks/welcome.md`)
- **Edges:** `GraphEdge` `{ from, to, kind: "wikilink" }` from `[[wikilinks]]` to known lock ids
- **Ephemeral:** filter state (not persisted)

**Out of graph v1 data model:** CBM symbols, RepoOverlay/Inbox as nodes, editable edge creation, **Note nodes in rebuild**.

## Why

Grill locked locks-only rebuild until notes listing exists; keeps Graph honest to decision locks.

## Related

See [[memspine-graph-v1-scope]], [[memspine-lock-status-v1]], [[memspine-graph-bootstrap-v1]].