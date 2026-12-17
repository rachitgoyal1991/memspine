export type SessionMapFile = {
  id: number;
  path: string;
  x: number;
  z: number;
  w: number;
  d: number;
  height: number;
  ghost: boolean;
  lines: number;
};

export type SessionMapEvent = {
  seq: number;
  tool: string;
  action: string;
  summary: string;
  targets: { path: string; touch: string }[];
  is_error: boolean;
};

export type SessionMapMark = {
  seq: number;
  mark_type: string;
  note: string;
};

export type SessionMapStats = {
  event_count: number;
  files_touched: number;
  edited: number;
  read: number;
  search: number;
  exec: number;
  errors: number;
  user_turns: number;
};

export type SessionMapData = {
  repo_root: string;
  session_path: string;
  citymap_source: string;
  files: SessionMapFile[];
  events: SessionMapEvent[];
  marks: SessionMapMark[];
  stats: SessionMapStats;
};

export type TouchKind = "none" | "hit" | "read" | "edit";

const TOUCH_RANK: Record<TouchKind, number> = {
  none: 0,
  hit: 1,
  read: 2,
  edit: 3,
};

export const TOUCH_COLOR: Record<TouchKind, number> = {
  none: 0x3d4f63,
  hit: 0x4a6b4a,
  read: 0x4a7eb8,
  edit: 0xd4a054,
};

export const ACTION_BAR_COLOR: Record<string, string> = {
  search: "#4a7eb8",
  read: "#5a8ec8",
  edit: "#d4a054",
  exec: "#6a5a8a",
  verify: "#50c8a0",
  other: "#556677",
};

export function playbackStateAtSeq(
  events: SessionMapEvent[],
  playSeq: number,
): {
  touchMap: Map<string, TouchKind>;
  visitCounts: Map<string, number>;
  visitHistory: { seq: number; path: string; touch: TouchKind; summary: string }[];
  activePaths: Set<string>;
} {
  const touchMap = new Map<string, TouchKind>();
  const visitCounts = new Map<string, number>();
  const visitHistory: {
    seq: number;
    path: string;
    touch: TouchKind;
    summary: string;
  }[] = [];
  const activePaths = new Set<string>();

  for (const ev of events) {
    if (ev.seq > playSeq) break;
    if (ev.seq === playSeq) {
      for (const t of ev.targets) {
        activePaths.add(t.path);
      }
    }
    for (const t of ev.targets) {
      const next = normalizeTouch(t.touch);
      const prev = touchMap.get(t.path) ?? "none";
      if (TOUCH_RANK[next] > TOUCH_RANK[prev === "none" ? "hit" : prev]) {
        touchMap.set(t.path, next);
      } else if (prev === "none") {
        touchMap.set(t.path, next);
      }
      visitCounts.set(t.path, (visitCounts.get(t.path) ?? 0) + 1);
      visitHistory.push({
        seq: ev.seq,
        path: t.path,
        touch: next,
        summary: ev.summary,
      });
    }
  }

  return { touchMap, visitCounts, visitHistory, activePaths };
}

function normalizeTouch(t: string): TouchKind {
  if (t === "edit") return "edit";
  if (t === "read") return "read";
  if (t === "hit") return "hit";
  return "hit";
}

export function fileCenter(f: SessionMapFile): [number, number, number] {
  return [f.x + f.w / 2, f.height / 2, f.z + f.d / 2];
}

/** Fit camera to citymap bounds (mindwalk layouts span ~0–120). */
export function frameCameraToCity(
  camera: {
    position: { set: (x: number, y: number, z: number) => void };
    updateProjectionMatrix: () => void;
  },
  controls: { target: { set: (x: number, y: number, z: number) => void }; update: () => void },
  files: SessionMapFile[],
) {
  if (files.length === 0) return;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let maxH = 1;
  for (const f of files) {
    minX = Math.min(minX, f.x);
    maxX = Math.max(maxX, f.x + f.w);
    minZ = Math.min(minZ, f.z);
    maxZ = Math.max(maxZ, f.z + f.d);
    maxH = Math.max(maxH, f.height);
  }
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const span = Math.max(maxX - minX, maxZ - minZ, 12);
  controls.target.set(cx, maxH * 0.35, cz);
  camera.position.set(cx + span * 0.52, span * 0.7, cz + span * 0.52);
  controls.update();
}

export function recentTransitionPaths(
  events: SessionMapEvent[],
  playSeq: number,
  limit = 4,
): string[] {
  const out: string[] = [];
  for (const ev of events) {
    if (ev.seq > playSeq) break;
    for (const t of ev.targets) {
      if (out[out.length - 1] !== t.path) {
        out.push(t.path);
      }
    }
  }
  return out.slice(-limit);
}

export function visitsForPath(
  history: { seq: number; path: string; touch: TouchKind; summary: string }[],
  path: string,
) {
  return history.filter((v) => v.path === path);
}
