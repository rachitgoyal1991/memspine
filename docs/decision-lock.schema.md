# Decision lock schema

File: `locks/<id>.md`

```yaml
---
id: api-pagination-v1
title: Cursor-based pagination for list endpoints
status: locked          # proposed | locked | superseded
repos: [my-api, my-web]
supersedes: []
links:
  - type: spec
    path: docs/specs/api-design.md
    anchor: "pagination"
  - type: grill
    path: ~/.grill_sessions/api-pagination.json
created: 2026-07-27
updated: 2026-07-27
tags: [api, pagination]
---

## Decision

All list endpoints use opaque cursor pagination (`?cursor=…&limit=…`), never offset pagination.

## Why

Offset pagination skips or duplicates rows when data changes between pages.

## Supersedes

(none)
```
