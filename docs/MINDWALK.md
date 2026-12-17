# mindwalk + memspine

[mindwalk](https://github.com/cosmtrek/mindwalk) replays **coding-agent sessions on a 3D map of your codebase**. memspine tracks **vault decision locks** — different truth domain, complementary tooling.

## Install

```sh
curl -fsSL https://raw.githubusercontent.com/cosmtrek/mindwalk/master/scripts/install.sh | sh
export PATH="$HOME/.local/bin:$PATH"
mindwalk --version
```

Verify in memspine: **Settings → mindwalk** shows installed + binary path.

---

## How to use

### 1. Start memspine

```sh
cd /path/to/memspine
npm run tauri dev
```

mindwalk is **not** bundled — the app shells out to your `~/.local/bin/mindwalk` when you open the embed.

### 2. Open the embedded UI

**Graph → mindwalk** (toggle next to Vault).

| Presentation | What you get |
|--------------|--------------|
| **Integrated** (default) | memspine 3-column shell — session sidebar \| iframe \| detail |
| **Full UI** | Native mindwalk **session replay** UI (EDITED/READ stats, Agents rail, histogram) — requires a **Claude/Codex session**, not repo-map-only. Use **Browse Claude/Codex**, pick a session in the iframe, then **Full UI**. Map-only view shows “Select a session to start the walk.” |

Use **Integrated \| Full UI** in the toolbar. **Full UI** hides memspine sidebars while the iframe runs. Cursor/Grill sessions stay on **Integrated** (native session map) until mindwalk ships a Cursor adapter.

| Control | What it does |
|---------|----------------|
| **Browse sessions** | Spawns `mindwalk serve --no-open`; full Claude/Codex session rail inside the iframe |
| **Stop** | Kills the local mindwalk process |
| **Open in browser** | Same URL in your default browser (optional) |
| Quick-open list | Opens a Cursor/grill transcript path via `mindwalk open` (see Cursor note below) |

The embed runs at `http://127.0.0.1:<port>/`. memspine picks a free port, waits for the server, then loads the iframe. The process is stopped when you click **Stop** or quit memspine.

### 3. From Replay (decision + code context)

**Replay** sidebar → pick a session → scrub the timeline.

| Button | Action |
|--------|--------|
| **Show locks on Graph** | Switches to **Graph → Vault**; highlights lock IDs mentioned at the current step |
| **mindwalk session** | Switches to **Graph → mindwalk**; tries to replay that transcript on the code city |
| **mindwalk map** | Switches to **Graph → mindwalk**; repo citymap only (`repo_path` must be inferred) |

Replay also shows **code footprint** (seen / read / edited) per step without mindwalk — useful for Cursor sessions.

### 4. From Adapters (inbox → mindwalk)

1. **Adapters → Scan transcripts** (or grill scan).
2. Open an inbox stub with `transcript_path` / `repo_path` frontmatter.
3. **Open in mindwalk** or **Map repo** → embeds in **Graph → mindwalk**.

### 5. What works in the iframe (mindwalk native)

Full mindwalk features for **Claude Code** and **Codex** sessions:

- Squarified treemap / terrain views
- Playback deck, histogram, keyboard shortcuts (`Space`, `←`/`→`, `E`, `X`, …)
- File inspector + visit history
- Subagent lenses (when the session launched subagents)
- Session evaluate (local LLM judge via your `claude` / `codex` CLI)

### 6. Cursor transcripts (limitation)

mindwalk has **no Cursor adapter** yet. For Cursor `agent-transcripts/*.jsonl`:

| Goal | Use |
|------|-----|
| Code city for the repo | **mindwalk map** (needs correct repo path in sidebar or inferred slug) |
| Which locks were discussed | **Replay** + **Show locks on Graph** |
| Which files the agent touched | **Replay** code footprint panel |

**mindwalk session** on a Cursor JSONL may fail or show an empty trace — expected until a Cursor adapter lands (upstream or memspine bridge).

### 7. Repo path for map / session

mindwalk needs the repo on disk. memspine infers `repo_path` from the Cursor project slug when possible:

- `Users-rachit-Projects-<name>` → `~/Projects/<name>`
- `Users-rachit-Documents-GitHub-<name>` → `~/Documents/GitHub/<name>`

If inference fails, set the path manually when using map-oriented flows.

---

## Integration map (A–E)

| Track | Where | Purpose |
|-------|--------|---------|
| **A** | Install + Settings | mindwalk CLI on PATH |
| **B** | Adapters inbox | Deep-link transcript/grill stubs → embed |
| **C** | Replay pane | Decision timeline + lock highlights on vault graph |
| **D** | Replay footprint | Cursor tool-call timeline (no 3D city) |
| **E** | Graph → mindwalk | Embedded full mindwalk UI (iframe sidecar) |

## Workflow

```
Agent session → [mindwalk embed] code-city forensics (Claude/Codex)
              → [memspine adapters] inbox stub
              → human promote → lock → vault graph
              → [memspine replay] decision timeline on lock graph
```

## Boundaries (locked)

- **Vault graph** = decision locks/notes only — no CBM code overlay (`memspine-cbm-boundary-v1`).
- **mindwalk embed** = code sessions/repos — separate Graph tab, not mixed with lock nodes.
- Adapters never auto-promote; mindwalk never writes to the vault.

## CLI reference (standalone)

You can still run mindwalk outside memspine:

```text
mindwalk serve [--port N] [--no-open]
mindwalk open [--no-open] <session.jsonl>
mindwalk map [--no-open] <repo>
mindwalk build <repo> [-o citymap.json]
mindwalk trace <session.jsonl> [-o trace.json]
```

memspine uses `serve`, `open`, and `map` with `--no-open` for the embed.
