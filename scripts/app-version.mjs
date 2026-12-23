// Keeps the desktop app version in sync across manifests, README.md, and site/.
// Usage:
//   node scripts/app-version.mjs --check        (default; exits 1 on mismatch)
//   node scripts/app-version.mjs --set 0.1.3    (updates manifests + download links)
import fs from "node:fs";

const DOWNLOAD_FILES = ["README.md", "site/index.html", "site/main.js"];
const VERSION_REF_RE =
  /(?:releases\/(?:download|tag)\/v|memspine[-_])(\d+\.\d+\.\d+)(?=[-_.\/"'\s`)]|$)/g;

const args = process.argv.slice(2);
const setIdx = args.indexOf("--set");
const mode = setIdx >= 0 ? "set" : "check";
const target = setIdx >= 0 ? args[setIdx + 1] : undefined;

if (mode === "set" && (!target || !/^\d+\.\d+\.\d+$/.test(target))) {
  console.error("Usage: node scripts/app-version.mjs [--check | --set X.Y.Z]");
  process.exit(1);
}

function readJson(path) {
  return JSON.parse(fs.readFileSync(path, "utf8"));
}

function readCargoVersion() {
  const cargo = fs.readFileSync("src-tauri/Cargo.toml", "utf8");
  const m = cargo.match(/^\[package\][\s\S]*?^version\s*=\s*"([^"]+)"/m);
  if (!m) throw new Error("Could not find [package] version in src-tauri/Cargo.toml");
  return m[1];
}

function check(expected) {
  let bad = 0;
  const manifestChecks = [
    ["package.json", readJson("package.json").version],
    ["src-tauri/tauri.conf.json", readJson("src-tauri/tauri.conf.json").version],
    ["src-tauri/Cargo.toml", readCargoVersion()],
  ];

  for (const [file, ver] of manifestChecks) {
    const ok = ver === expected;
    if (!ok) bad++;
    console.log(`${ok ? "ok   " : "FAIL "} ${file}: ${ver} (expected ${expected})`);
  }

  for (const file of DOWNLOAD_FILES) {
    const text = fs.readFileSync(file, "utf8");
    const found = new Set();
    for (const m of text.matchAll(VERSION_REF_RE)) found.add(m[1]);
    const mismatched = [...found].filter((v) => v !== expected);
    if (found.size === 0) {
      bad++;
      console.log(`FAIL  ${file}: no app version download references found`);
    } else if (mismatched.length > 0) {
      bad++;
      console.log(`FAIL  ${file}: found ${mismatched.join(", ")} (expected ${expected})`);
    } else {
      console.log(`ok    ${file}: all download references match ${expected}`);
    }
  }

  if (bad) {
    console.error(`\n${bad} file(s) out of sync. Run: node scripts/app-version.mjs --set ${expected}`);
    process.exit(1);
  }
}

function setVersion(next) {
  const current = readJson("src-tauri/tauri.conf.json").version;
  console.log(`Updating app version: ${current} -> ${next}`);

  // package.json
  const pkgText = fs.readFileSync("package.json", "utf8");
  fs.writeFileSync(
    "package.json",
    pkgText.replace(/^(\s*"version"\s*:\s*")[^"]+(")/m, `$1${next}$2`),
  );

  // src-tauri/tauri.conf.json
  const tauriText = fs.readFileSync("src-tauri/tauri.conf.json", "utf8");
  fs.writeFileSync(
    "src-tauri/tauri.conf.json",
    tauriText.replace(/^(\s*"version"\s*:\s*")[^"]+(")/m, `$1${next}$2`),
  );

  // src-tauri/Cargo.toml ([package] section only)
  const cargoText = fs.readFileSync("src-tauri/Cargo.toml", "utf8");
  fs.writeFileSync(
    "src-tauri/Cargo.toml",
    cargoText.replace(
      /(^\[package\][\s\S]*?^version\s*=\s*")[^"]+(")/m,
      `$1${next}$2`,
    ),
  );

  // README.md, site/index.html, site/main.js
  for (const file of DOWNLOAD_FILES) {
    const text = fs.readFileSync(file, "utf8");
    const updated = text.replace(VERSION_REF_RE, (full, ver) =>
      ver === current ? full.replace(ver, next) : full,
    );
    fs.writeFileSync(file, updated);
  }

  // Also update the hero pill label (`vX.Y.Z: ...`) if present in site/index.html
  const indexText = fs.readFileSync("site/index.html", "utf8");
  const escapedCurrent = current.replace(/\./g, "\\.");
  const pillUpdated = indexText
    .replace(new RegExp(`(<span class="pill__tag">New<\\/span>\\s*v)${escapedCurrent}(:)`, "g"), `$1${next}$2`)
    .replace(new RegExp(`(^\\s*v)${escapedCurrent}(\\s*·)`, "gm"), `$1${next}$2`);
  fs.writeFileSync("site/index.html", pillUpdated);

  console.log("\nUpdated manifests and download links. Next:");
  console.log("  - Update CHANGELOG.md and the site/index.html hero pill summary text");
  console.log("  - Run npm install --package-lock-only and cargo check --manifest-path src-tauri/Cargo.toml");
  console.log("  - Verify with: node scripts/app-version.mjs --check\n");
  check(next);
}

if (mode === "set") {
  setVersion(target);
} else {
  check(readJson("src-tauri/tauri.conf.json").version);
}
