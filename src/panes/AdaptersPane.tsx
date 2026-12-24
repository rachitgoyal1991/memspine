import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

type InboxItem = {
  id: string;
  title: string;
  source: string;
  path: string;
  replay_path?: string | null;
  repo_path?: string | null;
};

type InboxDetail = {
  id: string;
  title: string;
  status: string;
  body: string;
  path: string;
};

import type { MindwalkEmbedRequest } from "../graph/MindwalkEmbedPane";

type ScanResult = { written: number; skipped: string[] };

export type AdaptersPaneProps = {
  native: boolean;
  onInboxChange?: () => void;
  onPromoted?: () => void;
  onOpenMindwalk?: (req: MindwalkEmbedRequest) => void;
};

export function AdaptersPane({
  native,
  onInboxChange,
  onPromoted,
  onOpenMindwalk,
}: AdaptersPaneProps) {
  const [inbox, setInbox] = useState<InboxItem[]>([]);
  const [selected, setSelected] = useState<InboxDetail | null>(null);
  const [adapterMsg, setAdapterMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [promoteStatus, setPromoteStatus] = useState<"proposed" | "locked">(
    "proposed",
  );
  const [inboxItem, setInboxItem] = useState<InboxItem | null>(null);
  const [mindwalkInstalled, setMindwalkInstalled] = useState(false);

  const loadInbox = useCallback(async () => {
    if (!native) {
      setInbox([]);
      return;
    }
    try {
      setInbox(await invoke<InboxItem[]>("list_inbox"));
      onInboxChange?.();
    } catch (e) {
      setError(String(e));
    }
  }, [native, onInboxChange]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  useEffect(() => {
    if (!native) return;
    void invoke<{ installed: boolean }>("mindwalk_status").then((s) =>
      setMindwalkInstalled(s.installed),
    );
  }, [native]);

  async function openInbox(item: InboxItem) {
    if (!native) return;
    setError(null);
    setInboxItem(item);
    try {
      setSelected(
        await invoke<InboxDetail>("read_lock", { path: item.path }),
      );
    } catch (e) {
      // Do not leave the previous item open: Promote and Dismiss act on it.
      setSelected(null);
      setError(String(e));
    }
  }

  /** Say what a scan added, and name the source files it could not use. */
  async function showScan(result: ScanResult, what: string) {
    setAdapterMsg(`${result.written} new ${what} in inbox.`);
    await loadInbox();
    if (result.skipped.length > 0) {
      setError(`Skipped ${result.skipped.length}: ${result.skipped.join("; ")}`);
    }
  }

  async function runGrillScan() {
    setBusy(true);
    setError(null);
    try {
      await showScan(await invoke<ScanResult>("scan_grill_adapter"), "grill decision(s)");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function runAdapterScan(command: string, label: string) {
    setBusy(true);
    setError(null);
    try {
      await showScan(await invoke<ScanResult>(command), `${label} stub(s)`);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  function openMindwalkSession(replayPath: string) {
    if (onOpenMindwalk) {
      onOpenMindwalk({ kind: "session", session_path: replayPath });
      return;
    }
    setBusy(true);
    setError(null);
    void invoke<string>("mindwalk_open_session", { sessionPath: replayPath })
      .then((msg) => setAdapterMsg(msg))
      .catch((e) => setError(String(e)))
      .finally(() => setBusy(false));
  }

  function openMindwalkMap(repoPath: string) {
    if (onOpenMindwalk) {
      onOpenMindwalk({ kind: "map", repo_path: repoPath });
      return;
    }
    setBusy(true);
    setError(null);
    void invoke<string>("mindwalk_open_map", { repoPath })
      .then((msg) => setAdapterMsg(msg))
      .catch((e) => setError(String(e)))
      .finally(() => setBusy(false));
  }

  async function promote(overwriteProposed: boolean) {
    if (!native || !selected) return;
    setBusy(true);
    setError(null);
    try {
      await invoke("promote_inbox_item", {
        inboxPath: selected.path,
        status: promoteStatus,
        overwriteProposed,
      });
      setAdapterMsg(`Promoted ${selected.id} → locks/ (${promoteStatus}).`);
      setSelected(null);
      await loadInbox();
      onPromoted?.();
    } catch (e) {
      const msg = String(e);
      if (msg.includes("overwrite_proposed") && !overwriteProposed) {
        if (window.confirm(`Replace existing proposed lock ${selected.id}?`)) {
          await promote(true);
          return;
        }
      }
      setError(msg);
    } finally {
      setBusy(false);
    }
  }

  async function dismiss() {
    if (!native || !selected) return;
    if (!window.confirm(`Dismiss inbox item ${selected.id}?`)) return;
    setBusy(true);
    setError(null);
    try {
      await invoke("dismiss_inbox_item", { inboxPath: selected.path });
      setAdapterMsg(`Dismissed ${selected.id}.`);
      setSelected(null);
      await loadInbox();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="adapters-pane split">
      <div className="adapters-sidebar">
        <h2>Adapters</h2>
        <p className="muted">
          Read-only scans → inbox. Promote manually to locks.
        </p>
        <button
          type="button"
          className="btn"
          disabled={!native || busy}
          onClick={() => void runGrillScan()}
        >
          Scan grill sessions
        </button>
        <button
          type="button"
          className="btn"
          disabled={!native || busy}
          onClick={() => void runAdapterScan("scan_agents_md_adapter", "AGENTS.md")}
        >
          Scan AGENTS.md
        </button>
        <button
          type="button"
          className="btn"
          disabled={!native || busy}
          onClick={() => void runAdapterScan("scan_transcripts_adapter", "transcripts")}
        >
          Scan transcripts
        </button>
        <button
          type="button"
          className="btn"
          disabled={!native || busy}
          onClick={() =>
            void runAdapterScan("scan_inbox_import_adapter", "inbox-import (P2b)")
          }
        >
          Scan inbox-import (claude-mem / CBM)
        </button>
        <p className="muted adapters-hint">
          Drop export stubs in{" "}
          <code>~/MemspineVault/inbox-import/</code> then scan.
        </p>
        {adapterMsg && <p className="ok">{adapterMsg}</p>}
        {error && <p className="banner">{error}</p>}

        <h3>Inbox ({inbox.length})</h3>
        <ul className="list">
          {inbox.map((item) => (
            <li key={item.path}>
              <button
                type="button"
                className={
                  selected?.path === item.path ? "row active" : "row"
                }
                onClick={() => void openInbox(item)}
              >
                <strong>{item.title}</strong>
                <span className="muted">
                  {item.source} · {item.id}
                </span>
              </button>
            </li>
          ))}
          {inbox.length === 0 && (
            <li className="empty">Inbox empty — run grill scan.</li>
          )}
        </ul>
      </div>

      <article className="reader">
        {selected ? (
          <>
            <h1>{selected.title}</h1>
            <p className="meta">
              <span className="muted">{selected.id}</span>
            </p>
            <pre className="body">{selected.body.trim()}</pre>
            <div className="adapter-actions">
              {mindwalkInstalled && inboxItem?.replay_path && (
                <>
                  {inboxItem.source === "transcript" && (
                    <button
                      type="button"
                      className="btn-outline"
                      disabled={busy}
                      onClick={() =>
                        void openMindwalkSession(inboxItem.replay_path!)
                      }
                    >
                      Open in mindwalk
                    </button>
                  )}
                  {inboxItem.repo_path && (
                    <button
                      type="button"
                      className="btn-outline"
                      disabled={busy}
                      onClick={() =>
                        void openMindwalkMap(inboxItem.repo_path!)
                      }
                    >
                      Map repo
                    </button>
                  )}
                </>
              )}
              <label>
                Promote as{" "}
                <select
                  value={promoteStatus}
                  onChange={(e) =>
                    setPromoteStatus(e.target.value as "proposed" | "locked")
                  }
                >
                  <option value="proposed">proposed</option>
                  <option value="locked">locked</option>
                </select>
              </label>
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => void promote(false)}
              >
                Promote to locks
              </button>
              <button
                type="button"
                className="linkish"
                disabled={busy}
                onClick={() => void dismiss()}
              >
                Dismiss
              </button>
            </div>
          </>
        ) : (
          <p className="empty">Select an inbox item to preview</p>
        )}
      </article>
    </div>
  );
}
