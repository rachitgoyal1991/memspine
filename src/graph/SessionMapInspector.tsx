import {
  playbackStateAtSeq,
  visitsForPath,
  type SessionMapData,
} from "./sessionMapModel";

type SessionMapInspectorProps = {
  data: SessionMapData;
  playSeq: number;
  selectedPath: string | null;
  onJump: (seq: number) => void;
};

export function SessionMapInspector({
  data,
  playSeq,
  selectedPath,
  onJump,
}: SessionMapInspectorProps) {
  const { visitHistory } = playbackStateAtSeq(data.events, playSeq);
  const current = data.events.find((e) => e.seq === playSeq);
  const pathVisits = selectedPath
    ? visitsForPath(visitHistory, selectedPath)
    : [];

  return (
    <div className="session-map-inspector">
      <h3 className="graph-filters-title">Inspector</h3>
      {selectedPath ? (
        <>
          <code className="session-map-inspector-path">{selectedPath}</code>
          <span className="section-label">Visit history</span>
          <ul className="session-map-visit-list">
            {pathVisits.length === 0 && (
              <li className="muted">Not touched yet at this step.</li>
            )}
            {pathVisits.map((v, i) => (
              <li key={`${v.seq}-${i}`}>
                <button
                  type="button"
                  className="row linkish session-map-visit-row"
                  onClick={() => onJump(v.seq)}
                >
                  <span className={`touch-kind touch-${v.touch}`}>{v.touch}</span>
                  <span>{v.summary}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="muted">Click a file box to inspect visits.</p>
      )}
      {current && (
        <>
          <span className="section-label">Current event</span>
          <p className="session-map-event-summary">
            {current.is_error && <span className="session-map-error">ERR </span>}
            [{current.action}] {current.summary}
          </p>
        </>
      )}
      <div className="session-map-stats">
        <span className="section-label">Session stats</span>
        <dl>
          <dt>Events</dt>
          <dd>{data.stats.event_count}</dd>
          <dt>Files touched</dt>
          <dd>{data.stats.files_touched}</dd>
          <dt>Errors</dt>
          <dd>{data.stats.errors}</dd>
          <dt>User turns</dt>
          <dd>{data.stats.user_turns}</dd>
        </dl>
        {data.citymap_source === "mindwalk" && (
          <p className="muted session-map-source">Citymap: mindwalk build</p>
        )}
      </div>
    </div>
  );
}
