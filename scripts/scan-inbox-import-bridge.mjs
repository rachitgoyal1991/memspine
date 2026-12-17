#!/usr/bin/env node
/**
 * P2b bridge helper — write claude-mem / CBM ADR export stubs into ~/MemspineVault/inbox-import/.
 * Run scan from memspine Adapters pane (or `scan_inbox_import_adapter` Tauri command) after export.
 *
 * Usage:
 *   node scripts/scan-inbox-import-bridge.mjs claude-mem "My observation" "claude-mem://obs/123"
 *   node scripts/scan-inbox-import-bridge.mjs cbm-adr "Graph scope ADR" "docs/adr/graph-v1.md" memspine
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const [source, title, linkPath, ...repoParts] = process.argv.slice(2);
const repos = repoParts.length ? repoParts : [];

if (!source || !title || !linkPath) {
  console.error(`Usage: node ${path.basename(process.argv[1])} <claude-mem|cbm-adr> "<title>" "<link-path>" [repos...]`);
  process.exit(1);
}

if (source !== "claude-mem" && source !== "cbm-adr") {
  console.error("source must be claude-mem or cbm-adr");
  process.exit(1);
}

const slug = title
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "")
  .slice(0, 48) || "stub";
const id = `${source}-${slug}`;
const vault = process.env.MEMSPINE_VAULT || path.join(os.homedir(), "MemspineVault");
const outDir = path.join(vault, "inbox-import");
fs.mkdirSync(outDir, { recursive: true });

const linkType = source === "cbm-adr" ? "adr" : "observation";
const reposYaml = repos.length ? `[${repos.join(", ")}]` : "[]";
const body =
  source === "cbm-adr"
    ? `\n## CBM ADR link\n\nSee \`${linkPath}\` in repo/CBM export.\n`
    : `\n## claude-mem observation\n\n_Ref:_ \`${linkPath}\`\n`;

const content = `---
id: ${id}
title: "${title.replace(/"/g, "'")}"
status: proposed
source: ${source}
repos: ${reposYaml}
links:
  - type: ${linkType}
    path: "${linkPath.replace(/"/g, "'")}"
---
${body}
`;

const dest = path.join(outDir, `${id}.md`);
fs.writeFileSync(dest, content, "utf8");
console.log(`Wrote ${dest}`);
console.log("Next: Adapters → Scan inbox-import (claude-mem / CBM)");
