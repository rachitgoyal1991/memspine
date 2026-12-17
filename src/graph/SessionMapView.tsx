import { useEffect, useRef } from "react";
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
  MeshLambertMaterial,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector2,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { Vector2 as V2 } from "three";
import {
  fileCenter,
  frameCameraToCity,
  playbackStateAtSeq,
  recentTransitionPaths,
  TOUCH_COLOR,
  type SessionMapData,
  type TouchKind,
} from "./sessionMapModel";

type SessionMapViewProps = {
  data: SessionMapData;
  playSeq: number;
  selectedPath: string | null;
  onSelectPath: (path: string | null) => void;
};

export function SessionMapView({
  data,
  playSeq,
  selectedPath,
  onSelectPath,
}: SessionMapViewProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef<{
    meshes: Map<string, Mesh>;
    edgesGroup: Group;
    transitionLine: LineSegments | null;
    renderer: WebGLRenderer;
    composer: EffectComposer;
    camera: PerspectiveCamera;
    controls: OrbitControls;
    frameId: number;
    fileByPath: Map<string, (typeof data.files)[0]>;
  } | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new Scene();
    scene.background = new Color(0x0b0f14);

    const camera = new PerspectiveCamera(
      50,
      mount.clientWidth / Math.max(mount.clientHeight, 1),
      0.1,
      2000,
    );
    camera.position.set(30, 40, 50);

    const renderer = new WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(20, 0, 20);

    scene.add(new AmbientLight(0x404060, 0.6));
    const dir = new DirectionalLight(0xc8d8f0, 1.1);
    dir.position.set(40, 80, 30);
    scene.add(dir);

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(
      new UnrealBloomPass(
        new V2(mount.clientWidth, mount.clientHeight),
        0.55,
        0.35,
        0.35,
      ),
    );

    const meshes = new Map<string, Mesh>();
    const fileByPath = new Map<string, (typeof data.files)[0]>();
    const root = new Group();
    const edgesGroup = new Group();

    for (const f of data.files) {
      fileByPath.set(f.path, f);
      const geo = new BoxGeometry(f.w, f.height, f.d);
      const mat = new MeshLambertMaterial({
        color: TOUCH_COLOR.none,
        emissive: new Color(0x2a3848),
        emissiveIntensity: 0.22,
      });
      const mesh = new Mesh(geo, mat);
      mesh.position.set(f.x + f.w / 2, f.height / 2, f.z + f.d / 2);
      mesh.userData = { path: f.path };
      root.add(mesh);
      meshes.set(f.path, mesh);

      if (f.ghost) {
        const edges = new LineSegments(
          new EdgesGeometry(geo),
          new LineBasicMaterial({
            color: 0x556677,
            transparent: true,
            opacity: 0.5,
          }),
        );
        edges.position.copy(mesh.position);
        edgesGroup.add(edges);
      }
    }
    scene.add(root);
    scene.add(edgesGroup);

    frameCameraToCity(camera, controls, data.files);

    let transitionLine: LineSegments | null = null;

    let frameId = 0;
    const animate = () => {
      frameId = requestAnimationFrame(animate);
      controls.update();
      composer.render();
    };
    animate();

    const raycaster = new Raycaster();
    const pointer = new Vector2();
    const onClick = (ev: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects([...meshes.values()]);
      onSelectPath(
        (hits[0]?.object.userData.path as string | undefined) ?? null,
      );
    };
    renderer.domElement.addEventListener("click", onClick);

    stateRef.current = {
      meshes,
      edgesGroup,
      transitionLine,
      renderer,
      composer,
      camera,
      controls,
      frameId,
      fileByPath,
    };

    let onResize = () => {
      const w = mount.clientWidth;
      const h = Math.max(mount.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);
    const ro = new ResizeObserver(() => onResize());
    ro.observe(mount);
    onResize();

    return () => {
      cancelAnimationFrame(frameId);
      ro.disconnect();
      window.removeEventListener("resize", onResize);
      renderer.domElement.removeEventListener("click", onClick);
      renderer.dispose();
      mount.removeChild(renderer.domElement);
      stateRef.current = null;
    };
  }, [data, onSelectPath]);

  useEffect(() => {
    const s = stateRef.current;
    if (!s) return;

    const { touchMap, visitCounts, activePaths } = playbackStateAtSeq(
      data.events,
      playSeq,
    );

    for (const f of data.files) {
      const mesh = s.meshes.get(f.path);
      if (!mesh) continue;
      const touch = touchMap.get(f.path) ?? "none";
      const color = TOUCH_COLOR[touch];
      const visits = visitCounts.get(f.path) ?? 0;
      const mat = mesh.material as MeshLambertMaterial;
      mat.color.setHex(color);
      if (touch === "none") {
        mat.emissive.setHex(0x2a3848);
        mat.emissiveIntensity = 0.22;
      } else {
        mat.emissive.setHex(color);
      }
      const baseGlow =
        touch === "none" ? 0.22 : touch === "edit" ? 0.45 : 0.28;
      const visitBoost = Math.min(visits * 0.08, 0.35);
      const pulse = activePaths.has(f.path) ? 0.25 : 0;
      mat.emissiveIntensity = baseGlow + visitBoost + pulse;
      const sel = f.path === selectedPath;
      mesh.scale.set(sel ? 1.1 : 1, sel ? 1.1 : 1, sel ? 1.1 : 1);
    }

    const pathChain = recentTransitionPaths(data.events, playSeq, 5);
    if (s.transitionLine) {
      s.edgesGroup.remove(s.transitionLine);
      s.transitionLine.geometry.dispose();
      (s.transitionLine.material as LineBasicMaterial).dispose();
      s.transitionLine = null;
    }
    const points: number[] = [];
    for (const p of pathChain) {
      const f = s.fileByPath.get(p);
      if (!f) continue;
      const [x, y, z] = fileCenter(f);
      points.push(x, y + 0.2, z);
    }
    if (points.length >= 2) {
      const geo = new BufferGeometry();
      geo.setAttribute("position", new Float32BufferAttribute(points, 3));
      const line = new LineSegments(
        geo,
        new LineBasicMaterial({
          color: 0x50c8b4,
          transparent: true,
          opacity: 0.65,
        }),
      );
      s.edgesGroup.add(line);
      s.transitionLine = line;
    }
  }, [data, playSeq, selectedPath]);

  return <div ref={mountRef} className="session-map-canvas" />;
}

export type { SessionMapData, TouchKind };
