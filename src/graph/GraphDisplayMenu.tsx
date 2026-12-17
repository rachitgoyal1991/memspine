import { useEffect, useRef, useState } from "react";
import type { CanvasMode, GraphMode } from "./graphModel";

export function GraphDisplayMenu({
  mode,
  canvasMode,
  showLabels,
  onMode,
  onCanvasMode,
  onShowLabels,
}: {
  mode: GraphMode;
  canvasMode: CanvasMode;
  showLabels: boolean;
  onMode: (m: GraphMode) => void;
  onCanvasMode: (m: CanvasMode) => void;
  onShowLabels: (v: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  return (
    <div className="graph-display-menu" ref={rootRef}>
      <button
        type="button"
        className="btn-outline"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        Display
      </button>
      {open && (
        <div className="graph-display-popover" role="dialog">
          <p className="section-label">Mode</p>
          <div className="graph-mode-toggle" role="group" aria-label="Graph mode">
            <button
              type="button"
              className={mode === "2d" ? "graph-mode-btn active" : "graph-mode-btn"}
              onClick={() => onMode("2d")}
            >
              2D
            </button>
            <button
              type="button"
              className={mode === "3d" ? "graph-mode-btn active" : "graph-mode-btn"}
              onClick={() => onMode("3d")}
            >
              3D
            </button>
          </div>

          <p className="section-label" style={{ marginTop: 12 }}>
            Canvas
          </p>
          <div
            className="graph-mode-toggle"
            role="group"
            aria-label="Canvas mode"
          >
            <button
              type="button"
              className={
                canvasMode === "cbm" || mode === "3d"
                  ? "graph-mode-btn active"
                  : "graph-mode-btn"
              }
              onClick={() => onCanvasMode("cbm")}
            >
              CBM void
            </button>
            <button
              type="button"
              className={
                canvasMode === "follow" && mode !== "3d"
                  ? "graph-mode-btn active"
                  : "graph-mode-btn"
              }
              disabled={mode === "3d"}
              title={
                mode === "3d"
                  ? "3D always uses CBM dark void"
                  : undefined
              }
              onClick={() => onCanvasMode("follow")}
            >
              Follow theme
            </button>
          </div>
          {mode === "3d" && (
            <p className="muted" style={{ fontSize: 11, margin: "6px 0 0" }}>
              3D always uses CBM dark void
            </p>
          )}

          <label className="graph-filter-row" style={{ marginTop: 10 }}>
            <input
              type="checkbox"
              checked={showLabels}
              onChange={() => onShowLabels(!showLabels)}
            />
            <span className="graph-filter-label">Show labels</span>
          </label>
        </div>
      )}
    </div>
  );
}
