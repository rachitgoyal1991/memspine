# memspine

Local-first **decision OS** for agent orchestration — Obsidian-like desktop app for all repos.

**One pane** for locked decisions, notes, and search. Agents and humans hit the same spine.

![memspine graph view](public/landing/assets/stills/hero-capture.png)

## What it is

| Layer | Role |
|-------|------|
| **Desktop app** (this repo) | Obsidian-like UI + local commands |
| **Vault** (`~/MemspineVault`) | Markdown notes + decision locks (Obsidian-compatible folder) |
| **CBM** | Code knowledge graph + ADRs (adapter; not the chat dump) |
| **Adapters** | AGENTS.md, grill sessions, claude-mem, Cursor transcripts → promote into locks |

## Product locks

- Local desktop (Tauri)
- All repos (cross-project vault + per-repo overlays)
- Obsidian-like (notes, graph, backlinks)
- CBM = code/ADR graph; vault = decisions & notes
- Forced read contract for agents (query locks before inventing policy)

## Dev

```bash
git clone https://github.com/rachitgoyal1991/memspine.git
cd memspine
npm install
npm run tauri dev
```

Web-only UI (no native shell):

```bash
npm run dev
```

## Vault layout

Created on first launch at `~/MemspineVault`:

```
MemspineVault/
  locks/           # Decision locks (authoritative)
  notes/           # Free notes
  repos/           # Per-repo overlays (one folder per repo)
  inbox/           # Promotions pending review
  graph.json       # Backlink index (generated)
```

## Features (Phase 2–5)

- Full-text **search** over locks
- **Graph** — 2D/3D force visualization of vault `[[wikilinks]]` from `graph.json` (kind/status filters, detail + Open in Locks)
- Bundled **sample decision locks** (upsert-by-id, never overwrite)
- **Grill adapter** → `inbox/`
- **MCP** in `mcp/` — tools `query_locks`, `get_lock`

See `docs/architecture.md` and `mcp/README.md`.

## License

MIT. See [LICENSE](LICENSE).
