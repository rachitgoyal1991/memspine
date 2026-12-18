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

If the server fails to start with "npx not found", Claude Desktop is launched without your shell's `PATH`. Run `which npx` (macOS) or `where npx` (Windows) in a terminal and put that full path in `"command"`.

To run a local build instead of the published package, use `"command": "node"` and `"args": ["/path/to/memspine/mcp/dist/index.js"]` (see [Run](#run)).

_Tested: the same command and environment, started over stdio against a real vault, lists all six tools and answers queries. I have not clicked through Claude Desktop itself._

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
