import * as THREE from "three";
import {
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  Color,
  DirectionalLight,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import {
  buildStackLayers,
  stackBloomSettings,
  stackCameraBase,
  stackCameraTarget,
  updateStackLayers,
  type StackDiorama,
} from "./stack-diorama";

export type DioramaId = "vault" | "graph" | "mcp" | "replay" | "finale";

type Theme = { bg: number; accent: number; ink: number };

function readTheme(accentHex: string): Theme {
  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const accent = new Color(accentHex);
  return {
    bg: dark ? 0x0f1419 : 0xf4f6f8,
    accent: accent.getHex(),
    ink: dark ? 0xe7ecf3 : 0x1a2330,
  };
}

function emissiveMat(color: number, emissive = 0x2a3848, intensity = 0.35) {
  return new MeshStandardMaterial({
    color,
    emissive: new Color(emissive),
    emissiveIntensity: intensity,
    metalness: 0.15,
    roughness: 0.55,
  });
}

function wireframeEdges(mesh: Mesh, color: number) {
  const edges = new LineSegments(
    new EdgesGeometry(mesh.geometry),
    new LineBasicMaterial({ color, transparent: true, opacity: 0.45 }),
  );
  edges.position.copy(mesh.position);
  edges.rotation.copy(mesh.rotation);
  edges.scale.copy(mesh.scale);
  return edges;
}

function buildGraph(theme: Theme): Group {
  const root = new Group();
  const nodes: Vector3[] = [];
  const count = 9;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const r = 2.2 + (i % 3) * 0.45;
    nodes.push(new Vector3(Math.cos(a) * r, 0.4 + (i % 4) * 0.35, Math.sin(a) * r));
  }

  const positions: number[] = [];
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      if ((i + j) % 3 !== 0) continue;
      positions.push(nodes[i].x, nodes[i].y, nodes[i].z, nodes[j].x, nodes[j].y, nodes[j].z);
    }
  }
  const lines = new LineSegments(
    new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3)),
    new LineBasicMaterial({ color: theme.accent, transparent: true, opacity: 0.55 }),
  );
  lines.name = "graph-edges";
  root.add(lines);

  nodes.forEach((p, i) => {
    const sphere = new Mesh(
      new SphereGeometry(0.22 + (i % 3) * 0.06, 16, 16),
      emissiveMat(i % 2 ? theme.accent : 0x2a7a6e, theme.accent, 0.45),
    );
    sphere.position.copy(p);
    root.add(sphere);
  });

  const ring = new Mesh(new TorusGeometry(3.1, 0.04, 8, 48), emissiveMat(theme.accent, theme.accent, 0.2));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.05;
  root.add(ring);
  return root;
}

function buildMcp(theme: Theme): Group {
  const root = new Group();
  const platMat = emissiveMat(theme.ink, 0x1a2330, 0.25);

  const left = new Mesh(new BoxGeometry(3.2, 0.35, 3.2), platMat);
  left.position.set(-3.5, 0, 0);
  const right = new Mesh(new BoxGeometry(3.2, 0.35, 3.2), platMat);
  right.position.set(3.5, 0, 0);
  root.add(left, right);

  for (const side of [-3.5, 3.5]) {
    const pillar = new Mesh(new BoxGeometry(0.5, 1.6, 0.5), emissiveMat(theme.accent, theme.accent, 0.4));
    pillar.position.set(side, 0.95, 0);
    root.add(pillar);
  }

  const bridge = new Mesh(new BoxGeometry(4.2, 0.12, 0.8), emissiveMat(theme.accent, theme.accent, 0.65));
  bridge.position.y = 1.35;
  root.add(bridge);

  const portal = new Mesh(new TorusGeometry(0.85, 0.11, 12, 32), emissiveMat(theme.accent, theme.accent, 0.85));
  portal.position.set(0, 1.35, 0);
  portal.rotation.y = Math.PI / 2;
  root.add(portal);

  const term = new Mesh(new BoxGeometry(2.2, 1.4, 0.12), emissiveMat(0x0b0f14, theme.accent, 0.3));
  term.position.set(-3.5, 1.1, 1.2);
  root.add(term);
  return root;
}

function buildReplay(theme: Theme): Group {
  const root = new Group();
  const grid: [number, number][] = [
    [0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [3, 1], [1, 2], [2, 2], [3, 2],
  ];
  grid.forEach(([x, z], i) => {
    const h = 0.5 + (i % 4) * 0.35;
    const block = new Mesh(new BoxGeometry(0.85, h, 0.85), emissiveMat(theme.ink, 0x2a3848, 0.32));
    block.position.set(x * 1.05 - 1.5, h / 2, z * 1.05 - 1);
    root.add(block);
    root.add(wireframeEdges(block, theme.accent));
  });

  const pathPositions = [0, 0.6, 0, 1.05, 0.9, 0, 2.1, 1.2, 0, 1.05, 1.5, 1.05, 2.1, 1.8, 1.05, 3.15, 2.1, 1.05];
  const path = new LineSegments(
    new BufferGeometry().setAttribute("position", new Float32BufferAttribute(pathPositions, 3)),
    new LineBasicMaterial({ color: theme.accent }),
  );
  root.add(path);

  const marker = new Mesh(new SphereGeometry(0.18, 12, 12), emissiveMat(theme.accent, theme.accent, 0.9));
  marker.position.set(3.15, 2.1, 1.05);
  root.add(marker);
  return root;
}

function buildFinale(theme: Theme): Group {
  const root = new Group();
  const crystal = new Mesh(new BoxGeometry(1.2, 2.8, 1.2), emissiveMat(theme.accent, theme.accent, 0.55));
  crystal.rotation.y = Math.PI / 4;
  crystal.position.y = 1.4;
  root.add(crystal);
  root.add(wireframeEdges(crystal, theme.accent));

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const orb = new Mesh(new SphereGeometry(0.2, 12, 12), emissiveMat(theme.accent, theme.accent, 0.7));
    orb.position.set(Math.cos(a) * 2.4, 1.2 + Math.sin(i) * 0.3, Math.sin(a) * 2.4);
    orb.userData.orbit = a;
    root.add(orb);
  }

  const ring = new Mesh(new TorusGeometry(2.6, 0.05, 8, 64), emissiveMat(theme.accent, theme.accent, 0.35));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.15;
  root.add(ring);
  return root;
}

const BUILDERS: Record<DioramaId, (t: Theme) => Group> = {
  vault: (t) => buildStackLayers(t.accent),
  graph: buildGraph,
  mcp: buildMcp,
  replay: buildReplay,
  finale: buildFinale,
};

class SectionDiorama {
  readonly mountEl: HTMLElement;
  readonly id: DioramaId;
  progress = 0;
  opacity = 0;
  active = false;

  private renderer: WebGLRenderer;
  private composer: EffectComposer;
  private camera: PerspectiveCamera;
  private scene: Scene;
  private controls: OrbitControls;
  private content: Group;
  private parallax = { x: 0, y: 0 };
  private pointerNdc = new Vector2(-9, -9);
  private baseCam = new Vector3(5.5, 4.2, 6.5);
  private accentColor = 0x3d9a8b;
  private stackTooltip: HTMLElement | null = null;
  private disposed = false;

  constructor(sceneEl: HTMLElement, id: DioramaId, accent: string) {
    this.id = id;

    const wrap = document.createElement("div");
    wrap.className = "sw-scene__diorama";
    sceneEl.appendChild(wrap);
    this.mountEl = wrap;

    const theme = readTheme(accent);
    this.accentColor = theme.accent;
    this.scene = new Scene();
    const stackHero = id === "vault";
    const sceneBg = stackHero ? 0x030508 : theme.bg;
    this.scene.background = new Color(sceneBg);
    this.scene.fog = new THREE.FogExp2(sceneBg, stackHero ? 0.045 : 0.028);

    this.camera = new PerspectiveCamera(stackHero ? 38 : 42, 1, 0.1, 100);
    this.baseCam = stackHero ? stackCameraBase() : new Vector3(5.5, 4.2, 6.5);
    this.camera.position.copy(this.baseCam);

    this.renderer = new WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = stackHero ? 1.15 : 1.0;
    wrap.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 14;
    this.controls.maxPolarAngle = Math.PI / 2.05;
    const target = stackHero ? stackCameraTarget() : new Vector3(0, 0.8, 0);
    this.controls.target.copy(target);
    this.controls.enabled = false;

    this.scene.add(new AmbientLight(0x6080a0, stackHero ? 0.45 : 0.55));
    const key = new DirectionalLight(0xd0e8ff, stackHero ? 1.25 : 1.05);
    key.position.set(5, 12, 7);
    this.scene.add(key);
    const rim = new DirectionalLight(theme.accent, stackHero ? 0.55 : 0.35);
    rim.position.set(-5, 2, -6);
    this.scene.add(rim);
    if (stackHero) {
      const under = new DirectionalLight(0x3a7ab8, 0.35);
      under.position.set(0, -4, 2);
      this.scene.add(under);
    }

    this.content = BUILDERS[id](theme);
    this.scene.add(this.content);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const bloomCfg = stackHero ? stackBloomSettings() : { strength: 0.42, radius: 0.32, threshold: 0.38 };
    this.composer.addPass(
      new UnrealBloomPass(new Vector2(1, 1), bloomCfg.strength, bloomCfg.radius, bloomCfg.threshold),
    );

    if (stackHero) {
      this.stackTooltip = document.createElement("div");
      this.stackTooltip.className = "lp-stack-tooltip";
      wrap.appendChild(this.stackTooltip);
    }

    wrap.addEventListener("pointermove", this.onPointerMove);
    wrap.addEventListener("pointerleave", this.onPointerLeave);

    this.resize();
    sceneEl.classList.add("has-diorama");
    if (stackHero) sceneEl.classList.add("has-stack-diorama");
  }

  private onPointerMove = (e: PointerEvent) => {
    const rect = this.mountEl.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    this.pointerNdc.set(nx, -ny);
    if (!this.active) return;
    this.parallax.x = nx * 0.28;
    this.parallax.y = ny * 0.18;
  };

  private onPointerLeave = () => {
    this.parallax.x = 0;
    this.parallax.y = 0;
    this.pointerNdc.set(-9, -9);
  };

  setState(progress: number, opacity: number, active: boolean) {
    this.progress = progress;
    this.opacity = opacity;
    this.active = active && opacity > 0.35;
    this.controls.enabled = this.active;
    this.mountEl.style.opacity = String(opacity);
    this.mountEl.style.pointerEvents = this.active ? "auto" : "none";
    this.mountEl.classList.toggle("is-active", this.active);
  }

  resize() {
    const w = this.mountEl.clientWidth || window.innerWidth;
    const h = this.mountEl.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(h, 1);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    const bloom = this.composer.passes[1] as UnrealBloomPass;
    bloom.resolution.set(w, h);
  }

  tick(time: number, reducedMotion: boolean) {
    if (this.disposed || this.opacity < 0.01) return;

    const p = this.progress;
    const yaw = (p - 0.5) * 0.35;

    if (this.content.userData.isStack) {
      const stack = this.content as StackDiorama;
      const hovered = updateStackLayers(
        stack,
        p,
        time,
        this.active,
        reducedMotion,
        this.active ? this.pointerNdc : null,
        this.camera,
        this.accentColor,
      );
      this.content.rotation.y = Math.PI / 4 + yaw * 0.2;

      if (this.stackTooltip) {
        if (hovered >= 0 && this.active) {
          const layer = stack.userData.layers.find((l) => l.mesh.userData.layerIndex === hovered);
          this.stackTooltip.textContent = layer?.label ?? "";
          this.stackTooltip.style.opacity = "1";
        } else {
          this.stackTooltip.style.opacity = "0";
        }
      }
    } else if (!reducedMotion) {
      this.content.rotation.y = yaw + time * 0.00008;
    }

    if (!reducedMotion) {
      if (this.id === "finale") {
        this.content.children.forEach((c, i) => {
          if (i > 0 && i < 7 && c.userData.orbit != null) {
            const a = c.userData.orbit + time * 0.0006;
            c.position.set(Math.cos(a) * 2.4, 1.2 + Math.sin(i) * 0.3, Math.sin(a) * 2.4);
          }
        });
      }
      const edges = this.content.getObjectByName("graph-edges");
      if (edges) edges.rotation.y = time * 0.00012;
    }

    const stackZoom = this.content.userData.isStack ? 1 - p * 0.15 : 1 - p * 0.22;
    const px = this.baseCam.x * stackZoom + this.parallax.x;
    const py = this.baseCam.y * stackZoom + this.parallax.y;
    const pz = this.baseCam.z * stackZoom;
    this.camera.position.set(px, py, pz);
    this.controls.update();
    this.composer.render();
  }

  dispose() {
    this.disposed = true;
    this.mountEl.removeEventListener("pointermove", this.onPointerMove);
    this.mountEl.removeEventListener("pointerleave", this.onPointerLeave);
    this.controls.dispose();
    this.renderer.dispose();
    this.mountEl.remove();
  }
}

export function mountLandingDioramas(
  worldRoot: HTMLElement,
  sectionIds: DioramaId[],
  sectionAccents: string[],
): () => void {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sceneEls = worldRoot.querySelectorAll<HTMLElement>(".sw-stage > .sw-scene");
  if (!sceneEls.length) return () => {};

  const dioramas: SectionDiorama[] = [];
  sceneEls.forEach((el, i) => {
    if (i >= sectionIds.length) return;
    try {
      dioramas.push(new SectionDiorama(el, sectionIds[i], sectionAccents[i] || "#3d9a8b"));
    } catch {
      /* WebGL unavailable */
    }
  });

  if (!dioramas.length) return () => {};

  const hint = document.createElement("div");
  hint.className = "lp-diorama-hint";
  hint.textContent = "Hover layers · drag to orbit · scroll to explode";
  worldRoot.appendChild(hint);

  let ticking = false;
  const readProgress = () => {
    ticking = false;
    dioramas.forEach((d, i) => {
      const sceneEl = sceneEls[i];
      const op = parseFloat(sceneEl.style.opacity || "0");
      const img = sceneEl.querySelector<HTMLElement>(".sw-scene__still");
      let local = 0.5;
      if (img?.style.transform) {
        const m = img.style.transform.match(/scale\(([0-9.]+)\)/);
        if (m) local = Math.min(1, Math.max(0, (parseFloat(m[1]) - 1.03) / 0.14));
      }
      const isTop = parseInt(sceneEl.style.zIndex || "0", 10) >= 120;
      d.setState(local, op, isTop && op > 0.35);
    });
    hint.style.opacity = dioramas.some((d) => d.active) ? "1" : "0";
  };

  window.addEventListener(
    "scroll",
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(readProgress);
      }
    },
    { passive: true },
  );

  const onResize = () => dioramas.forEach((d) => d.resize());
  window.addEventListener("resize", onResize);

  let start = performance.now();
  const loop = (now: number) => {
    dioramas.forEach((d) => d.tick(now - start, reduce));
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  readProgress();

  return () => {
    window.removeEventListener("resize", onResize);
    hint.remove();
    dioramas.forEach((d) => d.dispose());
  };
}
