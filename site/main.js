// Nav border on scroll
const nav = document.querySelector(".nav");
const onScroll = () => nav.classList.toggle("is-scrolled", window.scrollY > 8);
window.addEventListener("scroll", onScroll, { passive: true });
onScroll();

// Copy buttons
document.querySelectorAll(".copy").forEach((btn) => {
  btn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(btn.dataset.copy);
      btn.textContent = "Copied";
      btn.classList.add("is-done");
      setTimeout(() => {
        btn.textContent = "Copy";
        btn.classList.remove("is-done");
      }, 1600);
    } catch {
      btn.textContent = "Press ⌘C";
    }
  });
});

// Tabs (arrow keys supported)
const tabs = [...document.querySelectorAll('[role="tab"]')];
const select = (tab) => {
  tabs.forEach((t) => {
    const on = t === tab;
    t.setAttribute("aria-selected", String(on));
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
  });
  tab.focus();
};
tabs.forEach((tab, i) => {
  tab.addEventListener("click", () => select(tab));
  tab.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") select(tabs[(i + 1) % tabs.length]);
    if (e.key === "ArrowLeft") select(tabs[(i - 1 + tabs.length) % tabs.length]);
  });
});

// Reveal on scroll
if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches && "IntersectionObserver" in window) {
  const targets = document.querySelectorAll(".card, .step, .feature, .faq__list details, .tools");
  targets.forEach((el) => el.classList.add("reveal"));
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add("is-in");
          io.unobserve(e.target);
        }
      });
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
  );
  targets.forEach((el) => io.observe(el));
}

// Point the main download buttons at the visitor's OS.
(async () => {
  const B = "https://github.com/rachitgoyal1991/memspine/releases/download/v0.1.2/";
  const ua = navigator.userAgent || "";
  const plat = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "";
  const isMobile = /Android|iPhone|iPad|iPod/i.test(ua);
  if (isMobile) return;
  let os = /Win/i.test(plat) || /Windows/i.test(ua) ? "win" : /Mac/i.test(plat) ? "mac" : /Linux|X11|CrOS/i.test(plat + ua) ? "linux" : null;
  if (!os) return;

  // Chromium can tell us the CPU; other browsers cannot, so fall back to the common case.
  let arm = false;
  try {
    const h = await navigator.userAgentData?.getHighEntropyValues(["architecture"]);
    arm = h?.architecture === "arm";
  } catch {}

  const pick = {
    mac: { label: "Download for macOS", file: arm || !navigator.userAgentData ? "memspine_0.1.2_aarch64.dmg" : "memspine_0.1.2_x64.dmg" },
    win: { label: "Download for Windows", file: arm ? "memspine_0.1.2_arm64-setup.exe" : "memspine_0.1.2_x64-setup.exe" },
    linux: { label: "Download for Linux", file: arm ? "memspine_0.1.2_aarch64.AppImage" : "memspine_0.1.2_amd64.AppImage" },
  }[os];

  document.querySelectorAll("[data-dl]").forEach((a) => {
    a.href = B + pick.file;
    const label = a.querySelector("[data-dl-label]");
    if (label) label.textContent = pick.label;
    if (os !== "mac") a.querySelector("svg")?.remove();
  });
  document.querySelector('.dl-card[data-os="' + os + '"]')?.classList.add("is-yours");
})();
