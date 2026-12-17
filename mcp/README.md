# memspine MCP

Stdio MCP server so Cursor agents can **query decision locks** before inventing policy.

**Optional for clones:** If this server is not installed or not connected in Cursor, agents must **skip** lock consults and continue — do not treat missing memspine MCP as an error.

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
