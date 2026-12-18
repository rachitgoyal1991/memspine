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

fn parse_frontmatter_field<'a>(front: &'a str, key: &str) -> Option<&'a str> {
    for line in front.lines() {
        let line = line.trim();
        if let Some(rest) = line.strip_prefix(&format!("{key}:")) {
            return Some(rest.trim().trim_matches('"'));
        }
    }
    None
}

fn parse_repos(front: &str) -> Vec<String> {
    parse_id_list(front, "repos")
}

fn parse_supersedes(front: &str) -> Vec<String> {
    parse_id_list(front, "supersedes")
}

fn parse_id_list(front: &str, key: &str) -> Vec<String> {
    if let Some(raw) = parse_frontmatter_field(front, key) {
        let inner = raw.trim().trim_start_matches('[').trim_end_matches(']');
        if inner.is_empty() {
            return vec![];
        }
        return inner
            .split(',')
            .map(|s| s.trim().trim_matches('"').to_string())
            .filter(|s| !s.is_empty())
            .collect();
    }
    vec![]
}

fn split_markdown(raw: &str) -> (String, String) {
    if let Some(rest) = raw.strip_prefix("---\n") {
        if let Some(end) = rest.find("\n---\n") {
            let front = rest[..end].to_string();
            let body = rest[end + 5..].to_string();
            return (front, body);
        }
    }
    (String::new(), raw.to_string())
}

fn lock_from_file(path: &Path) -> Result<(DecisionLockSummary, String, String), String> {
    let raw = fs::read_to_string(path).map_err(|e| e.to_string())?;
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
    let status = parse_frontmatter_field(&front, "status")
        .unwrap_or("proposed")
        .to_string();
    Ok((
        DecisionLockSummary {
            id,
            title,
            status,
            repos: parse_repos(&front),
            path: path.display().to_string(),
            snippet: None,
        },
        front,
        body,
    ))
}

pub fn list_locks(root: &Path) -> Result<Vec<DecisionLockSummary>, String> {
    let locks_dir = root.join("locks");
    if !locks_dir.exists() {
        return Ok(vec![]);
    }
    let mut out = vec![];
    for entry in fs::read_dir(&locks_dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("md") {
            continue;
        }
        let (summary, _, _) = lock_from_file(&path)?;
        out.push(summary);
    }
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
    let status = parse_frontmatter_field(&front, "status")
        .unwrap_or("proposed")
        .to_string();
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

pub fn update_lock_supersedes(path: &str, supersedes: Vec<String>) -> Result<DecisionLockDetail, String> {
    let path_buf = PathBuf::from(path);
    let raw = fs::read_to_string(&path_buf).map_err(|e| e.to_string())?;
    let (front, body) = split_markdown(&raw);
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
    let updated = format!("---\n{new_front}\n---\n{body}");
    fs::write(&path_buf, &updated).map_err(|e| e.to_string())?;
    read_lock(path)
}

pub fn list_notes(root: &Path) -> Result<Vec<NoteSummary>, String> {
    let notes_dir = root.join("notes");
    if !notes_dir.exists() {
        return Ok(vec![]);
    }
    let mut out = vec![];
    for entry in fs::read_dir(&notes_dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("md") {
            continue;
        }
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

pub fn update_lock_status(path: &str, status: &str) -> Result<DecisionLockDetail, String> {
    match status {
        "proposed" | "locked" | "superseded" => {}
        _ => return Err(format!("invalid status: {status}")),
    }
    let path_buf = PathBuf::from(path);
    let raw = fs::read_to_string(&path_buf).map_err(|e| e.to_string())?;
    let (front, body) = split_markdown(&raw);
    let new_front = set_frontmatter_field(&front, "status", status);
    let updated = format!("---\n{new_front}\n---\n{body}");
    fs::write(&path_buf, &updated).map_err(|e| e.to_string())?;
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
        let detail = read_lock(&lock.path)?;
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
        let detail = read_note(&note.path)?;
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
        let detail = read_lock(&lock.path)?;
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
        let detail = read_note(&note.path)?;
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
    let dir = root.join("inbox");
    if !dir.exists() {
        return Ok(vec![]);
    }
    let mut out = vec![];
    for entry in fs::read_dir(&dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("md") {
            continue;
        }
        let raw = fs::read_to_string(&path).map_err(|e| e.to_string())?;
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
    let path_buf = PathBuf::from(path);
    let canon = fs::canonicalize(&path_buf).map_err(|e| e.to_string())?;
    let locks_dir = fs::canonicalize(root.join("locks")).map_err(|e| e.to_string())?;
    if !canon.starts_with(&locks_dir) || canon.extension().and_then(|e| e.to_str()) != Some("md") {
        return Err("path must be a markdown file under the vault's locks/ folder".into());
    }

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

    let (front, _old_body) = split_markdown(&current);
    let updated = if front.is_empty() && !current.starts_with("---\n") {
        format!("{body}\n")
    } else {
        let new_front = set_frontmatter_field(&front, "updated", &today_ymd());
        format!("---\n{new_front}\n---\n\n{body}\n")
    };

    let tmp = canon.with_extension("md.tmp");
    fs::write(&tmp, &updated).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &canon).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        e.to_string()
    })?;
    let _ = rebuild_graph(root);
    read_lock(&canon.display().to_string())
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

fn set_frontmatter_field(front: &str, key: &str, value: &str) -> String {
    let mut found = false;
    let mut lines: Vec<String> = front.lines().map(|l| l.to_string()).collect();
    for line in lines.iter_mut() {
        let trimmed = line.trim();
        if trimmed.starts_with(&format!("{key}:")) {
            *line = format!("{key}: {value}");
            found = true;
            break;
        }
    }
    if !found {
        lines.push(format!("{key}: {value}"));
    }
    lines.join("\n")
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
    let inbox_file = PathBuf::from(inbox_path);
    if !inbox_file.starts_with(root.join("inbox")) {
        return Err("inbox path must be under vault inbox/".into());
    }
    if inbox_file.starts_with(inbox_archive_dir(root)) {
        return Err("inbox item already archived".into());
    }
    if !inbox_file.exists() {
        return Err(format!("inbox file not found: {inbox_path}"));
    }

    let raw = fs::read_to_string(&inbox_file).map_err(|e| e.to_string())?;
    let (front, body) = split_markdown(&raw);
    let id = parse_frontmatter_field(&front, "id")
        .map(|s| s.to_string())
        .ok_or("inbox item missing id in frontmatter")?;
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
    if parse_frontmatter_field(&new_front, "supersedes").is_none() {
        new_front = set_frontmatter_field(&new_front, "supersedes", "[]");
    }
    if parse_frontmatter_field(&new_front, "repos").is_none() {
        new_front = set_frontmatter_field(&new_front, "repos", "[]");
    }
    new_front = set_frontmatter_field(&new_front, "promoted_at", &chrono_lite_now());

    let lock_raw = format!("---\n{new_front}\n---\n{body}");
    fs::write(&lock_dest, &lock_raw).map_err(|e| e.to_string())?;
    archive_inbox_file(root, &inbox_file, &id)?;
    let _ = rebuild_graph(root)?;
    read_lock(&lock_dest.display().to_string())
}

pub fn dismiss_inbox_item(root: &Path, inbox_path: &str) -> Result<(), String> {
    let inbox_file = PathBuf::from(inbox_path);
    if !inbox_file.starts_with(root.join("inbox")) {
        return Err("inbox path must be under vault inbox/".into());
    }
    if inbox_file.starts_with(inbox_archive_dir(root)) {
        return Err("inbox item already archived".into());
    }
    if !inbox_file.exists() {
        return Err(format!("inbox file not found: {inbox_path}"));
    }

    let raw = fs::read_to_string(&inbox_file).map_err(|e| e.to_string())?;
    let (front, body) = split_markdown(&raw);
    let id = parse_frontmatter_field(&front, "id")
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
    let updated = format!("---\n{new_front}\n---\n{body}");
    fs::write(&inbox_file, &updated).map_err(|e| e.to_string())?;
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

pub fn scan_agents_md_adapter(root: &Path) -> Result<usize, String> {
    let home = dirs::home_dir().ok_or("no home dir")?;
    let paths = [
        home.join("Projects/memspine/AGENTS.md"),
        home.join("AGENTS.md"),
    ];
    let inbox = root.join("inbox");
    fs::create_dir_all(&inbox).map_err(|e| e.to_string())?;
    let mut state = read_adapter_state(root)?;
    let mut written = 0usize;

    for path in paths {
        if !path.exists() {
            continue;
        }
        let raw = fs::read_to_string(&path).map_err(|e| e.to_string())?;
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
    Ok(written)
}

pub fn scan_transcripts_adapter(root: &Path) -> Result<usize, String> {
    let home = dirs::home_dir().ok_or("no home dir")?;
    let projects = home.join(".cursor/projects");
    if !projects.exists() {
        return Ok(0);
    }
    let inbox = root.join("inbox");
    fs::create_dir_all(&inbox).map_err(|e| e.to_string())?;
    let mut state = read_adapter_state(root)?;
    let mut written = 0usize;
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
        for entry in fs::read_dir(&transcripts).map_err(|e| e.to_string())? {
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
    Ok(written)
}

/// Scan ~/.grill_sessions for closed sessions with decisions_locked → inbox (upsert by id).
pub fn scan_grill_sessions(root: &Path) -> Result<usize, String> {
    let home = dirs::home_dir().ok_or("no home dir")?;
    let sessions = home.join(".grill_sessions");
    if !sessions.exists() {
        return Ok(0);
    }
    let inbox = root.join("inbox");
    fs::create_dir_all(&inbox).map_err(|e| e.to_string())?;
    let mut written = 0usize;

    for entry in fs::read_dir(&sessions).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let raw = fs::read_to_string(&path).map_err(|e| e.to_string())?;
        let v: serde_json::Value =
            serde_json::from_str(&raw).map_err(|e| format!("{}: {e}", path.display()))?;
        if v.get("status").and_then(|s| s.as_str()) != Some("closed") {
            continue;
        }
        let session_name = v
            .get("name")
            .and_then(|s| s.as_str())
            .unwrap_or("session");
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
    Ok(written)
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
pub fn scan_inbox_import_adapter(root: &Path) -> Result<usize, String> {
    let import_dir = root.join("inbox-import");
    fs::create_dir_all(&import_dir).map_err(|e| e.to_string())?;
    let inbox = root.join("inbox");
    fs::create_dir_all(&inbox).map_err(|e| e.to_string())?;
    let mut state = read_adapter_state(root)?;
    let mut written = 0usize;

    for entry in fs::read_dir(&import_dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("md") {
            continue;
        }
        let raw = fs::read_to_string(&path).map_err(|e| e.to_string())?;
        let digest = hash_str(&raw);
        let key = path.display().to_string();
        if state.inbox_import.get(&key) == Some(&digest) {
            continue;
        }
        let (id, _source, content) = normalize_inbox_import_markdown(&raw)?;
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
    Ok(written)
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
        assert_eq!(n, 2);
        let mem = fs::read_to_string(dir.join("inbox/claude-mem-obs-a.md")).unwrap();
        assert!(mem.contains("High-signal claude-mem"));
        let adr = fs::read_to_string(dir.join("inbox/cbm-adr-graph-v1.md")).unwrap();
        assert!(adr.contains("CBM ADR link stub"));
        assert!(!adr.contains("This ADR body should be stripped"));

        assert_eq!(scan_inbox_import_adapter(&dir).unwrap(), 0);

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
        assert_eq!(scan_inbox_import_adapter(&dir).unwrap(), 1);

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

        let detail = update_lock_supersedes(&lock_path.display().to_string(), vec!["old-lock".into()])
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
