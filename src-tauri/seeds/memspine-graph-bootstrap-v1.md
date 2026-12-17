---
id: memspine-graph-bootstrap-v1
title: graph.json bootstrap and migration
status: locked
repos: [memspine]
supersedes: []
tags: [memspine, graph, bootstrap]
created: 2026-07-28
updated: 2026-07-28
---

## Decision

No multi-tenant bootstrap. On vault ensure / first graph load:

1. Seed bundled locks **upsert-by-id** — write seed file only if missing; **never overwrite** existing lock markdown.
2. `rebuild_graph` writes enriched `graph.json`.
3. `load_graph`: if `graph.json` **missing** or **deserialize fails** (e.g. old `{id,title}`-only nodes) → **auto-`rebuild_graph`**.
4. UI **Rebuild** always regenerates from locks; **Refresh** reloads via `get_graph` without forcing rewrite.

## Why

Existing vaults shipped a thin graph schema; migration must be automatic and non-destructive to locks.

## Related

See [[memspine-graph-entities-v1]], [[memspine-graph-v1-scope]].