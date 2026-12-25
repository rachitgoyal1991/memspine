import type { Page } from "@playwright/test";
import { fixture, type Fixture } from "./fixture";

export type MockOptions = {
  /** What the native folder dialog returns (null = the user cancelled). */
  dialogResult?: string | null;
  /** The MEMSPINE_VAULT value, if the test wants to show the override notice. */
  envOverride?: string | null;
  /** Pretend the optional mindwalk tool is installed. */
  mindwalk?: boolean;
  /** Make these commands fail with the given message. */
  fail?: Record<string, string>;
  /** Vault files the backend had to skip. */
  problems?: string[];
  /** Source files the inbox-import scan had to skip. */
  scanSkipped?: string[];
};

/**
 * Replace the Tauri backend with an in-page fake. Runs before the app's own scripts, so the
 * app talks to it exactly as it would talk to the Rust commands. State lives in the page and is
 * fresh for every test. `window.__mock` lets a test change the world behind the app's back.
 */
export async function installTauriMock(page: Page, opts: MockOptions = {}) {
  await page.addInitScript(
    ({ F, o }: { F: Fixture; o: Required<MockOptions> }) => {
      const state: Fixture = JSON.parse(JSON.stringify(F));
      const calls: string[] = [];
      const errors: string[] = [];
      const summ = (l: Fixture["locks"][number]) => ({ id: l.id, title: l.title, status: l.status, repos: l.repos, path: l.path, snippet: l.body.trim().slice(0, 120) });
      const find = (path: string) => {
        const l = state.locks.find((x) => x.path === path);
        if (!l) throw `not found: ${path}`;
        return l;
      };
      const addInboxStub = (source: string) => {
        const n = state.inbox.length + 1;
        state.inbox.push({ id: `scan-${source}-${n}`, title: `Found by ${source} scan ${n}`, source, path: `inbox/scan-${source}-${n}.md`, replay_path: null, repo_path: null, body: "## Decision\n\nFrom a scan." });
      };
      const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

      const h: Record<string, (a: any) => unknown> = {
        ensure_vault: () => state.root,
        vault_problems: () => o.problems,
        get_vault_root: () => state.root,
        get_vault_settings: () => ({ vault_root: state.root }),
        set_vault_root: (a) => a.path,
        vault_env_override: () => o.envOverride,
        inspect_vault_folder: (a) => {
          const p = String(a.path || "").trim();
          if (p.endsWith(".txt")) throw `${p} is a file, not a folder`;
          return { path: p, ...(state.folders[p] ?? { exists: false, is_vault: false, entries: 0 }) };
        },
        list_locks: () => state.locks.map(summ),
        search_locks: (a) => state.locks.filter((l) => `${l.id} ${l.title} ${l.body}`.toLowerCase().includes(String(a.query || "").toLowerCase())).map(summ),
        read_lock: (a) => {
          const i = state.inbox.find((x) => x.path === a.path);
          if (i) return { id: i.id, title: i.title, status: "proposed", repos: [], supersedes: [], body: i.body, path: i.path, raw: i.body };
          return clone(find(a.path));
        },
        list_locks_for_repo: (a) => state.locks.filter((l) => l.repos.includes(a.repoName)).map(summ),
        update_lock_status: (a) => { const l = find(a.path); l.status = a.status; return clone(l); },
        update_lock_supersedes: (a) => { const l = find(a.path); l.supersedes = a.supersedes || []; return clone(l); },
        create_lock: (a) => {
          const slug = String(a.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
          let id = a.id as string | null;
          if (id) {
            if (state.locks.some((l) => l.id === id)) throw `a lock with id ${id} already exists`;
          } else {
            let v = 1;
            while (state.locks.some((l) => l.id === `${slug}-v${v}`)) v++;
            id = `${slug}-v${v}`;
          }
          const body = String(a.body || "").trim() ? a.body : "## Decision\n\n\n## Why\n\n";
          const l = { id: id!, title: a.title, status: a.status, repos: a.repos, supersedes: [], body, path: `locks/${id}.md`, raw: `---\nid: ${id}\n---\n${body}` };
          state.locks.push(l);
          return clone(l);
        },
        update_lock_body: (a) => {
          const l = find(a.path);
          if (a.expectedRaw !== l.raw) throw "this lock changed on disk after you opened it; reopen it to see the latest, then edit again";
          if (!String(a.body).trim()) throw "the body cannot be empty";
          l.body = `\n${String(a.body).trim()}\n`;
          l.raw = `${l.raw.split("\n---\n")[0]}\n---\n\n${String(a.body).trim()}\n`;
          return clone(l);
        },
        list_notes: () => state.notes.map((n) => ({ id: n.id, title: n.title, path: n.path, snippet: n.body.slice(0, 100) })),
        search_notes: (a) => state.notes.filter((n) => `${n.title} ${n.body}`.toLowerCase().includes(String(a.query || "").toLowerCase())).map((n) => ({ id: n.id, title: n.title, path: n.path, snippet: n.body.slice(0, 100) })),
        read_note: (a) => clone(state.notes.find((n) => n.path === a.path)),
        list_repos: () => state.repos.map((r) => ({ name: r, path: `repos/${r}` })),
        list_repo_files: (a) => (state.repoFiles[a.repoName] ?? []).map(({ id, title, path }) => ({ id, title, path })),
        read_repo_overlay: (a) => {
          const f = Object.values(state.repoFiles).flat().find((x) => x.path === a.path);
          if (!f) throw `not found: ${a.path}`;
          return clone(f);
        },
        get_graph: () => clone(state.graph),
        rebuild_graph: () => clone(state.graph),
        list_inbox: () => state.inbox.map(({ body: _b, ...rest }) => rest),
        scan_grill_adapter: () => { addInboxStub("grill"); return { written: 1, skipped: [] }; },
        scan_agents_md_adapter: () => { addInboxStub("agents-md"); return { written: 1, skipped: [] }; },
        scan_transcripts_adapter: () => ({ written: 0, skipped: [] }),
        scan_inbox_import_adapter: () => ({ written: 0, skipped: o.scanSkipped }),
        promote_inbox_item: (a) => {
          const i = state.inbox.find((x) => x.path === a.inboxPath);
          if (!i) throw `not found: ${a.inboxPath}`;
          if (state.locks.some((l) => l.id === i.id)) {
            if (!a.overwriteProposed) throw `overwrite_proposed: lock ${i.id} already exists as proposed`;
            state.locks = state.locks.filter((l) => l.id !== i.id);
          }
          state.locks.push({ id: i.id, title: i.title, status: a.status, repos: [], supersedes: [], body: i.body, path: `locks/${i.id}.md`, raw: i.body });
          state.inbox = state.inbox.filter((x) => x.path !== a.inboxPath);
          return null;
        },
        dismiss_inbox_item: (a) => { state.inbox = state.inbox.filter((x) => x.path !== a.inboxPath); return null; },
        list_replay_sessions: () => clone(state.sessions),
        get_replay_timeline: (a) => clone(state.timelines[a.path] ?? []),
        mindwalk_status: () => ({ installed: o.mindwalk, binary: o.mindwalk ? "/usr/local/bin/mindwalk" : null, install_hint: "Install mindwalk to enable code-footprint replay." }),
        mindwalk_embed_status: () => ({ running: false }),
      };

      let cb = 0;
      (window as any).isTauri = true;
      (window as any).__TAURI_INTERNALS__ = {
        metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
        transformCallback: (fn: unknown) => { const id = ++cb; (window as any)[`_${id}`] = fn; return id; },
        unregisterCallback: () => {},
        convertFileSrc: (p: string) => p,
        invoke: async (cmd: string, args: any) => {
          calls.push(cmd);
          if (cmd === "plugin:dialog|open") return o.dialogResult;
          if (cmd.startsWith("plugin:")) return null;
          if (cmd in o.fail) throw o.fail[cmd];
          if (!(cmd in h)) { errors.push(`unmocked command: ${cmd}`); return null; }
          return clone(h[cmd](args || {}));
        },
      };
      // Hooks for tests.
      (window as any).__mock = {
        calls,
        errors,
        /** Change a lock's file behind the app's back, like an editor or agent would. */
        editOnDisk: (path: string) => { find(path).raw += "\nExternal line.\n"; },
      };
    },
    { F: fixture, o: { dialogResult: opts.dialogResult ?? null, envOverride: opts.envOverride ?? null, mindwalk: opts.mindwalk ?? false, fail: opts.fail ?? {}, problems: opts.problems ?? [], scanSkipped: opts.scanSkipped ?? [] } },
  );
}
