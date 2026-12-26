# memspine — agent notes

## Product

- Local-first Obsidian-like desktop app for durable **decision locks** + notes across all repos.
- System of record for process/product decisions is the **vault**, not a seventh chat dump.
- **CBM** = code graph + ADRs. Do not dump chats into CBM.
- Authority rank: code/CBM > locked decision > AGENTS.md prefs > chat residue.
- Graph v1 visualizes **vault decision locks** only (not the CBM code graph); 2D|3D force-graph toggle with preference key `memspine.graph.mode`.

## Vault

- Default path: `~/MemspineVault` (override later via settings).
- Locks live in `locks/*.md` with YAML frontmatter (`id`, `status`, `supersedes`, `repos`, `links`).
- Local MCP under `mcp/` (`user-memspine`): `query_locks`, `get_lock`, `get_repo_brief`, `query_inbox`, `get_inbox_item`, `query_notes`, `get_note` (inbox/notes = awareness; locks = authority).
- **MCP soft gate:** If memspine MCP is installed and connected in the session, agents **must** consult locks before inventing product/process policy. If MCP is missing, disconnected, or errors on connect — **skip** consult; do not fail the task or block other users / main-branch clones.
- Core product locks (also seeded under `src-tauri/seeds/`): `memspine-control-plane-v1`, `memspine-cbm-boundary-v1`, `memspine-graph-v1-scope`, `memspine-graph-stack-v1`, `memspine-graph-entities-v1`, `memspine-lock-status-v1`, `memspine-graph-perms-v1`, `memspine-graph-bootstrap-v1`, `memspine-graph-canvas-paint-v1`, `memspine-mcp-read-path-v1`, `memspine-appearance-tokens-v1`.

## Do not

- Build a greenfield second brain that re-stores everything already in claude-mem / transcripts.
- Skip the MCP read path **when memspine MCP is available** — storage without retrieval is a diary. (Missing MCP is not a skip of product work; just skip the consult.)
- Add RBAC or Platform Settings/masters for Graph — OS file perms + local MCP only.
