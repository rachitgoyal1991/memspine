import { ACTION_BAR_COLOR, type SessionMapData } from "./sessionMapModel";

type SessionMapDeckProps = {
  sessionMap: SessionMapData;
  playSeq: number;
  maxPlaySeq: number;
  playing: boolean;
  speedIdx: number;
  playbackSpeeds: number[];
  currentEventSummary?: string;
  onTogglePlay: () => void;
  onStepBack: () => void;
  onStepForward: () => void;
  onScrub: (seq: number) => void;
  onCycleSpeed: () => void;
};

function PlaybackHistogram({
  events,
  playSeq,
  onSelect,
}: {
  events: SessionMapData["events"];
  playSeq: number;
  onSelect: (seq: number) => void;
}) {
  if (events.length === 0) return null;
  return (
    <div className="session-map-histogram" role="group" aria-label="Trace histogram">
      {events.map((ev) => (
        <button
          key={ev.seq}
          type="button"
          className={
            ev.seq === playSeq
              ? "session-map-bar active"
              : ev.is_error
                ? "session-map-bar error"
                : "session-map-bar"
          }
          style={{
            background: ACTION_BAR_COLOR[ev.action] ?? ACTION_BAR_COLOR.other,
            flex: Math.max(1, ev.targets.length),
          }}
          title={ev.summary}
          onClick={() => onSelect(ev.seq)}
        />
      ))}
    </div>
  );
}

export function SessionMapDeck({
  sessionMap,
  playSeq,
  maxPlaySeq,
  playing,
  speedIdx,
  playbackSpeeds,
  currentEventSummary,
  onTogglePlay,
  onStepBack,
  onStepForward,
  onScrub,
  onCycleSpeed,
}: SessionMapDeckProps) {
  return (
    <div className="session-map-deck">
      <div className="session-map-scrubber">
        <button
          type="button"
          className="btn-outline"
          onClick={onTogglePlay}
          aria-label={playing ? "Pause" : "Play"}
        >
          {playing ? "⏸" : "▶"}
        </button>
        <button
          type="button"
          className="btn-outline"
          disabled={playSeq === 0}
          onClick={onStepBack}
        >
          ←
        </button>
        <input
          type="range"
          min={0}
          max={maxPlaySeq}
          value={playSeq}
          onChange={(e) => onScrub(Number(e.target.value))}
          aria-label="Trace step"
        />
        <button
          type="button"
          className="btn-outline"
          disabled={playSeq >= maxPlaySeq}
          onClick={onStepForward}
        >
          →
        </button>
        <button
          type="button"
          className="btn-outline session-map-speed"
          onClick={onCycleSpeed}
          title="Playback speed"
        >
          {playbackSpeeds[speedIdx]}×
        </button>
        <span className="muted session-map-step-label">
          {playSeq + 1}/{maxPlaySeq + 1}
          {currentEventSummary ? ` · ${currentEventSummary}` : ""}
        </span>
      </div>
      <PlaybackHistogram
        events={sessionMap.events}
        playSeq={playSeq}
        onSelect={onScrub}
      />
      {sessionMap.marks.length > 0 && (
        <div className="session-map-marks">
          {sessionMap.marks.slice(0, 12).map((m) => (
            <button
              key={`${m.seq}-${m.note.slice(0, 20)}`}
              type="button"
              className="session-map-mark"
              title={m.note}
              onClick={() => onScrub(m.seq)}
            >
              ›
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
