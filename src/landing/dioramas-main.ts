import { mountLandingDioramas, type DioramaId } from "./dioramas";

// Only the opening section gets a 3D diorama (the layer-stack hero). The other
// sections show real app captures (scrub clips), which dioramas would cover.
const SECTION_IDS: DioramaId[] = ["vault"];
const SECTION_ACCENTS = ["#3d9a8b"];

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
