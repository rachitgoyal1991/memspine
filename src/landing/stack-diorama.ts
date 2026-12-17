import * as THREE from "three";
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  Raycaster,
  Vector2,
} from "three";

export const STACK_LAYER_COUNT = 6;
export const STACK_TEXTURE = "/landing/assets/stack-layers.png";

/** Vertical crop bands (top→bottom in source art) mapped to slab index 5→0 */
const SLICE_BANDS = [
  { y0: 0.0, y1: 0.155 }, // shield (top)
  { y0: 0.155, y1: 0.31 },
  { y0: 0.31, y1: 0.465 },
  { y0: 0.465, y1: 0.62 },
  { y0: 0.62, y1: 0.775 },
  { y0: 0.775, y1: 1.0 }, // base (bottom)
];

const LAYER_LABELS = ["Locks", "Layout", "Schematic", "Components", "Grid", "Base"];

export type StackLayer = {
  mesh: Mesh;
  edges: LineSegments;
  pillar: LineSegments;
  baseY: number;
  label: string;
  currentY: number;
  hoverLift: number;
};

export type StackDiorama = Group & {
  userData: {
    isStack: true;
    layers: StackLayer[];
    hovered: number;
    explode: number;
    targetExplode: number;
    texturesReady: boolean;
  };
};

function chromaKeyCanvas(source: HTMLCanvasElement, threshold = 28): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = source.width;
  out.height = source.height;
  const ctx = out.getContext("2d")!;
  ctx.drawImage(source, 0, 0);
  const img = ctx.getImageData(0, 0, out.width, out.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i] < threshold && d[i + 1] < threshold && d[i + 2] < threshold) {
      d[i + 3] = 0;
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

function cropLayer(img: HTMLImageElement, bandIndex: number): CanvasTexture {
  const band = SLICE_BANDS[bandIndex];
  const sy = band.y0 * img.naturalHeight;
  const sh = (band.y1 - band.y0) * img.naturalHeight;
  const sw = img.naturalWidth;

  const canvas = document.createElement("canvas");
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, sy, sw, sh, 0, 0, sw, sh);

  const keyed = chromaKeyCanvas(canvas);
  const tex = new CanvasTexture(keyed);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  return tex;
}

function makeSlabSideMat(): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color: 0x9fd4f0,
    emissive: new Color(0x4a88c4),
    emissiveIntensity: 0.55,
    metalness: 0.35,
    roughness: 0.38,
  });
}

function makeEdgeLines(size: number, color: number): LineSegments {
  const h = size / 2;
  const y = 0;
  const pts = new Float32Array([
    -h, y, -h, h, y, -h,
    h, y, -h, h, y, h,
    h, y, h, -h, y, h,
    -h, y, h, -h, y, -h,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pts, 3));
  return new LineSegments(
    geo,
    new LineBasicMaterial({ color, transparent: true, opacity: 0.65 }),
  );
}

function makePillar(x: number, z: number, y0: number, y1: number, color: number): LineSegments {
  const pts = new Float32Array([x, y0, z, x, y1, z]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pts, 3));
  return new LineSegments(
    geo,
    new LineBasicMaterial({ color, transparent: true, opacity: 0.35 }),
  );
}

export function buildStackLayers(accent: number): StackDiorama {
  const root = new Group() as StackDiorama;
  root.name = "stack-layers";
  root.userData.isStack = true;
  root.userData.layers = [];
  root.userData.hovered = -1;
  root.userData.explode = 1.35;
  root.userData.targetExplode = 1.35;
  root.userData.texturesReady = false;
  root.rotation.y = Math.PI / 4;
  root.rotation.x = -0.08;

  const slabSize = 3.6;
  const slabThick = 0.11;
  const gap = 0.44;
  const sideMat = makeSlabSideMat();
  const edgeColor = accent;

  for (let i = 0; i < STACK_LAYER_COUNT; i++) {
    const slabIndex = STACK_LAYER_COUNT - 1 - i; // bottom=0 visually in 3D
    const bandIndex = i; // SLICE_BANDS top-first
    const label = LAYER_LABELS[i];

    const topMat = new MeshStandardMaterial({
      color: 0xffffff,
      emissive: new Color(0x3a7ab8),
      emissiveIntensity: 0.18,
      metalness: 0.12,
      roughness: 0.42,
      transparent: true,
    });

    const geo = new BoxGeometry(slabSize, slabThick, slabSize);
    const mesh = new Mesh(geo, [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]);
    mesh.userData.layerIndex = slabIndex;
    mesh.userData.bandIndex = bandIndex;

    const baseY = slabIndex * gap;
    mesh.position.y = baseY;

    const edges = makeEdgeLines(slabSize * 1.02, edgeColor);
    edges.visible = false;

    const pillar = makePillar(0, 0, 0, 0, edgeColor);
    pillar.visible = false;

    root.add(mesh, edges, pillar);
    root.userData.layers.push({
      mesh,
      edges,
      pillar,
      baseY,
      label,
      currentY: baseY,
      hoverLift: 0,
    });
  }

  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    root.userData.layers.forEach((layer, i) => {
      const bandIndex = STACK_LAYER_COUNT - 1 - i;
      const tex = cropLayer(img, bandIndex);
      const top = (layer.mesh.material as MeshStandardMaterial[])[2];
      top.map = tex;
      top.emissive = new Color(accent);
      top.emissiveIntensity = 0.14;
      top.needsUpdate = true;
      layer.edges.visible = true;
    });
    root.userData.texturesReady = true;
  };
  img.src = STACK_TEXTURE;

  return root;
}

export function updateStackLayers(
  root: StackDiorama,
  progress: number,
  time: number,
  active: boolean,
  reducedMotion: boolean,
  pointer: Vector2 | null,
  camera: THREE.Camera,
  accentColor: number,
): number {
  const layers = root.userData.layers;
  const targetExplode = 0.72 + (1 - progress) * 0.95;
  root.userData.targetExplode = targetExplode;
  root.userData.explode += (targetExplode - root.userData.explode) * 0.08;

  const explode = root.userData.explode;
  let hovered = -1;

  if (active && pointer && root.userData.texturesReady) {
    const ray = new Raycaster();
    ray.setFromCamera(pointer, camera);
    const hits = ray.intersectObjects(
      layers.map((l) => l.mesh),
      false,
    );
    if (hits.length) hovered = hits[0].object.userData.layerIndex as number;
  }
  root.userData.hovered = hovered;

  layers.forEach((layer, i) => {
    const idx = layer.mesh.userData.layerIndex as number;
    const isHovered = idx === hovered;
    const targetLift = isHovered ? 0.22 : 0;
    layer.hoverLift += (targetLift - layer.hoverLift) * 0.12;

    let y = layer.baseY * explode + layer.hoverLift;
    if (!reducedMotion && active) {
      y += Math.sin(time * 0.001 + idx * 0.55) * 0.018;
    }

    layer.currentY += (y - layer.currentY) * 0.14;
    layer.mesh.position.y = layer.currentY;

    const top = (layer.mesh.material as MeshStandardMaterial[])[2];
    top.emissiveIntensity = isHovered ? 0.55 : 0.14 + (active ? 0.06 : 0);
    layer.mesh.scale.setScalar(isHovered ? 1.04 : 1);

    layer.edges.position.set(0, layer.currentY + 0.055, 0);
    const edgeMat = layer.edges.material as LineBasicMaterial;
    edgeMat.opacity = isHovered ? 0.95 : 0.5;
    edgeMat.color.setHex(isHovered ? 0x88ddff : accentColor);

    // Pillars to layer below when exploded
    if (i > 0 && explode > 0.9) {
      const below = layers[i - 1];
      layer.pillar.visible = true;
      const pos = layer.mesh.position;
      const geo = layer.pillar.geometry as THREE.BufferGeometry;
      const arr = geo.attributes.position.array as Float32Array;
      arr[1] = below.currentY + 0.11;
      arr[4] = pos.y - 0.055;
      geo.attributes.position.needsUpdate = true;
      (layer.pillar.material as LineBasicMaterial).opacity = Math.min(0.45, (explode - 0.85) * 2);
    } else {
      layer.pillar.visible = false;
    }
  });

  return hovered;
}

export function stackCameraBase(): THREE.Vector3 {
  return new THREE.Vector3(4.2, 5.2, 4.2);
}

export function stackCameraTarget(): THREE.Vector3 {
  return new THREE.Vector3(0, 1.15, 0);
}

export function stackBloomSettings(): { strength: number; radius: number; threshold: number } {
  return { strength: 0.62, radius: 0.42, threshold: 0.22 };
}
