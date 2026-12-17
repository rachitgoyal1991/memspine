#!/usr/bin/env node
/**
 * memspine MCP — localhost / stdio tools for agent forced-consult.
 * Vault root: MEMSPINE_VAULT or ~/MemspineVault
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function vaultRoot(): string {
  return process.env.MEMSPINE_VAULT ?? path.join(os.homedir(), "MemspineVault");
}

function splitMarkdown(raw: string): { front: string; body: string } {
  if (!raw.startsWith("---\n")) return { front: "", body: raw };
  const end = raw.indexOf("\n---\n", 4);
  if (end < 0) return { front: "", body: raw };
  return {
    front: raw.slice(4, end),
    body: raw.slice(end + 5),
  };
}

function field(front: string, key: string): string | undefined {
  for (const line of front.split("\n")) {
    const t = line.trim();
    if (t.startsWith(`${key}:`)) {
      return t.slice(key.length + 1).trim().replace(/^"|"$/g, "");
    }
  }
  return undefined;
}

function listMdInDir(
  subdir: string,
): Array<{ id: string; title: string; path: string; body: string; front: string }> {
  const dir = path.join(vaultRoot(), subdir);
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith(".md")) continue;
    const p = path.join(dir, name);
    if (!fs.statSync(p).isFile()) continue;
    const raw = fs.readFileSync(p, "utf8");
    const { front, body } = splitMarkdown(raw);
    out.push({
      id: field(front, "id") ?? name.replace(/\.md$/, ""),
      title: field(front, "title") ?? name,
      path: p,
      body,
      front,
    });
  }
  return out.sort((a, b) => a.title.localeCompare(b.title));
}

function listLocks() {
  return listMdInDir("locks").map((item) => ({
    ...item,
    status: field(item.front, "status") ?? "proposed",
  }));
}

function listInbox() {
  return listMdInDir("inbox").map((item) => ({
    ...item,
    source: field(item.front, "source") ?? "unknown",
  }));
}

function listNotes() {
  return listMdInDir("notes");
}

const server = new McpServer({
  name: "memspine",
  version: "0.2.0",
});

server.tool(
  "query_locks",
  "Search memspine decision locks. When this MCP is connected, call BEFORE inventing product/process policy. Prefer status: locked for authority. If memspine MCP is unavailable, skip — do not fail the task.",
  {
    query: z
      .string()
      .describe("Substring search over id, title, status, body"),
    status: z
      .enum(["locked", "proposed", "superseded", "any"])
      .optional()
      .describe("Filter by status; default any"),
  },
  async ({ query, status }) => {
    const q = query.toLowerCase();
    const want = status ?? "any";
    const hits = listLocks().filter((l) => {
      if (want !== "any" && l.status !== want) return false;
      const hay = `${l.id} ${l.title} ${l.status} ${l.body}`.toLowerCase();
      return hay.includes(q);
    });
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              vault: vaultRoot(),
              count: hits.length,
              locks: hits.map((h) => ({
                id: h.id,
                title: h.title,
                status: h.status,
                path: h.path,
                excerpt: h.body.trim().slice(0, 500),
              })),
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

server.tool(
  "get_lock",
  "Fetch one decision lock by id from the memspine vault.",
  {
    id: z.string().describe("Lock id (frontmatter id)"),
  },
  async ({ id }) => {
    const lock = listLocks().find((l) => l.id === id);
    if (!lock) {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ error: "not_found", id, vault: vaultRoot() }),
          },
        ],
        isError: true,
      };
    }
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              id: lock.id,
              title: lock.title,
              status: lock.status,
              path: lock.path,
              body: lock.body,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

server.tool(
  "query_inbox",
  "Search inbox items awaiting human promote. READ-ONLY. Inbox residue is NOT authority — use for awareness of proposed captures; prefer query_locks (status: locked) for policy. Does not include archived inbox.",
  {
    query: z
      .string()
      .describe("Substring search over id, title, source, body"),
    source: z
      .string()
      .optional()
      .describe("Filter by source frontmatter (e.g. grill, agents-md, transcripts)"),
  },
  async ({ query, source }) => {
    const q = query.toLowerCase();
    const hits = listInbox().filter((item) => {
      if (source && item.source !== source) return false;
      const hay = `${item.id} ${item.title} ${item.source} ${item.body}`.toLowerCase();
      return hay.includes(q);
    });
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              vault: vaultRoot(),
              authority: "inbox items are proposed until human promote — not locked policy",
              count: hits.length,
              items: hits.map((h) => ({
                id: h.id,
                title: h.title,
                source: h.source,
                path: h.path,
                excerpt: h.body.trim().slice(0, 500),
              })),
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

server.tool(
  "get_inbox_item",
  "Fetch one inbox item by id. READ-ONLY — proposed residue until promoted to locks/.",
  {
    id: z.string().describe("Inbox item id (frontmatter id)"),
  },
  async ({ id }) => {
    const item = listInbox().find((i) => i.id === id);
    if (!item) {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ error: "not_found", id, vault: vaultRoot() }),
          },
        ],
        isError: true,
      };
    }
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              id: item.id,
              title: item.title,
              source: item.source,
              path: item.path,
              body: item.body,
              authority: "inbox — not locked policy until promoted",
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

server.tool(
  "query_notes",
  "Search vault notes (read-only). Notes are supplementary context — not decision locks.",
  {
    query: z.string().describe("Substring search over id, title, body"),
  },
  async ({ query }) => {
    const q = query.toLowerCase();
    const hits = listNotes().filter((n) => {
      const hay = `${n.id} ${n.title} ${n.body}`.toLowerCase();
      return hay.includes(q);
    });
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              vault: vaultRoot(),
              count: hits.length,
              notes: hits.map((h) => ({
                id: h.id,
                title: h.title,
                path: h.path,
                excerpt: h.body.trim().slice(0, 500),
              })),
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

server.tool(
  "get_note",
  "Fetch one vault note by id (read-only).",
  {
    id: z.string().describe("Note id (frontmatter id)"),
  },
  async ({ id }) => {
    const note = listNotes().find((n) => n.id === id);
    if (!note) {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ error: "not_found", id, vault: vaultRoot() }),
          },
        ],
        isError: true,
      };
    }
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              id: note.id,
              title: note.title,
              path: note.path,
              body: note.body,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
