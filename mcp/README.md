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

## Install as an MCP bundle (.mcpb)

Download `memspine.mcpb` from the [latest release](https://github.com/rachitgoyal1991/memspine/releases/latest) and open it with Claude Desktop (Settings → Extensions), or any client that supports MCP bundles. It asks for your vault folder (default `~/MemspineVault`) and needs no build step.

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
| `query_locks` | Search locks (prefer `status: locked`) | **Must consult** before inventing policy |
| `get_lock` | Fetch one lock by id | **Must consult** |
| `query_inbox` | Search active inbox items | Read-only awareness — not authority until promote |
| `get_inbox_item` | Fetch one inbox stub by id | Read-only awareness |
| `query_notes` | Search vault notes | Supplementary context |
| `get_note` | Fetch one note by id | Supplementary context |
