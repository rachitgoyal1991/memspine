import { useCallback, useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { GraphPane, type MindwalkEmbedRequest } from "./graph/GraphPane";
import { AdaptersPane } from "./panes/AdaptersPane";
import { NotesPane } from "./panes/NotesPane";
import { ReposPane } from "./panes/ReposPane";
import { ReplayPane } from "./panes/ReplayPane";
import { SettingsPane } from "./panes/SettingsPane";
import { Welcome } from "./Welcome";
import { NewLock, type CreatedLock } from "./NewLock";
import { AppearanceToggle } from "./theme/AppearanceToggle";
import { useAppearance } from "./theme/useAppearance";
import "./App.css";

type LockSummary = {
  id: string;
  title: string;
  status: string;
  repos: string[];
  path: string;
  snippet?: string | null;
};

type LockDetail = {
  id: string;
  title: string;
  status: string;
  repos: string[];
  supersedes: string[];
  body: string;
  path: string;
  raw: string;
};

type Pane = "locks" | "notes" | "graph" | "replay" | "adapters" | "repos" | "settings";

const LOCK_STATUSES = ["proposed", "locked", "superseded"] as const;

function App() {
  const { pref, setPref } = useAppearance();
  const [vaultRoot, setVaultRoot] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [pane, setPane] = useState<Pane>("locks");
  const [locks, setLocks] = useState<LockSummary[]>([]);
  const [selected, setSelected] = useState<LockDetail | null>(null);
  const [statusDraft, setStatusDraft] = useState("proposed");
  const [supersedesDraft, setSupersedesDraft] = useState<string[]>([]);
  const [locksQuery, setLocksQuery] = useState("");
  const [notesQuery, setNotesQuery] = useState("");
  const [native, setNative] = useState(isTauri);
  const [creating, setCreating] = useState(false);
  const [editingBody, setEditingBody] = useState(false);
  const [bodyDraft, setBodyDraft] = useState("");
  const [bodyError, setBodyError] = useState<string | null>(null);
  const [bodySaving, setBodySaving] = useState(false);
  const [graphHighlightIds, setGraphHighlightIds] = useState<string[]>([]);
  const [mindwalkEmbedRequest, setMindwalkEmbedRequest] =
    useState<MindwalkEmbedRequest | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    // Only a plain browser is the preview. In the app, a failure is a real error to show.
    if (!isTauri()) {
      setNative(false);
      setVaultRoot("~/MemspineVault (open with `npm run tauri dev`)");
      setLocks([]);
      return;
    }
    setNative(true);
    try {
      setVaultRoot(await invoke<string>("get_vault_root"));
      await invoke<string>("ensure_vault");
      setLocks(await invoke<LockSummary[]>("list_locks"));
      setProblems(await invoke<string[]>("vault_problems"));
    } catch (e) {
      setLocks([]);
      setProblems([]);
      setError(`Could not load the vault: ${String(e)}`);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!native || pane !== "locks") return;
    const t = window.setTimeout(() => {
      void (async () => {
        try {
          const list = await invoke<LockSummary[]>("search_locks", {
            query: locksQuery,
          });
          setLocks(list);
        } catch (e) {
          setError(String(e));
        }
      })();
    }, 200);
    return () => window.clearTimeout(t);
  }, [locksQuery, native, pane]);

  const bodyDirty = editingBody && selected !== null && bodyDraft !== selected.body.trim();

  async function openLock(lock: { path: string }) {
    if (!native) return;
    if (bodyDirty) {
      setError("You have unsaved edits. Save or cancel them before opening another lock.");
      return;
    }
    setError(null);
    setCreating(false);
    setEditingBody(false);
    try {
      const detail = await invoke<LockDetail>("read_lock", { path: lock.path });
      setSelected(detail);
      setStatusDraft(detail.status);
      setSupersedesDraft(detail.supersedes ?? []);
    } catch (e) {
      setError(String(e));
    }
  }

  async function onLockCreated(created: CreatedLock) {
    setCreating(false);
    setLocksQuery("");
    await refresh();
    await openLock(created);
  }

  function startEditBody() {
    if (!selected) return;
    setBodyDraft(selected.body.trim());
    setBodyError(null);
    setEditingBody(true);
  }

  async function saveBody() {
    if (!native || !selected || bodySaving) return;
    setBodySaving(true);
    setBodyError(null);
    try {
      const updated = await invoke<LockDetail>("update_lock_body", {
        path: selected.path,
        expectedRaw: selected.raw,
        body: bodyDraft,
      });
      setSelected(updated);
      setEditingBody(false);
      await refresh();
    } catch (e) {
      setBodyError(String(e));
    } finally {
      setBodySaving(false);
    }
  }

  async function saveLockStatus() {
    if (!native || !selected) return;
    try {
      const updated = await invoke<LockDetail>("update_lock_status", {
        path: selected.path,
        status: statusDraft,
      });
      setSelected(updated);
      setSupersedesDraft(updated.supersedes ?? []);
      await refresh();
    } catch (e) {
      setError(String(e));
    }
  }

  async function saveLockSupersedes() {
    if (!native || !selected) return;
    try {
      const updated = await invoke<LockDetail>("update_lock_supersedes", {
        path: selected.path,
        supersedes: supersedesDraft,
      });
      setSelected(updated);
      setSupersedesDraft(updated.supersedes ?? []);
      await refresh();
    } catch (e) {
      setError(String(e));
    }
  }

  function toggleSupersedes(id: string) {
    setSupersedesDraft((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  const supersedesUnchanged =
    !selected ||
    (supersedesDraft.length === (selected.supersedes?.length ?? 0) &&
      supersedesDraft.every((id) => selected.supersedes?.includes(id)));

  const searchEnabled = pane === "locks" || pane === "notes";
  const searchPlaceholder =
    pane === "notes"
      ? "Search notes (title, body)…"
      : pane === "locks"
        ? "Search locks (title, body, tags)…"
        : "Search…";
  const searchValue = pane === "notes" ? notesQuery : locksQuery;
  const onSearchChange = (value: string) => {
    if (pane === "notes") setNotesQuery(value);
    else setLocksQuery(value);
  };

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <img className="brand-mark" src="/favicon.svg" alt="" width="28" height="28" />
          <div>
            <strong>memspine</strong>
            <p>decision OS</p>
          </div>
        </div>
        <nav>
          {(
            [
              ["locks", "Locks"],
              ["notes", "Notes"],
              ["graph", "Graph"],
              ["replay", "Replay"],
              ["repos", "Repos"],
              ["adapters", "Adapters"],
              ["settings", "Settings"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={pane === id ? "nav active" : "nav"}
              onClick={() => setPane(id)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="vault-meta">
          <span>Appearance</span>
          <AppearanceToggle pref={pref} onChange={setPref} />
          <span>Vault</span>
          <code title={vaultRoot}>{vaultRoot || "…"}</code>
          <button type="button" className="linkish" onClick={() => void refresh()}>
            Refresh
          </button>
        </div>
      </aside>

      <section className="main">
        <header className="topbar">
          <input
            className="search"
            placeholder={searchPlaceholder}
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            disabled={!searchEnabled}
          />
          {!native && <span className="badge">web preview</span>}
        </header>

        {error && <div className="banner" role="alert">{error}</div>}
        {problems.length > 0 && (
          <details className="vault-problems">
            <summary>
              {problems.length} vault file{problems.length === 1 ? " needs" : "s need"} attention
            </summary>
            <ul>
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </details>
        )}

        {pane === "locks" && native && <Welcome vaultRoot={vaultRoot} />}

        {pane === "locks" && (
          <div className="split">
            <ul className="list">
              <li className="list-actions">
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => {
                    if (bodyDirty) {
                      setError("You have unsaved edits. Save or cancel them first.");
                      return;
                    }
                    setError(null);
                    setEditingBody(false);
                    setCreating(true);
                    setSelected(null);
                  }}
                  disabled={!native}
                >
                  + New lock
                </button>
              </li>
              {locks.map((lock) => (
                <li key={lock.path || lock.id}>
                  <button
                    type="button"
                    className={selected?.id === lock.id ? "row active" : "row"}
                    onClick={() => void openLock(lock)}
                  >
                    <span className={`status ${lock.status}`}>{lock.status}</span>
                    <strong>{lock.title}</strong>
                    <span className="muted">{lock.id}</span>
                    {lock.snippet ? (
                      <span className="muted snippet">{lock.snippet}</span>
                    ) : null}
                  </button>
                </li>
              ))}
              {locks.length === 0 && <li className="empty">No locks match.</li>}
            </ul>
            <article className="reader">
              {creating ? (
                <NewLock vaultRoot={vaultRoot} onCreated={onLockCreated} onCancel={() => setCreating(false)} />
              ) : selected ? (
                <>
                  <h1>{selected.title}</h1>
                  <p className="meta">
                    <span className={`status ${selected.status}`}>
                      {selected.status}
                    </span>
                    {selected.repos.length > 0 && (
                      <span className="muted">{selected.repos.join(" · ")}</span>
                    )}
                  </p>
                  <div className="lock-lifecycle">
                    <label>
                      Status{" "}
                      <select
                        value={statusDraft}
                        onChange={(e) => setStatusDraft(e.target.value)}
                      >
                        {LOCK_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className="btn"
                      disabled={statusDraft === selected.status}
                      onClick={() => void saveLockStatus()}
                    >
                      Save status
                    </button>
                  </div>
                  <div className="lock-supersedes">
                    <p className="meta-label">Supersedes</p>
                    <p className="muted small">
                      Locks this decision replaces (shown as edges in Graph).
                    </p>
                    <ul className="supersedes-list">
                      {locks
                        .filter((lock) => lock.id !== selected.id)
                        .map((lock) => (
                          <li key={lock.id}>
                            <label className="supersedes-option">
                              <input
                                type="checkbox"
                                checked={supersedesDraft.includes(lock.id)}
                                onChange={() => toggleSupersedes(lock.id)}
                              />
                              <span>{lock.title}</span>
                              <span className="muted">{lock.id}</span>
                            </label>
                          </li>
                        ))}
                    </ul>
                    <button
                      type="button"
                      className="btn"
                      disabled={supersedesUnchanged}
                      onClick={() => void saveLockSupersedes()}
                    >
                      Save supersedes
                    </button>
                  </div>
                  {editingBody ? (
                    <div className="body-editor">
                      {selected.status === "locked" && (
                        <p className="hint">
                          This lock is <b>locked</b>: agents treat it as settled. Edit it to fix wording or add
                          detail. If the decision itself has changed, create a new lock that supersedes this one
                          instead.
                        </p>
                      )}
                      <textarea
                        value={bodyDraft}
                        onChange={(e) => setBodyDraft(e.target.value)}
                        rows={16}
                        spellCheck
                        aria-label="Lock body (markdown)"
                        autoFocus
                      />
                      {bodyError && <p className="banner">{bodyError}</p>}
                      <div className="new-lock-actions">
                        <button
                          type="button"
                          className="btn"
                          disabled={bodySaving || !bodyDraft.trim() || !bodyDirty}
                          onClick={() => void saveBody()}
                        >
                          {bodySaving ? "Saving…" : "Save body"}
                        </button>
                        <button
                          type="button"
                          className="linkish"
                          disabled={bodySaving}
                          onClick={() => {
                            setEditingBody(false);
                            setBodyError(null);
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="body-head">
                        <button type="button" className="btn-outline" onClick={startEditBody}>
                          Edit body
                        </button>
                      </div>
                      <pre className="body">{selected.body.trim()}</pre>
                    </>
                  )}
                </>
              ) : (
                <p className="empty">Select a lock</p>
              )}
            </article>
          </div>
        )}

        {pane === "notes" && (
          <NotesPane native={native} reloadKey={vaultRoot} query={notesQuery} vaultRoot={vaultRoot} />
        )}

        {pane === "graph" && (
          <GraphPane
            native={native}
            vaultRoot={vaultRoot}
            highlightIds={graphHighlightIds}
            mindwalkEmbedRequest={mindwalkEmbedRequest}
            onMindwalkEmbedRequestConsumed={() => setMindwalkEmbedRequest(null)}
            onOpenInLocks={(lock) => {
              setPane("locks");
              void (async () => {
                try {
                  const detail = await invoke<LockDetail>("read_lock", {
                    path: lock.path,
                  });
                  setSelected(detail);
                  setStatusDraft(detail.status);
                  setSupersedesDraft(detail.supersedes ?? []);
                } catch (e) {
                  setError(String(e));
                }
              })();
            }}
          />
        )}

        {pane === "replay" && (
          <ReplayPane
            native={native}
            onHighlightLocks={setGraphHighlightIds}
            onShowGraph={() => setPane("graph")}
            onOpenMindwalk={(req) => {
              setMindwalkEmbedRequest(req);
              setPane("graph");
            }}
          />
        )}

        {pane === "repos" && (
          <ReposPane native={native} reloadKey={vaultRoot} />
        )}

        {pane === "adapters" && (
          <AdaptersPane
            native={native}
            onPromoted={() => void refresh()}
            onOpenMindwalk={(req) => {
              setMindwalkEmbedRequest(req);
              setPane("graph");
            }}
          />
        )}

        {pane === "settings" && (
          <SettingsPane native={native} onApplied={() => void refresh()} />
        )}
      </section>
    </div>
  );
}

export default App;
