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

// Frontmatter reading. Keep these rules the same as src-tauri/src/vault.rs, so agents and the
// app agree on what a lock says.

/** Split into frontmatter and body with "\n" line endings. Accepts a BOM, CRLF files and a closing --- on the last line. */
function splitMarkdown(raw: string): { front: string; body: string } {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const lines = text.split("\n");
  if (lines[0].trimEnd() !== "---") return { front: "", body: text };
  const end = lines.findIndex((l, i) => i > 0 && l.trimEnd() === "---");
  if (end < 0) return { front: "", body: text };
  return { front: lines.slice(1, end).join("\n"), body: lines.slice(end + 1).join("\n") };
}

/** Text after a top-level `key:`, plus its continuation lines (indented, or `- item` entries). */
function rawField(front: string, key: string): { head: string; more: string[] } | undefined {
  const lines = front.split("\n");
  const start = lines.findIndex((l) => l.startsWith(`${key}:`));
  if (start < 0) return undefined;
  let end = start + 1;
  while (end < lines.length && /^([ \t\]]|- |-$)/.test(lines[end])) end++;
  return { head: lines[start].slice(key.length + 1).trim(), more: lines.slice(start + 1, end) };
}

function stripComment(v: string): string {
  return v.trim().replace(/(^|[ \t])#.*$/, "").trim();
}

/** Drop a trailing ` # comment`, then surrounding quotes. A # inside quotes is kept. */
function scalar(raw: string): string {
  const v = raw.trim();
  const quoted = /^(["'])(.*)\1\s*(#.*)?$/.exec(v);
  return quoted ? quoted[2] : stripComment(v).replace(/^"+|"+$/g, "");
}

function field(front: string, key: string): string | undefined {
  const f = rawField(front, key);
  return (f && scalar(f.head)) || undefined;
}

/** Files the last listing of each folder had to skip, so a tool can say its answer is incomplete. */
const unreadable = new Map<string, string[]>();

/** `{ unreadable: [...] }` when files were skipped, otherwise nothing. */
function skippedFiles(subdir: string) {
  const names = unreadable.get(subdir) ?? [];
  return names.length ? { unreadable: names } : {};
}

function listMdInDir(
  subdir: string,
): Array<{ id: string; title: string; path: string; body: string; front: string }> {
  const dir = path.join(vaultRoot(), subdir);
  const skipped: string[] = [];
  unreadable.set(subdir, skipped);
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith(".md")) continue;
    const p = path.join(dir, name);
    let raw: string;
    try {
      if (!fs.statSync(p).isFile()) continue;
      // fatal: a file in another encoding is reported, not returned as garbled text
      raw = new TextDecoder("utf-8", { fatal: true }).decode(fs.readFileSync(p));
    } catch (e) {
      console.error(`memspine: skipped ${p}: ${e}`);
      skipped.push(`${subdir}/${name}`);
      continue;
    }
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

/**
 * A YAML list: `[a, "b"]` (also wrapped over lines), `- a` entries as Obsidian writes them, or a
 * bare single value. Obsidian links ("[[a]]", "[[a|label]]") become the id.
 */
function listField(front: string, key: string): string[] {
  const f = rawField(front, key);
  if (!f) return [];
  const head = stripComment(f.head);
  const more = f.more.map((l) => l.trim());
  const items =
    !head && !more.some((l) => l.startsWith("["))
      ? more.filter((l) => l.startsWith("-")).map((l) => l.slice(1))
      : [head, ...more.map(stripComment)].join(" ").trim().replace(/^\[(.*)\]$/, "$1").split(",");
  return items
    .map((i) => scalar(i).replace(/^\[\[([^|\]]*).*\]\]$/, "$1").trim())
    .filter(Boolean);
}

const STATUS_RANK: Record<string, number> = { locked: 0, proposed: 1, superseded: 2 };

const DEFAULT_LIMIT = 25;

/** Cap a result list and say whether anything was cut, so agents know to narrow the query. */
function page<T>(hits: T[], limit: number | undefined) {
  const cap = limit ?? DEFAULT_LIMIT;
  return { items: hits.slice(0, cap), total: hits.length, truncated: hits.length > cap };
}

const limitSchema = z
  .number()
  .int()
  .min(1)
  .max(100)
  .optional()
  .describe(
    `Maximum results to return, 1 to 100 (default ${DEFAULT_LIMIT}). The response includes "total" and "truncated" so you can tell when results were cut; narrow the query instead of raising the limit when you can.`,
  );

function listLocks() {
  return listMdInDir("locks")
    .map((item) => ({
      ...item,
      status: (field(item.front, "status") ?? "proposed").toLowerCase(),
      repos: listField(item.front, "repos"),
      supersedes: listField(item.front, "supersedes"),
      created: field(item.front, "created"),
      updated: field(item.front, "updated"),
    }))
    // Binding decisions first, then drafts, then replaced ones; title order within a group.
    .sort(
      (a, b) =>
        (STATUS_RANK[a.status] ?? 1) - (STATUS_RANK[b.status] ?? 1) || a.title.localeCompare(b.title),
    );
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

type LockRow = ReturnType<typeof listLocks>[number];
type LockRef = { id: string; title?: string; status?: string; missing?: true };

/**
 * The whole replacement chain around one lock, not just its direct neighbours.
 *  - earlier: every lock it replaced, directly or through others, nearest first
 *  - later: every lock that replaced it, directly or through others, nearest first
 *  - current: the binding (status "locked") lock(s) at the end of the chain. A lock that only
 *    a draft ("proposed") lock supersedes is still current, because the draft is not binding yet.
 * Ids that point at no lock are listed with missing: true. Cycles and merges are handled.
 */
function lineageOf(lock: LockRow, all: LockRow[]) {
  const byId = new Map(all.map((l) => [l.id, l]));
  const ref = (id: string): LockRef => {
    const l = byId.get(id);
    return l ? { id: l.id, title: l.title, status: l.status } : { id, missing: true };
  };
  const successorsOf = (id: string) => all.filter((l) => l.supersedes.includes(id)).map((l) => l.id);
  const walk = (origin: string, start: string[], next: (id: string) => string[]) => {
    const seen = new Set<string>([origin]);
    const out: string[] = [];
    const queue = [...start];
    while (queue.length) {
      const id = queue.shift()!;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(id);
      queue.push(...next(id));
    }
    return out;
  };
  const earlierIds = walk(lock.id, lock.supersedes, (id) => byId.get(id)?.supersedes ?? []);
  const laterIds = walk(lock.id, successorsOf(lock.id), successorsOf);

  const chain = [lock, ...laterIds.map((id) => byId.get(id)).filter((l): l is LockRow => !!l)];
  const binding = chain.filter((l) => l.status === "locked");
  const bindingIds = new Set(binding.map((l) => l.id));
  const current = binding
    .filter((l) => !walk(l.id, successorsOf(l.id), successorsOf).some((id) => bindingIds.has(id)))
    .map((l) => l.id);

  return {
    earlier: earlierIds.map(ref),
    later: laterIds.map(ref),
    current,
    is_current: current.includes(lock.id),
  };
}

/** `C:\\code\\My-Api`, `git@host:acme/my-api.git` and `acme/my-api` -> { name: "my-api", owner }. */
function parseRepo(raw: string): { name: string; owner?: string } {
  const parts = raw
    .trim()
    .toLowerCase()
    .replace(/[\\/]+$/, "")
    .replace(/\.git$/, "")
    .split(/[\\/:]+/)
    .filter(Boolean);
  // Only a plain owner/name says who owns the repo; in a path, the parent is just a folder.
  const plain = /^[^\\/:]+\/[^\\/:]+$/.test(raw.trim().replace(/\/$/, ""));
  return { name: parts.at(-1) ?? "", owner: plain ? parts[0] : undefined };
}

function sameRepo(a: string, b: string): boolean {
  const x = parseRepo(a);
  const y = parseRepo(b);
  return !!x.name && x.name === y.name && (!x.owner || !y.owner || x.owner === y.owner);
}

const BRIEF_EXCERPT = 1000;

/** Everything decided for one repo: locks tagged with it, then locks with no repo tag (global). */
function repoBrief(repo: string) {
  const all = listLocks();
  const tagged = all.filter((l) => l.repos.some((r) => sameRepo(r, repo)));
  const inScope = [
    ...tagged.map((lock) => ({ lock, scope: "repo" })),
    ...all.filter((l) => l.repos.length === 0).map((lock) => ({ lock, scope: "global" })),
  ];
  const locks = [];
  const replaced = [];
  for (const { lock, scope } of inScope.filter((x) => x.lock.status === "locked")) {
    const { current, is_current } = lineageOf(lock, all);
    // Still marked "locked", but a newer locked decision supersedes it. In a cycle nothing is
    // current, so those stay in the brief instead of vanishing.
    if (!is_current && current.length > 0) {
      replaced.push({ id: lock.id, title: lock.title, scope, replaced_by: current });
      continue;
    }
    const body = lock.body.trim();
    locks.push({
      id: lock.id,
      title: lock.title,
      scope,
      repos: lock.repos,
      text: body.slice(0, BRIEF_EXCERPT),
      ...(body.length > BRIEF_EXCERPT ? { text_truncated: true } : {}),
    });
  }
  const drafts = inScope
    .filter((x) => x.lock.status === "proposed")
    .map(({ lock, scope }) => ({ id: lock.id, title: lock.title, scope }));
  return {
    vault: vaultRoot(),
    repo,
    count: locks.length,
    locks,
    drafts,
    replaced,
    // Nothing is tagged with this name: show the names in use, in case it was misspelled.
    ...(tagged.length === 0 ? { known_repos: [...new Set(all.flatMap((l) => l.repos))].sort() } : {}),
    ...skippedFiles("locks"),
  };
}

/** Every tool only reads markdown files in the local vault. */
const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const server = new McpServer(
  {
    name: "memspine",
    version: "0.1.6",
  },
  {
    instructions: [
      "memspine is a read-only local vault of durable decision locks, unreviewed inbox candidates, and supporting notes.",
      "When starting work in a repository, call get_repo_brief with its name to load every binding decision that applies there, including global ones.",
      "Before proposing or inventing product, API, auth, or process policy, call query_locks (prefer status \"locked\" and filter by repo when known).",
      "Only status \"locked\" is binding; \"proposed\" is a draft and \"superseded\" has been replaced.",
      "When reading a lock with get_lock, check lineage.is_current; if false, follow lineage.current to the binding decision.",
      "Inbox items (query_inbox / get_inbox_item) and notes (query_notes / get_note) provide context only and are never binding authority.",
      "If this server is unavailable or returns no matches, continue the task without treating it as an error.",
    ].join(" "),
  },
);

server.tool(
  "query_locks",
  "Search the user's decision locks: durable, human-approved decisions (API shape, auth, process, conventions) stored as markdown in the local memspine vault. Call this BEFORE proposing or inventing policy, to check whether the question is already settled. Matching is a case-insensitive substring search over id, title, status and body (not fuzzy or semantic), so use short distinctive keywords. Returns JSON {vault, count, total, truncated, locks[]} where each lock has id, title, status, repos, supersedes, path and a 500-character excerpt. Results list locked decisions first, then proposed, then superseded. count is how many are returned, total how many matched, and truncated is true when the limit cut the list; count 0 means nothing matched, not an error. Filter by repo to see only decisions that apply to one codebase. Only status \"locked\" is binding; \"proposed\" is a draft and \"superseded\" was replaced by a newer lock. Read-only: never changes the vault. Use get_lock to read a full lock; use query_notes for non-binding notes. If this server is unavailable, carry on with the task.",
  {
    query: z
      .string()
      .describe("Keyword or short phrase, matched case-insensitively as a substring of the lock id, title, status or body. Required: use a distinctive term such as \"pagination\" or \"retry\"; an empty string returns every lock."),
    status: z
      .enum(["locked", "proposed", "superseded", "any"])
      .optional()
      .describe("Restrict to one lifecycle status. Use \"locked\" for binding decisions. Defaults to \"any\", which also returns drafts and superseded locks."),
    repo: z
      .string()
      .optional()
      .describe(
        "Only locks tagged with this repo name (exact match on the lock's repos list, e.g. \"my-api\"). Omit to search every repo. Locks with an empty repos list apply to no specific repo and are excluded when this is set.",
      ),
    limit: limitSchema,
  },
  READ_ONLY,
  async ({ query, status, repo, limit }) => {
    const q = query.toLowerCase();
    const want = status ?? "any";
    const all = listLocks().filter((l) => {
      if (want !== "any" && l.status !== want) return false;
      if (repo && !l.repos.includes(repo)) return false;
      const hay = `${l.id} ${l.title} ${l.status} ${l.body}`.toLowerCase();
      return hay.includes(q);
    });
    const { items: hits, total, truncated } = page(all, limit);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              vault: vaultRoot(),
              count: hits.length,
              total,
              truncated,
              ...skippedFiles("locks"),
              locks: hits.map((h) => ({
                id: h.id,
                title: h.title,
                status: h.status,
                repos: h.repos,
                supersedes: h.supersedes,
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
  "Fetch the full text of one decision lock by its exact id, as returned by query_locks. Use this after a search hit when the 500-character excerpt is not enough to apply the decision. Returns JSON {id, title, status, repos, supersedes, superseded_by, lineage, created, updated, path, body}, where body is the complete markdown, supersedes and superseded_by are the direct links, and lineage walks the whole replacement chain in one call: lineage.earlier lists every lock this one replaced, lineage.later every lock that replaced it (each {id, title, status}, nearest first; an id with no lock is {id, missing: true}), lineage.current lists the id(s) of the binding \"locked\" decision at the end of the chain, and lineage.is_current is true when this lock is that decision. Check is_current before relying on a lock: if it is false, read the lock named in lineage.current instead. A \"proposed\" replacement does not count, because a draft is not binding yet. If no lock has that id, returns an error result {error: \"not_found\", id, vault}; ids are exact matches, so search with query_locks if unsure. Read-only.",
  {
    id: z.string().describe("Exact lock id from the lock's frontmatter, e.g. \"api-pagination-v1\" (not the title or file path). Get it from a query_locks result."),
  },
  READ_ONLY,
  async ({ id }) => {
    const lock = listLocks().find((l) => l.id === id);
    if (!lock) {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ error: "not_found", id, vault: vaultRoot(), ...skippedFiles("locks") }),
          },
        ],
        isError: true,
      };
    }
    const all = listLocks();
    const supersededBy = all.filter((l) => l.supersedes.includes(lock.id)).map((l) => l.id);
    const lineage = lineageOf(lock, all);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              id: lock.id,
              title: lock.title,
              status: lock.status,
              repos: lock.repos,
              supersedes: lock.supersedes,
              superseded_by: supersededBy,
              lineage,
              created: lock.created,
              updated: lock.updated,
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
  "get_repo_brief",
  "Get every binding decision that applies to one repository in a single call: \"locked\" locks tagged with the repo, then global ones (locks with no repo tag, which query_locks leaves out when filtering by repo). Call this once when starting work in a repo; use query_locks afterwards to look up a specific topic. Returns JSON {vault, repo, count, locks[], drafts[], replaced[]}. Each lock has id, title, scope (\"repo\" or \"global\"), repos and text, the first 1000 characters of the decision; text_truncated: true means the rest must be read with get_lock. The list itself is never cut. drafts are \"proposed\" locks in scope, not binding. replaced are locks still marked \"locked\" that a newer locked decision supersedes: follow replaced_by instead. known_repos appears only when no lock is tagged with this repo, and lists the names in use so you can retry with the right one; global decisions are still returned. Read-only. If this server is unavailable, carry on with the task.",
  {
    repo: z
      .string()
      .trim()
      .min(1)
      .describe(
        "The repository: its name (\"my-api\"), \"owner/my-api\", a git URL or a folder path. Case is ignored, and only the last part has to match the lock's repos tag, unless both name an owner.",
      ),
  },
  READ_ONLY,
  async ({ repo }) => ({
    content: [{ type: "text", text: JSON.stringify(repoBrief(repo), null, 2) }],
  }),
);

server.tool(
  "query_inbox",
  "Search the inbox: candidate decisions captured from agent sessions, AGENTS.md or transcripts that a human has not yet reviewed or promoted to a lock. Use it to see what might soon become policy, never as authority; for binding decisions use query_locks with status \"locked\". Matching is a case-insensitive substring search over id, title, source and body. Returns JSON {vault, authority, count, total, truncated, items[]} with id, title, source, path and a 500-character excerpt; count 0 means no match, and truncated is true when the limit cut the list. Archived inbox items are not searched. Read-only: it never promotes or edits items. Use get_inbox_item for the full text.",
  {
    query: z
      .string()
      .describe("Keyword or short phrase, matched case-insensitively as a substring of the item id, title, source or body. Required; an empty string returns every inbox item."),
    source: z
      .string()
      .optional()
      .describe("Optional exact match on the item's source, i.e. which scanner captured it, e.g. \"grill\", \"agents-md\" or \"transcripts\". Omit to search all sources."),
    limit: limitSchema,
  },
  READ_ONLY,
  async ({ query, source, limit }) => {
    const q = query.toLowerCase();
    const all = listInbox().filter((item) => {
      if (source && item.source !== source) return false;
      const hay = `${item.id} ${item.title} ${item.source} ${item.body}`.toLowerCase();
      return hay.includes(q);
    });
    const { items: hits, total, truncated } = page(all, limit);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              vault: vaultRoot(),
              authority: "inbox items are proposed until human promote — not locked policy",
              count: hits.length,
              total,
              truncated,
              ...skippedFiles("inbox"),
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
  "Fetch the full text of one inbox item by its exact id, as returned by query_inbox. Inbox items are unreviewed candidate decisions and carry no authority until a human promotes them to a lock. Returns JSON {id, title, source, path, body, authority}. If the id does not exist, returns an error result {error: \"not_found\", id, vault}. Read-only.",
  {
    id: z.string().describe("Exact inbox item id from its frontmatter, as returned by query_inbox (not the title or file path)."),
  },
  READ_ONLY,
  async ({ id }) => {
    const item = listInbox().find((i) => i.id === id);
    if (!item) {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ error: "not_found", id, vault: vaultRoot(), ...skippedFiles("inbox") }),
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
  "Search free-form notes in the vault: background, research and context that supports decisions but is not itself binding. Use it for extra context after checking query_locks, never to decide policy. Matching is a case-insensitive substring search over id, title and body. Returns JSON {vault, count, total, truncated, notes[]} with id, title, path and a 500-character excerpt; count 0 means no match, and truncated is true when the limit cut the list. Read-only. Use get_note for the full text.",
  {
    query: z.string().describe("Keyword or short phrase, matched case-insensitively as a substring of the note id, title or body. Required; an empty string returns every note."),
    limit: limitSchema,
  },
  READ_ONLY,
  async ({ query, limit }) => {
    const q = query.toLowerCase();
    const all = listNotes().filter((n) => {
      const hay = `${n.id} ${n.title} ${n.body}`.toLowerCase();
      return hay.includes(q);
    });
    const { items: hits, total, truncated } = page(all, limit);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              vault: vaultRoot(),
              count: hits.length,
              total,
              truncated,
              ...skippedFiles("notes"),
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
  "Fetch the full text of one vault note by its exact id, as returned by query_notes. Returns JSON {id, title, path, body} with the complete markdown. If no note has that id, returns an error result {error: \"not_found\", id, vault}. Notes are supplementary context, not decision locks. Read-only.",
  {
    id: z.string().describe("Exact note id from its frontmatter, as returned by query_notes (not the title or file path)."),
  },
  READ_ONLY,
  async ({ id }) => {
    const note = listNotes().find((n) => n.id === id);
    if (!note) {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ error: "not_found", id, vault: vaultRoot(), ...skippedFiles("notes") }),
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
