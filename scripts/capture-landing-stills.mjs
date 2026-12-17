#!/usr/bin/env node
/**
 * Capture landing chrome panels as 1920x1080 PNG stills for scroll-world dive clips.
 * Requires: npx playwright (uses bundled Chromium).
 */
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "public/landing/assets/stills");
const panels = ["vault", "graph", "mcp", "replay", "hero"];
const baseUrl = process.env.LANDING_CAPTURE_URL || "http://localhost:3456";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });

for (const id of panels) {
  await page.goto(`${baseUrl}/landing/still-capture.html?panel=${id}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  const el = page.locator(`#${id}`);
  await el.screenshot({ path: path.join(outDir, `${id}-capture.png`) });
  console.log(`✓ ${id}-capture.png`);
}

await browser.close();
console.log("Stills captured to public/landing/assets/stills/");
