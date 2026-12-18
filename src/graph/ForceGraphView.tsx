import { useEffect, useMemo, useRef, useState } from "react";
import ForceGraph2D from "react-force-graph-2d";
import ForceGraph3D from "react-force-graph-3d";
import SpriteText from "three-spritetext";
import {
  Color,
  Group,
  Mesh,
  MeshLambertMaterial,
  SphereGeometry,
  Vector2,
  type Scene,
  type WebGLRenderer,
} from "three";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import {
  nodeColor,
  nodeOpacity,
  resolveGraphPaint,
  type CanvasMode,
  type GraphMode,
  type RfgLink,
  type RfgNode,
} from "./graphModel";

type ForceGraphViewProps = {
  mode: GraphMode;
  canvasMode: CanvasMode;
  nodes: RfgNode[];
  links: RfgLink[];
  showLabels: boolean;
  selectedId: string | null;
  highlightIds?: Set<string>;
  onSelect: (id: string) => void;
};

type SimNode = RfgNode & { x?: number; y?: number };

type CssPaint = { canvas: string; label: string; link: string };

type Fg3dApi = {
  postProcessingComposer: () => {
    addPass: (pass: UnrealBloomPass) => void;
    removePass: (pass: UnrealBloomPass) => void;
  };
  renderer: () => WebGLRenderer;
  scene: () => Scene;
};

function readCssPaint(): CssPaint {
  const styles = getComputedStyle(document.documentElement);
  const appearance =
    document.documentElement.dataset.theme === "light" ? "light" : "dark";
  return {
    canvas:
      styles.getPropertyValue("--graph-canvas").trim() ||
      (appearance === "light" ? "#e8ecf0" : "#0b0f14"),
    label:
      styles.getPropertyValue("--graph-label").trim() ||
      (appearance === "light" ? "#1a2330" : "#e8eef5"),
    link:
      styles.getPropertyValue("--graph-link").trim() ||
      "rgba(80, 200, 180, 0.45)",
  };
}

function useAppearanceTheme(): "light" | "dark" {
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    document.documentElement.dataset.theme === "light" ? "light" : "dark",
  );

  useEffect(() => {
    const sync = () =>
      setTheme(
        document.documentElement.dataset.theme === "light" ? "light" : "dark",
      );
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => obs.disconnect();
  }, []);

  return theme;
}

function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace("#", "");
  const full =
    h.length === 3
      ? h
          .split("")
          .map((c) => c + c)
          .join("")
      : h;
  const n = Number.parseInt(full, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function buildNodeObject(
  node: RfgNode,
  selectedId: string | null,
  highlightIds: Set<string>,
  showLabels: boolean,
  labelColor: string,
  darkField: boolean,
): Group {
  const group = new Group();
  const color = nodeColor(node.kind);
  const selected = node.id === selectedId;
  const highlighted = highlightIds.has(node.id);
  const opacity = selected || highlighted ? 1 : nodeOpacity(node.status);
  const radius = selected ? 4.8 : highlighted ? 4.4 : 3.6;
  // Lambert + modest emissive — high Standard emissive + bloom washed the frame white.
  const mat = new MeshLambertMaterial({
    color: new Color(color),
    emissive: new Color(color),
    emissiveIntensity: selected ? 0.85 : highlighted ? 0.75 : 0.45,
    transparent: opacity < 1,
    opacity,
  });
  group.add(new Mesh(new SphereGeometry(radius, 16, 16), mat));

  if (showLabels) {
    const sprite = new SpriteText(node.name);
    sprite.color = labelColor;
    sprite.textHeight = 3.2;
    sprite.backgroundColor = darkField
      ? "rgba(11, 15, 20, 0.55)"
      : "rgba(255, 255, 255, 0.7)";
    sprite.padding = 1.2;
    sprite.position.y = radius + 4;
    group.add(sprite);
  }

  return group;
}

function applyDarkClear(fg: Fg3dApi, canvas: string) {
  const color = new Color(canvas);
  fg.renderer().setClearColor(color, 1);
  fg.scene().background = color;
}

/**
 * react-force-graph sizes its canvas to the browser window unless it is given
 * an explicit width and height, which makes the graph draw off-centre and get
 * clipped inside its panel. Measure the panel and pass its size down.
 */
export function ForceGraphView(props: ForceGraphViewProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize({ width: Math.floor(r.width), height: Math.floor(r.height) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={wrapRef} style={{ width: "100%", height: "100%" }}>
      {size.width > 0 && size.height > 0 && (
        <ForceGraphViewInner {...props} width={size.width} height={size.height} />
      )}
    </div>
  );
}

function ForceGraphViewInner({
  mode,
  canvasMode,
  nodes,
  links,
  showLabels,
  selectedId,
  highlightIds,
  onSelect,
  width,
  height,
}: ForceGraphViewProps & { width: number; height: number }) {
  const highlights = highlightIds ?? new Set<string>();
  const appearance = useAppearanceTheme();
  const [cssPaint, setCssPaint] = useState(readCssPaint);
  const fg3dRef = useRef<Fg3dApi | null>(null);
  const bloomPassRef = useRef<UnrealBloomPass | null>(null);

  useEffect(() => {
    const sync = () => setCssPaint(readCssPaint());
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => obs.disconnect();
  }, []);

  const paint = useMemo(
    () => resolveGraphPaint(canvasMode, appearance, cssPaint, mode),
    [canvasMode, appearance, cssPaint, mode],
  );

  const data = useMemo(() => ({ nodes, links }), [nodes, links]);
  const darkField =
    mode === "3d" || paint.canvas === "#0b0f14" || canvasMode === "cbm";
  const viewKey = `${mode}-${canvasMode}-${appearance}-${showLabels ? "L" : "D"}`;

  // Keep WebGL clear color + scene background in sync (bloom ignores CSS).
  useEffect(() => {
    if (mode !== "3d") return;
    const id = window.requestAnimationFrame(() => {
      const fg = fg3dRef.current;
      if (!fg) return;
      applyDarkClear(fg, paint.canvas);
    });
    return () => window.cancelAnimationFrame(id);
  }, [mode, paint.canvas, viewKey]);

  useEffect(() => {
    if (mode !== "3d") return;

    let cancelled = false;
    const id = window.requestAnimationFrame(() => {
      if (cancelled) return;
      const fg = fg3dRef.current;
      if (!fg) return;

      applyDarkClear(fg, paint.canvas);
      const composer = fg.postProcessingComposer();
      if (!composer) return;

      // Remove prior bloom before re-adding (avoid stacked washes).
      if (bloomPassRef.current) {
        try {
          composer.removePass(bloomPassRef.current);
        } catch {
          /* ignore */
        }
        bloomPassRef.current = null;
      }

      if (!paint.bloom) return;

      // Conservative bloom — threshold keeps the dark void from blooming white.
      const pass = new UnrealBloomPass(
        new Vector2(
          Math.max(fg.renderer().domElement.clientWidth, 1),
          Math.max(fg.renderer().domElement.clientHeight, 1),
        ),
        Math.min(paint.bloomStrength, 1.1),
        0.35,
        0.25,
      );
      bloomPassRef.current = pass;
      composer.addPass(pass);
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(id);
      const fg = fg3dRef.current;
      if (fg && bloomPassRef.current) {
        try {
          fg.postProcessingComposer().removePass(bloomPassRef.current);
        } catch {
          /* remount */
        }
        bloomPassRef.current = null;
      }
    };
  }, [mode, paint.bloom, paint.bloomStrength, paint.canvas, viewKey]);

  const common = {
    width,
    height,
    graphData: data,
    nodeId: "id" as const,
    linkColor: () => paint.link,
    linkWidth: 0.55,
    onNodeClick: (n: object) => onSelect((n as RfgNode).id),
    backgroundColor: paint.canvas,
  };

  if (mode === "3d") {
    return (
      <ForceGraph3D
        key={viewKey}
        ref={fg3dRef as never}
        {...common}
        showNavInfo={false}
        nodeLabel={(n: object) => (n as RfgNode).name}
        nodeThreeObject={(n: object) =>
          buildNodeObject(
            n as RfgNode,
            selectedId,
            highlights,
            showLabels,
            paint.label,
            darkField,
          )
        }
        nodeThreeObjectExtend={false}
      />
    );
  }

  return (
    <ForceGraph2D
      key={viewKey}
      {...common}
      nodeLabel={(n: object) => (n as RfgNode).name}
      linkDirectionalParticles={0}
      nodeCanvasObjectMode={() => "replace"}
      nodeCanvasObject={(node, ctx, globalScale) => {
        const n = node as SimNode;
        if (n.x == null || n.y == null) return;
        const selected = n.id === selectedId;
        const highlighted = highlights.has(n.id);
        const r = selected ? 5 : highlighted ? 4.6 : 3.8;
        const color = nodeColor(n.kind);
        const alpha = selected || highlighted ? 1 : nodeOpacity(n.status);

        const glowR = r * (darkField ? (highlighted ? 4 : 3.2) : highlighted ? 3 : 2.2);
        const gradient = ctx.createRadialGradient(
          n.x,
          n.y,
          r * 0.15,
          n.x,
          n.y,
          glowR,
        );
        gradient.addColorStop(0, hexToRgba(color, (highlighted ? 0.55 : 0.4) * alpha));
        gradient.addColorStop(0.5, hexToRgba(color, 0.12 * alpha));
        gradient.addColorStop(1, hexToRgba(color, 0));
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(n.x, n.y, glowR, 0, 2 * Math.PI);
        ctx.fill();

        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, 2 * Math.PI);
        ctx.fillStyle = color;
        ctx.globalAlpha = alpha;
        ctx.fill();
        if (selected) {
          ctx.strokeStyle = paint.label;
          ctx.lineWidth = 1.2 / Math.max(globalScale, 0.5);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;

        if (showLabels) {
          const fontSize = Math.max(3.5, 12 / globalScale);
          ctx.font = `${fontSize}px "IBM Plex Sans", sans-serif`;
          ctx.textBaseline = "middle";
          ctx.fillStyle = paint.label;
          ctx.fillText(n.name, n.x + r + 2, n.y);
        }
      }}
    />
  );
}
