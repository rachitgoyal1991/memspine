import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export type ReplaySession = {
  id: string;
  label: string;
  source: string;
  path: string;
  repo_path?: string | null;
};

export type ReplayStep = {
  index: number;
  label: string;
  body: string;
  lock_ids: string[];
  file_touches: { path: string; kind: string }[];
};

export type MindwalkStatus = {
  installed: boolean;
  binary?: string | null;
  install_hint: string;
};

import type { MindwalkEmbedRequest } from "../graph/MindwalkEmbedPane";

export type ReplayPaneProps = {
  native: boolean;
  onHighlightLocks: (ids: string[]) => void;
  onShowGraph: () => void;
  onOpenMindwalk: (req: MindwalkEmbedRequest) => void;
};

export function ReplayPane({
  native,
  onHighlightLocks,
  onShowGraph,
  onOpenMindwalk,
}: ReplayPaneProps) {
  const [sessions, setSessions] = useState<ReplaySession[]>([]);
  const [selected, setSelected] = useState<ReplaySession | null>(null);
  const [steps, setSteps] = useState<ReplayStep[]>([]);
  const [stepIdx, setStepIdx] = useState(0);
  const [mindwalk, setMindwalk] = useState<MindwalkStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!native) {
      setSessions([]);
      return;
    }
    setError(null);
    try {
      setSessions(await invoke<ReplaySession[]>("list_replay_sessions"));
      setMindwalk(await invoke<MindwalkStatus>("mindwalk_status"));
    } catch (e) {
      setError(String(e));
    }
  }, [native]);

  useEffect(() => {
    void load();
  }, [load]);

  async function pickSession(session: ReplaySession) {
    setSelected(session);
    setError(null);
    setMsg(null);
    setStepIdx(0);
    try {
      const timeline = await invoke<ReplayStep[]>("get_replay_timeline", {
        source: session.source,
        path: session.path,
      });
      setSteps(timeline);
      const ids = timeline[0]?.lock_ids ?? [];
      onHighlightLocks(ids);
    } catch (e) {
      setError(String(e));
      setSteps([]);
      onHighlightLocks([]);
    }
  }

  function goToStep(next: number) {
    const clamped = Math.max(0, Math.min(next, steps.length - 1));
    setStepIdx(clamped);
    onHighlightLocks(steps[clamped]?.lock_ids ?? []);
  }

  async function openSessionMap() {
    if (!selected) return;
    onOpenMindwalk({ kind: "session", session_path: selected.path });
  }

  async function openMindwalkMapEmbed() {
    const repo = selected?.repo_path ?? "";
    if (!repo) {
      setError("No repo_path inferred for this session.");
      return;
    }
    onOpenMindwalk({ kind: "map", repo_path: repo });
  }

  const current = steps[stepIdx];

  const cumulativeFiles = useMemo(() => {
    const map = new Map<string, string>();
    for (let i = 0; i <= stepIdx; i += 1) {
      for (const t of steps[i]?.file_touches ?? []) {
        const rank = (k: string) =>
          k === "edited" ? 3 : k === "read" ? 2 : 1;
        const prev = map.get(t.path);
        if (!prev || rank(t.kind) > rank(prev)) {
          map.set(t.path, t.kind);
        }
      }
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [steps, stepIdx]);

  return (
    <div className="replay-pane split">
      <div className="replay-sidebar">
        <h2>Replay</h2>
        <p className="muted">
          Decision timeline on the vault graph. Code footprint → mindwalk.
        </p>
        {mindwalk && !mindwalk.installed && (
          <p className="hint replay-install-hint">
            Optional: install <b>mindwalk</b> to see the code footprint behind each decision. Replay
            works without it. See docs/MINDWALK.md.
          </p>
        )}
        <button type="button" className="linkish" onClick={() => void load()}>
          Refresh sessions
        </button>
        {!selected && error && <p className="banner">{error}</p>}
        <ul className="list">
          {sessions.map((s) => (
            <li key={s.path}>
              <button
                type="button"
                className={
                  selected?.path === s.path ? "row active" : "row"
                }
                onClick={() => void pickSession(s)}
              >
                <strong>{s.label}</strong>
                <span className="muted">{s.source}</span>
              </button>
            </li>
          ))}
          {sessions.length === 0 && (
            <li className="empty">No closed grill or transcript sessions.</li>
          )}
        </ul>
      </div>

      <article className="reader replay-main">
        {!selected ? (
          <p className="empty">Select a session to replay decision moments.</p>
        ) : (
          <>
            <header className="replay-header">
              <h1>{selected.label}</h1>
              <div className="replay-actions">
                {(selected.source === "transcript" ||
                  selected.source === "grill") && (
                  <>
                    <button
                      type="button"
                      className="btn-outline"
                      onClick={() => void openSessionMap()}
                    >
                      Session map
                    </button>
                    {selected.repo_path && mindwalk?.installed && (
                      <button
                        type="button"
                        className="btn-outline"
                        onClick={() => void openMindwalkMapEmbed()}
                      >
                        mindwalk map
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  className="btn"
                  disabled={steps.length === 0}
                  onClick={onShowGraph}
                >
                  Show locks on Graph
                </button>
              </div>
            </header>

            {steps.length === 0 ? (
              <p className="muted">No replay steps in this session.</p>
            ) : (
              <>
                <div className="replay-scrubber">
                  <button
                    type="button"
                    className="btn-outline"
                    disabled={stepIdx === 0}
                    onClick={() => goToStep(stepIdx - 1)}
                  >
                    ← Prev
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, steps.length - 1)}
                    value={stepIdx}
                    onChange={(e) => goToStep(Number(e.target.value))}
                    aria-label="Replay step"
                  />
                  <button
                    type="button"
                    className="btn-outline"
                    disabled={stepIdx >= steps.length - 1}
                    onClick={() => goToStep(stepIdx + 1)}
                  >
                    Next →
                  </button>
                  <span className="muted">
                    {stepIdx + 1} / {steps.length}
                  </span>
                </div>

                {current && (
                  <>
                    <h2 className="replay-step-title">{current.label}</h2>
                    <pre className="body replay-step-body">{current.body}</pre>
                    {current.lock_ids.length > 0 ? (
                      <div className="replay-lock-ids">
                        <span className="section-label">Lock IDs</span>
                        {current.lock_ids.map((id) => (
                          <code key={id}>{id}</code>
                        ))}
                      </div>
                    ) : (
                      <p className="muted">No lock IDs mentioned at this step.</p>
                    )}

                    {current.file_touches.length > 0 && (
                      <div className="replay-file-touches">
                        <span className="section-label">
                          Code footprint (this step)
                        </span>
                        <ul className="replay-touch-list">
                          {current.file_touches.map((t) => (
                            <li key={t.path} className={`touch-${t.kind}`}>
                              <span className="touch-kind">{t.kind}</span>
                              <code>{t.path}</code>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {cumulativeFiles.length > 0 && (
                      <div className="replay-file-touches replay-cumulative">
                        <span className="section-label">
                          Session footprint (through step {stepIdx + 1})
                        </span>
                        <ul className="replay-touch-list compact">
                          {cumulativeFiles.map(([path, kind]) => (
                            <li key={path} className={`touch-${kind}`}>
                              <span className="touch-kind">{kind}</span>
                              <code>{path}</code>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                )}
              </>
            )}
            {msg && <p className="ok">{msg}</p>}
            {error && <p className="banner">{error}</p>}
          </>
        )}
      </article>
    </div>
  );
}
