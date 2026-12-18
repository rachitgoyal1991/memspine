import type { Page } from "@playwright/test";
import { fixture, type Fixture } from "./fixture";

export type MockOptions = {
  /** What the native folder dialog returns (null = the user cancelled). */
  dialogResult?: string | null;
  /** The MEMSPINE_VAULT value, if the test wants to show the override notice. */
  envOverride?: string | null;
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
      const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

      const h: Record<string, (a: any) => unknown> = {
        ensure_vault: () => state.root,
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
        read_lock: (a) => clone(find(a.path)),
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
        list_repo_files: () => [],
        read_repo_overlay: () => ({ id: "x", title: "x", body: "", path: "" }),
        get_graph: () => clone(state.graph),
        rebuild_graph: () => clone(state.graph),
        list_inbox: () => [],
        list_replay_sessions: () => [],
        get_replay_timeline: () => [],
        mindwalk_status: () => ({ installed: false, binary: null, install_hint: "Install mindwalk to enable code-footprint replay." }),
        mindwalk_embed_status: () => ({ running: false }),
      };

      let cb = 0;
      (window as any).__TAURI_INTERNALS__ = {
        metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
        transformCallback: (fn: unknown) => { const id = ++cb; (window as any)[`_${id}`] = fn; return id; },
        unregisterCallback: () => {},
        convertFileSrc: (p: string) => p,
        invoke: async (cmd: string, args: any) => {
          calls.push(cmd);
          if (cmd === "plugin:dialog|open") return o.dialogResult;
          if (cmd.startsWith("plugin:")) return null;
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
    { F: fixture, o: { dialogResult: opts.dialogResult ?? null, envOverride: opts.envOverride ?? null } },
  );
}
