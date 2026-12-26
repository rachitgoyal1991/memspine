---
id: memspine-mcp-read-path-v1
title: Agents query locks via MCP when available
status: locked
repos: [memspine]
supersedes: []
tags: [memspine, mcp, agents]
created: 2026-07-28
updated: 2026-08-02
---

## Decision

Local stdio MCP (`mcp/`, Cursor server `memspine` / `user-memspine`) exposes:

**Locks (authority — consult before inventing policy):**

- `query_locks` — search locks (prefer `status: locked`)
- `get_lock` — fetch one lock by id
- `get_repo_brief` — every binding lock for one repo, global ones included

**Inbox (read-only awareness — NOT authority until human promote):**

- `query_inbox` — search active inbox items (`inbox/*.md`; excludes archive)
- `get_inbox_item` — fetch one inbox stub by id

**Notes (read-only supplementary context):**

- `query_notes` — search vault notes
- `get_note` — fetch one note by id

**When the memspine MCP server is installed and connected** in the current Cursor session, agents working in scope **must consult locked decisions** (`query_locks` / `get_lock`, prefer `status: locked`) before inventing product/process policy. **May** consult inbox/notes for awareness of proposed captures and supplementary context — inbox is never authority.

**When memspine MCP is not installed, not listed, disconnected, auth-failed, or otherwise unavailable:** **skip** the consult — do **not** retry-loop, do **not** treat missing MCP as a task failure, and do **not** block implementation for other users or CI clones that never configured MCP.

Detect availability from the session tool list / MCP server status only. Do not require editing `mcp.json` mid-task.

Vault: `MEMSPINE_VAULT` or `~/MemspineVault`. Optional Cursor MCP config — do not run bare `npm start` as the day-to-day launch path.

## Why

Forced read path is the product for operators who wired MCP; a hard dependency would break teammates and main-branch clones without local memspine MCP. Inbox visibility closes the blind spot where adapter captures exist but are not yet promoted to locks.

## Related

See [[memspine-control-plane-v1]], [[memspine-graph-perms-v1]], [[memspine-adapters-consume-v1]].
