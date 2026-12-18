// Starts the built server over stdio against a throwaway vault and checks the tools.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const entry = path.join(here, "..", "dist", "index.js");
let vault;
let client;

function lock(id, { title, status = "locked", repos = [], supersedes = [], body = "Body." }) {
  const fm = [
    "---",
    `id: ${id}`,
    `title: "${title}"`,
    `status: ${status}`,
    `repos: [${repos.join(", ")}]`,
    `supersedes: [${supersedes.map((s) => `"${s}"`).join(", ")}]`,
    "created: 2026-01-01",
    "updated: 2026-01-02",
    "---",
    "",
    body,
    "",
  ].join("\n");
  fs.writeFileSync(path.join(vault, "locks", `${id}.md`), fm);
}

async function call(name, args) {
  const r = await client.callTool({ name, arguments: args });
  return { isError: r.isError, data: JSON.parse(r.content[0].text) };
}

before(async () => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), "memspine-mcp-test-"));
  for (const d of ["locks", "inbox", "notes"]) fs.mkdirSync(path.join(vault, d));
  lock("page-old-v1", { title: "Offset pagination", status: "superseded", repos: ["api"], body: "pagination offset" });
  lock("page-new-v1", { title: "Cursor pagination", repos: ["api", "web"], supersedes: ["page-old-v1"], body: "pagination cursor" });
  lock("page-draft-v1", { title: "Page size cap", status: "proposed", repos: ["api"], body: "pagination cap" });
  lock("web-only-v1", { title: "Web caching", repos: ["web"], body: "pagination of the web feed" });
  lock("global-v1", { title: "Global rule", body: "pagination everywhere" });
  for (let i = 0; i < 30; i++) lock(`bulk-${String(i).padStart(2, "0")}-v1`, { title: `Bulk ${String(i).padStart(2, "0")}`, body: "bulkword" });
  fs.writeFileSync(path.join(vault, "notes", "n1.md"), "---\nid: n1\ntitle: Note one\n---\nhello note\n");
  client = new Client({ name: "test", version: "1" });
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [entry], env: { ...process.env, MEMSPINE_VAULT: vault } }),
  );
});

after(async () => {
  await client?.close();
  fs.rmSync(vault, { recursive: true, force: true });
});

test("lists six read-only tools", async () => {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ["get_inbox_item", "get_lock", "get_note", "query_inbox", "query_locks", "query_notes"]);
  assert.ok(tools.every((t) => t.annotations?.readOnlyHint === true));
});

test("query_locks orders locked, then proposed, then superseded", async () => {
  const { data } = await call("query_locks", { query: "pagination" });
  assert.equal(data.total, 5);
  assert.equal(data.truncated, false);
  const statuses = data.locks.map((l) => l.status);
  const rank = { locked: 0, proposed: 1, superseded: 2 };
  assert.deepEqual(statuses, [...statuses].sort((a, b) => rank[a] - rank[b]));
  assert.equal(data.locks.at(-1).id, "page-old-v1");
});

test("query_locks returns repos and supersedes", async () => {
  const { data } = await call("query_locks", { query: "cursor" });
  assert.equal(data.locks.length, 1);
  assert.deepEqual(data.locks[0].repos, ["api", "web"]);
  assert.deepEqual(data.locks[0].supersedes, ["page-old-v1"]);
});

test("query_locks filters by repo, exactly", async () => {
  const api = await call("query_locks", { query: "pagination", repo: "api" });
  assert.deepEqual(api.data.locks.map((l) => l.id).sort(), ["page-draft-v1", "page-new-v1", "page-old-v1"]);
  const web = await call("query_locks", { query: "pagination", repo: "web", status: "locked" });
  assert.deepEqual(web.data.locks.map((l) => l.id).sort(), ["page-new-v1", "web-only-v1"]);
  const none = await call("query_locks", { query: "pagination", repo: "ap" });
  assert.equal(none.data.count, 0, "partial repo names must not match");
});

test("query_locks caps results by default and reports it", async () => {
  const { data } = await call("query_locks", { query: "bulkword" });
  assert.equal(data.count, 25);
  assert.equal(data.total, 30);
  assert.equal(data.truncated, true);
});

test("limit is honoured and validated", async () => {
  const { data } = await call("query_locks", { query: "bulkword", limit: 3 });
  assert.equal(data.count, 3);
  assert.equal(data.total, 30);
  const big = await call("query_locks", { query: "bulkword", limit: 100 });
  assert.equal(big.data.count, 30);
  assert.equal(big.data.truncated, false);
  for (const limit of [0, 101, 1.5]) {
    const r = await client.callTool({ name: "query_locks", arguments: { query: "x", limit } });
    assert.equal(r.isError, true, `limit ${limit} should be rejected`);
  }
});

test("get_lock shows the supersede chain in both directions", async () => {
  const old = (await call("get_lock", { id: "page-old-v1" })).data;
  assert.deepEqual(old.superseded_by, ["page-new-v1"]);
  assert.deepEqual(old.supersedes, []);
  const cur = (await call("get_lock", { id: "page-new-v1" })).data;
  assert.deepEqual(cur.supersedes, ["page-old-v1"]);
  assert.deepEqual(cur.superseded_by, []);
  assert.deepEqual(cur.repos, ["api", "web"]);
  assert.equal(cur.created, "2026-01-01");
  assert.equal(cur.updated, "2026-01-02");
  assert.match(cur.body, /pagination cursor/);
});

test("get_lock reports missing ids and rejects path tricks", async () => {
  for (const id of ["nope", "../../etc/passwd", ""]) {
    const r = await call("get_lock", { id });
    assert.equal(r.isError, true);
    assert.equal(r.data.error, "not_found");
  }
});

test("query_notes and query_inbox accept a limit", async () => {
  const n = await call("query_notes", { query: "hello", limit: 1 });
  assert.equal(n.data.count, 1);
  assert.equal(n.data.truncated, false);
  const i = await call("query_inbox", { query: "anything" });
  assert.equal(i.data.count, 0);
  assert.equal(i.data.total, 0);
});
