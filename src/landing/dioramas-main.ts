import { mountLandingDioramas, type DioramaId } from "./dioramas";

const SECTION_IDS: DioramaId[] = ["vault", "graph", "mcp", "replay", "finale"];
const SECTION_ACCENTS = ["#3d9a8b", "#2a7a6e", "#3d9a8b", "#50c8b4", "#0f1419"];

function tryInit(retries = 0) {
  const world = document.getElementById("world");
  if (!world?.querySelector(".sw-scene")) {
    if (retries < 30) requestAnimationFrame(() => tryInit(retries + 1));
    return;
  }
  mountLandingDioramas(world, SECTION_IDS, SECTION_ACCENTS);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => tryInit());
} else {
  tryInit();
}
