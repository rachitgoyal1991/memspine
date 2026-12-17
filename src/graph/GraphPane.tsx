import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { VaultGraph } from "../types/graph";
import { ForceGraphView } from "./ForceGraphView";
import { GraphDetail } from "./GraphDetail";
import { GraphDisplayMenu } from "./GraphDisplayMenu";
import { GraphFilters } from "./GraphFilters";
import { MindwalkSessionSidebar } from "./MindwalkSessionSidebar";
import { SessionMapDeck } from "./SessionMapDeck";
import { SessionMapInspector } from "./SessionMapInspector";
import { SessionMapView } from "./SessionMapView";
import type { MindwalkEmbedRequest } from "./mindwalkTypes";
import { useCursorSessionMap } from "./useCursorSessionMap";
import { useMindwalkEmbed } from "./useMindwalkEmbed";
import {
  applyFilters,
  applyNodeBudget,
  clampNodeBudget,
  defaultFilterState,
  readCanvasMode,
  readGraphDataSource,
  readGraphMode,
  readMindwalkPresentation,
  readNodeBudget,
  writeCanvasMode,
  writeGraphDataSource,
  writeGraphMode,
  writeMindwalkPresentation,
  writeNodeBudget,
  type CanvasMode,
  type FilterState,
  type GraphDataSource,
  type GraphMode,
  type MindwalkPresentation,
  type RfgNode,
} from "./graphModel";
import type { MindwalkEmbedStatus } from "./mindwalkTypes";

export type { MindwalkEmbedRequest };

export type GraphPaneProps = {
  native: boolean;
  vaultRoot: string;
  highlightIds?: string[];
  mindwalkEmbedRequest?: MindwalkEmbedRequest | null;
  onMindwalkEmbedRequestConsumed?: () => void;
  onOpenInLocks: (lock: { id: string; path: string }) => void;
};

function highlightSet(ids?: string[]): Set<string> {
  return new Set(ids ?? []);
}

function mergeFilterSet(
  all: Set<string>,
  selected: Set<string>,
  previousAll: Set<string>,
): Set<string> {
  const out = new Set<string>();
  for (const v of all) {
    if (selected.has(v)) out.add(v);
    else if (!previousAll.has(v)) out.add(v);
  }
  return out;
}

export function GraphPane({
  native,
  vaultRoot,
  highlightIds,
  mindwalkEmbedRequest,
  onMindwalkEmbedRequestConsumed,
  onOpenInLocks,
}: GraphPaneProps) {
  const [graph, setGraph] = useState<VaultGraph | null>(null);
  const [filters, setFilters] = useState<FilterState | null>(null);
  const [dataSource, setDataSource] = useState<GraphDataSource>(() =>
    readGraphDataSource(),
  );
  const [mode, setMode] = useState<GraphMode>(() => readGraphMode());
  const [canvasMode, setCanvasMode] = useState<CanvasMode>(() =>
    readCanvasMode(),
  );
  const [budget, setBudget] = useState(() => readNodeBudget());
  const [budgetDraft, setBudgetDraft] = useState(() => String(readNodeBudget()));
  const [mindwalkPresentation, setMindwalkPresentation] =
    useState<MindwalkPresentation>(() => readMindwalkPresentation());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const universeRef = useRef<{
    kinds: Set<string>;
    statuses: Set<string>;
    edgeKinds: Set<string>;
    repos: Set<string>;
  } | null>(null);

  const mindwalk = useMindwalkEmbed({
    native,
    embedRequest: mindwalkEmbedRequest,
    onEmbedRequestConsumed: onMindwalkEmbedRequestConsumed,
  });

  const cursorMap = useCursorSessionMap({
    native,
    session: mindwalk.viewMode === "cursor" ? mindwalk.cursorSession : null,
    repoPath: mindwalk.repoDraft,
  });

  const loadGraph = useCallback(async () => {
    if (!native) {
      setGraph(null);
      setFilters(null);
      universeRef.current = null;
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setGraph(await invoke<VaultGraph>("get_graph"));
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [native]);

  useEffect(() => {
    void loadGraph();
  }, [loadGraph]);

  useEffect(() => {
    if (!mindwalkEmbedRequest || !native) return;
    setDataSource("mindwalk");
    writeGraphDataSource("mindwalk");
  }, [mindwalkEmbedRequest, native]);

  useEffect(() => {
    if (!graph) return;
    const fresh = defaultFilterState(graph);
    setFilters((prev) => {
      if (!prev || !universeRef.current) {
        universeRef.current = {
          kinds: new Set(fresh.kinds),
          statuses: new Set(fresh.statuses),
          edgeKinds: new Set(fresh.edgeKinds),
          repos: new Set(fresh.repos),
        };
        return fresh;
      }
      const u = universeRef.current;
      const next: FilterState = {
        kinds: mergeFilterSet(fresh.kinds, prev.kinds, u.kinds),
        statuses: mergeFilterSet(fresh.statuses, prev.statuses, u.statuses),
        edgeKinds: mergeFilterSet(fresh.edgeKinds, prev.edgeKinds, u.edgeKinds),
        repos: mergeFilterSet(fresh.repos, prev.repos, u.repos),
        showLabels: prev.showLabels,
        search: prev.search,
        pathPrefix: prev.pathPrefix,
      };
      universeRef.current = {
        kinds: new Set(fresh.kinds),
        statuses: new Set(fresh.statuses),
        edgeKinds: new Set(fresh.edgeKinds),
        repos: new Set(fresh.repos),
      };
      return next;
    });
  }, [graph]);

  async function rebuild() {
    if (!native) return;
    setLoading(true);
    setError(null);
    try {
      setGraph(await invoke<VaultGraph>("rebuild_graph"));
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  function changeDataSource(next: GraphDataSource) {
    setDataSource(next);
    writeGraphDataSource(next);
  }

  function changeMode(next: GraphMode) {
    setMode(next);
    writeGraphMode(next);
  }

  function changeCanvasMode(next: CanvasMode) {
    setCanvasMode(next);
    writeCanvasMode(next);
  }

  function commitBudget() {
    const next = clampNodeBudget(Number(budgetDraft));
    setBudget(next);
    setBudgetDraft(String(next));
    writeNodeBudget(next);
  }

  const filtered = useMemo(() => {
    if (!graph || !filters) return null;
    return applyFilters(graph, filters);
  }, [graph, filters]);

  const budgeted = useMemo(() => {
    if (!filtered) return null;
    return applyNodeBudget(filtered.nodes, filtered.links, budget);
  }, [filtered, budget]);

  useEffect(() => {
    if (!budgeted || !selectedId) return;
    if (!budgeted.nodes.some((n) => n.id === selectedId)) {
      setSelectedId(null);
    }
  }, [budgeted, selectedId]);

  const selectedNode = useMemo((): RfgNode | null => {
    if (!selectedId || !budgeted) return null;
    return budgeted.nodes.find((n) => n.id === selectedId) ?? null;
  }, [budgeted, selectedId]);

  const highlights = useMemo(() => highlightSet(highlightIds), [highlightIds]);

  const showMindwalkInspector =
    dataSource === "mindwalk" &&
    mindwalk.viewMode === "cursor" &&
    cursorMap.sessionMap != null;

  const mindwalkFullActive =
    dataSource === "mindwalk" &&
    mindwalkPresentation === "full" &&
    mindwalk.viewMode === "embed" &&
    !!mindwalk.status?.url &&
    mindwalk.claudeCodexTraces &&
    mindwalk.status.mode !== "map" &&
    !(
      mindwalk.status.mode === "serve" &&
      (mindwalk.status.native_session_count ?? 0) === 0
    );

  const showMindwalkSidebar =
    dataSource === "mindwalk" &&
    mindwalk.installed !== false &&
    !mindwalkFullActive;

  function changeMindwalkPresentation(next: MindwalkPresentation) {
    if (next === "full" && !mindwalk.claudeCodexTraces) {
      return;
    }
    setMindwalkPresentation(next);
    writeMindwalkPresentation(next);
    if (
      next === "full" &&
      mindwalk.viewMode === "embed" &&
      mindwalk.status?.mode === "map"
    ) {
      void mindwalk.browseMindwalkSessions();
    }
  }

  useEffect(() => {
    if (!mindwalk.claudeCodexTraces && mindwalkPresentation === "full") {
      setMindwalkPresentation("integrated");
      writeMindwalkPresentation("integrated");
    }
  }, [mindwalk.claudeCodexTraces, mindwalkPresentation]);

  useEffect(() => {
    if (dataSource !== "mindwalk" || !native) return;
    if (mindwalk.cursorSession || mindwalk.viewMode === "embed") return;
    if (mindwalk.memspineSessions.length === 0) return;
    const repoNeedle = mindwalk.repoDraft.trim().toLowerCase();
    const match =
      mindwalk.memspineSessions.find(
        (s) =>
          s.repo_path?.toLowerCase().includes(repoNeedle) ||
          s.path.toLowerCase().includes("memspine"),
      ) ?? mindwalk.memspineSessions[0];
    if (match) {
      mindwalk.openCursorSession(match);
    }
  }, [
    dataSource,
    native,
    mindwalk.cursorSession,
    mindwalk.viewMode,
    mindwalk.memspineSessions,
    mindwalk.repoDraft,
    mindwalk.openCursorSession,
  ]);

  const mindwalkEmbedIsMapOnly =
    mindwalk.viewMode === "embed" && mindwalk.status?.mode === "map";

  const paneClass =
    dataSource === "vault"
      ? selectedNode == null
        ? "graph-pane no-detail"
        : "graph-pane"
      : mindwalkFullActive
        ? "graph-pane graph-pane-mindwalk-full no-detail"
        : showMindwalkInspector
          ? "graph-pane"
          : "graph-pane no-detail";

  const mindwalkStat = useMemo(() => {
    if (cursorMap.sessionMap) {
      return `${cursorMap.sessionMap.files.length} files · ${cursorMap.sessionMap.events.length} events`;
    }
    if (mindwalk.status?.running) {
      const n =
        mindwalk.status.native_session_count != null &&
        mindwalk.status.mode === "serve"
          ? ` · ${mindwalk.status.native_session_count} sessions`
          : "";
      return `${mindwalk.status.label ?? mindwalk.status.mode ?? "mindwalk"}${n}`;
    }
    return "Code-city replay";
  }, [cursorMap.sessionMap, mindwalk.status]);

  return (
    <div className={paneClass}>
      {dataSource === "vault" && (
        <div className="graph-sidebar graph-filters-slot">
          {graph && filters ? (
            <GraphFilters graph={graph} filters={filters} onChange={setFilters} />
          ) : (
            <p className="muted graph-sidebar-placeholder">Filters</p>
          )}
        </div>
      )}

      {showMindwalkSidebar && (
        <div className="graph-sidebar graph-filters-slot">
          <MindwalkSessionSidebar
            sessions={mindwalk.memspineSessions}
            selected={mindwalk.cursorSession}
            repoDraft={mindwalk.repoDraft}
            exportPath={cursorMap.exportPath}
            onRepoChange={mindwalk.setRepoDraft}
            onSelectSession={mindwalk.openCursorSession}
            onRefresh={() => void mindwalk.loadMeta()}
            onExportTrace={() => void cursorMap.exportTrace()}
          />
        </div>
      )}

      <div
        className={
          mindwalkFullActive ? "graph-main graph-main-mindwalk-full" : "graph-main"
        }
      >
        {!mindwalkFullActive && (
        <header className="graph-toolbar">
          <div className="graph-toolbar-title">
            <div className="graph-mode-toggle">
              <button
                type="button"
                className={
                  dataSource === "vault"
                    ? "graph-mode-btn active"
                    : "graph-mode-btn"
                }
                onClick={() => changeDataSource("vault")}
              >
                Vault
              </button>
              <button
                type="button"
                className={
                  dataSource === "mindwalk"
                    ? "graph-mode-btn active"
                    : "graph-mode-btn"
                }
                onClick={() => changeDataSource("mindwalk")}
              >
                mindwalk
              </button>
            </div>
            {dataSource === "vault" && budgeted && (
              <span className="graph-stat">
                {budgeted.nodes.length} nodes / {budgeted.links.length} edges
              </span>
            )}
            {dataSource === "mindwalk" && (
              <span className="graph-stat">{mindwalkStat}</span>
            )}
          </div>
          {dataSource === "vault" && (
            <div className="graph-toolbar-actions">
              <label className="graph-nodes-budget">
                <span className="section-label">Nodes</span>
                <input
                  type="number"
                  min={50}
                  max={10000}
                  value={budgetDraft}
                  onChange={(e) => setBudgetDraft(e.target.value)}
                  onBlur={() => commitBudget()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter")
                      (e.target as HTMLInputElement).blur();
                  }}
                />
              </label>
              <GraphDisplayMenu
                mode={mode}
                canvasMode={canvasMode}
                showLabels={filters?.showLabels ?? false}
                onMode={changeMode}
                onCanvasMode={changeCanvasMode}
                onShowLabels={(v) =>
                  filters && setFilters({ ...filters, showLabels: v })
                }
              />
              <button
                type="button"
                className="btn-outline"
                disabled={!native || loading}
                onClick={() => void loadGraph()}
              >
                Refresh
              </button>
              <button
                type="button"
                className="btn-outline"
                disabled={!native || loading}
                onClick={() => void rebuild()}
              >
                Rebuild
              </button>
            </div>
          )}
          {dataSource === "mindwalk" && mindwalk.installed !== false && (
            <div className="graph-toolbar-actions mindwalk-toolbar-actions">
              <div
                className="graph-mode-toggle mindwalk-presentation-toggle"
                title={
                  mindwalk.viewMode === "cursor"
                    ? "Full UI applies to Claude/Codex embed only"
                    : !mindwalk.claudeCodexTraces
                      ? "Install Claude Code or Codex CLI sessions first (~/.claude/projects or ~/.codex/sessions)"
                      : undefined
                }
              >
                <button
                  type="button"
                  className={
                    mindwalkPresentation === "integrated"
                      ? "graph-mode-btn active"
                      : "graph-mode-btn"
                  }
                  onClick={() => changeMindwalkPresentation("integrated")}
                >
                  Integrated
                </button>
                <button
                  type="button"
                  className={
                    mindwalkPresentation === "full"
                      ? "graph-mode-btn active"
                      : "graph-mode-btn"
                  }
                  disabled={
                    mindwalk.viewMode === "cursor" || !mindwalk.claudeCodexTraces
                  }
                  onClick={() => changeMindwalkPresentation("full")}
                >
                  Full UI
                </button>
              </div>
              {!mindwalk.claudeCodexTraces && (
                <span className="mindwalk-cursor-only-hint muted">
                  Cursor/Grill → pick a session in the sidebar
                </span>
              )}
              {!mindwalkFullActive && (
                <>
                  <button
                    type="button"
                    className={
                      mindwalk.viewMode === "embed" &&
                      mindwalk.status?.mode === "serve"
                        ? "graph-mode-btn active"
                        : "btn-outline"
                    }
                    disabled={mindwalk.loading}
                    onClick={() => void mindwalk.browseMindwalkSessions()}
                  >
                    Browse Claude/Codex
                  </button>
                  {mindwalkPresentation !== "full" && (
                  <button
                    type="button"
                    className="btn-outline"
                    disabled={mindwalk.loading || !mindwalk.repoDraft.trim()}
                    onClick={() =>
                      void mindwalk.runEmbed(() =>
                        invoke<MindwalkEmbedStatus>("mindwalk_embed_map", {
                          repoPath: mindwalk.repoDraft.trim(),
                        }),
                      )
                    }
                  >
                    Map repo
                  </button>
                  )}
                </>
              )}
              {mindwalk.status?.url && mindwalk.viewMode === "embed" && (
                <>
                  <button
                    type="button"
                    className="btn-outline"
                    disabled={mindwalk.loading}
                    onClick={() => void mindwalk.stop()}
                  >
                    Stop
                  </button>
                  <button
                    type="button"
                    className="linkish"
                    onClick={() => void openUrl(mindwalk.status!.url!)}
                  >
                    Open in browser
                  </button>
                </>
              )}
            </div>
          )}
        </header>
        )}

        {mindwalkFullActive && (
          <div className="mindwalk-full-escape" role="toolbar" aria-label="mindwalk controls">
            <button
              type="button"
              className="mindwalk-full-escape-btn"
              onClick={() => changeMindwalkPresentation("integrated")}
            >
              ← Integrated
            </button>
            <span className="mindwalk-full-escape-sep" aria-hidden>
              ·
            </span>
            <button
              type="button"
              className="mindwalk-full-escape-btn"
              disabled={mindwalk.loading}
              onClick={() => void mindwalk.stop()}
            >
              Stop
            </button>
            <span className="mindwalk-full-escape-sep" aria-hidden>
              ·
            </span>
            <button
              type="button"
              className="mindwalk-full-escape-btn mindwalk-full-escape-link"
              onClick={() => void openUrl(mindwalk.status!.url!)}
            >
              Open in browser
            </button>
          </div>
        )}

        {dataSource === "vault" && budgeted?.truncated && (
          <div className="graph-truncation-banner" role="status">
            Showing {budgeted.nodes.length} of {budgeted.totalNodes} nodes (
            {budgeted.links.length} edges). Raise the node budget or use
            filters.
          </div>
        )}

        {dataSource === "vault" && highlights.size > 0 && (
          <div className="graph-replay-banner" role="status">
            Replay highlight: {highlights.size} lock
            {highlights.size === 1 ? "" : "s"} on this step
          </div>
        )}

        {error && dataSource === "vault" && (
          <div className="graph-banner">
            <span>{error}</span>
            <button
              type="button"
              className="btn-outline"
              disabled={!native || loading}
              onClick={() => void loadGraph()}
            >
              Retry
            </button>
          </div>
        )}

        {(mindwalk.error || cursorMap.error) && dataSource === "mindwalk" && (
          <div className="graph-banner">
            <span>{mindwalk.error ?? cursorMap.error}</span>
          </div>
        )}

        {mindwalkFullActive && mindwalkEmbedIsMapOnly && (
          <div className="mindwalk-full-map-hint" role="status">
            <p>
              <strong>Repo map only.</strong> Pick a Claude/Codex session for the
              full replay UI (stats, timeline, Agents).
            </p>
            <button
              type="button"
              className="mindwalk-full-hint-btn"
              disabled={mindwalk.loading}
              onClick={() => void mindwalk.browseMindwalkSessions()}
            >
              Browse Claude/Codex sessions
            </button>
          </div>
        )}

        {mindwalk.showEmptyNativeBanner && (
          <div
            className={
              mindwalkFullActive
                ? "graph-banner mindwalk-empty-native mindwalk-empty-native-full"
                : "graph-banner mindwalk-empty-native"
            }
          >
            <p>
              <strong>No Claude Code or Codex sessions on disk.</strong> mindwalk
              scans <code>~/.claude/projects</code> and{" "}
              <code>~/.codex/sessions</code> — yours are empty.
            </p>
            <p className="mindwalk-empty-native-hint">
              Your Cursor/Grill sessions live in memspine only. Switch to{" "}
              <strong>Integrated</strong>, pick a session in the left sidebar, or
              run a Claude Code / Codex CLI session and refresh.
            </p>
          </div>
        )}

        {!native && (
          <div className="graph-canvas graph-canvas-placeholder">
            <p className="muted">Graph requires the desktop app.</p>
          </div>
        )}

        {native && dataSource === "vault" && loading && !graph && (
          <div className="graph-canvas graph-canvas-placeholder">
            <p className="muted">Loading…</p>
          </div>
        )}

        {native && dataSource === "vault" && graph && budgeted && (
          <div
            className={
              mode === "2d" && canvasMode === "follow"
                ? "graph-canvas graph-canvas-follow-light"
                : "graph-canvas"
            }
          >
            <ForceGraphView
              mode={mode}
              canvasMode={canvasMode}
              nodes={budgeted.nodes}
              links={budgeted.links}
              showLabels={filters?.showLabels ?? false}
              selectedId={selectedId}
              highlightIds={highlights}
              onSelect={setSelectedId}
            />
          </div>
        )}

        {native && dataSource === "mindwalk" && mindwalk.installed === false && (
          <div className="graph-canvas graph-canvas-placeholder">
            <h3>mindwalk not installed</h3>
            <p className="muted">See docs/MINDWALK.md for install instructions.</p>
            <button
              type="button"
              className="btn-outline"
              onClick={() => void mindwalk.loadMeta()}
            >
              Recheck install
            </button>
          </div>
        )}

        {native &&
          dataSource === "mindwalk" &&
          mindwalk.installed !== false &&
          mindwalk.viewMode === "cursor" && (
            <>
              {cursorMap.sessionMap &&
                cursorMap.sessionMap.events.length === 0 && (
                  <div className="graph-banner mindwalk-grill-hint">
                    <span>
                      No file-touch trace — repo citymap only.
                      {cursorMap.sessionMap.stats.user_turns > 0 &&
                        ` ${cursorMap.sessionMap.stats.user_turns} steps in Replay.`}
                    </span>
                  </div>
                )}
              {cursorMap.mapLoading && !cursorMap.sessionMap && (
                <div className="graph-canvas graph-canvas-placeholder">
                  <p className="muted">Building session map…</p>
                </div>
              )}
              {!cursorMap.mapLoading && !cursorMap.sessionMap && (
                <div className="graph-canvas graph-canvas-placeholder">
                  <p className="muted">
                    Select a session in the sidebar to render the code city.
                  </p>
                </div>
              )}
              {cursorMap.sessionMap && cursorMap.sessionMap.files.length > 0 && (
                <div className="graph-canvas mindwalk-canvas-stack">
                  <SessionMapView
                    data={cursorMap.sessionMap}
                    playSeq={cursorMap.playSeq}
                    selectedPath={cursorMap.selectedFilePath}
                    onSelectPath={cursorMap.setSelectedFilePath}
                  />
                  {cursorMap.showDeck && (
                    <SessionMapDeck
                      sessionMap={cursorMap.sessionMap}
                      playSeq={cursorMap.playSeq}
                      maxPlaySeq={cursorMap.maxPlaySeq}
                      playing={cursorMap.playing}
                      speedIdx={cursorMap.speedIdx}
                      playbackSpeeds={cursorMap.playbackSpeeds}
                      currentEventSummary={cursorMap.currentEvent?.summary}
                      onTogglePlay={() => cursorMap.setPlaying((p) => !p)}
                      onStepBack={() =>
                        cursorMap.setPlaySeq((p) => Math.max(0, p - 1))
                      }
                      onStepForward={() =>
                        cursorMap.setPlaySeq((p) =>
                          Math.min(cursorMap.maxPlaySeq, p + 1),
                        )
                      }
                      onScrub={cursorMap.jumpToSeq}
                      onCycleSpeed={() =>
                        cursorMap.setSpeedIdx(
                          (i) => (i + 1) % cursorMap.playbackSpeeds.length,
                        )
                      }
                    />
                  )}
                </div>
              )}
            </>
          )}

        {native &&
          dataSource === "mindwalk" &&
          mindwalk.installed !== false &&
          mindwalk.viewMode !== "cursor" && (
            <>
              {mindwalk.loading && !mindwalk.status?.url && (
                <div className="graph-canvas graph-canvas-placeholder">
                  <p className="muted">Starting mindwalk…</p>
                </div>
              )}
              {!mindwalk.loading && !mindwalk.status?.url && (
                <div className="graph-canvas graph-canvas-placeholder">
                  <p className="muted">
                    <strong>Browse Claude/Codex</strong> or{" "}
                    <strong>Map repo</strong> from the toolbar, or pick a session
                    in the sidebar.
                  </p>
                </div>
              )}
              {mindwalk.status?.url && (
                <iframe
                  className={
                    mindwalkFullActive
                      ? "graph-canvas mindwalk-iframe mindwalk-iframe-full"
                      : "graph-canvas mindwalk-iframe"
                  }
                  src={mindwalk.status.url}
                  title="mindwalk"
                  sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                />
              )}
            </>
          )}
      </div>

      {dataSource === "vault" && (
        <aside className="graph-sidebar graph-detail-slot">
          {selectedNode ? (
            <GraphDetail
              node={selectedNode}
              vaultRoot={vaultRoot}
              knownIds={new Set(graph?.nodes.map((n) => n.id) ?? [])}
              onClose={() => setSelectedId(null)}
              onOpenInLocks={onOpenInLocks}
            />
          ) : (
            <p className="muted graph-sidebar-placeholder">Select a node</p>
          )}
        </aside>
      )}

      {showMindwalkInspector && cursorMap.sessionMap && (
        <aside className="graph-sidebar graph-detail-slot">
          <SessionMapInspector
            data={cursorMap.sessionMap}
            playSeq={cursorMap.playSeq}
            selectedPath={cursorMap.selectedFilePath}
            onJump={cursorMap.jumpToSeq}
          />
        </aside>
      )}
    </div>
  );
}
