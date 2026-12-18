// A small fake vault for the smoke tests. Shapes match what the Rust commands return.
export type FixtureLock = {
  id: string;
  title: string;
  status: "proposed" | "locked" | "superseded";
  repos: string[];
  supersedes: string[];
  body: string;
  path: string;
  raw: string;
};

function lock(
  id: string,
  title: string,
  status: FixtureLock["status"],
  repos: string[],
  body: string,
  supersedes: string[] = [],
): FixtureLock {
  const front = `---\nid: ${id}\ntitle: ${title}\nstatus: ${status}\nrepos: [${repos.join(", ")}]\nsupersedes: [${supersedes.join(", ")}]\n---\n`;
  return { id, title, status, repos, supersedes, body: `\n${body}\n`, path: `locks/${id}.md`, raw: `${front}\n${body}\n` };
}

export const fixture = {
  root: "/demo/MemspineVault",
  locks: [
    lock("cursor-pagination-v1", "List endpoints use cursor pagination", "locked", ["acme-api"], "## Decision\n\nCursor pagination everywhere.\n\n## Why\n\nOffsets drift under writes.", ["offset-pagination-v1"]),
    lock("offset-pagination-v1", "List endpoints use offset pagination", "superseded", ["acme-api"], "## Decision\n\nOffset pagination."),
    lock("retry-backoff-v1", "Retry failed jobs with backoff", "proposed", ["acme-api", "memspine"], "## Decision\n\nExponential backoff, max five tries."),
    lock("memspine-release-latest-v1", "Never let an MCP release become latest", "locked", ["memspine"], "## Decision\n\nUse --latest=false."),
  ],
  notes: [{ id: "welcome-note", title: "Welcome note", body: "Free notes live here.", path: "notes/welcome-note.md" }],
  repos: ["acme-api", "memspine"],
  graph: {
    nodes: [
      { id: "cursor-pagination-v1", title: "List endpoints use cursor pagination", kind: "lock", status: "locked", path: "locks/cursor-pagination-v1.md", repos: ["acme-api"] },
      { id: "offset-pagination-v1", title: "List endpoints use offset pagination", kind: "lock", status: "superseded", path: "locks/offset-pagination-v1.md", repos: ["acme-api"] },
      { id: "retry-backoff-v1", title: "Retry failed jobs with backoff", kind: "lock", status: "proposed", path: "locks/retry-backoff-v1.md", repos: ["acme-api", "memspine"] },
      { id: "memspine-release-latest-v1", title: "Never let an MCP release become latest", kind: "lock", status: "locked", path: "locks/memspine-release-latest-v1.md", repos: ["memspine"] },
      { id: "welcome-note", title: "Welcome note", kind: "note", path: "notes/welcome-note.md" },
    ],
    edges: [
      { from: "cursor-pagination-v1", to: "offset-pagination-v1", kind: "supersedes" },
      { from: "retry-backoff-v1", to: "cursor-pagination-v1", kind: "wikilink" },
    ],
  },
  sessions: [
    { id: "grill-1", label: "Grill: pagination review", source: "grill", path: "sessions/grill-1.md", repo_path: "/demo/acme-api" },
    { id: "tr-1", label: "Transcript: retry design", source: "transcript", path: "sessions/tr-1.jsonl", repo_path: null as string | null },
  ],
  timelines: {
    "sessions/grill-1.md": [
      { index: 0, label: "Opening question", body: "Which pagination style?", lock_ids: ["cursor-pagination-v1"], file_touches: [{ path: "src/api/list.ts", kind: "read" }] },
      { index: 1, label: "Decision reached", body: "Cursor pagination everywhere.", lock_ids: [], file_touches: [{ path: "src/api/list.ts", kind: "edited" }, { path: "src/api/page.ts", kind: "read" }] },
    ],
    "sessions/tr-1.jsonl": [] as unknown[],
  } as Record<string, unknown[]>,
  inbox: [
    { id: "grill-cache-ttl", title: "Cache TTL is 60 seconds", source: "grill", path: "inbox/grill-cache-ttl.md", replay_path: null, repo_path: null, body: "## Decision\n\nCache entries live 60 seconds." },
    { id: "agents-lint-rule", title: "Run lint before commit", source: "agents-md", path: "inbox/agents-lint-rule.md", replay_path: null, repo_path: null, body: "## Decision\n\nAlways run lint." },
  ],
  repoFiles: {
    "acme-api": [{ id: "acme-api-overlay", title: "acme-api overlay", path: "repos/acme-api/overlay.md", body: "Notes that only apply to acme-api." }],
    memspine: [],
  } as Record<string, { id: string; title: string; path: string; body: string }[]>,
  // Folders the Settings "Browse" test can pick, as the folder check would see them.
  folders: {
    "/demo/Notes": { exists: true, is_vault: true, entries: 6 },
    "/demo/Documents": { exists: true, is_vault: false, entries: 41 },
    "/demo/Empty": { exists: true, is_vault: false, entries: 0 },
  } as Record<string, { exists: boolean; is_vault: boolean; entries: number }>,
};
export type Fixture = typeof fixture;
