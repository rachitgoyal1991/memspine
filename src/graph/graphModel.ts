import type { VaultGraph, VaultGraphNode } from "../types/graph";

export const DATA_SOURCE_KEY = "memspine.graph.dataSource";
export type GraphDataSource = "vault" | "mindwalk";

export function readGraphDataSource(): GraphDataSource {
  try {
    const v = localStorage.getItem(DATA_SOURCE_KEY);
    if (v === "mindwalk" || v === "session") return "mindwalk";
    return "vault";
  } catch {
    return "vault";
  }
}

export function writeGraphDataSource(source: GraphDataSource): void {
  try {
    localStorage.setItem(DATA_SOURCE_KEY, source);
  } catch {
    /* ignore */
  }
}

export const MINDWALK_PRESENTATION_KEY = "memspine.graph.mindwalkPresentation";
export type MindwalkPresentation = "integrated" | "full";

export function readMindwalkPresentation(): MindwalkPresentation {
  try {
    const v = localStorage.getItem(MINDWALK_PRESENTATION_KEY);
    return v === "full" ? "full" : "integrated";
  } catch {
    return "integrated";
  }
}

export function writeMindwalkPresentation(mode: MindwalkPresentation): void {
  try {
    localStorage.setItem(MINDWALK_PRESENTATION_KEY, mode);
  } catch {
    /* ignore */
  }
}

export const MODE_KEY = "memspine.graph.mode";
export type GraphMode = "2d" | "3d";

export type RfgNode = VaultGraphNode & { name: string };
export type RfgLink = { source: string; target: string; kind: string };

export type FilterState = {
  kinds: Set<string>;
  statuses: Set<string>;
  edgeKinds: Set<string>;
  repos: Set<string>;
  showLabels: boolean;
  search: string;
  pathPrefix: string | null;
};

export type FolderNode = { name: string; pathPrefix: string; count: number };

export function readGraphMode(): GraphMode {
  try {
    const v = localStorage.getItem(MODE_KEY);
    return v === "3d" ? "3d" : "2d";
  } catch {
    return "2d";
  }
}

export function writeGraphMode(mode: GraphMode): void {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    /* ignore */
  }
}

export const CANVAS_MODE_KEY = "memspine.graph.canvasMode";
export type CanvasMode = "cbm" | "follow";

export function readCanvasMode(): CanvasMode {
  try {
    const v = localStorage.getItem(CANVAS_MODE_KEY);
    return v === "follow" ? "follow" : "cbm";
  } catch {
    return "cbm";
  }
}

export function writeCanvasMode(mode: CanvasMode): void {
  try {
    localStorage.setItem(CANVAS_MODE_KEY, mode);
  } catch {
    /* ignore */
  }
}

export type GraphPaint = {
  canvas: string;
  label: string;
  link: string;
  bloom: boolean;
  bloomStrength: number;
};

/** Resolve force-graph paint from canvas mode + resolved app theme + CSS vars.
 *  3D always uses CBM dark void (bloom) regardless of appearance or canvas toggle.
 */
export function resolveGraphPaint(
  canvasMode: CanvasMode,
  appearance: "light" | "dark",
  css: { canvas: string; label: string; link: string },
  graphMode: GraphMode = "2d",
): GraphPaint {
  const cbm: GraphPaint = {
    canvas: "#0b0f14",
    label: "#e8eef5",
    link: "rgba(80, 220, 200, 0.4)",
    bloom: true,
    bloomStrength: 0.95,
  };
  if (graphMode === "3d" || canvasMode === "cbm") {
    return cbm;
  }
  if (appearance === "light") {
    return {
      canvas: css.canvas || "#e8ecf0",
      label: css.label || "#1a2330",
      link: css.link || "rgba(42, 122, 110, 0.5)",
      bloom: false,
      bloomStrength: 0,
    };
  }
  return {
    canvas: css.canvas || "#0b0f14",
    label: css.label || "#e8eef5",
    link: css.link || "rgba(80, 200, 180, 0.45)",
    bloom: true,
    bloomStrength: 1.1,
  };
}

export function defaultFilterState(graph: VaultGraph): FilterState {
  const repoSet = new Set<string>();
  for (const n of graph.nodes) {
    for (const r of n.repos ?? []) {
      repoSet.add(r);
    }
  }
  return {
    kinds: new Set(graph.nodes.map((n) => n.kind)),
    statuses: new Set(graph.nodes.map((n) => n.status)),
    edgeKinds: new Set(graph.edges.map((e) => e.kind)),
    repos: repoSet,
    showLabels: false,
    search: "",
    pathPrefix: null,
  };
}

export function toRfgGraph(graph: VaultGraph): { nodes: RfgNode[]; links: RfgLink[] } {
  return {
    nodes: graph.nodes.map((n) => ({ ...n, name: n.title || n.id })),
    links: graph.edges.map((e) => ({
      source: e.from,
      target: e.to,
      kind: e.kind,
    })),
  };
}

export function applyFilters(
  graph: VaultGraph,
  f: FilterState,
): { nodes: RfgNode[]; links: RfgLink[] } {
  const q = f.search.trim().toLowerCase();
  const nodes = graph.nodes.filter((n) => {
    if (!f.kinds.has(n.kind)) return false;
    if (!f.statuses.has(n.status)) return false;
    const nodeRepos = n.repos ?? [];
    if (nodeRepos.length > 0 && f.repos.size > 0) {
      if (!nodeRepos.some((r) => f.repos.has(r))) return false;
    }
    if (f.pathPrefix && !n.path.startsWith(f.pathPrefix)) return false;
    if (q) {
      const hay = `${n.id} ${n.title}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const ids = new Set(nodes.map((n) => n.id));
  const links = graph.edges
    .filter(
      (e) =>
        f.edgeKinds.has(e.kind) && ids.has(e.from) && ids.has(e.to),
    )
    .map((e) => ({ source: e.from, target: e.to, kind: e.kind }));
  return {
    nodes: nodes.map((n) => ({ ...n, name: n.title || n.id })),
    links,
  };
}

export function buildFolderTree(nodes: VaultGraphNode[]): FolderNode[] {
  const counts = new Map<string, number>();
  for (const n of nodes) {
    const top = n.path.split("/")[0] || "(root)";
    counts.set(top, (counts.get(top) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([name, count]) => ({
      name,
      pathPrefix: `${name}/`,
      count,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function nodeColor(kind: string): string {
  if (kind === "note") return "#a78bfa"; // violet — CBM cool cluster
  return "#e8a838"; // lock amber
}

export function nodeOpacity(status: string): number {
  if (status === "superseded") return 0.35;
  if (status === "proposed") return 0.75;
  return 1;
}

export function extractWikilinkIds(body: string): string[] {
  const ids: string[] = [];
  let rest = body;
  while (true) {
    const start = rest.indexOf("[[");
    if (start < 0) break;
    const after = rest.slice(start + 2);
    const end = after.indexOf("]]");
    if (end < 0) break;
    const inner = after.slice(0, end).trim();
    if (inner) {
      ids.push(inner.split("|")[0]?.trim() ?? inner);
    }
    rest = after.slice(end + 2);
  }
  return ids;
}

export function findOrphanWikilinks(body: string, knownIds: Set<string>): string[] {
  return [...new Set(extractWikilinkIds(body))].filter((id) => !knownIds.has(id));
}

export function linkColor(kind: string): string {
  if (kind === "supersedes") return "rgba(255, 160, 80, 0.55)";
  return "rgba(80, 220, 200, 0.4)";
}

export const NODE_BUDGET_KEY = "memspine.graph.nodeBudget";
export const DEFAULT_NODE_BUDGET = 500;
export const MIN_NODE_BUDGET = 50;
export const MAX_NODE_BUDGET = 10_000;

export function clampNodeBudget(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_NODE_BUDGET;
  return Math.min(MAX_NODE_BUDGET, Math.max(MIN_NODE_BUDGET, Math.floor(n)));
}

export function readNodeBudget(): number {
  try {
    const raw = localStorage.getItem(NODE_BUDGET_KEY);
    if (raw == null) return DEFAULT_NODE_BUDGET;
    return clampNodeBudget(Number(raw));
  } catch {
    return DEFAULT_NODE_BUDGET;
  }
}

export function writeNodeBudget(n: number): void {
  try {
    localStorage.setItem(NODE_BUDGET_KEY, String(clampNodeBudget(n)));
  } catch {
    /* ignore */
  }
}

export type BudgetResult = {
  nodes: RfgNode[];
  links: RfgLink[];
  truncated: boolean;
  totalNodes: number;
  totalEdges: number;
};

export function applyNodeBudget(
  nodes: RfgNode[],
  links: RfgLink[],
  budget: number,
): BudgetResult {
  // UI/storage clamps via clampNodeBudget; helper accepts any non-negative floor for tests.
  const limit = Number.isFinite(budget)
    ? Math.max(0, Math.floor(budget))
    : DEFAULT_NODE_BUDGET;
  const totalNodes = nodes.length;
  const totalEdges = links.length;
  if (nodes.length <= limit) {
    return { nodes, links, truncated: false, totalNodes, totalEdges };
  }

  const degree = new Map<string, number>();
  for (const n of nodes) degree.set(n.id, 0);
  for (const l of links) {
    degree.set(l.source, (degree.get(l.source) ?? 0) + 1);
    degree.set(l.target, (degree.get(l.target) ?? 0) + 1);
  }

  const ranked = [...nodes].sort((a, b) => {
    const d = (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0);
    if (d !== 0) return d;
    return a.title.localeCompare(b.title);
  });
  const kept = ranked.slice(0, limit);
  const ids = new Set(kept.map((n) => n.id));
  const keptLinks = links.filter(
    (l) => ids.has(l.source) && ids.has(l.target),
  );
  return {
    nodes: kept,
    links: keptLinks,
    truncated: true,
    totalNodes,
    totalEdges,
  };
}
