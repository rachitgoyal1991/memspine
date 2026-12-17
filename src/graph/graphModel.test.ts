import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import {
  applyFilters,
  applyNodeBudget,
  buildFolderTree,
  clampNodeBudget,
  defaultFilterState,
  findOrphanWikilinks,
  MINDWALK_PRESENTATION_KEY,
  readMindwalkPresentation,
  resolveGraphPaint,
  toRfgGraph,
  writeMindwalkPresentation,
} from "./graphModel";
import type { VaultGraph } from "../types/graph";

const sample: VaultGraph = {
  nodes: [
    {
      id: "a",
      title: "A",
      kind: "lock",
      status: "locked",
      path: "locks/a.md",
    },
    {
      id: "b",
      title: "B",
      kind: "lock",
      status: "superseded",
      path: "locks/b.md",
    },
    {
      id: "n1",
      title: "Note",
      kind: "note",
      status: "n/a",
      path: "notes/n1.md",
    },
  ],
  edges: [
    { from: "a", to: "b", kind: "wikilink" },
    { from: "a", to: "n1", kind: "wikilink" },
  ],
};

describe("findOrphanWikilinks", () => {
  it("flags unknown wikilink targets", () => {
    const known = new Set(["a", "b"]);
    expect(findOrphanWikilinks("See [[a]] and [[missing]]", known)).toEqual([
      "missing",
    ]);
  });
});

describe("applyFilters", () => {
  it("hides superseded when status filter excludes it", () => {
    const f = defaultFilterState(sample);
    f.statuses.delete("superseded");
    const { nodes, links } = applyFilters(sample, f);
    expect(nodes.map((n) => n.id).sort()).toEqual(["a", "n1"]);
    expect(links.every((l) => l.source !== "b" && l.target !== "b")).toBe(true);
  });

  it("filters by search on title/id", () => {
    const f = defaultFilterState(sample);
    f.search = "note";
    const { nodes } = applyFilters(sample, f);
    expect(nodes.map((n) => n.id)).toEqual(["n1"]);
  });

  it("filters by repo tag", () => {
    const g: VaultGraph = {
      ...sample,
      nodes: [
        { ...sample.nodes[0]!, repos: ["memspine"] },
        { ...sample.nodes[1]!, repos: ["other"] },
        sample.nodes[2]!,
      ],
    };
    const f = defaultFilterState(g);
    f.repos.delete("other");
    const { nodes } = applyFilters(g, f);
    expect(nodes.map((n) => n.id).sort()).toEqual(["a", "n1"]);
  });
});

describe("toRfgGraph", () => {
  it("maps edges to source/target", () => {
    const g = toRfgGraph(sample);
    expect(g.links[0]).toMatchObject({ source: "a", target: "b", kind: "wikilink" });
  });
});

describe("buildFolderTree", () => {
  it("groups by top-level folder", () => {
    const tree = buildFolderTree(sample.nodes);
    const names = tree.map((t) => t.name).sort();
    expect(names).toEqual(["locks", "notes"]);
  });
});

describe("clampNodeBudget", () => {
  it("clamps to 50..10000", () => {
    expect(clampNodeBudget(10)).toBe(50);
    expect(clampNodeBudget(500)).toBe(500);
    expect(clampNodeBudget(99999)).toBe(10_000);
    expect(clampNodeBudget(Number.NaN)).toBe(500);
  });
});

describe("applyNodeBudget", () => {
  const nodes = [
    {
      id: "hub",
      title: "Hub",
      kind: "lock",
      status: "locked",
      path: "locks/hub.md",
      name: "Hub",
    },
    {
      id: "a",
      title: "A",
      kind: "lock",
      status: "locked",
      path: "locks/a.md",
      name: "A",
    },
    {
      id: "b",
      title: "B",
      kind: "lock",
      status: "locked",
      path: "locks/b.md",
      name: "B",
    },
    {
      id: "iso",
      title: "Iso",
      kind: "lock",
      status: "locked",
      path: "locks/iso.md",
      name: "Iso",
    },
  ];
  const links = [
    { source: "hub", target: "a", kind: "wikilink" },
    { source: "hub", target: "b", kind: "wikilink" },
  ];

  it("is a no-op when under budget", () => {
    const r = applyNodeBudget(nodes, links, 500);
    expect(r.truncated).toBe(false);
    expect(r.nodes).toHaveLength(4);
    expect(r.links).toHaveLength(2);
    expect(r.totalNodes).toBe(4);
  });

  it("keeps highest-degree nodes first", () => {
    const r = applyNodeBudget(nodes, links, 2);
    expect(r.truncated).toBe(true);
    expect(r.nodes.map((n) => n.id)).toEqual(["hub", "a"]);
    expect(r.totalNodes).toBe(4);
    expect(r.links).toHaveLength(1);
    expect(r.links[0]).toMatchObject({ source: "hub", target: "a" });
  });

  it("sorts degree-0 after connected when truncating", () => {
    const r = applyNodeBudget(nodes, links, 3);
    expect(r.nodes.map((n) => n.id).includes("iso")).toBe(false);
  });
});

describe("resolveGraphPaint", () => {
  const css = {
    canvas: "#e8ecf0",
    label: "#1a2330",
    link: "rgba(42, 122, 110, 0.5)",
  };

  it("cbm mode always uses dark void and bloom", () => {
    const p = resolveGraphPaint("cbm", "light", css);
    expect(p.canvas).toBe("#0b0f14");
    expect(p.bloom).toBe(true);
    expect(p.bloomStrength).toBeGreaterThan(0);
  });

  it("3d forces CBM dark void even when follow + light", () => {
    const p = resolveGraphPaint("follow", "light", css, "3d");
    expect(p.canvas).toBe("#0b0f14");
    expect(p.bloom).toBe(true);
  });

  it("follow + light disables bloom and uses css canvas", () => {
    const p = resolveGraphPaint("follow", "light", css, "2d");
    expect(p.canvas).toBe("#e8ecf0");
    expect(p.bloom).toBe(false);
  });

  it("follow + dark keeps bloom", () => {
    const p = resolveGraphPaint(
      "follow",
      "dark",
      {
        canvas: "#0b0f14",
        label: "#e8eef5",
        link: "rgba(80, 200, 180, 0.45)",
      },
      "2d",
    );
    expect(p.bloom).toBe(true);
  });
});

describe("mindwalkPresentation preference", () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("defaults to integrated", () => {
    expect(readMindwalkPresentation()).toBe("integrated");
  });

  it("persists full mode", () => {
    writeMindwalkPresentation("full");
    expect(store.get(MINDWALK_PRESENTATION_KEY)).toBe("full");
    expect(readMindwalkPresentation()).toBe("full");
  });

  it("falls back to integrated for unknown values", () => {
    store.set(MINDWALK_PRESENTATION_KEY, "bogus");
    expect(readMindwalkPresentation()).toBe("integrated");
  });
});
