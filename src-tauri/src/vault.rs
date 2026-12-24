use include_dir::{include_dir, Dir};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};

static SEED_DIR: Dir<'_> = include_dir!("$CARGO_MANIFEST_DIR/seeds");

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct DecisionLockSummary {
    pub id: String,
    pub title: String,
    pub status: String,
    pub repos: Vec<String>,
    pub path: String,
    pub snippet: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct DecisionLockDetail {
    pub id: String,
    pub title: String,
    pub status: String,
    pub repos: Vec<String>,
    #[serde(default)]
    pub supersedes: Vec<String>,
    pub body: String,
    pub path: String,
    pub raw: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct GraphNode {
    pub id: String,
    pub title: String,
    pub kind: String,
    pub status: String,
    pub path: String,
    #[serde(default)]
    pub repos: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
pub struct VaultSettings {
    pub vault_root: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
pub struct NoteSummary {
    pub id: String,
    pub title: String,
    pub path: String,
    pub snippet: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct NoteDetail {
    pub id: String,
    pub title: String,
    pub body: String,
    pub path: String,
    pub raw: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct RepoSummary {
    pub name: String,
    pub path: String,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
struct AdapterState {
    #[serde(default)]
    agents_md: HashMap<String, String>,
    #[serde(default)]
    transcripts_last_scan: u64,
    #[serde(default)]
    inbox_import: HashMap<String, String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct GraphEdge {
    pub from: String,
    pub to: String,
    pub kind: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct VaultGraph {
    pub nodes: Vec<GraphNode>,
    pub edges: Vec<GraphEdge>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct InboxItem {
    pub id: String,
    pub title: String,
    pub source: String,
    pub path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub replay_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub repo_path: Option<String>,
}

pub fn default_vault_root() -> PathBuf {
    dirs::home_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("MemspineVault")
}

fn app_settings_path() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| dirs::home_dir().unwrap_or_else(|| PathBuf::from(".")))
        .join("memspine")
        .join("settings.json")
}

pub fn read_app_settings() -> Result<VaultSettings, String> {
    let path = app_settings_path();
    if !path.exists() {
        return Ok(VaultSettings::default());
    }
    let raw = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    serde_json::from_str(&raw).map_err(|e| e.to_string())
}

pub fn write_app_settings(settings: &VaultSettings) -> Result<(), String> {
    let path = app_settings_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    fs::write(&path, json).map_err(|e| e.to_string())
}

pub fn resolve_vault_root() -> PathBuf {
    if let Ok(p) = std::env::var("MEMSPINE_VAULT") {
        if !p.trim().is_empty() {
            return PathBuf::from(p);
        }
    }
    if let Ok(s) = read_app_settings() {
        if let Some(root) = s.vault_root {
            if !root.trim().is_empty() {
                return PathBuf::from(root);
            }
        }
    }
    default_vault_root()
}

/// Expand a leading `~` (alone or as `~/...`) to the home directory.
fn expand_path(path: &str) -> Result<PathBuf, String> {
    let path = path.trim();
    if path == "~" {
        return dirs::home_dir().ok_or_else(|| "no home dir".to_string());
    }
    if let Some(rest) = path.strip_prefix("~/") {
        return Ok(dirs::home_dir().ok_or("no home dir")?.join(rest));
    }
    Ok(PathBuf::from(path))
}

#[derive(Debug, Serialize, Clone, PartialEq, Eq)]
pub struct FolderCheck {
    pub path: String,
    pub exists: bool,
    /// Already has a `locks/` folder, so it is (or was) a memspine vault.
    pub is_vault: bool,
    /// Visible entries in the folder (hidden files such as .DS_Store are ignored).
    pub entries: usize,
}

/// Describe a folder before it is adopted as the vault. Read-only: creates nothing.
pub fn inspect_vault_folder(path: &str) -> Result<FolderCheck, String> {
    if path.trim().is_empty() {
        return Err("choose a folder first".into());
    }
    let dir = expand_path(path)?;
    let shown = dir.display().to_string();
    if !dir.exists() {
        return Ok(FolderCheck { path: shown, exists: false, is_vault: false, entries: 0 });
    }
    if !dir.is_dir() {
        return Err(format!("{shown} is a file, not a folder"));
    }
    let entries = fs::read_dir(&dir)
        .map_err(|e| format!("cannot read {shown}: {e}"))?
        .filter_map(Result::ok)
        .filter(|e| !e.file_name().to_string_lossy().starts_with('.'))
        .count();
    Ok(FolderCheck { path: shown, exists: true, is_vault: dir.join("locks").is_dir(), entries })
}

/// The MEMSPINE_VAULT value, if set. It beats the in-app setting, so the UI says so.
pub fn env_vault_override() -> Option<String> {
    std::env::var("MEMSPINE_VAULT")
        .ok()
        .filter(|p| !p.trim().is_empty())
}

pub fn set_vault_root(path: &str) -> Result<String, String> {
    let expanded = expand_path(path)?;
    ensure_vault(&expanded)?;
    write_app_settings(&VaultSettings {
        vault_root: Some(expanded.display().to_string()),
    })?;
    Ok(expanded.display().to_string())
}

pub fn get_vault_settings() -> Result<VaultSettings, String> {
    read_app_settings()
}

fn memspine_meta_dir(root: &Path) -> PathBuf {
    root.join(".memspine")
}

fn adapter_state_path(root: &Path) -> PathBuf {
    memspine_meta_dir(root).join("adapter-state.json")
}

fn read_adapter_state(root: &Path) -> Result<AdapterState, String> {
    let path = adapter_state_path(root);
    if !path.exists() {
        return Ok(AdapterState::default());
    }
    let raw = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    serde_json::from_str(&raw).map_err(|e| e.to_string())
}

fn write_adapter_state(root: &Path, state: &AdapterState) -> Result<(), String> {
    let dir = memspine_meta_dir(root);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let json = serde_json::to_string_pretty(state).map_err(|e| e.to_string())?;
    fs::write(adapter_state_path(root), json).map_err(|e| e.to_string())
}

fn hash_str(s: &str) -> String {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    s.hash(&mut h);
    format!("{:x}", h.finish())
}

pub fn ensure_vault(root: &Path) -> Result<(), String> {
    for sub in ["locks", "notes", "repos", "inbox", "inbox/archive", "inbox-import"] {
        let p = root.join(sub);
        fs::create_dir_all(&p).map_err(|e| format!("mkdir {}: {e}", p.display()))?;
    }
    fs::create_dir_all(memspine_meta_dir(root)).map_err(|e| e.to_string())?;

    let readme = root.join("README.md");
    if !readme.exists() {
        fs::write(
            &readme,
            "# MemspineVault\n\nObsidian-compatible vault for memspine.\n\n- `locks/` — decision locks (authoritative)\n- `notes/` — free notes\n- `repos/` — per-repo overlays\n- `inbox/` — promotions pending review\n",
        )
        .map_err(|e| e.to_string())?;
    }

    seed_samples_once(root)?;
    let _ = rebuild_graph(root)?;
    Ok(())
}

/// Sample content (welcome lock and note, bundled sample locks). Only called for a new vault.
fn write_samples(root: &Path) -> Result<(), String> {
    let sample = root.join("locks").join("welcome.md");
    if !sample.exists() {
        fs::write(
            &sample,
            r#"---
id: welcome
title: Welcome to memspine
status: locked
repos: []
supersedes: []
tags: [meta]
created: 2026-07-28
updated: 2026-07-28
---

## Decision

memspine is the local decision OS: vault for locks/notes, CBM for code/ADRs, adapters promote from existing agent stores.

## Why

Scattered memory (AGENTS.md, grill JSON, claude-mem, transcripts) needs one pane and one forced read path — not a seventh dump.

## Related

See seeded sample locks after first launch (upsert-by-id).
"#,
        )
        .map_err(|e| e.to_string())?;
    }

    let welcome_note = root.join("notes").join("welcome-note.md");
    if !welcome_note.exists() {
        fs::write(
            &welcome_note,
            r#"---
id: welcome-note
title: Welcome note
tags: [meta]
created: 2026-08-01
---

Free notes live here. Link to locks with wikilinks, e.g. [[welcome]].

Prefer **locks** for durable decisions; use notes for scratch context and repo-adjacent thoughts.
"#,
        )
        .map_err(|e| e.to_string())?;
    }

    let memspine_repo = root.join("repos").join("memspine");
    fs::create_dir_all(&memspine_repo).map_err(|e| e.to_string())?;
    let repo_readme = memspine_repo.join("README.md");
    if !repo_readme.exists() {
        fs::write(
            &repo_readme,
            r#"---
title: memspine repo overlay
tags: [meta]
---

Per-repo overlays under `repos/<name>/` — local context that is not a decision lock.

See product locks: [[memspine-graph-v1-scope]], [[memspine-vault-capture-v2]].
"#,
        )
        .map_err(|e| e.to_string())?;
    }

    // ponytail: seed bundled sample locks — upsert by id, never overwrite
    seed_bundled_locks(root)?;
    Ok(())
}

/// Add the sample content exactly once, when a vault is first set up. `ensure_vault` runs
/// before almost every command, so without this marker a sample lock the user deleted
/// (the welcome note tells them to) came back on the next click.
fn seed_samples_once(root: &Path) -> Result<(), String> {
    let marker = memspine_meta_dir(root).join("samples-seeded");
    if marker.exists() {
        return Ok(());
    }
    // A vault that already holds locks (an existing user's, or a folder that was set up
    // before this marker existed) is left alone and just gets the marker.
    let has_locks = fs::read_dir(root.join("locks"))
        .map(|d| {
            d.filter_map(Result::ok)
                .any(|e| e.path().extension().is_some_and(|x| x == "md"))
        })
        .unwrap_or(false);
    if !has_locks {
        write_samples(root)?;
    }
    fs::write(&marker, "sample locks are added once, when a vault is first set up\n")
        .map_err(|e| e.to_string())
}

fn seed_bundled_locks(root: &Path) -> Result<(), String> {
    // Upsert-by-filename from embedded `seeds/` (compile-time include_dir).
    // Never overwrite an existing vault lock file.
    let locks = root.join("locks");
    for file in SEED_DIR.files() {
        let name = file
            .path()
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("");
        if !name.ends_with(".md") {
            continue;
        }
        let dest = locks.join(name);
        if dest.exists() {
            continue;
        }
        let content = file
            .contents_utf8()
            .ok_or_else(|| format!("seed {name} is not utf-8"))?;
        fs::write(&dest, content).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Line range of a top-level frontmatter key: its own line plus continuation lines
/// (indented text, or `- item` list entries, which YAML also allows unindented).
fn field_extent(lines: &[&str], key: &str) -> Option<(usize, usize)> {
    let start = lines
        .iter()
        .position(|l| l.strip_prefix(key).is_some_and(|r| r.starts_with(':')))?;
    let more = lines[start + 1..]
        .iter()
        .take_while(|l| l.starts_with([' ', '\t', ']']) || l.starts_with("- ") || **l == "-")
        .count();
    Some((start, start + 1 + more))
}

/// Drop a trailing ` # comment`, then surrounding quotes. A `#` inside quotes is kept.
fn yaml_scalar(raw: &str) -> &str {
    let v = raw.trim();
    for q in ['"', '\''] {
        if v.starts_with(q) {
            if let Some(end) = v.rfind(q).filter(|e| *e > 0) {
                let rest = v[end + 1..].trim_start();
                if rest.is_empty() || rest.starts_with('#') {
                    return &v[1..end];
                }
            }
        }
    }
    strip_comment(v).trim_matches('"')
}

fn strip_comment(v: &str) -> &str {
    if v.starts_with('#') {
        return "";
    }
    let cut = v.find(" #").into_iter().chain(v.find("\t#")).min();
    v[..cut.unwrap_or(v.len())].trim()
}

/// A scalar frontmatter value; `None` when the key is missing or empty.
fn parse_frontmatter_field<'a>(front: &'a str, key: &str) -> Option<&'a str> {
    let lines: Vec<&str> = front.lines().collect();
    let (start, _) = field_extent(&lines, key)?;
    Some(yaml_scalar(&lines[start][key.len() + 1..])).filter(|v| !v.is_empty())
}

/// Lowercased `status:`, so a hand-typed `Locked` is still a locked decision.
fn parse_status(front: &str) -> String {
    parse_frontmatter_field(front, "status")
        .unwrap_or("proposed")
        .to_lowercase()
}

fn parse_repos(front: &str) -> Vec<String> {
    parse_id_list(front, "repos")
}

fn parse_supersedes(front: &str) -> Vec<String> {
    parse_id_list(front, "supersedes")
}

/// Reads `[a, "b"]` (also wrapped over lines), `- a` lists as Obsidian writes them, and a bare
/// single value. Obsidian links (`"[[a]]"`, `"[[a|label]]"`) become the id.
fn parse_id_list(front: &str, key: &str) -> Vec<String> {
    let lines: Vec<&str> = front.lines().collect();
    let Some((start, end)) = field_extent(&lines, key) else {
        return vec![];
    };
    let head = strip_comment(lines[start][key.len() + 1..].trim());
    let more = &lines[start + 1..end];
    let flow: String;
    let items: Vec<&str> = if head.is_empty() && !more.iter().any(|l| l.trim().starts_with('[')) {
        more.iter().filter_map(|l| l.trim().strip_prefix('-')).collect()
    } else {
        flow = std::iter::once(head)
            .chain(more.iter().map(|l| strip_comment(l.trim())))
            .collect::<Vec<_>>()
            .join(" ");
        let f = flow.trim();
        let inner = f
            .strip_prefix('[')
            .and_then(|x| x.strip_suffix(']'))
            .unwrap_or(f);
        inner.split(',').collect()
    };
    items
        .into_iter()
        .map(|i| {
            let v = yaml_scalar(i);
            let v = v
                .strip_prefix("[[")
                .and_then(|x| x.strip_suffix("]]"))
                .map_or(v, |x| x.split('|').next().unwrap_or(x));
            v.trim().to_string()
        })
        .filter(|v| !v.is_empty())
        .collect()
}

/// Split into frontmatter and body, both with `\n` line endings. Accepts a BOM, CRLF files,
/// and a closing `---` on the last line. `None` when there is no complete frontmatter block.
fn split_frontmatter(raw: &str) -> Option<(String, String)> {
    let text = raw.trim_start_matches('\u{feff}').replace("\r\n", "\n");
    let mut pos = 0;
    let mut front_start = None;
    for line in text.split_inclusive('\n') {
        let fence = line.trim_end() == "---";
        match front_start {
            None if !fence => return None,
            None => front_start = Some(pos + line.len()),
            Some(start) if fence => {
                let front = text[start..pos].trim_end_matches('\n').to_string();
                return Some((front, text[pos + line.len()..].to_string()));
            }
            Some(_) => {}
        }
        pos += line.len();
    }
    None
}

fn split_markdown(raw: &str) -> (String, String) {
    split_frontmatter(raw).unwrap_or_else(|| {
        let text = raw.trim_start_matches('\u{feff}').replace("\r\n", "\n");
        (String::new(), text)
    })
}

/// A file that opens a `---` block and never closes it.
fn has_unclosed_frontmatter(raw: &str) -> bool {
    let first = raw.trim_start_matches('\u{feff}').lines().next();
    first.is_some_and(|l| l.trim_end() == "---") && split_frontmatter(raw).is_none()
}

/// Like `split_markdown`, for code that writes the file back. Refuses a file whose frontmatter
/// is never closed: adding a second block on top would hide the original one.
fn split_for_edit(raw: &str) -> Result<(String, String), String> {
    if has_unclosed_frontmatter(raw) {
        return Err("the frontmatter has no closing --- line; fix the file, then try again".into());
    }
    Ok(split_markdown(raw))
}

/// Put frontmatter and body back together, keeping the original file's line endings.
fn join_markdown(original: &str, front: &str, body: &str) -> String {
    with_line_endings_of(original, format!("---\n{front}\n---\n{body}"))
}

fn with_line_endings_of(original: &str, text: String) -> String {
    if original.contains("\r\n") {
        text.replace('\n', "\r\n")
    } else {
        text
    }
}

/// Write through a temp file and rename, so a crash cannot leave a half-written file.
fn write_atomic(path: &Path, content: &str) -> Result<(), String> {
    let tmp = path.with_extension("md.tmp");
    fs::write(&tmp, content).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        e.to_string()
    })
}

/// Resolve a path the UI sent and require a markdown file inside one of the vault's `subdirs`.
/// Links and `..` are resolved first, so neither can lead outside.
pub fn checked_vault_path(root: &Path, path: &str, subdirs: &[&str]) -> Result<PathBuf, String> {
    let canon = fs::canonicalize(path).map_err(|e| format!("cannot open {path}: {e}"))?;
    let inside = subdirs
        .iter()
        .filter_map(|d| fs::canonicalize(root.join(d)).ok())
        .any(|d| canon.starts_with(d));
    if !inside || canon.extension().and_then(|e| e.to_str()) != Some("md") {
        return Err(format!(
            "path must be a markdown file under the vault's {}/ folder",
            subdirs.join("/, ")
        ));
    }
    Ok(canon)
}

/// Whether an id from a file can be used as a file name: one path segment, valid on every OS.
fn is_safe_file_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 200
        && !id.starts_with('.')
        && !id.chars().any(|c| c.is_control() || r#"/\:*?"<>|"#.contains(c))
}

/// Every readable `.md` file in a folder, plus one message per file that could not be read,
/// so one bad file never hides the rest.
fn read_md_dir(dir: &Path) -> Result<(Vec<(PathBuf, String)>, Vec<String>), String> {
    let mut files = vec![];
    let mut problems = vec![];
    if !dir.exists() {
        return Ok((files, problems));
    }
    for entry in fs::read_dir(dir).map_err(|e| format!("cannot read {}: {e}", dir.display()))? {
        let path = match entry {
            Ok(e) => e.path(),
            Err(e) => {
                problems.push(format!("{}: {e}", dir.display()));
                continue;
            }
        };
        if path.extension().and_then(|e| e.to_str()) != Some("md") || path.is_dir() {
            continue;
        }
        match fs::read_to_string(&path) {
            Ok(raw) => files.push((path, raw)),
            Err(e) => problems.push(format!("{}: {}", file_label(&path), read_error(&e))),
        }
    }
    Ok((files, problems))
}

/// `locks/a.md` for a file in the vault: enough to find it without the whole path.
fn file_label(path: &Path) -> String {
    let name = |p: Option<&std::ffi::OsStr>| p.unwrap_or_default().to_string_lossy().to_string();
    format!("{}/{}", name(path.parent().and_then(|p| p.file_name())), name(path.file_name()))
}

fn read_error(e: &std::io::Error) -> String {
    if e.kind() == std::io::ErrorKind::InvalidData {
        "not UTF-8 text; re-save it as UTF-8".into()
    } else {
        e.to_string()
    }
}

/// Files the app has to skip or cannot fully understand, for the UI to show.
pub fn vault_problems(root: &Path) -> Vec<String> {
    let mut out = vec![];
    for sub in ["locks", "notes", "inbox"] {
        match read_md_dir(&root.join(sub)) {
            Err(e) => out.push(e),
            Ok((files, problems)) => {
                out.extend(problems);
                for (path, raw) in files {
                    let label = file_label(&path);
                    if has_unclosed_frontmatter(&raw) {
                        out.push(format!("{label}: the frontmatter has no closing --- line"));
                    } else if split_frontmatter(&split_markdown(&raw).1)
                        .is_some_and(|(front, _)| parse_frontmatter_field(&front, "id").is_some())
                    {
                        // Left behind by versions that could not read CRLF files.
                        out.push(format!(
                            "{label}: has two frontmatter blocks, and only the first is used; merge them by hand"
                        ));
                    }
                }
            }
        }
    }
    out.sort();
    out
}

fn lock_from_raw(path: &Path, raw: &str) -> DecisionLockSummary {
    let (front, _) = split_markdown(raw);
    let id = parse_frontmatter_field(&front, "id")
        .map(|s| s.to_string())
        .unwrap_or_else(|| {
            path.file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("unknown")
                .to_string()
        });
    let title = parse_frontmatter_field(&front, "title")
        .map(|s| s.to_string())
        .unwrap_or_else(|| id.clone());
    let status = parse_status(&front);
    DecisionLockSummary {
        id,
        title,
        status,
        repos: parse_repos(&front),
        path: path.display().to_string(),
        snippet: None,
    }
}

pub fn list_locks(root: &Path) -> Result<Vec<DecisionLockSummary>, String> {
    let (files, _) = read_md_dir(&root.join("locks"))?;
    let mut out: Vec<_> = files.iter().map(|(p, raw)| lock_from_raw(p, raw)).collect();
    out.sort_by(|a, b| a.title.cmp(&b.title));
    Ok(out)
}

pub fn list_locks_for_repo(root: &Path, repo_name: &str) -> Result<Vec<DecisionLockSummary>, String> {
    Ok(list_locks(root)?
        .into_iter()
        .filter(|lock| lock.repos.iter().any(|r| r == repo_name))
        .collect())
}

pub fn read_lock(path: &str) -> Result<DecisionLockDetail, String> {
    let path = PathBuf::from(path);
    let raw = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let (front, body) = split_markdown(&raw);
    let id = parse_frontmatter_field(&front, "id")
        .map(|s| s.to_string())
        .unwrap_or_else(|| {
            path.file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("unknown")
                .to_string()
        });
    let title = parse_frontmatter_field(&front, "title")
        .map(|s| s.to_string())
        .unwrap_or_else(|| id.clone());
    let status = parse_status(&front);
    Ok(DecisionLockDetail {
        id,
        title,
        status,
        repos: parse_repos(&front),
        supersedes: parse_supersedes(&front),
        body,
        path: path.display().to_string(),
        raw,
    })
}

pub fn update_lock_supersedes(
    root: &Path,
    path: &str,
    supersedes: Vec<String>,
) -> Result<DecisionLockDetail, String> {
    let path_buf = checked_vault_path(root, path, &["locks"])?;
    let raw = fs::read_to_string(&path_buf).map_err(|e| e.to_string())?;
    let (front, body) = split_for_edit(&raw)?;
    let id = parse_frontmatter_field(&front, "id")
        .map(|s| s.to_string())
        .unwrap_or_else(|| {
            path_buf
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("unknown")
                .to_string()
        });
    if supersedes.iter().any(|s| s == &id) {
        return Err("lock cannot supersede itself".into());
    }
    let cleaned: Vec<String> = supersedes
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    let value = if cleaned.is_empty() {
        "[]".to_string()
    } else {
        format!(
            "[{}]",
            cleaned
                .iter()
                .map(|s| format!("\"{s}\""))
                .collect::<Vec<_>>()
                .join(", ")
        )
    };
    let new_front = set_frontmatter_field(&front, "supersedes", &value);
    write_atomic(&path_buf, &join_markdown(&raw, &new_front, &body))?;
    read_lock(path)
}

pub fn list_notes(root: &Path) -> Result<Vec<NoteSummary>, String> {
    let mut out = vec![];
    for (path, raw) in read_md_dir(&root.join("notes"))?.0 {
        let (front, body) = split_markdown(&raw);
        let id = parse_frontmatter_field(&front, "id")
            .map(|s| s.to_string())
            .unwrap_or_else(|| {
                path.file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("unknown")
                    .to_string()
            });
        let title = parse_frontmatter_field(&front, "title")
            .map(|s| s.to_string())
            .unwrap_or_else(|| id.clone());
        out.push(NoteSummary {
            id,
            title,
            path: path.display().to_string(),
            snippet: Some(body.chars().take(120).collect::<String>().trim().to_string()),
        });
    }
    out.sort_by(|a, b| a.title.cmp(&b.title));
    Ok(out)
}

pub fn read_note(path: &str) -> Result<NoteDetail, String> {
    let path = PathBuf::from(path);
    let raw = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let (front, body) = split_markdown(&raw);
    let id = parse_frontmatter_field(&front, "id")
        .map(|s| s.to_string())
        .unwrap_or_else(|| {
            path.file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("unknown")
                .to_string()
        });
    let title = parse_frontmatter_field(&front, "title")
        .map(|s| s.to_string())
        .unwrap_or_else(|| id.clone());
    Ok(NoteDetail {
        id,
        title,
        body,
        path: path.display().to_string(),
        raw,
    })
}

pub fn update_lock_status(
    root: &Path,
    path: &str,
    status: &str,
) -> Result<DecisionLockDetail, String> {
    match status {
        "proposed" | "locked" | "superseded" => {}
        _ => return Err(format!("invalid status: {status}")),
    }
    let path_buf = checked_vault_path(root, path, &["locks"])?;
    let raw = fs::read_to_string(&path_buf).map_err(|e| e.to_string())?;
    let (front, body) = split_for_edit(&raw)?;
    let new_front = set_frontmatter_field(&front, "status", status);
    write_atomic(&path_buf, &join_markdown(&raw, &new_front, &body))?;
    read_lock(path)
}

fn collect_repo_names_from_locks(root: &Path) -> Result<HashSet<String>, String> {
    let mut names = HashSet::new();
    for lock in list_locks(root)? {
        for repo in lock.repos {
            if !repo.is_empty() {
                names.insert(repo);
            }
        }
    }
    Ok(names)
}

pub fn list_repos(root: &Path) -> Result<Vec<RepoSummary>, String> {
    let repos_dir = root.join("repos");
    let mut names = HashSet::new();

    if repos_dir.is_dir() {
        for entry in fs::read_dir(&repos_dir).map_err(|e| e.to_string())? {
            let entry = entry.map_err(|e| e.to_string())?;
            if !entry.file_type().map_err(|e| e.to_string())?.is_dir() {
                continue;
            }
            let name = entry
                .file_name()
                .to_str()
                .unwrap_or("unknown")
                .to_string();
            names.insert(name);
        }
    }

    names.extend(collect_repo_names_from_locks(root)?);

    let mut out: Vec<RepoSummary> = names
        .into_iter()
        .map(|name| RepoSummary {
            name: name.clone(),
            path: repos_dir.join(&name).display().to_string(),
        })
        .collect();
    out.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(out)
}

pub fn list_repo_files(root: &Path, repo_name: &str) -> Result<Vec<NoteSummary>, String> {
    // A tag such as `acme/api` has no overlay folder, and must not be used as a path.
    if !is_safe_file_id(repo_name) {
        return Ok(vec![]);
    }
    let repo_dir = root.join("repos").join(repo_name);
    if !repo_dir.is_dir() {
        return Ok(vec![]);
    }
    let mut out = vec![];
    for entry in fs::read_dir(&repo_dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("md") {
            continue;
        }
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("unknown")
            .to_string();
        out.push(NoteSummary {
            id: stem.clone(),
            title: stem,
            path: path.display().to_string(),
            snippet: None,
        });
    }
    out.sort_by(|a, b| a.title.cmp(&b.title));
    Ok(out)
}

pub fn read_repo_overlay(path: &str) -> Result<NoteDetail, String> {
    let path_buf = PathBuf::from(path);
    let raw = fs::read_to_string(&path_buf).map_err(|e| e.to_string())?;
    let (front, body) = split_markdown(&raw);
    let id = path_buf
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("unknown")
        .to_string();
    let title = parse_frontmatter_field(&front, "title")
        .map(|s| s.to_string())
        .unwrap_or_else(|| id.clone());
    Ok(NoteDetail {
        id,
        title,
        body,
        path: path_buf.display().to_string(),
        raw,
    })
}

/// Full-text search over lock title/id/body (case-insensitive substring).
pub fn search_locks(root: &Path, query: &str) -> Result<Vec<DecisionLockSummary>, String> {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return list_locks(root);
    }
    let mut out = vec![];
    for mut lock in list_locks(root)? {
        let Ok(detail) = read_lock(&lock.path) else {
            continue;
        };
        let hay = format!(
            "{} {} {} {} {}",
            detail.id, detail.title, detail.status, detail.body, detail.repos.join(" ")
        )
        .to_lowercase();
        if hay.contains(&q) {
            let snippet: String = detail.body.chars().take(120).collect();
            lock.snippet = Some(snippet.trim().to_string());
            out.push(lock);
        }
    }
    Ok(out)
}

/// Full-text search over note title/id/body (case-insensitive substring).
pub fn search_notes(root: &Path, query: &str) -> Result<Vec<NoteSummary>, String> {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return list_notes(root);
    }
    let mut out = vec![];
    for mut note in list_notes(root)? {
        let Ok(detail) = read_note(&note.path) else {
            continue;
        };
        let hay = format!("{} {} {}", detail.id, detail.title, detail.body).to_lowercase();
        if hay.contains(&q) {
            note.snippet = Some(detail.body.chars().take(120).collect::<String>().trim().to_string());
            out.push(note);
        }
    }
    Ok(out)
}

fn extract_wikilinks(body: &str) -> Vec<String> {
    let mut ids = vec![];
    let mut rest = body;
    while let Some(start) = rest.find("[[") {
        let after = &rest[start + 2..];
        if let Some(end) = after.find("]]") {
            let inner = after[..end].trim();
            if !inner.is_empty() {
                ids.push(inner.split('|').next().unwrap_or(inner).trim().to_string());
            }
            rest = &after[end + 2..];
        } else {
            break;
        }
    }
    ids
}

fn path_relative_to_vault(root: &Path, absolute: &Path) -> String {
    absolute
        .strip_prefix(root)
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .unwrap_or_else(|_| {
            absolute
                .file_name()
                .and_then(|s| s.to_str())
                .map(|n| format!("locks/{n}"))
                .unwrap_or_else(|| absolute.display().to_string())
        })
}

pub fn rebuild_graph(root: &Path) -> Result<VaultGraph, String> {
    let locks = list_locks(root)?;
    let notes = list_notes(root)?;
    let lock_id_set: HashSet<String> = locks.iter().map(|l| l.id.clone()).collect();
    let mut nodes = vec![];
    let mut edges = vec![];
    let mut seen = HashSet::new();

    for lock in &locks {
        let Ok(detail) = read_lock(&lock.path) else {
            continue;
        };
        let (front, _) = split_markdown(&detail.raw);
        let rel = path_relative_to_vault(root, Path::new(&lock.path));
        nodes.push(GraphNode {
            id: lock.id.clone(),
            title: lock.title.clone(),
            kind: "lock".into(),
            status: lock.status.clone(),
            path: rel,
            repos: parse_repos(&front),
        });
        for target in extract_wikilinks(&detail.body) {
            if lock_id_set.contains(&target) {
                let key = format!("{}->{}:wikilink", lock.id, target);
                if seen.insert(key) {
                    edges.push(GraphEdge {
                        from: lock.id.clone(),
                        to: target,
                        kind: "wikilink".into(),
                    });
                }
            }
        }
        for target in parse_supersedes(&front) {
            if lock_id_set.contains(&target) {
                let key = format!("{}->{}:supersedes", lock.id, target);
                if seen.insert(key) {
                    edges.push(GraphEdge {
                        from: lock.id.clone(),
                        to: target,
                        kind: "supersedes".into(),
                    });
                }
            }
        }
    }

    for note in &notes {
        let Ok(detail) = read_note(&note.path) else {
            continue;
        };
        let rel = path_relative_to_vault(root, Path::new(&note.path));
        nodes.push(GraphNode {
            id: note.id.clone(),
            title: note.title.clone(),
            kind: "note".into(),
            status: "n/a".into(),
            path: rel,
            repos: vec![],
        });
        for target in extract_wikilinks(&detail.body) {
            if lock_id_set.contains(&target) {
                let key = format!("{}->{}:wikilink", note.id, target);
                if seen.insert(key) {
                    edges.push(GraphEdge {
                        from: note.id.clone(),
                        to: target,
                        kind: "wikilink".into(),
                    });
                }
            }
        }
    }

    let graph = VaultGraph { nodes, edges };
    let json = serde_json::to_string_pretty(&graph).map_err(|e| e.to_string())?;
    fs::write(root.join("graph.json"), json).map_err(|e| e.to_string())?;
    Ok(graph)
}

pub fn load_graph(root: &Path) -> Result<VaultGraph, String> {
    let path = root.join("graph.json");
    if !path.exists() {
        return rebuild_graph(root);
    }
    let raw = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    match serde_json::from_str(&raw) {
        Ok(g) => Ok(g),
        Err(_) => rebuild_graph(root),
    }
}

pub fn list_inbox(root: &Path) -> Result<Vec<InboxItem>, String> {
    let mut out = vec![];
    for (path, raw) in read_md_dir(&root.join("inbox"))?.0 {
        let (front, _) = split_markdown(&raw);
        let id = parse_frontmatter_field(&front, "id")
            .map(|s| s.to_string())
            .unwrap_or_else(|| {
                path.file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("unknown")
                    .to_string()
            });
        let title = parse_frontmatter_field(&front, "title")
            .map(|s| s.to_string())
            .unwrap_or_else(|| id.clone());
        let source = parse_frontmatter_field(&front, "source")
            .unwrap_or("unknown")
            .to_string();
        let replay_path = parse_frontmatter_field(&front, "transcript_path")
            .or_else(|| parse_frontmatter_field(&front, "session_path"))
            .map(|s| s.to_string());
        let repo_path = parse_frontmatter_field(&front, "repo_path").map(|s| s.to_string());
        out.push(InboxItem {
            id,
            title,
            source,
            path: path.display().to_string(),
            replay_path,
            repo_path,
        });
    }
    out.sort_by(|a, b| a.title.cmp(&b.title));
    Ok(out)
}

fn inbox_archive_dir(root: &Path) -> PathBuf {
    root.join("inbox").join("archive")
}

/// Replace a lock's markdown body, keeping its frontmatter and bumping `updated:`.
/// `expected_raw` is the file content the caller last read; if the file has changed since
/// (an agent, Obsidian or another window edited it) nothing is written.
pub fn update_lock_body(
    root: &Path,
    path: &str,
    expected_raw: &str,
    body: &str,
) -> Result<DecisionLockDetail, String> {
    let canon = checked_vault_path(root, path, &["locks"])?;

    let current = fs::read_to_string(&canon).map_err(|e| e.to_string())?;
    if current != expected_raw {
        return Err(
            "this lock changed on disk after you opened it; reopen it to see the latest, then edit again"
                .into(),
        );
    }

    let body = body.replace("\r\n", "\n");
    let body = body.trim();
    if body.is_empty() {
        return Err("the body cannot be empty".into());
    }

    split_for_edit(&current)?;
    let updated = match split_frontmatter(&current) {
        None => with_line_endings_of(&current, format!("{body}\n")),
        Some((front, _old_body)) => {
            let new_front = set_frontmatter_field(&front, "updated", &today_ymd());
            join_markdown(&current, &new_front, &format!("\n{body}\n"))
        }
    };

    write_atomic(&canon, &updated)?;
    let _ = rebuild_graph(root);
    read_lock(path)
}

fn lock_path_for_id(root: &Path, id: &str) -> PathBuf {
    root.join("locks").join(format!("{id}.md"))
}

/// Lowercase ASCII slug for lock ids: letters and digits, single dashes, at most 48 chars.
pub fn slugify(title: &str) -> String {
    let mut out = String::new();
    let mut dash = false;
    for c in title.chars() {
        if c.is_ascii_alphanumeric() {
            out.push(c.to_ascii_lowercase());
            dash = false;
        } else if !out.is_empty() && !dash {
            out.push('-');
            dash = true;
        }
    }
    let trimmed = out.trim_end_matches('-');
    let cut: String = trimmed.chars().take(48).collect();
    cut.trim_end_matches('-').to_string()
}

fn valid_lock_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 80
        && id.chars().next().map_or(false, |c| c.is_ascii_alphanumeric())
        && id
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

fn valid_repo_name(r: &str) -> bool {
    !r.is_empty()
        && r.len() <= 80
        && r.chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
}

/// Today's date (UTC) as YYYY-MM-DD, without a date crate.
fn today_ymd() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let days = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| (d.as_secs() / 86_400) as i64)
        .unwrap_or(0);
    // Howard Hinnant's civil-from-days algorithm.
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!("{y:04}-{m:02}-{d:02}")
}

/// Create `locks/<id>.md`. With no explicit id the id is `<slug of title>-v1` (or `-v2`,
/// `-v3`... if that is taken). An explicit id that already exists is an error: locks are
/// never overwritten here.
pub fn create_lock(
    root: &Path,
    title: &str,
    id: Option<&str>,
    status: &str,
    repos: &[String],
    body: &str,
) -> Result<DecisionLockDetail, String> {
    let title = title.split_whitespace().collect::<Vec<_>>().join(" ").replace('"', "'");
    if title.is_empty() {
        return Err("title is required".into());
    }
    match status {
        "proposed" | "locked" => {}
        _ => return Err(format!("new locks must be proposed or locked, not {status}")),
    }
    let mut clean_repos: Vec<String> = vec![];
    for r in repos {
        let r = r.trim();
        if r.is_empty() {
            continue;
        }
        if !valid_repo_name(r) {
            return Err(format!(
                "invalid repo name {r:?}: use letters, digits, dash, underscore or dot"
            ));
        }
        if !clean_repos.iter().any(|x| x == r) {
            clean_repos.push(r.to_string());
        }
    }

    let locks_dir = root.join("locks");
    fs::create_dir_all(&locks_dir).map_err(|e| e.to_string())?;

    let explicit = id.map(|s| s.trim()).filter(|s| !s.is_empty());
    let final_id = match explicit {
        Some(id) => {
            if !valid_lock_id(id) {
                return Err(format!(
                    "invalid id {id:?}: use lowercase letters, digits and dashes (e.g. api-pagination-v1)"
                ));
            }
            id.to_string()
        }
        None => {
            let slug = slugify(&title);
            if slug.is_empty() {
                return Err("could not derive an id from the title; enter one".into());
            }
            let mut v = 1;
            loop {
                let candidate = format!("{slug}-v{v}");
                if !lock_path_for_id(root, &candidate).exists() {
                    break candidate;
                }
                v += 1;
                if v > 999 {
                    return Err("too many locks with this title".into());
                }
            }
        }
    };

    let body = body.replace("\r\n", "\n");
    let body = if body.trim().is_empty() {
        "## Decision\n\n\n## Why\n\n".to_string()
    } else {
        let mut b = body.trim_end().to_string();
        b.push('\n');
        b
    };
    let date = today_ymd();
    let repos_yaml = clean_repos.join(", ");
    let raw = format!(
        "---\nid: {final_id}\ntitle: \"{title}\"\nstatus: {status}\nrepos: [{repos_yaml}]\nsupersedes: []\ntags: []\ncreated: {date}\nupdated: {date}\n---\n\n{body}"
    );

    let dest = lock_path_for_id(root, &final_id);
    {
        use std::io::Write;
        let mut f = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&dest)
            .map_err(|e| {
                if e.kind() == std::io::ErrorKind::AlreadyExists {
                    format!("a lock with id {final_id} already exists")
                } else {
                    e.to_string()
                }
            })?;
        f.write_all(raw.as_bytes()).map_err(|e| e.to_string())?;
    }
    let _ = rebuild_graph(root);
    read_lock(&dest.display().to_string())
}

/// Set a top-level key, replacing its whole old value (including a multi-line list).
fn set_frontmatter_field(front: &str, key: &str, value: &str) -> String {
    let mut lines: Vec<&str> = front.lines().collect();
    let new_line = format!("{key}: {value}");
    match field_extent(&lines, key) {
        Some((start, end)) => {
            lines.splice(start..end, [new_line.as_str()]);
        }
        None => lines.push(&new_line),
    }
    lines.join("\n")
}

fn has_frontmatter_field(front: &str, key: &str) -> bool {
    field_extent(&front.lines().collect::<Vec<_>>(), key).is_some()
}

fn archive_inbox_file(root: &Path, inbox_path: &Path, id: &str) -> Result<(), String> {
    let archive = inbox_archive_dir(root);
    fs::create_dir_all(&archive).map_err(|e| e.to_string())?;
    let dest = archive.join(format!("{id}.md"));
    if dest.exists() {
        fs::remove_file(&dest).map_err(|e| e.to_string())?;
    }
    fs::rename(inbox_path, &dest).map_err(|e| e.to_string())?;
    Ok(())
}

/// An item waiting directly in `inbox/`, not one that is already archived.
fn checked_inbox_path(root: &Path, inbox_path: &str) -> Result<PathBuf, String> {
    let path = checked_vault_path(root, inbox_path, &["inbox"])?;
    if fs::canonicalize(inbox_archive_dir(root)).is_ok_and(|a| path.starts_with(a)) {
        return Err("inbox item already archived".into());
    }
    Ok(path)
}

/// Promote an inbox markdown file to `locks/{id}.md`. Default status `proposed`.
pub fn promote_inbox_item(
    root: &Path,
    inbox_path: &str,
    status: &str,
    overwrite_proposed: bool,
) -> Result<DecisionLockDetail, String> {
    let status = match status {
        "proposed" | "locked" => status,
        _ => return Err(format!("invalid promote status: {status}")),
    };
    let inbox_file = checked_inbox_path(root, inbox_path)?;
    let raw = fs::read_to_string(&inbox_file).map_err(|e| e.to_string())?;
    let (front, body) = split_for_edit(&raw)?;
    let id = parse_frontmatter_field(&front, "id")
        .map(|s| s.to_string())
        .ok_or("inbox item missing id in frontmatter")?;
    if !is_safe_file_id(&id) {
        return Err(format!("inbox item id {id:?} cannot be used as a file name"));
    }
    let _title = parse_frontmatter_field(&front, "title")
        .map(|s| s.to_string())
        .unwrap_or_else(|| id.clone());

    let lock_dest = lock_path_for_id(root, &id);
    if lock_dest.exists() {
        let existing = read_lock(&lock_dest.display().to_string())?;
        if existing.status == "locked" {
            return Err(format!(
                "lock {id} is already locked — supersede flow required"
            ));
        }
        if existing.status == "proposed" && !overwrite_proposed {
            return Err(format!(
                "lock {id} already exists as proposed — pass overwrite_proposed to replace"
            ));
        }
    }

    let mut new_front = set_frontmatter_field(&front, "status", status);
    if !has_frontmatter_field(&new_front, "supersedes") {
        new_front = set_frontmatter_field(&new_front, "supersedes", "[]");
    }
    if !has_frontmatter_field(&new_front, "repos") {
        new_front = set_frontmatter_field(&new_front, "repos", "[]");
    }
    new_front = set_frontmatter_field(&new_front, "promoted_at", &chrono_lite_now());

    write_atomic(&lock_dest, &join_markdown(&raw, &new_front, &body))?;
    archive_inbox_file(root, &inbox_file, &id)?;
    let _ = rebuild_graph(root)?;
    read_lock(&lock_dest.display().to_string())
}

pub fn dismiss_inbox_item(root: &Path, inbox_path: &str) -> Result<(), String> {
    let inbox_file = checked_inbox_path(root, inbox_path)?;
    let raw = fs::read_to_string(&inbox_file).map_err(|e| e.to_string())?;
    let (front, body) = split_for_edit(&raw)?;
    let id = parse_frontmatter_field(&front, "id")
        .filter(|id| is_safe_file_id(id))
        .map(|s| s.to_string())
        .unwrap_or_else(|| {
            inbox_file
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("unknown")
                .to_string()
        });
    let mut new_front = set_frontmatter_field(&front, "dismissed_at", &chrono_lite_now());
    new_front = set_frontmatter_field(&new_front, "dismissed", "true");
    write_atomic(&inbox_file, &join_markdown(&raw, &new_front, &body))?;
    archive_inbox_file(root, &inbox_file, &id)
}

pub fn read_inbox_item(path: &str) -> Result<DecisionLockDetail, String> {
    read_lock(path)
}

fn chrono_lite_now() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("{secs}")
}

fn extract_agents_learned(content: &str) -> String {
    let mut out = String::new();
    let mut in_learned = false;
    for line in content.lines() {
        if line.starts_with("## Learned User Preferences")
            || line.starts_with("## Learned Workspace Facts")
        {
            in_learned = true;
            out.push_str(line);
            out.push('\n');
            continue;
        }
        if in_learned {
            if line.starts_with("## ") {
                in_learned = false;
            } else {
                out.push_str(line);
                out.push('\n');
            }
        }
    }
    out
}

/// What a scan did. `skipped` has one message per source file that could not be used.
#[derive(Debug, Serialize, Clone, Default)]
pub struct ScanResult {
    pub written: usize,
    pub skipped: Vec<String>,
}

fn upsert_inbox_stub(
    inbox: &Path,
    id: &str,
    title: &str,
    source: &str,
    body: &str,
) -> Result<bool, String> {
    let dest = inbox.join(format!("{id}.md"));
    let safe_title = title.replace('"', "'");
    let content = format!(
        "---\nid: {id}\ntitle: \"{safe_title}\"\nstatus: proposed\nsource: {source}\nrepos: []\n---\n\n{body}\n"
    );
    if dest.exists() {
        let existing = fs::read_to_string(&dest).map_err(|e| e.to_string())?;
        if existing == content {
            return Ok(false);
        }
        fs::write(&dest, content).map_err(|e| e.to_string())?;
        return Ok(true);
    }
    fs::write(&dest, content).map_err(|e| e.to_string())?;
    Ok(true)
}

pub fn scan_agents_md_adapter(root: &Path) -> Result<ScanResult, String> {
    let home = dirs::home_dir().ok_or("no home dir")?;
    let paths = [
        home.join("Projects/memspine/AGENTS.md"),
        home.join("AGENTS.md"),
    ];
    let inbox = root.join("inbox");
    fs::create_dir_all(&inbox).map_err(|e| e.to_string())?;
    let mut state = read_adapter_state(root)?;
    let mut written = 0usize;
    let mut skipped = vec![];

    for path in paths {
        if !path.exists() {
            continue;
        }
        let raw = match fs::read_to_string(&path) {
            Ok(raw) => raw,
            Err(e) => {
                skipped.push(format!("{}: {}", path.display(), read_error(&e)));
                continue;
            }
        };
        let learned = extract_agents_learned(&raw);
        if learned.trim().is_empty() {
            continue;
        }
        let digest = hash_str(&learned);
        let key = path.display().to_string();
        if state.agents_md.get(&key) == Some(&digest) {
            continue;
        }
        state.agents_md.insert(key.clone(), digest);
        let slug = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("agents");
        let parent = path
            .parent()
            .and_then(|p| p.file_name())
            .and_then(|s| s.to_str())
            .unwrap_or("");
        let id = if parent.is_empty() || parent == "memspine" {
            format!("agents-md-{slug}")
        } else {
            format!("agents-md-{parent}-{slug}")
        };
        let excerpt: String = learned.chars().take(400).collect();
        let body = format!("## AGENTS.md delta\n\n{excerpt}\n\n_Source:_ `{key}`\n");
        if upsert_inbox_stub(
            &inbox,
            &id,
            &format!("AGENTS.md learned sections ({parent})"),
            "agents-md",
            &body,
        )? {
            written += 1;
        }
    }
    write_adapter_state(root, &state)?;
    Ok(ScanResult { written, skipped })
}

pub fn scan_transcripts_adapter(root: &Path) -> Result<ScanResult, String> {
    let home = dirs::home_dir().ok_or("no home dir")?;
    let projects = home.join(".cursor/projects");
    if !projects.exists() {
        return Ok(ScanResult::default());
    }
    let inbox = root.join("inbox");
    fs::create_dir_all(&inbox).map_err(|e| e.to_string())?;
    let mut state = read_adapter_state(root)?;
    let mut written = 0usize;
    let mut skipped = vec![];
    let cap = 10usize;
    let mut max_mtime = state.transcripts_last_scan;

    for project_entry in fs::read_dir(&projects).map_err(|e| e.to_string())? {
        if written >= cap {
            break;
        }
        let project_entry = project_entry.map_err(|e| e.to_string())?;
        let transcripts = project_entry.path().join("agent-transcripts");
        if !transcripts.is_dir() {
            continue;
        }
        let entries = match fs::read_dir(&transcripts) {
            Ok(entries) => entries,
            Err(e) => {
                skipped.push(format!("{}: {e}", transcripts.display()));
                continue;
            }
        };
        for entry in entries {
            if written >= cap {
                break;
            }
            let entry = entry.map_err(|e| e.to_string())?;
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("jsonl") {
                continue;
            }
            let mtime = entry
                .metadata()
                .ok()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            if mtime <= state.transcripts_last_scan {
                continue;
            }
            max_mtime = max_mtime.max(mtime);
            let stem = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("transcript");
            let id = format!("transcript-{stem}");
            let excerpt = fs::read_to_string(&path)
                .ok()
                .and_then(|raw| {
                    raw.lines()
                        .find(|l| l.contains("\"user\"") || l.contains("user_query"))
                        .map(|l| l.chars().take(120).collect::<String>())
                })
                .unwrap_or_else(|| "Cursor agent transcript".into());
            let body = format!(
                "## Transcript stub\n\n{excerpt}\n\n_Transcript:_ `{path}`\n",
                path = path.display()
            );
            let repo_path = crate::replay::infer_repo_from_transcript_path_for_scan(&path);
            let dest = inbox.join(format!("{id}.md"));
            if dest.exists() {
                continue;
            }
            let mut front = format!(
                "---\nid: {id}\ntitle: \"Transcript {stem}\"\nstatus: proposed\nsource: transcript\ntranscript_path: \"{tpath}\"\nrepos: []\n",
                tpath = path.display()
            );
            if let Some(repo) = &repo_path {
                front.push_str(&format!("repo_path: \"{repo}\"\n"));
            }
            front.push_str("---\n\n");
            let content = format!("{front}{body}\n");
            fs::write(&dest, content).map_err(|e| e.to_string())?;
            written += 1;
        }
    }
    state.transcripts_last_scan = max_mtime;
    write_adapter_state(root, &state)?;
    Ok(ScanResult { written, skipped })
}

/// Scan ~/.grill_sessions for closed sessions with decisions_locked → inbox (upsert by id).
pub fn scan_grill_sessions(root: &Path) -> Result<ScanResult, String> {
    let home = dirs::home_dir().ok_or("no home dir")?;
    scan_grill_dir(root, &home.join(".grill_sessions"))
}

fn scan_grill_dir(root: &Path, sessions: &Path) -> Result<ScanResult, String> {
    if !sessions.exists() {
        return Ok(ScanResult::default());
    }
    let inbox = root.join("inbox");
    fs::create_dir_all(&inbox).map_err(|e| e.to_string())?;
    let mut written = 0usize;
    let mut skipped = vec![];

    for entry in fs::read_dir(sessions).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let raw = match fs::read_to_string(&path) {
            Ok(raw) => raw,
            Err(e) => {
                skipped.push(format!("{}: {}", path.display(), read_error(&e)));
                continue;
            }
        };
        let v: serde_json::Value = match serde_json::from_str(&raw) {
            Ok(v) => v,
            Err(e) => {
                skipped.push(format!("{}: {e}", path.display()));
                continue;
            }
        };
        if v.get("status").and_then(|s| s.as_str()) != Some("closed") {
            continue;
        }
        let session_name = v
            .get("name")
            .and_then(|s| s.as_str())
            .unwrap_or("session");
        // The name becomes part of a file name and a frontmatter line.
        let session_name: String = session_name
            .chars()
            .map(|c| if is_safe_file_id(&format!("x{c}")) { c } else { '-' })
            .take(40)
            .collect();
        let Some(locked) = v.get("decisions_locked").and_then(|d| d.as_array()) else {
            continue;
        };
        for (i, d) in locked.iter().enumerate() {
            let n = d.get("n").and_then(|x| x.as_u64()).unwrap_or(i as u64);
            let answer = d
                .get("answer")
                .and_then(|x| x.as_str())
                .unwrap_or("")
                .trim();
            if answer.is_empty() {
                continue;
            }
            let id = format!("grill-{}-q{}", session_name, n);
            let dest = inbox.join(format!("{id}.md"));
            let title = d
                .get("question")
                .and_then(|x| x.as_str())
                .unwrap_or("Grill decision")
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ")
                .chars()
                .take(80)
                .collect::<String>();
            let body = format!(
                "## Proposed lock (from grill)\n\n{answer}\n\n_Source:_ `{src}`\n",
                src = path.display()
            );
            let grill_body = format!(
                "---\nid: {id}\ntitle: \"{title}\"\nstatus: proposed\nsource: grill\nsession: {session_name}\nsession_path: \"{session_path}\"\nrepos: []\n---\n\n{body}",
                title = title.replace('"', "'"),
                session_path = path.display(),
                body = body
            );
            if dest.exists() {
                let existing = fs::read_to_string(&dest).map_err(|e| e.to_string())?;
                if existing == grill_body {
                    continue;
                }
            }
            fs::write(&dest, grill_body).map_err(|e| e.to_string())?;
            written += 1;
        }
    }
    Ok(ScanResult { written, skipped })
}

const INBOX_IMPORT_SOURCES: &[&str] = &["claude-mem", "cbm-adr"];

fn normalize_inbox_import_markdown(raw: &str) -> Result<(String, String, String), String> {
    let (front, body) = split_markdown(raw);
    if front.is_empty() {
        return Err("inbox-import file missing YAML frontmatter".into());
    }
    let id = parse_frontmatter_field(&front, "id")
        .map(|s| s.to_string())
        .ok_or("inbox-import file missing id")?;
    if !is_safe_file_id(&id) {
        return Err(format!("id {id:?} cannot be used as a file name"));
    }
    let source = parse_frontmatter_field(&front, "source")
        .map(|s| s.to_string())
        .ok_or("inbox-import file missing source")?;
    if !INBOX_IMPORT_SOURCES.contains(&source.as_str()) {
        return Err(format!(
            "unsupported source {source} (expected claude-mem or cbm-adr)"
        ));
    }
    let body = if source == "cbm-adr" {
        "## CBM ADR link stub\n\nADR body not copied per CBM boundary. See `links` in frontmatter.\n".to_string()
    } else {
        body
    };
    Ok((id, source, format!("---\n{front}\n---\n{body}")))
}

/// Scan `vault/inbox-import/*.md` (P2b bridge) → upsert inbox stubs for claude-mem / CBM ADR exports.
pub fn scan_inbox_import_adapter(root: &Path) -> Result<ScanResult, String> {
    let import_dir = root.join("inbox-import");
    fs::create_dir_all(&import_dir).map_err(|e| e.to_string())?;
    let inbox = root.join("inbox");
    fs::create_dir_all(&inbox).map_err(|e| e.to_string())?;
    let mut state = read_adapter_state(root)?;
    let mut written = 0usize;
    let mut skipped = vec![];

    for entry in fs::read_dir(&import_dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("md") {
            continue;
        }
        let raw = match fs::read_to_string(&path) {
            Ok(raw) => raw,
            Err(e) => {
                skipped.push(format!("{}: {}", path.display(), read_error(&e)));
                continue;
            }
        };
        let digest = hash_str(&raw);
        let key = path.display().to_string();
        if state.inbox_import.get(&key) == Some(&digest) {
            continue;
        }
        let (id, _source, content) = match normalize_inbox_import_markdown(&raw) {
            Ok(parts) => parts,
            Err(e) => {
                skipped.push(format!("{}: {e}", file_label(&path)));
                continue;
            }
        };
        let dest = inbox.join(format!("{id}.md"));
        let changed = if dest.exists() {
            let existing = fs::read_to_string(&dest).map_err(|e| e.to_string())?;
            if existing == content {
                false
            } else {
                fs::write(&dest, &content).map_err(|e| e.to_string())?;
                true
            }
        } else {
            fs::write(&dest, &content).map_err(|e| e.to_string())?;
            true
        };
        state.inbox_import.insert(key, digest);
        if changed {
            written += 1;
        }
    }
    write_adapter_state(root, &state)?;
    Ok(ScanResult { written, skipped })
}

#[cfg(test)]
mod inbox_import_tests {
    use super::*;
    use std::fs;

    #[test]
    fn scan_inbox_import_upserts_claude_mem_and_cbm_adr() {
        let dir = std::env::temp_dir().join(format!("memspine-import-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("inbox-import")).unwrap();
        fs::write(
            dir.join("inbox-import/obs-a.md"),
            r#"---
id: claude-mem-obs-a
title: "Observation A"
status: proposed
source: claude-mem
repos: []
links:
  - type: observation
    path: "claude-mem://obs/a"
---

## Observation

High-signal claude-mem export.
"#,
        )
        .unwrap();
        fs::write(
            dir.join("inbox-import/adr-b.md"),
            r#"---
id: cbm-adr-graph-v1
title: "ADR graph scope"
status: proposed
source: cbm-adr
repos: [memspine]
links:
  - type: adr
    path: "docs/adr/graph-v1.md"
---

This ADR body should be stripped — link stub only.
"#,
        )
        .unwrap();

        let n = scan_inbox_import_adapter(&dir).unwrap();
        assert_eq!(n.written, 2);
        let mem = fs::read_to_string(dir.join("inbox/claude-mem-obs-a.md")).unwrap();
        assert!(mem.contains("High-signal claude-mem"));
        let adr = fs::read_to_string(dir.join("inbox/cbm-adr-graph-v1.md")).unwrap();
        assert!(adr.contains("CBM ADR link stub"));
        assert!(!adr.contains("This ADR body should be stripped"));

        assert_eq!(scan_inbox_import_adapter(&dir).unwrap().written, 0);

        fs::write(
            dir.join("inbox-import/obs-a.md"),
            r#"---
id: claude-mem-obs-a
title: "Observation A"
status: proposed
source: claude-mem
repos: []
---

Updated observation body.
"#,
        )
        .unwrap();
        assert_eq!(scan_inbox_import_adapter(&dir).unwrap().written, 1);

        let _ = fs::remove_dir_all(&dir);
    }
}

#[cfg(test)]
mod inbox_promote_tests {
    use super::*;
    use std::fs;

    fn sample_inbox_vault(dir: &Path) -> PathBuf {
        fs::create_dir_all(dir.join("locks")).unwrap();
        fs::create_dir_all(dir.join("inbox")).unwrap();
        fs::create_dir_all(dir.join("inbox/archive")).unwrap();
        let inbox = dir.join("inbox/promote-me.md");
        fs::write(
            &inbox,
            r#"---
id: promote-me
title: Promote Me
status: proposed
source: grill
repos: []
---

## Proposed lock

Body text.
"#,
        )
        .unwrap();
        inbox
    }

    #[test]
    fn promote_inbox_writes_lock_and_archives() {
        let dir = std::env::temp_dir().join(format!("memspine-promote-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let inbox = sample_inbox_vault(&dir);

        let detail = promote_inbox_item(&dir, &inbox.display().to_string(), "proposed", false)
            .unwrap();
        assert_eq!(detail.id, "promote-me");
        assert_eq!(detail.status, "proposed");
        assert!(dir.join("locks/promote-me.md").exists());
        assert!(!inbox.exists());
        assert!(dir.join("inbox/archive/promote-me.md").exists());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn promote_blocked_when_lock_already_locked() {
        let dir = std::env::temp_dir().join(format!("memspine-promote-block-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let inbox = sample_inbox_vault(&dir);
        fs::write(
            dir.join("locks/promote-me.md"),
            r#"---
id: promote-me
title: Promote Me
status: locked
repos: []
---
Existing.
"#,
        )
        .unwrap();

        let err = promote_inbox_item(&dir, &inbox.display().to_string(), "proposed", false)
            .unwrap_err();
        assert!(err.contains("already locked"));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn upsert_inbox_stub_refreshes_when_body_changes() {
        let dir = std::env::temp_dir().join(format!("memspine-upsert-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let inbox = dir.join("inbox");
        fs::create_dir_all(&inbox).unwrap();
        assert!(upsert_inbox_stub(&inbox, "x", "T", "test", "v1").unwrap());
        assert!(!upsert_inbox_stub(&inbox, "x", "T", "test", "v1").unwrap());
        assert!(upsert_inbox_stub(&inbox, "x", "T", "test", "v2").unwrap());
        let raw = fs::read_to_string(inbox.join("x.md")).unwrap();
        assert!(raw.contains("v2"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn update_lock_supersedes_writes_frontmatter() {
        let dir = std::env::temp_dir().join(format!("memspine-supersede-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("locks")).unwrap();
        let lock_path = dir.join("locks/new-lock.md");
        fs::write(
            &lock_path,
            r#"---
id: new-lock
title: New
status: locked
repos: []
supersedes: []
---
Body
"#,
        )
        .unwrap();

        let detail = update_lock_supersedes(&dir, &lock_path.display().to_string(), vec!["old-lock".into()])
            .unwrap();
        assert_eq!(detail.supersedes, vec!["old-lock".to_string()]);
        let raw = fs::read_to_string(&lock_path).unwrap();
        assert!(raw.contains("supersedes: [\"old-lock\"]"));

        let _ = fs::remove_dir_all(&dir);
    }
}

#[cfg(test)]
mod graph_enrich_tests {
    use super::*;
    use std::fs;

    #[test]
    fn rebuild_graph_sets_kind_status_relative_path() {
        let dir = std::env::temp_dir().join(format!("memspine-graph-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("locks")).unwrap();
        fs::write(
            dir.join("locks/alpha.md"),
            r#"---
id: alpha
title: Alpha
status: locked
repos: []
---
See [[beta]].
"#,
        )
        .unwrap();
        fs::write(
            dir.join("locks/beta.md"),
            r#"---
id: beta
title: Beta
status: proposed
repos: []
---
Body.
"#,
        )
        .unwrap();

        let g = rebuild_graph(&dir).unwrap();
        let alpha = g.nodes.iter().find(|n| n.id == "alpha").unwrap();
        assert_eq!(alpha.kind, "lock");
        assert_eq!(alpha.status, "locked");
        assert_eq!(alpha.path, "locks/alpha.md");
        assert!(g.edges.iter().any(|e| e.from == "alpha" && e.to == "beta"));

        let _ = fs::remove_dir_all(&dir);
    }

    fn sample_vault(dir: &Path) {
        fs::create_dir_all(dir.join("locks")).unwrap();
        fs::write(
            dir.join("locks/alpha.md"),
            r#"---
id: alpha
title: Alpha
status: locked
repos: []
---
See [[beta]].
"#,
        )
        .unwrap();
        fs::write(
            dir.join("locks/beta.md"),
            r#"---
id: beta
title: Beta
status: proposed
repos: []
---
Body.
"#,
        )
        .unwrap();
    }

    fn assert_enriched_nodes(g: &VaultGraph) {
        let alpha = g.nodes.iter().find(|n| n.id == "alpha").unwrap();
        assert_eq!(alpha.kind, "lock");
        assert_eq!(alpha.status, "locked");
        assert_eq!(alpha.path, "locks/alpha.md");
        let beta = g.nodes.iter().find(|n| n.id == "beta").unwrap();
        assert_eq!(beta.kind, "lock");
        assert_eq!(beta.status, "proposed");
        assert_eq!(beta.path, "locks/beta.md");
        assert!(g.edges.iter().any(|e| e.from == "alpha" && e.to == "beta"));
    }

    #[test]
    fn load_graph_missing_json_rebuilds_enriched_nodes() {
        let dir = std::env::temp_dir().join(format!(
            "memspine-load-graph-missing-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        sample_vault(&dir);
        assert!(!dir.join("graph.json").exists());

        let g = load_graph(&dir).unwrap();
        assert_enriched_nodes(&g);
        assert!(dir.join("graph.json").exists());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn load_graph_stale_json_rebuilds_enriched_nodes() {
        let dir = std::env::temp_dir().join(format!(
            "memspine-load-graph-stale-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        sample_vault(&dir);
        fs::write(
            dir.join("graph.json"),
            r#"{
  "nodes": [
    {"id": "alpha", "title": "Alpha"},
    {"id": "beta", "title": "Beta"}
  ],
  "edges": []
}"#,
        )
        .unwrap();

        let g = load_graph(&dir).unwrap();
        assert_enriched_nodes(&g);

        let _ = fs::remove_dir_all(&dir);
    }
}

#[cfg(test)]
mod list_repos_tests {
    use super::*;
    use std::fs;

    #[test]
    fn list_repos_unions_overlay_dirs_and_lock_tags() {
        let dir = std::env::temp_dir().join(format!("memspine-list-repos-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("locks")).unwrap();
        fs::create_dir_all(dir.join("repos/memspine")).unwrap();
        fs::write(
            dir.join("locks/acme-lock.md"),
            r#"---
id: acme-lock
title: Acme lock
status: locked
repos: [acme, memspine]
---
Body.
"#,
        )
        .unwrap();

        let repos = list_repos(&dir).unwrap();
        let names: Vec<&str> = repos.iter().map(|r| r.name.as_str()).collect();
        assert_eq!(names, vec!["acme", "memspine"]);
        assert!(repos.iter().any(|r| {
            r.name == "memspine" && Path::new(&r.path).ends_with("repos/memspine")
        }));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn list_repo_files_empty_for_tag_only_repo() {
        let dir = std::env::temp_dir().join(format!(
            "memspine-list-repo-files-tag-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("locks")).unwrap();
        fs::write(
            dir.join("locks/capture.md"),
            r#"---
id: capture
title: Capture
status: proposed
repos: [widgets]
---
Body.
"#,
        )
        .unwrap();

        let files = list_repo_files(&dir, "widgets").unwrap();
        assert!(files.is_empty());

        let locks = list_locks_for_repo(&dir, "widgets").unwrap();
        assert_eq!(locks.len(), 1);
        assert_eq!(locks[0].id, "capture");

        let _ = fs::remove_dir_all(&dir);
    }
}

#[cfg(test)]
mod create_lock_tests {
    use super::*;
    use std::fs;

    fn vault(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("memspine-create-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("locks")).unwrap();
        dir
    }

    #[test]
    fn slugify_makes_clean_ids() {
        assert_eq!(slugify("Cursor-based pagination!"), "cursor-based-pagination");
        assert_eq!(slugify("  --Hello,   World--  "), "hello-world");
        assert_eq!(slugify("***"), "");
        assert!(slugify(&"a".repeat(200)).len() <= 48);
    }

    #[test]
    fn creates_a_lock_that_reads_back() {
        let dir = vault("ok");
        let d = create_lock(
            &dir,
            "Use cursor pagination",
            None,
            "proposed",
            &["my-api".into(), "my-web".into(), "my-api".into()],
            "## Decision\n\nCursors.\n",
        )
        .unwrap();
        assert_eq!(d.id, "use-cursor-pagination-v1");
        assert_eq!(d.title, "Use cursor pagination");
        assert_eq!(d.status, "proposed");
        assert_eq!(d.repos, vec!["my-api", "my-web"]);
        assert!(d.supersedes.is_empty());
        assert!(d.body.contains("Cursors."));
        assert!(d.raw.contains("created: "));
        // it shows up in the list and in search
        let list = list_locks(&dir).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(search_locks(&dir, "cursors").unwrap().len(), 1);
        // and in the rebuilt graph
        assert!(rebuild_graph(&dir).unwrap().nodes.iter().any(|n| n.id == d.id));
    }

    #[test]
    fn derived_ids_bump_the_version_instead_of_overwriting() {
        let dir = vault("bump");
        let a = create_lock(&dir, "Same title", None, "proposed", &[], "").unwrap();
        let b = create_lock(&dir, "Same title", None, "locked", &[], "").unwrap();
        assert_eq!(a.id, "same-title-v1");
        assert_eq!(b.id, "same-title-v2");
        assert_eq!(b.status, "locked");
        assert!(a.body.contains("## Decision"), "empty body gets the template");
    }

    #[test]
    fn explicit_id_is_never_overwritten() {
        let dir = vault("explicit");
        create_lock(&dir, "First", Some("my-id-v1"), "proposed", &[], "original").unwrap();
        let err = create_lock(&dir, "Second", Some("my-id-v1"), "proposed", &[], "new").unwrap_err();
        assert!(err.contains("already exists"), "{err}");
        let kept = read_lock(&lock_path_for_id(&dir, "my-id-v1").display().to_string()).unwrap();
        assert!(kept.body.contains("original"));
    }

    #[test]
    fn rejects_bad_input() {
        let dir = vault("bad");
        assert!(create_lock(&dir, "   ", None, "proposed", &[], "").is_err());
        assert!(create_lock(&dir, "T", None, "superseded", &[], "").is_err());
        assert!(create_lock(&dir, "T", Some("../escape"), "proposed", &[], "").is_err());
        assert!(create_lock(&dir, "T", Some("Has Caps"), "proposed", &[], "").is_err());
        assert!(create_lock(&dir, "T", None, "proposed", &["bad repo".into()], "").is_err());
        assert!(create_lock(&dir, "!!!", None, "proposed", &[], "").is_err());
        assert_eq!(fs::read_dir(dir.join("locks")).unwrap().count(), 0);
    }

    #[test]
    fn title_with_quotes_and_colons_round_trips() {
        let dir = vault("title");
        let d = create_lock(&dir, "Auth: \"JWT\"\nonly", None, "proposed", &[], "x").unwrap();
        assert_eq!(d.title, "Auth: 'JWT' only");
        assert_eq!(d.id, "auth-jwt-only-v1");
    }

    #[test]
    fn today_is_a_plausible_date() {
        let d = today_ymd();
        assert_eq!(d.len(), 10);
        assert!(d.starts_with("20"), "{d}");
    }
}

#[cfg(test)]
mod update_lock_body_tests {
    use super::*;
    use std::fs;

    fn vault_with_lock(name: &str) -> (PathBuf, String) {
        let dir = std::env::temp_dir().join(format!("memspine-editbody-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("locks")).unwrap();
        let d = create_lock(&dir, "Edit me", None, "locked", &["r1".into()], "## Decision\n\nOld text.\n").unwrap();
        (dir, d.path)
    }

    #[test]
    fn replaces_body_and_keeps_frontmatter() {
        let (dir, path) = vault_with_lock("ok");
        let before = read_lock(&path).unwrap();
        let after = update_lock_body(&dir, &path, &before.raw, "## Decision\n\nNew text.\n\n## Why\n\nBecause.").unwrap();
        assert!(after.body.contains("New text."));
        assert!(!after.body.contains("Old text."));
        assert_eq!(after.id, before.id);
        assert_eq!(after.title, before.title);
        assert_eq!(after.status, "locked");
        assert_eq!(after.repos, vec!["r1"]);
        assert!(after.raw.contains(&format!("updated: {}", today_ymd())));
        assert!(after.raw.starts_with("---\n"));
        assert!(!dir.join("locks/edit-me-v1.md.tmp").exists());
        // still a valid lock in search and graph
        assert_eq!(search_locks(&dir, "because").unwrap().len(), 1);
    }

    #[test]
    fn refuses_when_the_file_changed_on_disk() {
        let (dir, path) = vault_with_lock("conflict");
        let stale = read_lock(&path).unwrap().raw;
        fs::write(&path, format!("{stale}\nAn agent added this line.\n")).unwrap();
        let err = update_lock_body(&dir, &path, &stale, "mine").unwrap_err();
        assert!(err.contains("changed on disk"), "{err}");
        let on_disk = fs::read_to_string(&path).unwrap();
        assert!(on_disk.contains("An agent added this line."), "other edit must survive");
        assert!(!on_disk.contains("mine"));
    }

    #[test]
    fn rejects_empty_body_and_paths_outside_locks() {
        let (dir, path) = vault_with_lock("bad");
        let raw = read_lock(&path).unwrap().raw;
        assert!(update_lock_body(&dir, &path, &raw, "  \n ").is_err());

        let outside = dir.join("notes");
        fs::create_dir_all(&outside).unwrap();
        let note = outside.join("n.md");
        fs::write(&note, "---\nid: n\n---\nhi\n").unwrap();
        let err = update_lock_body(&dir, &note.display().to_string(), "---\nid: n\n---\nhi\n", "x").unwrap_err();
        assert!(err.contains("locks/"), "{err}");
        assert!(update_lock_body(&dir, &dir.join("locks/../notes/n.md").display().to_string(), "x", "x").is_err());
        assert_eq!(fs::read_to_string(&note).unwrap(), "---\nid: n\n---\nhi\n");
    }

    #[test]
    fn handles_crlf_and_files_without_frontmatter() {
        let (dir, path) = vault_with_lock("crlf");
        let raw = read_lock(&path).unwrap().raw;
        let d = update_lock_body(&dir, &path, &raw, "line one\r\nline two").unwrap();
        assert!(d.body.contains("line one\nline two"));
        assert!(!d.raw.contains('\r'));

        let bare = dir.join("locks/bare.md");
        fs::write(&bare, "just text\n").unwrap();
        let d = update_lock_body(&dir, &bare.display().to_string(), "just text\n", "edited").unwrap();
        assert_eq!(d.raw, "edited\n");
    }
}

#[cfg(test)]
mod inspect_folder_tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("memspine-inspect-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn missing_folder_is_reported_not_created() {
        let dir = tmp("missing");
        let c = inspect_vault_folder(dir.to_str().unwrap()).unwrap();
        assert!(!c.exists && !c.is_vault && c.entries == 0);
        assert!(!dir.exists(), "inspecting must not create anything");
    }

    #[test]
    fn empty_folder_is_safe_to_adopt() {
        let dir = tmp("empty");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join(".DS_Store"), "x").unwrap();
        let c = inspect_vault_folder(dir.to_str().unwrap()).unwrap();
        assert!(c.exists && !c.is_vault);
        assert_eq!(c.entries, 0, "hidden files are ignored");
    }

    #[test]
    fn existing_vault_is_recognised() {
        let dir = tmp("vault");
        fs::create_dir_all(dir.join("locks")).unwrap();
        fs::write(dir.join("README.md"), "x").unwrap();
        let c = inspect_vault_folder(dir.to_str().unwrap()).unwrap();
        assert!(c.is_vault);
        assert_eq!(c.entries, 2);
    }

    #[test]
    fn unrelated_folder_with_files_is_flagged() {
        let dir = tmp("other");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("taxes.pdf"), "x").unwrap();
        fs::write(dir.join("photo.jpg"), "x").unwrap();
        let c = inspect_vault_folder(dir.to_str().unwrap()).unwrap();
        assert!(c.exists && !c.is_vault);
        assert_eq!(c.entries, 2);
    }

    #[test]
    fn a_file_and_an_empty_path_are_errors() {
        let dir = tmp("file");
        fs::create_dir_all(&dir).unwrap();
        let f = dir.join("a.txt");
        fs::write(&f, "x").unwrap();
        assert!(inspect_vault_folder(f.to_str().unwrap()).unwrap_err().contains("is a file"));
        assert!(inspect_vault_folder("  ").is_err());
    }

    #[test]
    fn tilde_expands_alone_and_with_a_subpath() {
        let home = dirs::home_dir().unwrap();
        assert_eq!(expand_path("~").unwrap(), home);
        assert_eq!(expand_path("~/MemspineVault").unwrap(), home.join("MemspineVault"));
        assert_eq!(expand_path("/tmp/x").unwrap(), PathBuf::from("/tmp/x"));
        assert_eq!(expand_path("~other/x").unwrap(), PathBuf::from("~other/x"));
    }
}

#[cfg(test)]
mod seed_once_tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("memspine-seed-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    fn lock_count(root: &Path) -> usize {
        fs::read_dir(root.join("locks"))
            .unwrap()
            .filter_map(Result::ok)
            .filter(|e| e.path().extension().is_some_and(|x| x == "md"))
            .count()
    }

    #[test]
    fn new_vault_gets_the_samples() {
        let dir = tmp("new");
        ensure_vault(&dir).unwrap();
        assert!(lock_count(&dir) > 5, "samples seeded into a new vault");
        assert!(dir.join("locks/welcome.md").exists());
    }

    #[test]
    fn deleted_samples_stay_deleted() {
        let dir = tmp("deleted");
        ensure_vault(&dir).unwrap();
        let before = lock_count(&dir);
        fs::remove_file(dir.join("locks/welcome.md")).unwrap();
        let victim = fs::read_dir(dir.join("locks")).unwrap().filter_map(Result::ok).map(|e| e.path())
            .find(|p| p.file_name().unwrap() != "welcome.md").unwrap();
        fs::remove_file(victim).unwrap();
        ensure_vault(&dir).unwrap();
        ensure_vault(&dir).unwrap();
        assert_eq!(lock_count(&dir), before - 2, "ensure_vault must not resurrect deleted samples");
        assert!(!dir.join("locks/welcome.md").exists());
    }

    #[test]
    fn an_existing_vault_with_locks_gets_no_samples() {
        let dir = tmp("existing");
        fs::create_dir_all(dir.join("locks")).unwrap();
        fs::write(dir.join("locks/mine-v1.md"), "---\nid: mine-v1\ntitle: Mine\nstatus: locked\nrepos: []\n---\nbody\n").unwrap();
        ensure_vault(&dir).unwrap();
        assert_eq!(lock_count(&dir), 1, "someone else's locks folder is not filled with samples");
        assert!(dir.join(".memspine/samples-seeded").exists());
    }

    #[test]
    fn user_files_in_a_new_vault_folder_are_never_touched() {
        let dir = tmp("foreign");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("taxes.txt"), "keep me").unwrap();
        ensure_vault(&dir).unwrap();
        assert_eq!(fs::read_to_string(dir.join("taxes.txt")).unwrap(), "keep me");
    }
}

#[cfg(test)]
mod frontmatter_and_safety_tests {
    use super::*;

    fn vault(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("memspine-safety-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        for sub in ["locks", "notes", "repos", "inbox/archive", "inbox-import"] {
            fs::create_dir_all(dir.join(sub)).unwrap();
        }
        dir
    }

    fn put(dir: &Path, rel: &str, text: &str) -> String {
        let p = dir.join(rel);
        fs::write(&p, text).unwrap();
        p.display().to_string()
    }

    #[test]
    fn reads_crlf_bom_and_a_fence_on_the_last_line() {
        for raw in [
            "---\r\nid: a\r\nstatus: locked\r\n---\r\nBody\r\n",
            "\u{feff}---\nid: a\nstatus: locked\n---\nBody\n",
            "---\nid: a\nstatus: locked\n---",
        ] {
            let (front, _) = split_markdown(raw);
            assert_eq!(front, "id: a\nstatus: locked", "{raw:?}");
        }
        assert_eq!(split_markdown("---\n---\nx"), (String::new(), "x".into()));
        assert_eq!(split_markdown("no front\n---\n"), (String::new(), "no front\n---\n".into()));
    }

    #[test]
    fn reads_every_list_style() {
        for front in [
            "repos: [api, \"web\"]",
            "repos: ['api', 'web'] # both",
            "repos:\n  - api\n  - \"web\"\nstatus: locked",
            "repos:\n- api # first\n- web",
            "repos: [\n  api,\n  web\n]",
            "repos: [\"[[api]]\", \"[[web|Web app]]\"]",
            "repos:\n  - \"[[api]]\"\n  - \"[[web|Web app]]\"",
        ] {
            assert_eq!(parse_repos(front), vec!["api", "web"], "{front:?}");
        }
        assert_eq!(parse_repos("repos: api"), vec!["api"]);
        assert!(parse_repos("repos: []").is_empty());
        assert!(parse_repos("repos:\nstatus: locked").is_empty());
    }

    #[test]
    fn scalars_drop_quotes_and_comments_and_ignore_nested_keys() {
        assert_eq!(parse_status("status: Locked   # proposed | locked"), "locked");
        assert_eq!(parse_status("status: 'locked'"), "locked");
        assert_eq!(parse_frontmatter_field("title: \"Fix #3 # now\"", "title"), Some("Fix #3 # now"));
        assert_eq!(parse_frontmatter_field("title: C# rules", "title"), Some("C# rules"));
        assert_eq!(parse_frontmatter_field("links:\n  id: nested\nid: real", "id"), Some("real"));
    }

    #[test]
    fn saving_a_crlf_lock_keeps_one_block_and_its_line_endings() {
        let dir = vault("crlf");
        let p = put(&dir, "locks/a.md", "---\r\nid: a\r\nstatus: locked\r\n---\r\nBody\r\n");
        let d = update_lock_status(&dir, &p, "superseded").unwrap();
        assert_eq!(d.raw, "---\r\nid: a\r\nstatus: superseded\r\n---\r\nBody\r\n");
        let d = update_lock_body(&dir, &p, &d.raw, "one\ntwo").unwrap();
        assert_eq!(d.id, "a");
        assert_eq!(d.path, p, "the path stays the one the UI knows");
        assert_eq!(d.raw.matches('\n').count(), d.raw.matches("\r\n").count());
    }

    #[test]
    fn saving_replaces_a_whole_block_list() {
        let dir = vault("block");
        let p = put(&dir, "locks/a.md", "---\nid: a\nsupersedes:\n  - old\n  - older\nstatus: locked\n---\nB\n");
        let d = update_lock_supersedes(&dir, &p, vec!["x".into()]).unwrap();
        assert_eq!(d.raw, "---\nid: a\nsupersedes: [\"x\"]\nstatus: locked\n---\nB\n");
    }

    #[test]
    fn refuses_to_edit_unclosed_frontmatter() {
        let dir = vault("unclosed");
        let raw = "---\nid: a\nstatus: locked\n\nBody\n";
        let p = put(&dir, "locks/a.md", raw);
        assert!(update_lock_status(&dir, &p, "proposed").is_err());
        assert_eq!(fs::read_to_string(&p).unwrap(), raw);
        assert!(vault_problems(&dir)[0].contains("no closing"));
    }

    #[test]
    fn writes_stay_inside_locks() {
        let dir = vault("outside");
        put(&dir, "notes/n.md", "keep");
        put(&dir, "locks/x.txt", "keep");
        for rel in ["notes/n.md", "locks/../notes/n.md", "locks/x.txt"] {
            let p = dir.join(rel).display().to_string();
            assert!(update_lock_status(&dir, &p, "locked").is_err(), "{rel}");
            assert!(update_lock_supersedes(&dir, &p, vec![]).is_err(), "{rel}");
            assert_eq!(fs::read_to_string(&p).unwrap(), "keep");
        }
        let p = dir.join("inbox/../notes/n.md").display().to_string();
        assert!(promote_inbox_item(&dir, &p, "locked", false).is_err());
        assert!(dismiss_inbox_item(&dir, &p).is_err());
        assert!(list_repo_files(&dir, "../notes").unwrap().is_empty());
    }

    #[test]
    fn import_and_promote_reject_ids_that_are_paths() {
        let dir = vault("ids");
        put(&dir, "inbox-import/bad.md", "---\nid: ../locks/evil\nsource: claude-mem\n---\nx\n");
        put(&dir, "inbox-import/ok.md", "---\r\nid: fine\r\nsource: claude-mem\r\n---\r\nx\r\n");
        let r = scan_inbox_import_adapter(&dir).unwrap();
        assert_eq!(r.written, 1);
        assert_eq!(r.skipped.len(), 1);
        assert!(r.skipped[0].contains("bad.md"));
        assert!(!dir.join("locks/evil.md").exists());

        let p = put(&dir, "inbox/sneaky.md", "---\nid: ../evil\n---\nx\n");
        assert!(promote_inbox_item(&dir, &p, "locked", true).is_err());
        dismiss_inbox_item(&dir, &p).unwrap();
        assert!(dir.join("inbox/archive/sneaky.md").exists());
        assert!(!dir.join("evil.md").exists() && !dir.join("inbox/evil.md").exists());
    }

    #[test]
    fn promote_keeps_block_list_repos() {
        let dir = vault("promote");
        let p = put(&dir, "inbox/a.md", "---\nid: a\nrepos:\n  - api\n---\nx\n");
        assert_eq!(promote_inbox_item(&dir, &p, "locked", false).unwrap().repos, vec!["api"]);
    }

    #[test]
    fn grill_scan_skips_bad_json_and_cleans_names() {
        let dir = vault("grill");
        let sessions = dir.join("sessions");
        fs::create_dir_all(&sessions).unwrap();
        fs::write(sessions.join("bad.json"), "{").unwrap();
        fs::write(
            sessions.join("ok.json"),
            r#"{"status":"closed","name":"../../a:b","decisions_locked":[{"n":1,"question":"Q\nid: x","answer":"A"}]}"#,
        )
        .unwrap();
        let r = scan_grill_dir(&dir, &sessions).unwrap();
        assert_eq!((r.written, r.skipped.len()), (1, 1));
        let items = list_inbox(&dir).unwrap();
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].id, "grill-..-..-a-b-q1");
        assert_eq!(items[0].title, "Q id: x");
    }

    #[test]
    fn one_unreadable_file_does_not_hide_the_rest() {
        let dir = vault("bad");
        put(&dir, "locks/good.md", "---\nid: good\nstatus: locked\n---\nsee this\n");
        put(&dir, "notes/good.md", "note");
        put(&dir, "inbox/good.md", "item");
        for sub in ["locks", "notes", "inbox"] {
            fs::write(dir.join(sub).join("bad.md"), [0xff, 0xfe, 0x41]).unwrap();
        }
        ensure_vault(&dir).unwrap();
        assert_eq!(list_locks(&dir).unwrap().len(), 1);
        assert_eq!(search_locks(&dir, "see").unwrap().len(), 1);
        assert_eq!(list_notes(&dir).unwrap().len(), 1);
        assert_eq!(list_inbox(&dir).unwrap().len(), 1);
        let problems = vault_problems(&dir);
        assert_eq!(problems.len(), 3, "{problems:?}");
        assert!(problems.iter().any(|p| p.starts_with("locks/bad.md: not UTF-8")));
    }

    #[test]
    fn reports_a_lock_left_with_two_frontmatter_blocks() {
        let dir = vault("double");
        put(&dir, "locks/a.md", "---\nstatus: superseded\n---\n---\r\nid: a\r\nstatus: locked\r\n---\r\nB\r\n");
        assert!(vault_problems(&dir)[0].contains("two frontmatter blocks"));
    }
}
