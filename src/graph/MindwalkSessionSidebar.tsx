import type { ReplaySession } from "../panes/ReplayPane";

type MindwalkSessionSidebarProps = {
  sessions: ReplaySession[];
  selected: ReplaySession | null;
  repoDraft: string;
  exportPath: string | null;
  onRepoChange: (repo: string) => void;
  onSelectSession: (session: ReplaySession) => void;
  onRefresh: () => void;
  onExportTrace: () => void;
};

export function MindwalkSessionSidebar({
  sessions,
  selected,
  repoDraft,
  exportPath,
  onRepoChange,
  onSelectSession,
  onRefresh,
  onExportTrace,
}: MindwalkSessionSidebarProps) {
  return (
    <div className="session-map-sidebar">
      <h3 className="graph-filters-title">Sessions</h3>
      <p className="muted session-map-hint">
        Cursor / Grill → native map. Claude / Codex → Browse in toolbar.
      </p>
      <label className="session-map-repo">
        <span className="section-label">Repo path</span>
        <input
          type="text"
          value={repoDraft}
          placeholder="/path/to/repo"
          onChange={(e) => onRepoChange(e.target.value)}
        />
      </label>
      <button type="button" className="linkish" onClick={onRefresh}>
        Refresh sessions
      </button>
      <ul className="list session-map-sessions">
        {sessions.map((s) => (
          <li key={s.path}>
            <button
              type="button"
              className={selected?.path === s.path ? "row active" : "row"}
              onClick={() => onSelectSession(s)}
            >
              <strong>{s.label}</strong>
              <span className="muted">{s.source}</span>
            </button>
          </li>
        ))}
        {sessions.length === 0 && (
          <li className="empty muted">No Cursor or Grill sessions.</li>
        )}
      </ul>
      <div className="session-map-legend">
        <span className="section-label">Touch colors</span>
        <div className="session-map-legend-row">
          <span className="legend-swatch legend-unvisited" /> unvisited
        </div>
        <div className="session-map-legend-row">
          <span className="legend-swatch legend-hit" /> hit
        </div>
        <div className="session-map-legend-row">
          <span className="legend-swatch legend-read" /> read
        </div>
        <div className="session-map-legend-row">
          <span className="legend-swatch legend-edit" /> edit
        </div>
      </div>
      {selected && (
        <button
          type="button"
          className="btn-outline"
          style={{ marginTop: 8 }}
          onClick={onExportTrace}
        >
          Export mindwalk trace
        </button>
      )}
      {exportPath && (
        <p className="muted session-map-export-path" title={exportPath}>
          Trace: {exportPath}
        </p>
      )}
    </div>
  );
}
