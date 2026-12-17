---
id: memspine-cbm-boundary-v1
title: CBM vs vault boundary
status: locked
repos: [memspine]
supersedes: []
tags: [memspine, cbm]
created: 2026-07-28
updated: 2026-07-28
---

## Decision

| In CBM | In vault |
|--------|----------|
| Symbols, callers, architecture | Grill / product / UX decision locks |
| ADRs for code architecture | Workspace prefs, process decisions |
| Cross-repo code edges | Curated chat promotions (via adapters → inbox → locks) |

Do **not** dump chats into CBM. Do **not** use CBM as the Graph v1 data source.

## Why

Code structure and product decisions are different truth domains; mixing them collapses both.

## Related

See [[memspine-control-plane-v1]], [[memspine-graph-v1-scope]].