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
  // replacement chains (no word "pagination" or "bulkword", so the other tests' counts hold)
  lock("chain-a-v1", { title: "Chain A", status: "superseded", body: "alpha" });
  lock("chain-b-v1", { title: "Chain B", status: "superseded", supersedes: ["chain-a-v1"], body: "beta" });
  lock("chain-c-v1", { title: "Chain C", supersedes: ["chain-b-v1"], body: "gamma" });
  lock("draft-v1", { title: "Draft target", body: "delta" });
  lock("draft-next-v1", { title: "Draft successor", status: "proposed", supersedes: ["draft-v1"], body: "epsilon" });
  lock("merge-1-v1", { title: "Merge 1", status: "superseded", body: "zeta" });
  lock("merge-2-v1", { title: "Merge 2", status: "superseded", body: "eta" });
  lock("merge-3-v1", { title: "Merge 3", supersedes: ["merge-1-v1", "merge-2-v1"], body: "theta" });
  lock("ghost-v1", { title: "Ghost link", supersedes: ["no-such-lock-v0"], body: "iota" });
  lock("loop-x-v1", { title: "Loop X", status: "superseded", supersedes: ["loop-y-v1"], body: "kappa" });
  lock("loop-y-v1", { title: "Loop Y", status: "superseded", supersedes: ["loop-x-v1"], body: "lambda" });
  lock("lonely-v1", { title: "No links", body: "mu" });
  lock("unborn-v1", { title: "Not binding yet", status: "proposed", body: "nu" });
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

test("lists seven read-only tools", async () => {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ["get_inbox_item", "get_lock", "get_note", "get_repo_brief", "query_inbox", "query_locks", "query_notes"]);
  assert.ok(tools.every((t) => t.annotations?.readOnlyHint === true));
});

test("publishes server instructions on initialize", () => {
  const instructions = client.getInstructions();
  assert.ok(instructions && instructions.length > 0, "expected server instructions");
  assert.match(instructions, /query_locks/);
  assert.match(instructions, /get_repo_brief/);
  assert.match(instructions, /lineage\.is_current/);
  assert.match(instructions, /read-only/i);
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

const ids = (refs) => refs.map((r) => r.id);
const lineage = async (id) => (await call("get_lock", { id })).data.lineage;

test("lineage walks a whole chain from either end and from the middle", async () => {
  const oldest = await lineage("chain-a-v1");
  assert.deepEqual(ids(oldest.earlier), []);
  assert.deepEqual(ids(oldest.later), ["chain-b-v1", "chain-c-v1"], "nearest first");
  assert.deepEqual(oldest.current, ["chain-c-v1"]);
  assert.equal(oldest.is_current, false);

  const middle = await lineage("chain-b-v1");
  assert.deepEqual(ids(middle.earlier), ["chain-a-v1"]);
  assert.deepEqual(ids(middle.later), ["chain-c-v1"]);
  assert.deepEqual(middle.current, ["chain-c-v1"]);

  const newest = await lineage("chain-c-v1");
  assert.deepEqual(ids(newest.earlier), ["chain-b-v1", "chain-a-v1"], "nearest first");
  assert.deepEqual(newest.later, []);
  assert.deepEqual(newest.current, ["chain-c-v1"]);
  assert.equal(newest.is_current, true);
  assert.deepEqual(newest.earlier[0], { id: "chain-b-v1", title: "Chain B", status: "superseded" });
});

test("a lock with no links is its own current decision; a draft is not current", async () => {
  const alone = await lineage("lonely-v1");
  assert.deepEqual([alone.earlier, alone.later, alone.current, alone.is_current], [[], [], ["lonely-v1"], true]);
  const draft = await lineage("unborn-v1");
  assert.deepEqual(draft.current, [], "a proposed lock is not a binding decision");
  assert.equal(draft.is_current, false);
});

test("a proposed replacement does not displace the locked decision it targets", async () => {
  const locked = await lineage("draft-v1");
  assert.deepEqual(ids(locked.later), ["draft-next-v1"], "the draft is listed...");
  assert.deepEqual(locked.current, ["draft-v1"], "...but the old lock still binds");
  assert.equal(locked.is_current, true);
});

test("a merge lists both ancestors, and each ancestor points at the merged lock", async () => {
  const merged = await lineage("merge-3-v1");
  assert.deepEqual(ids(merged.earlier).sort(), ["merge-1-v1", "merge-2-v1"]);
  assert.deepEqual(merged.current, ["merge-3-v1"]);
  for (const old of ["merge-1-v1", "merge-2-v1"]) {
    const l = await lineage(old);
    assert.deepEqual(l.current, ["merge-3-v1"]);
    assert.equal(l.is_current, false);
  }
});

test("an id that points at no lock is reported, not skipped or fatal", async () => {
  const l = await lineage("ghost-v1");
  assert.deepEqual(l.earlier, [{ id: "no-such-lock-v0", missing: true }]);
  assert.deepEqual(l.current, ["ghost-v1"]);
});

test("a replacement cycle terminates and lists each lock once", async () => {
  const l = await lineage("loop-x-v1");
  assert.deepEqual(ids(l.earlier), ["loop-y-v1"]);
  assert.deepEqual(ids(l.later), ["loop-y-v1"]);
  assert.deepEqual(l.current, [], "nothing in a loop of superseded locks is binding");
});

test("direct links are unchanged next to the new lineage block", async () => {
  const g = (await call("get_lock", { id: "chain-b-v1" })).data;
  assert.deepEqual(g.supersedes, ["chain-a-v1"]);
  assert.deepEqual(g.superseded_by, ["chain-c-v1"]);
  assert.ok(g.lineage && Array.isArray(g.lineage.earlier));
});

// ---- frontmatter styles and bad files, in a vault of their own ----

test("reads CRLF, BOM, block lists, comments and quotes, and reports files it cannot read", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "memspine-mcp-front-"));
  fs.mkdirSync(path.join(dir, "locks"));
  const put = (name, text) => fs.writeFileSync(path.join(dir, "locks", name), text);
  put("old.md", "---\nid: old\nstatus: superseded\n---\nx\n");
  put("crlf.md", "---\r\nid: crlf-id\r\nstatus: locked\r\nrepos: [api]\r\n---\r\nx\r\n");
  put("bom.md", "\uFEFF---\nid: bom-id\nstatus: locked\nrepos: [api]\n---\nx\n");
  put("block.md", "---\nid: block-id\nstatus: locked\nrepos:\n  - api\nsupersedes:\n- \"[[old|Old one]]\"\n---\nx\n");
  put("wrap.md", "---\nid: wrap-id\nstatus: locked\nrepos: [\n  api,\n  web\n]\n---\nx\n");
  put("comment.md", "---\nid: 'comment-id'\nstatus: Locked   # proposed | locked\nrepos: ['api'] # one\n---\nx\n");
  put("eof.md", "---\nid: eof-id\nstatus: locked\nrepos: [api]\n---");
  fs.writeFileSync(path.join(dir, "locks", "bad.md"), Buffer.from([0xff, 0xfe, 0x41]));
  const c = new Client({ name: "test", version: "1" });
  try {
    await c.connect(
      new StdioClientTransport({ command: process.execPath, args: [entry], env: { ...process.env, MEMSPINE_VAULT: dir }, stderr: "ignore" }),
    );
    const ask = async (name, args) => JSON.parse((await c.callTool({ name, arguments: args })).content[0].text);
    const r = await ask("query_locks", { query: "", status: "locked", repo: "api" });
    assert.deepEqual(r.locks.map((l) => l.id).sort(), ["block-id", "bom-id", "comment-id", "crlf-id", "eof-id", "wrap-id"]);
    assert.deepEqual(r.unreadable, ["locks/bad.md"]);
    assert.deepEqual((await ask("get_lock", { id: "old" })).lineage.current, ["block-id"]);
  } finally {
    await c.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("unreadable is left out when every file could be read", async () => {
  const { data } = await call("query_locks", { query: "pagination" });
  assert.equal("unreadable" in data, false);
});

// ---- get_repo_brief, in a vault of its own ----

test("get_repo_brief", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "memspine-mcp-brief-"));
  fs.mkdirSync(path.join(dir, "locks"));
  const put = (id, status, repos, supersedes = [], body = `text of ${id}`) =>
    fs.writeFileSync(
      path.join(dir, "locks", `${id}.md`),
      `---\nid: ${id}\ntitle: ${id}\nstatus: ${status}\nrepos: [${repos}]\nsupersedes: [${supersedes}]\n---\n\n${body}\n`,
    );
  put("a-global", "locked", []);
  put("api-1", "locked", ["My-Api"]);
  put("api-2", "locked", ["web", "acme/my-api"], [], "x".repeat(1500));
  put("web-1", "locked", ["web"]);
  put("api-draft", "proposed", ["my-api"], ["api-1"]);
  put("global-draft", "proposed", []);
  put("api-gone", "superseded", ["my-api"]);
  // still "locked" although a newer locked decision replaced it
  put("api-stale", "locked", ["my-api"], ["api-gone"]);
  put("api-fresh", "locked", ["my-api"], ["api-stale"]);
  // two locks that supersede each other
  put("loop-1", "locked", ["loop"], ["loop-2"]);
  put("loop-2", "locked", ["loop"], ["loop-1"]);
  for (let i = 0; i < 40; i++) put(`big-${i}`, "locked", ["big"]);
  const c = new Client({ name: "test", version: "1" });
  const brief = async (repo) => JSON.parse((await c.callTool({ name: "get_repo_brief", arguments: { repo } })).content[0].text);
  const ids = (list) => list.map((l) => l.id);
  try {
    await c.connect(
      new StdioClientTransport({ command: process.execPath, args: [entry], env: { ...process.env, MEMSPINE_VAULT: dir }, stderr: "ignore" }),
    );

    await t.test("returns the repo's binding locks, then global ones", async () => {
      const r = await brief("my-api");
      assert.deepEqual(ids(r.locks), ["api-1", "api-2", "api-fresh", "a-global"]);
      assert.deepEqual(r.locks.map((l) => l.scope), ["repo", "repo", "repo", "global"]);
      assert.equal(r.count, 4);
      assert.equal(r.locks[0].text, "text of api-1");
      assert.equal("known_repos" in r, false);
    });

    await t.test("lists drafts and replaced locks apart from binding ones", async () => {
      const r = await brief("my-api");
      assert.deepEqual(ids(r.drafts), ["api-draft", "global-draft"]);
      assert.deepEqual(r.replaced, [{ id: "api-stale", title: "api-stale", scope: "repo", replaced_by: ["api-fresh"] }]);
    });

    await t.test("marks long decisions, and only those", async () => {
      const [short, long] = (await brief("my-api")).locks;
      assert.equal("text_truncated" in short, false);
      assert.equal(long.text.length, 1000);
      assert.equal(long.text_truncated, true);
    });

    await t.test("accepts names, owners, URLs and paths in any case", async () => {
      const expected = ids((await brief("my-api")).locks);
      for (const repo of ["MY-API", " my-api/ ", "acme/my-api", "https://github.com/acme/my-api.git", "git@github.com:acme/my-api.git", "C:\\code\\My-Api", "/home/me/my-api/"]) {
        assert.deepEqual(ids((await brief(repo)).locks), expected, repo);
      }
      // another owner's repo of the same name: only the tag without an owner matches
      assert.deepEqual(ids((await brief("other/my-api")).locks), ["api-1", "api-fresh", "a-global"]);
    });

    await t.test("an unknown repo gets global locks and the names in use", async () => {
      const r = await brief("my-ap");
      assert.deepEqual(ids(r.locks), ["a-global"]);
      assert.deepEqual(r.known_repos, ["My-Api", "acme/my-api", "big", "loop", "my-api", "web"]);
    });

    await t.test("never cuts the list, and keeps locks that supersede each other", async () => {
      assert.equal((await brief("big")).count, 41);
      const r = await brief("loop");
      assert.deepEqual(ids(r.locks), ["loop-1", "loop-2", "a-global"]);
      assert.deepEqual(r.replaced, []);
    });

    await t.test("rejects an empty repo", async () => {
      const r = await c.callTool({ name: "get_repo_brief", arguments: { repo: "  " } }).catch(() => ({ isError: true }));
      assert.equal(r.isError, true);
    });
  } finally {
    await c.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
