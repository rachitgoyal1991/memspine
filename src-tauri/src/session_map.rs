use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::process::Command;

use crate::replay::ReplayStep;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SessionMapFile {
    pub id: u32,
    pub path: String,
    pub x: f64,
    pub z: f64,
    pub w: f64,
    pub d: f64,
    pub height: f64,
    pub ghost: bool,
    pub lines: u64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SessionMapTarget {
    pub path: String,
    pub touch: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SessionMapEvent {
    pub seq: usize,
    pub tool: String,
    pub action: String,
    pub summary: String,
    pub targets: Vec<SessionMapTarget>,
    pub is_error: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SessionMapMark {
    pub seq: usize,
    pub mark_type: String,
    pub note: String,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
pub struct SessionMapStats {
    pub event_count: usize,
    pub files_touched: usize,
    pub edited: usize,
    pub read: usize,
    pub search: usize,
    pub exec: usize,
    pub errors: usize,
    pub user_turns: usize,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SessionMap {
    pub repo_root: String,
    pub session_path: String,
    pub citymap_source: String,
    pub files: Vec<SessionMapFile>,
    pub events: Vec<SessionMapEvent>,
    pub marks: Vec<SessionMapMark>,
    pub stats: SessionMapStats,
}

const SKIP_DIR: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    "dist",
    "build",
    ".cursor",
];

fn should_skip(path: &Path) -> bool {
    path.components().any(|c| {
        let s = c.as_os_str().to_string_lossy();
        SKIP_DIR.iter().any(|skip| s == *skip)
    })
}

fn count_lines(path: &Path) -> u64 {
    std::fs::read_to_string(path)
        .map(|s| s.lines().count() as u64)
        .unwrap_or(0)
}

fn height_from_lines(lines: u64) -> f64 {
    (lines.max(1) as f64).ln().max(1.0) * 0.35
}

pub fn build_citymap_files(repo_root: &Path) -> Result<Vec<(String, u64)>, String> {
    if !repo_root.is_dir() {
        return Err(format!("repo not found: {}", repo_root.display()));
    }
    let mut files = vec![];
    walk_repo(repo_root, repo_root, &mut files, 2000)?;
    files.sort_by(|a, b| a.0.cmp(&b.0));
    Ok(files)
}

fn walk_repo(
    root: &Path,
    dir: &Path,
    out: &mut Vec<(String, u64)>,
    cap: usize,
) -> Result<(), String> {
    if out.len() >= cap {
        return Ok(());
    }
    if should_skip(dir) {
        return Ok(());
    }
    for entry in std::fs::read_dir(dir).map_err(|e| e.to_string())? {
        if out.len() >= cap {
            break;
        }
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if should_skip(&path) {
            continue;
        }
        let ft = entry.file_type().map_err(|e| e.to_string())?;
        if ft.is_dir() {
            walk_repo(root, &path, out, cap)?;
        } else if ft.is_file() {
            let rel = path
                .strip_prefix(root)
                .unwrap_or(&path)
                .display()
                .to_string();
            let lines = count_lines(&path);
            if lines > 0 || path.extension().is_some() {
                out.push((rel, lines.max(1)));
            }
        }
    }
    Ok(())
}

pub fn layout_citymap(entries: &[(String, u64)]) -> Vec<SessionMapFile> {
    let mut by_dir: HashMap<String, Vec<(String, u64)>> = HashMap::new();
    for (path, lines) in entries {
        let parent = Path::new(path)
            .parent()
            .map(|p| p.display().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| ".".into());
        by_dir.entry(parent).or_default().push((path.clone(), *lines));
    }
    let mut dirs: Vec<_> = by_dir.into_iter().collect();
    dirs.sort_by(|a, b| a.0.cmp(&b.0));

    let cols = (dirs.len() as f64).sqrt().ceil().max(1.0) as usize;
    let cell = 12.0;
    let mut out = vec![];
    let mut id = 0u32;

    for (di, (_dir, group)) in dirs.into_iter().enumerate() {
        let mut group = group;
        group.sort_by(|a, b| b.1.cmp(&a.1));
        let gx = (di % cols) as f64 * cell;
        let gz = (di / cols) as f64 * cell;
        let n = group.len().max(1) as f64;
        let subcols = n.sqrt().ceil().max(1.0) as usize;
        for (fi, (path, lines)) in group.into_iter().enumerate() {
            let fx = (fi % subcols) as f64 * 1.2;
            let fz = (fi / subcols) as f64 * 1.2;
            let h = height_from_lines(lines);
            out.push(SessionMapFile {
                id,
                path,
                x: gx + fx,
                z: gz + fz,
                w: 1.0,
                d: 1.0,
                height: h,
                ghost: false,
                lines,
            });
            id += 1;
        }
    }
    out
}

#[derive(Deserialize)]
struct MindwalkCitymap {
    files: Vec<MindwalkCitymapFile>,
}

#[derive(Deserialize)]
struct MindwalkCitymapFile {
    id: u32,
    path: String,
    lines: u64,
    rect: MindwalkRect,
    ghost: bool,
}

#[derive(Deserialize)]
struct MindwalkRect {
    x: f64,
    z: f64,
    w: f64,
    d: f64,
}

fn try_mindwalk_citymap(repo: &Path) -> Option<Vec<SessionMapFile>> {
    let bin = crate::replay::mindwalk_binary()?;
    let tmp = std::env::temp_dir().join(format!(
        "memspine-citymap-{}-{}.json",
        std::process::id(),
        repo.file_name()?.to_string_lossy()
    ));
    let status = Command::new(&bin)
        .args(["build", &repo.display().to_string(), "-o"])
        .arg(&tmp)
        .status()
        .ok()?;
    if !status.success() {
        let _ = std::fs::remove_file(&tmp);
        return None;
    }
    let raw = std::fs::read_to_string(&tmp).ok()?;
    let _ = std::fs::remove_file(&tmp);
    let parsed: MindwalkCitymap = serde_json::from_str(&raw).ok()?;
    Some(
        parsed
            .files
            .into_iter()
            .map(|f| SessionMapFile {
                id: f.id,
                path: f.path,
                x: f.rect.x,
                z: f.rect.z,
                w: f.rect.w.max(0.5),
                d: f.rect.d.max(0.5),
                height: height_from_lines(f.lines),
                ghost: f.ghost,
                lines: f.lines,
            })
            .collect(),
    )
}

fn touch_to_mindwalk(kind: &str) -> &str {
    match kind {
        "edited" => "edit",
        "read" => "read",
        _ => "hit",
    }
}

fn tool_action(name: &str) -> (&'static str, String) {
    match name {
        "Grep" | "Glob" | "SemanticSearch" | "WebSearch" | "Task" => ("search", name.into()),
        "Read" | "FetchMcpResource" | "ReadLints" => ("read", name.into()),
        "Write" | "StrReplace" | "Delete" | "EditNotebook" => ("edit", name.into()),
        "Shell" | "Await" => ("exec", name.into()),
        n if n.contains("test") || n.contains("Test") => ("verify", name.into()),
        other => ("other", other.into()),
    }
}

fn normalize_path(repo: &Path, raw: &str) -> Option<String> {
    let p = PathBuf::from(raw);
    if p.is_absolute() {
        p.strip_prefix(repo).ok().map(|r| r.display().to_string())
    } else {
        Some(raw.trim_start_matches("./").to_string())
    }
}

fn targets_from_tool(name: &str, input: &serde_json::Value, repo: &Path) -> Vec<SessionMapTarget> {
    let touches = crate::replay::extract_file_touches_from_tool_pub(name, input);
    touches
        .into_iter()
        .filter_map(|t| {
            normalize_path(repo, &t.path).map(|path| SessionMapTarget {
                path,
                touch: touch_to_mindwalk(&t.kind).to_string(),
            })
        })
        .collect()
}

fn tool_summary(name: &str, input: &serde_json::Value) -> String {
    if let Some(p) = input.get("path").and_then(|v| v.as_str()) {
        return format!("{name} {p}");
    }
    if let Some(p) = input.get("pattern").and_then(|v| v.as_str()) {
        return format!("{name} {p}");
    }
    if let Some(p) = input.get("command").and_then(|v| v.as_str()) {
        return format!("{name} {}", p.chars().take(40).collect::<String>());
    }
    name.into()
}

fn user_mark_note(v: &serde_json::Value) -> String {
    v.pointer("/message/content/0/text")
        .and_then(|t| t.as_str())
        .map(|s| s.chars().take(120).collect())
        .unwrap_or_else(|| "user turn".into())
}

fn message_has_tool_error(v: &serde_json::Value) -> bool {
    let Some(content) = v.pointer("/message/content").and_then(|c| c.as_array()) else {
        return false;
    };
    content.iter().any(|block| {
        block.get("type").and_then(|t| t.as_str()) == Some("tool_result")
            && block.get("is_error").and_then(|e| e.as_bool()) == Some(true)
    })
}

pub fn build_cursor_trace(
    repo_root: &Path,
    session_path: &str,
) -> Result<(Vec<SessionMapEvent>, Vec<SessionMapMark>, SessionMapStats), String> {
    let raw = std::fs::read_to_string(session_path).map_err(|e| e.to_string())?;
    let mut events = vec![];
    let mut marks = vec![];
    let mut stats = SessionMapStats::default();
    let mut seq = 0usize;
    let mut touched_files: HashSet<String> = HashSet::new();
    let mut last_event_idx: Option<usize> = None;

    for line in raw.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let Ok(v) = serde_json::from_str::<serde_json::Value>(line) else {
            continue;
        };
        let role = v.get("role").and_then(|r| r.as_str()).unwrap_or("");

        if role == "assistant" {
            let Some(content) = v.pointer("/message/content").and_then(|c| c.as_array()) else {
                continue;
            };
            for block in content {
                if block.get("type").and_then(|t| t.as_str()) != Some("tool_use") {
                    continue;
                }
                let name = block.get("name").and_then(|n| n.as_str()).unwrap_or("tool");
                let input = block.get("input").unwrap_or(&serde_json::Value::Null);
                let (action, tool) = tool_action(name);
                let targets = targets_from_tool(name, input, repo_root);
                if targets.is_empty() {
                    continue;
                }
                for t in &targets {
                    touched_files.insert(t.path.clone());
                }
                if action == "exec" {
                    stats.exec += 1;
                }
                events.push(SessionMapEvent {
                    seq,
                    tool,
                    action: action.into(),
                    summary: tool_summary(name, input),
                    targets,
                    is_error: false,
                });
                last_event_idx = Some(events.len() - 1);
                seq += 1;
            }
            continue;
        }

        if role == "user" {
            if message_has_tool_error(&v) {
                if let Some(idx) = last_event_idx {
                    if let Some(ev) = events.get_mut(idx) {
                        ev.is_error = true;
                        stats.errors += 1;
                    }
                }
            }
            marks.push(SessionMapMark {
                seq: seq.saturating_sub(1),
                mark_type: "user-message".into(),
                note: user_mark_note(&v),
            });
            stats.user_turns += 1;
        }
    }

    stats.event_count = events.len();
    stats.files_touched = touched_files.len();
    stats.edited = events
        .iter()
        .flat_map(|e| e.targets.iter())
        .filter(|t| t.touch == "edit")
        .count();
    stats.read = events
        .iter()
        .flat_map(|e| e.targets.iter())
        .filter(|t| t.touch == "read")
        .count();
    stats.search = events
        .iter()
        .filter(|e| e.action == "search")
        .count();
    Ok((events, marks, stats))
}

pub fn build_trace_from_steps(
    repo_root: &Path,
    steps: &[ReplayStep],
) -> (Vec<SessionMapEvent>, Vec<SessionMapMark>, SessionMapStats) {
    let mut stats = SessionMapStats::default();
    let mut touched: HashSet<String> = HashSet::new();
    let events: Vec<SessionMapEvent> = steps
        .iter()
        .enumerate()
        .filter_map(|(seq, step)| {
            let targets: Vec<SessionMapTarget> = step
                .file_touches
                .iter()
                .filter_map(|t| {
                    normalize_path(repo_root, &t.path).map(|path| {
                        touched.insert(path.clone());
                        SessionMapTarget {
                            path,
                            touch: touch_to_mindwalk(&t.kind).to_string(),
                        }
                    })
                })
                .collect();
            if targets.is_empty() {
                return None;
            }
            Some(SessionMapEvent {
                seq,
                tool: "grill".into(),
                action: "other".into(),
                summary: step.label.clone(),
                targets,
                is_error: false,
            })
        })
        .collect();
    stats.event_count = events.len();
    stats.files_touched = touched.len();
    stats.user_turns = steps.len();
    stats.edited = events
        .iter()
        .flat_map(|e| e.targets.iter())
        .filter(|t| t.touch == "edit")
        .count();
    stats.read = events
        .iter()
        .flat_map(|e| e.targets.iter())
        .filter(|t| t.touch == "read")
        .count();
    let marks: Vec<SessionMapMark> = steps
        .iter()
        .enumerate()
        .map(|(seq, step)| SessionMapMark {
            seq,
            mark_type: "user-message".into(),
            note: step.label.clone(),
        })
        .collect();
    (events, marks, stats)
}

pub fn build_session_map(
    repo_path: &str,
    session_path: &str,
    source: &str,
) -> Result<SessionMap, String> {
    let repo = if repo_path.is_empty() {
        crate::replay::infer_repo_from_session(session_path)
            .map(PathBuf::from)
            .unwrap_or_default()
    } else {
        PathBuf::from(repo_path)
    };

    let (citymap_source, mut files) = if repo.is_dir() {
        if let Some(mw) = try_mindwalk_citymap(&repo) {
            ("mindwalk".into(), mw)
        } else {
            let entries = build_citymap_files(&repo)?;
            ("native".into(), layout_citymap(&entries))
        }
    } else {
        ("native".into(), vec![])
    };

    let (events, marks, stats) = if source == "transcript" && repo.is_dir() {
        build_cursor_trace(&repo, session_path)?
    } else {
        let steps = crate::replay::get_replay_timeline(source, session_path)?;
        if repo.is_dir() {
            build_trace_from_steps(&repo, &steps)
        } else {
            build_trace_from_steps(Path::new("."), &steps)
        }
    };

    let mut known: HashMap<String, u32> = HashMap::new();
    for f in &files {
        known.insert(f.path.clone(), f.id);
    }
    for ev in &events {
        for t in &ev.targets {
            if !known.contains_key(&t.path) {
                let id = files.len() as u32;
                files.push(SessionMapFile {
                    id,
                    path: t.path.clone(),
                    x: (id as f64 * 1.7) % 40.0,
                    z: (id as f64 * 0.9) % 40.0,
                    w: 1.0,
                    d: 1.0,
                    height: 0.5,
                    ghost: true,
                    lines: 1,
                });
                known.insert(t.path.clone(), id);
            }
        }
    }

    Ok(SessionMap {
        repo_root: if repo.is_dir() {
            repo.display().to_string()
        } else {
            String::new()
        },
        session_path: session_path.to_string(),
        citymap_source,
        files,
        events,
        marks,
        stats,
    })
}

#[derive(Serialize)]
struct MindwalkActionCounts {
    search: usize,
    read: usize,
    edit: usize,
    exec: usize,
    verify: usize,
    other: usize,
}

#[derive(Serialize)]
struct MindwalkTraceTarget {
    path: String,
    touch: String,
}

#[derive(Serialize)]
struct MindwalkTraceEvent {
    seq: usize,
    tool: String,
    action: String,
    targets: Vec<MindwalkTraceTarget>,
    #[serde(rename = "resultBytes")]
    result_bytes: u64,
    #[serde(rename = "isError")]
    is_error: bool,
    summary: String,
}

#[derive(Serialize)]
struct MindwalkTraceMark {
    seq: usize,
    #[serde(rename = "type")]
    mark_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    note: Option<String>,
}

#[derive(Serialize)]
struct MindwalkTraceObservability {
    reads: &'static str,
    errors: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MindwalkTraceStats {
    files_in_repo: usize,
    fovea: usize,
    parafovea: usize,
    edited: usize,
    events_before_first_edit: usize,
    regression_rate: f64,
    error_rate: f64,
    actions: MindwalkActionCounts,
    errors: MindwalkActionCounts,
    max_edits_per_file: usize,
    churn_files: usize,
    user_turns: usize,
    compactions: usize,
    subagents: usize,
    result_bytes: u64,
    edits_after_last_verify: usize,
    observability: MindwalkTraceObservability,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MindwalkTraceSession {
    id: String,
    harness: String,
    event_count: usize,
    #[serde(skip_serializing_if = "String::is_empty")]
    cwd: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    path: String,
}

#[derive(Serialize)]
struct MindwalkTraceV1 {
    version: u8,
    session: MindwalkTraceSession,
    events: Vec<MindwalkTraceEvent>,
    marks: Vec<MindwalkTraceMark>,
    stats: MindwalkTraceStats,
}

fn action_counts(events: &[SessionMapEvent]) -> MindwalkActionCounts {
    let mut counts = MindwalkActionCounts {
        search: 0,
        read: 0,
        edit: 0,
        exec: 0,
        verify: 0,
        other: 0,
    };
    for ev in events {
        match ev.action.as_str() {
            "search" => counts.search += 1,
            "read" => counts.read += 1,
            "edit" => counts.edit += 1,
            "exec" => counts.exec += 1,
            "verify" => counts.verify += 1,
            _ => counts.other += 1,
        }
    }
    counts
}

fn error_action_counts(events: &[SessionMapEvent]) -> MindwalkActionCounts {
    let mut counts = MindwalkActionCounts {
        search: 0,
        read: 0,
        edit: 0,
        exec: 0,
        verify: 0,
        other: 0,
    };
    for ev in events.iter().filter(|e| e.is_error) {
        match ev.action.as_str() {
            "search" => counts.search += 1,
            "read" => counts.read += 1,
            "edit" => counts.edit += 1,
            "exec" => counts.exec += 1,
            "verify" => counts.verify += 1,
            _ => counts.other += 1,
        }
    }
    counts
}

fn normalize_mindwalk_action(action: &str) -> String {
    match action {
        "search" | "read" | "edit" | "exec" | "verify" | "other" => action.to_string(),
        _ => "other".into(),
    }
}

pub fn export_cursor_mindwalk_trace(
    repo_path: &str,
    session_path: &str,
    source: &str,
) -> Result<String, String> {
    let map = build_session_map(repo_path, session_path, source)?;
    let session_id = Path::new(session_path)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("cursor-session")
        .to_string();
    let harness = if source == "grill" {
        "grill"
    } else {
        "cursor"
    };

    let events: Vec<MindwalkTraceEvent> = map
        .events
        .iter()
        .map(|ev| MindwalkTraceEvent {
            seq: ev.seq,
            tool: ev.tool.clone(),
            action: normalize_mindwalk_action(&ev.action),
            targets: ev
                .targets
                .iter()
                .map(|t| MindwalkTraceTarget {
                    path: t.path.clone(),
                    touch: if t.touch == "edit" || t.touch == "read" || t.touch == "hit" {
                        t.touch.clone()
                    } else {
                        "hit".into()
                    },
                })
                .collect(),
            result_bytes: 0,
            is_error: ev.is_error,
            summary: ev.summary.clone(),
        })
        .collect();

    let marks: Vec<MindwalkTraceMark> = map
        .marks
        .iter()
        .map(|m| MindwalkTraceMark {
            seq: m.seq,
            mark_type: if m.mark_type == "user-message" {
                "user-message".into()
            } else {
                "user-message".into()
            },
            note: if m.note.is_empty() {
                None
            } else {
                Some(m.note.chars().take(2000).collect())
            },
        })
        .collect();

    let actions = action_counts(&map.events);
    let errors = error_action_counts(&map.events);
    let error_rate = if map.events.is_empty() {
        0.0
    } else {
        map.stats.errors as f64 / map.events.len() as f64
    };
    let first_edit = map
        .events
        .iter()
        .position(|e| e.action == "edit")
        .unwrap_or(map.events.len());

    let trace = MindwalkTraceV1 {
        version: 1,
        session: MindwalkTraceSession {
            id: session_id.clone(),
            harness: harness.into(),
            event_count: events.len(),
            cwd: map.repo_root.clone(),
            path: session_path.to_string(),
        },
        events,
        marks,
        stats: MindwalkTraceStats {
            files_in_repo: map.files.len(),
            fovea: map.stats.files_touched,
            parafovea: map.stats.files_touched,
            edited: map.stats.edited,
            events_before_first_edit: first_edit,
            regression_rate: 0.0,
            error_rate: error_rate,
            actions,
            errors,
            max_edits_per_file: 0,
            churn_files: 0,
            user_turns: map.stats.user_turns,
            compactions: 0,
            subagents: 0,
            result_bytes: 0,
            edits_after_last_verify: map.stats.edited,
            observability: MindwalkTraceObservability {
                reads: "estimated",
                errors: "exact",
            },
        },
    };

    let cache_dir = dirs::home_dir()
        .ok_or("no home dir")?
        .join(".cache/memspine/mindwalk-traces");
    std::fs::create_dir_all(&cache_dir).map_err(|e| e.to_string())?;
    let out_path = cache_dir.join(format!("{session_id}.trace.json"));
    let raw = serde_json::to_string_pretty(&trace).map_err(|e| e.to_string())?;
    std::fs::write(&out_path, raw).map_err(|e| e.to_string())?;
    Ok(out_path.display().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn layout_citymap_produces_files() {
        let entries = vec![("src/a.rs".into(), 100), ("src/b.rs".into(), 50)];
        let laid = layout_citymap(&entries);
        assert_eq!(laid.len(), 2);
        assert!(laid[0].height > 0.0);
    }

    #[test]
    fn build_citymap_from_repo() {
        let dir = std::env::temp_dir().join(format!("memspine-map-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("src")).unwrap();
        fs::write(dir.join("src/lib.rs"), "fn main() {}\n".repeat(10)).unwrap();
        let entries = build_citymap_files(&dir).unwrap();
        assert!(!entries.is_empty());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn build_grill_session_map_has_citymap() {
        let home = dirs::home_dir().expect("home");
        let path = home.join(".grill_sessions/memspine-vault-force-graph.json");
        if !path.is_file() {
            return;
        }
        let repo = crate::replay::infer_repo_from_session(path.to_str().unwrap())
            .expect("grill repo");
        let map = build_session_map(&repo, path.to_str().unwrap(), "grill").expect("map");
        assert!(!map.files.is_empty(), "citymap files");
        assert!(map.stats.user_turns > 0, "grill marks/steps");
    }
}
