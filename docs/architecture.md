# memspine architecture

## Control plane

```
┌─────────────────────────────────────────────┐
│  memspine desktop (Tauri + React)           │
│  search · locks · notes · graph · repos     │
└───────────────┬─────────────────────────────┘
                │ local commands / future MCP
        ┌───────┴────────┐
        ▼                ▼
┌──────────────┐  ┌──────────────────────────┐
│ Vault (md)   │  │ Adapters (read → promote)│
│ locks/notes  │  │ AGENTS.md · grill JSON   │
│ repos/       │  │ claude-mem · transcripts │
└──────┬───────┘  └───────────┬──────────────┘
       │                      │
       │              ┌───────▼────────┐
       └──────────────►│ CBM (code+ADR) │
                       └────────────────┘
```

## Decision lock

A lock is a first-class markdown note with frontmatter. Status: `proposed` → `locked` → `superseded`.

Agents **must** query locked decisions in scope before inventing policy (grill / orchestrator hook — Phase 2).

## CBM boundary

| In CBM | In vault |
|--------|----------|
| Symbols, callers, architecture | Grill / product locks |
| ADRs for code architecture | Workspace prefs, UX decisions |
| Cross-repo code edges | Chat promotions (curated) |

## Phases

1. **Scaffold:** vault ensure, list/read locks, desktop shell  
2. **Search + graph:** `search_locks`, wikilink `graph.json`, 2D/3D force-graph viz of vault locks (filters, detail pane, client node budget) — done; app-wide Light/Dark/System appearance via `data-theme`  

3. **Seed + adapters:** Sample lock seeds (upsert-by-id); grill → inbox — done (AGENTS.md/claude-mem next)  
4. **Agent MCP:** `mcp/` stdio — `query_locks`, `get_lock` (localhost/stdio)

## Grill locks (`memspine-p2-p5`)

- Entities: DecisionLock, Note, RepoOverlay, InboxItem, GraphEdge  
- Masters: consume AGENTS/grill/claude-mem/CBM/transcripts; configure vault path + MCP only  
- Forms: N/A (lock frontmatter only)  
- Permissions: OS file perms; MCP stdio/localhost; no remote  
- Bootstrap: ensure_vault + upsert seeds by id; never overwrite existing lock files  
