# memspine MCP

Stdio MCP server so coding agents (Claude Code, Cursor, any MCP client) can **query decision locks** before inventing policy. Part of [memspine](https://github.com/rachitgoyal1991/memspine), a local-first decision OS for AI agents.

## Quick start

**Claude Code:**

```bash
claude mcp add memspine -- npx -y memspine-mcp
```

**Cursor** (`~/.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "memspine": {
      "command": "npx",
      "args": ["-y", "memspine-mcp"]
    }
  }
}
```

The vault defaults to `~/MemspineVault`; set `MEMSPINE_VAULT` to use another folder. Needs Node 18+.

**Optional for clones:** If this server is not installed or not connected in Cursor, agents must **skip** lock consults and continue — do not treat missing memspine MCP as an error.

## Claude Desktop (config file)

The easiest route is the `.mcpb` bundle below. To configure it by hand instead, edit Claude Desktop's config file (Settings → Developer → Edit Config), or open it directly:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "memspine": {
      "command": "npx",
      "args": ["-y", "memspine-mcp"],
      "env": { "MEMSPINE_VAULT": "/Users/YOU/MemspineVault" }
    }
  }
}
```

`env` is optional; leave it out to use `~/MemspineVault`. Restart Claude Desktop after saving. The memspine tools then appear in the tools menu.

Claude Desktop starts servers without your shell's `PATH`, so `npx` (and the `node` it needs) can go missing, especially with nvm, Volta or Homebrew. If the server fails to start with "spawn npx ENOENT" or "env: node: No such file or directory", add the folder that holds `node` to `PATH` in `env`. Find it with `dirname "$(which node)"` (macOS and Linux) or `where node` (Windows):

```json
"env": {
  "PATH": "/Users/YOU/.nvm/versions/node/v22.0.0/bin:/usr/bin:/bin",
  "MEMSPINE_VAULT": "/Users/YOU/MemspineVault"
}
```

Using the full path to `npx` in `"command"` is not enough on its own: `npx` itself needs `node` on `PATH`.

To run a local build instead of the published package, use `"command": "node"` and `"args": ["/path/to/memspine/mcp/dist/index.js"]` (see [Run](#run)).

_Tested: the server was started over stdio with a minimal `PATH`, the way Claude Desktop launches it, against a real vault. A bare `npx` failed with ENOENT, the full path to `npx` alone failed with "node: No such file", and adding node's folder to `PATH` in `env` worked (6 tools, queries answered). I have not clicked through Claude Desktop itself._

## Install as an MCP bundle (.mcpb)

Download `memspine.mcpb` from the [mcp-v0.1.6 release](https://github.com/rachitgoyal1991/memspine/releases/tag/mcp-v0.1.6) and open it with Claude Desktop (Settings → Extensions), or any client that supports MCP bundles. It asks for your vault folder (default `~/MemspineVault`) and needs no build step.

To build the bundle yourself: `./mcp/build-mcpb.sh` (output: `mcp/mcpb-out/memspine.mcpb`).

## Run

```bash
cd mcp
npm install
npm run build
npm start
```

Vault: `MEMSPINE_VAULT` or `~/MemspineVault`.

## Cursor MCP config (example)

```json
{
  "mcpServers": {
    "memspine": {
      "command": "node",
      "args": ["/Users/YOU/Projects/memspine/mcp/dist/index.js"]
    }
  }
}
```

## Tools

| Tool | Purpose | Authority |
|------|---------|-----------|
| `query_locks` | Search locks. Filter by `status` (prefer `locked`) and `repo`; `limit` caps the list (default 25) | **Must consult** before inventing policy |
| `get_lock` | Fetch one lock by id, with `repos`, `supersedes`, `superseded_by` and a `lineage` block that walks the whole replacement chain (see below) | **Must consult** |
| `get_repo_brief` | Every binding lock for one repo, global ones included, in one call | **Must consult** when starting work in a repo |
| `query_inbox` | Search active inbox items (`limit` supported) | Read-only awareness — not authority until promote |
| `get_inbox_item` | Fetch one inbox stub by id | Read-only awareness |
| `query_notes` | Search vault notes (`limit` supported) | Supplementary context |
| `get_note` | Fetch one note by id | Supplementary context |

`get_lock` answers "is this still the decision?" in one call. `lineage.earlier` lists every lock this one replaced and `lineage.later` every lock that replaced it (nearest first, each with id, title and status), `lineage.current` names the binding `locked` lock at the end of the chain, and `lineage.is_current` is true when that is the lock you asked for. A `proposed` replacement does not count, because a draft is not binding yet. Ids that point at no lock are listed with `missing: true`.

`get_repo_brief` answers "what is already decided here?". It returns locks tagged with the repo, then global locks (an empty `repos` list), with up to 1000 characters of each decision. The list is never cut; `text_truncated: true` means the rest is in `get_lock`. `repo` can be a name, `owner/name`, a git URL or a folder path, in any case. Drafts are listed separately, and so are locks still marked `locked` that a newer locked decision supersedes (`replaced`, with `replaced_by`). If no lock is tagged with the repo, `known_repos` lists the names in use.

Search results list **locked** decisions first, then proposed, then superseded. Every search response includes `count` (returned), `total` (matched) and `truncated`, so an agent knows when to narrow its query.

Run the tests with `npm test` in `mcp/`.
