// `tauri build` refuses to run when an npm package and its Rust crate differ in major.minor
// (for example @tauri-apps/api 2.13 with tauri 2.11). CI's unit tests never reach that step,
// so a bad `npm install` only showed up in the release build. This checks the lockfiles instead.
import fs from "node:fs";

const npm = JSON.parse(fs.readFileSync("package-lock.json", "utf8")).packages;
const cargo = fs.readFileSync("src-tauri/Cargo.lock", "utf8");

const crates = {};
for (const m of cargo.matchAll(/\[\[package\]\]\nname = "([^"]+)"\nversion = "([^"]+)"/g)) crates[m[1]] = m[2];

const minor = (v) => v.split(".").slice(0, 2).join(".");
const pairs = [["@tauri-apps/api", "tauri"]];
for (const key of Object.keys(npm)) {
  const m = key.match(/^node_modules\/@tauri-apps\/plugin-(.+)$/);
  if (m) pairs.push([`@tauri-apps/plugin-${m[1]}`, `tauri-plugin-${m[1]}`]);
}

let bad = 0;
for (const [pkg, crate] of pairs) {
  const js = npm[`node_modules/${pkg}`]?.version;
  const rs = crates[crate];
  if (!js || !rs) { console.log(`skip  ${pkg} / ${crate} (not in both lockfiles)`); continue; }
  const ok = minor(js) === minor(rs);
  if (!ok) bad++;
  console.log(`${ok ? "ok   " : "FAIL "} ${pkg} ${js}  <->  ${crate} ${rs}`);
}
if (bad) {
  console.error(`\n${bad} Tauri package pair(s) differ in major.minor. Pin the npm package with ~X.Y.Z to match the crate.`);
  process.exit(1);
}
