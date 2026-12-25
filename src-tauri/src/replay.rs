use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ReplaySessionSummary {
    pub id: String,
    pub label: String,
    pub source: String,
    pub path: String,
    pub repo_path: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct FileTouch {
    pub path: String,
    pub kind: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ReplayStep {
    pub index: usize,
    pub label: String,
    pub body: String,
    pub lock_ids: Vec<String>,
    pub file_touches: Vec<FileTouch>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct MindwalkStatus {
    pub installed: bool,
    pub binary: Option<String>,
    pub install_hint: String,
    /// mindwalk Browse can replay traces from these dirs only.
    pub claude_codex_traces: bool,
}

fn trace_dir_has_entries(path: &Path) -> bool {
    if !path.is_dir() {
        return false;
    }
    std::fs::read_dir(path)
        .map(|mut entries| entries.next().is_some())
        .unwrap_or(false)
}

pub fn claude_codex_traces_available() -> bool {
    let Some(home) = dirs::home_dir() else {
        return false;
    };
    trace_dir_has_entries(&home.join(".claude/projects"))
        || trace_dir_has_entries(&home.join(".codex/sessions"))
}

pub fn extract_lock_ids(text: &str) -> Vec<String> {
    let mut ids = HashSet::new();
    let mut rest = text;
    while let Some(start) = rest.find("[[") {
        let after = &rest[start + 2..];
        if let Some(end) = after.find("]]") {
            let inner = after[..end].trim();
            if !inner.is_empty() {
                let id = inner.split('|').next().unwrap_or(inner).trim();
                if !id.is_empty() {
                    ids.insert(id.to_string());
                }
            }
            rest = &after[end + 2..];
        } else {
            break;
        }
    }
    for token in text.split(|c: char| !c.is_ascii_alphanumeric() && c != '-' && c != '_') {
        if token.starts_with("memspine-") && token.len() > 9 {
            ids.insert(token.to_string());
        }
    }
    let mut out: Vec<_> = ids.into_iter().collect();
    out.sort();
    out
}

fn touch_kind_for_tool(name: &str) -> &'static str {
    match name {
        "Write" | "StrReplace" | "Delete" | "EditNotebook" => "edited",
        "Read" => "read",
        _ => "seen",
    }
}

pub fn merge_touches(into: &mut Vec<FileTouch>, new: Vec<FileTouch>) {
    for touch in new {
        if let Some(existing) = into.iter_mut().find(|t| t.path == touch.path) {
            let rank = |k: &str| match k {
                "edited" => 3,
                "read" => 2,
                _ => 1,
            };
            if rank(&touch.kind) > rank(&existing.kind) {
                existing.kind = touch.kind;
            }
        } else {
            into.push(touch);
        }
    }
}

fn extract_file_touches_from_tool(name: &str, input: &serde_json::Value) -> Vec<FileTouch> {
    let kind = touch_kind_for_tool(name);
    let mut paths = vec![];
    if let Some(p) = input.get("path").and_then(|v| v.as_str()) {
        paths.push(p.to_string());
    }
    if let Some(p) = input.get("target_notebook").and_then(|v| v.as_str()) {
        paths.push(p.to_string());
    }
    paths.sort();
    paths.dedup();
    paths
        .into_iter()
        .map(|path| FileTouch {
            path,
            kind: kind.to_string(),
        })
        .collect()
}

pub fn extract_file_touches_from_tool_pub(name: &str, input: &serde_json::Value) -> Vec<FileTouch> {
    extract_file_touches_from_tool(name, input)
}

pub fn extract_file_touches_from_message(v: &serde_json::Value) -> Vec<FileTouch> {
    let mut out = vec![];
    let Some(content) = v.pointer("/message/content").and_then(|c| c.as_array()) else {
        return out;
    };
    for block in content {
        if block.get("type").and_then(|t| t.as_str()) != Some("tool_use") {
            continue;
        }
        let name = block.get("name").and_then(|n| n.as_str()).unwrap_or("");
        let input = block.get("input").unwrap_or(&serde_json::Value::Null);
        merge_touches(&mut out, extract_file_touches_from_tool(name, input));
    }
    out
}

fn looks_like_repo_file(token: &str) -> bool {
    token.ends_with(".rs")
        || token.ends_with(".tsx")
        || token.ends_with(".ts")
        || token.ends_with(".md")
        || token.ends_with(".json")
        || token.ends_with(".css")
        || token.ends_with(".jsonl")
}

fn extract_paths_from_text(text: &str) -> Vec<FileTouch> {
    let mut out = vec![];
    let mut seen = std::collections::HashSet::new();
    for token in text.split_whitespace() {
        let trimmed = token.trim_matches(|c: char| {
            c == '`' || c == '"' || c == '\'' || c == '(' || c == ')' || c == ','
                || c == '.' || c == ';' || c == ':'
        });
        if trimmed.is_empty() || trimmed.starts_with("http") {
            continue;
        }
        let candidate = if trimmed.contains('/') && looks_like_repo_file(trimmed) {
            Some(trimmed.to_string())
        } else if looks_like_repo_file(trimmed) {
            Some(trimmed.to_string())
        } else {
            None
        };
        if let Some(path) = candidate {
            if seen.insert(path.clone()) {
                out.push(FileTouch {
                    path,
                    kind: "seen".into(),
                });
            }
        }
    }
    out
}

fn infer_repo_from_grill_json(path: &Path) -> Option<String> {
    let raw = std::fs::read_to_string(path).ok()?;
    let v: serde_json::Value = serde_json::from_str(&raw).ok()?;
    let plan = v.get("plan_source").and_then(|s| s.as_str())?;
    let mut dir = PathBuf::from(plan);
    if dir.is_file() {
        dir.pop();
    }
    loop {
        if dir.join("package.json").is_file()
            || dir.join(".git").exists()
            || dir.join("Cargo.toml").is_file()
        {
            return Some(dir.display().to_string());
        }
        if !dir.pop() {
            break;
        }
    }
    None
}

fn infer_repo_from_transcript_path(path: &Path) -> Option<String> {
    let home = dirs::home_dir()?;
    let s = path.to_string_lossy();
    if let Some(idx) = s.find("/.cursor/projects/") {
        let after = &s[idx + "/.cursor/projects/".len()..];
        let slug = after.split('/').next().unwrap_or("");
        if let Some(name) = slug.strip_prefix("Users-rachit-Projects-") {
            return Some(format!("{}/Projects/{}", home.display(), name));
        }
        if let Some(name) = slug.strip_prefix("Users-rachit-Documents-GitHub-") {
            return Some(format!("{}/Documents/GitHub/{}", home.display(), name));
        }
    }
    None
}

pub fn infer_repo_from_session(session_path: &str) -> Option<String> {
    let path = PathBuf::from(session_path);
    if path.extension().and_then(|e| e.to_str()) == Some("json") {
        if let Some(repo) = infer_repo_from_grill_json(&path) {
            return Some(repo);
        }
    }
    path.parent()
        .and_then(infer_repo_from_transcript_path)
}

pub fn infer_repo_from_transcript_path_for_scan(path: &Path) -> Option<String> {
    infer_repo_from_transcript_path(path)
}

fn mindwalk_candidates() -> Vec<PathBuf> {
    let mut out = vec![];
    if let Some(home) = dirs::home_dir() {
        out.push(home.join(".local/bin/mindwalk"));
    }
    out.push(PathBuf::from("mindwalk"));
    out
}

pub fn mindwalk_status() -> MindwalkStatus {
    for candidate in mindwalk_candidates() {
        if candidate == Path::new("mindwalk") {
            if Command::new("mindwalk")
                .arg("help")
                .output()
                .map(|o| o.status.success())
                .unwrap_or(false)
            {
                return MindwalkStatus {
                    installed: true,
                    binary: Some("mindwalk".into()),
                    install_hint: String::new(),
                    claude_codex_traces: claude_codex_traces_available(),
                };
            }
            continue;
        }
        if candidate.is_file() {
            return MindwalkStatus {
                installed: true,
                binary: Some(candidate.display().to_string()),
                install_hint: String::new(),
                claude_codex_traces: claude_codex_traces_available(),
            };
        }
    }
    MindwalkStatus {
        installed: false,
        binary: None,
        install_hint: "curl -fsSL https://raw.githubusercontent.com/cosmtrek/mindwalk/master/scripts/install.sh | sh".into(),
        claude_codex_traces: claude_codex_traces_available(),
    }
}

pub fn mindwalk_binary() -> Option<PathBuf> {
    let status = mindwalk_status();
    if !status.installed {
        return None;
    }
    Some(PathBuf::from(
        status.binary.unwrap_or_else(|| "mindwalk".into()),
    ))
}

pub fn list_replay_sessions() -> Result<Vec<ReplaySessionSummary>, String> {
    let home = dirs::home_dir().ok_or("no home dir")?;
    let mut out = vec![];

    let grill_dir = home.join(".grill_sessions");
    if grill_dir.is_dir() {
        for entry in std::fs::read_dir(&grill_dir).map_err(|e| e.to_string())? {
            let entry = entry.map_err(|e| e.to_string())?;
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("json") {
                continue;
            }
            let parsed = std::fs::read_to_string(&path)
                .ok()
                .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok());
            // Keep a broken file in the list: opening it shows what is wrong with it.
            let Some(v) = parsed else {
                let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("grill");
                out.push(ReplaySessionSummary {
                    id: format!("grill-{stem}"),
                    label: format!("Grill · {stem} (unreadable)"),
                    source: "grill".into(),
                    path: path.display().to_string(),
                    repo_path: None,
                });
                continue;
            };
            if v.get("status").and_then(|s| s.as_str()) != Some("closed") {
                continue;
            }
            let name = v
                .get("name")
                .and_then(|s| s.as_str())
                .unwrap_or_else(|| {
                    path.file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or("grill")
                });
            out.push(ReplaySessionSummary {
                id: format!("grill-{name}"),
                label: format!("Grill · {name}"),
                source: "grill".into(),
                path: path.display().to_string(),
                repo_path: infer_repo_from_grill_json(&path),
            });
        }
    }

    let projects = home.join(".cursor/projects");
    if projects.is_dir() {
        for project_entry in std::fs::read_dir(&projects).map_err(|e| e.to_string())? {
            let project_entry = project_entry.map_err(|e| e.to_string())?;
            let transcripts = project_entry.path().join("agent-transcripts");
            if !transcripts.is_dir() {
                continue;
            }
            let repo_path = infer_repo_from_transcript_path(&transcripts);
            for entry in std::fs::read_dir(&transcripts).map_err(|e| e.to_string())? {
                let entry = entry.map_err(|e| e.to_string())?;
                let path = entry.path();
                if path.extension().and_then(|e| e.to_str()) != Some("jsonl") {
                    continue;
                }
                if path.components().any(|c| c.as_os_str() == "subagents") {
                    continue;
                }
                let stem = path
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("transcript");
                let parent = path
                    .parent()
                    .and_then(|p| p.file_name())
                    .and_then(|s| s.to_str())
                    .unwrap_or("");
                if parent != stem {
                    continue;
                }
                out.push(ReplaySessionSummary {
                    id: format!("transcript-{stem}"),
                    label: format!("Transcript · {stem}"),
                    source: "transcript".into(),
                    path: path.display().to_string(),
                    repo_path: repo_path.clone(),
                });
            }
        }
    }

    out.sort_by(|a, b| a.label.cmp(&b.label));
    Ok(out)
}

fn transcript_step_label(raw: &str) -> String {
    if let Ok(v) = serde_json::from_str::<serde_json::Value>(raw) {
        let role = v.get("role").and_then(|r| r.as_str()).unwrap_or("event");
        if role == "user" {
            if let Some(text) = v
                .pointer("/message/content/0/text")
                .and_then(|t| t.as_str())
            {
                let cleaned = text
                    .lines()
                    .find(|l| l.contains("<user_query>") || !l.starts_with('<'))
                    .unwrap_or(text);
                return cleaned.chars().take(80).collect();
            }
        }
        return format!("{role} turn");
    }
    "line".into()
}

fn transcript_step_body(raw: &str) -> String {
    if let Ok(v) = serde_json::from_str::<serde_json::Value>(raw) {
        if let Some(text) = v
            .pointer("/message/content/0/text")
            .and_then(|t| t.as_str())
        {
            return text.chars().take(400).collect();
        }
    }
    raw.chars().take(200).collect()
}

pub fn get_replay_timeline(source: &str, path: &str) -> Result<Vec<ReplayStep>, String> {
    match source {
        "grill" => {
            let raw = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
            let v: serde_json::Value =
                serde_json::from_str(&raw).map_err(|e| format!("{path}: {e}"))?;
            let Some(locked) = v.get("decisions_locked").and_then(|d| d.as_array()) else {
                return Ok(vec![]);
            };
            Ok(locked
                .iter()
                .enumerate()
                .filter_map(|(i, d)| {
                    let answer = d.get("answer").and_then(|x| x.as_str())?.trim();
                    if answer.is_empty() {
                        return None;
                    }
                    let n = d.get("n").and_then(|x| x.as_u64()).unwrap_or(i as u64);
                    let question = d
                        .get("question")
                        .and_then(|x| x.as_str())
                        .unwrap_or("Grill decision");
                    Some(ReplayStep {
                        index: i,
                        label: format!("Q{n}: {}", question.chars().take(60).collect::<String>()),
                        body: answer.chars().take(400).collect(),
                        lock_ids: extract_lock_ids(answer),
                        file_touches: extract_paths_from_text(answer),
                    })
                })
                .collect())
        }
        "transcript" => {
            let raw = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
            let mut steps = vec![];
            let mut idx = 0usize;
            let mut pending_touches: Vec<FileTouch> = vec![];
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
                    merge_touches(&mut pending_touches, extract_file_touches_from_message(&v));
                    continue;
                }
                if role != "user" {
                    continue;
                }
                let body = transcript_step_body(line);
                let mut file_touches = pending_touches.clone();
                pending_touches.clear();
                merge_touches(&mut file_touches, extract_paths_from_text(&body));
                steps.push(ReplayStep {
                    index: idx,
                    label: transcript_step_label(line),
                    body: body.clone(),
                    lock_ids: extract_lock_ids(&body),
                    file_touches,
                });
                idx += 1;
            }
            if !pending_touches.is_empty() {
                if let Some(last) = steps.last_mut() {
                    merge_touches(&mut last.file_touches, pending_touches);
                }
            }
            Ok(steps)
        }
        _ => Err(format!("unknown replay source: {source}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extract_wikilinks_and_memspine_ids() {
        let text = "See [[memspine-graph-v1-scope]] and memspine-cbm-boundary-v1 for context.";
        let ids = extract_lock_ids(text);
        assert!(ids.contains(&"memspine-graph-v1-scope".to_string()));
        assert!(ids.contains(&"memspine-cbm-boundary-v1".to_string()));
    }

    #[test]
    fn extract_paths_includes_bare_filenames() {
        let touches = extract_paths_from_text(
            "Live = edge-list only (App.tsx graph pane). graph.json nodes lack kind.",
        );
        assert!(touches.iter().any(|t| t.path.contains("App.tsx")));
        assert!(touches.iter().any(|t| t.path.contains("graph.json")));
    }

    #[test]
    fn infer_repo_from_grill_plan_source() {
        let home = dirs::home_dir().expect("home");
        let path = home.join(".grill_sessions/memspine-vault-force-graph.json");
        if !path.is_file() {
            return;
        }
        let repo = infer_repo_from_session(path.to_str().unwrap());
        assert!(repo.is_some());
        assert!(repo.unwrap().contains("memspine"));
    }

    #[test]
    fn extract_file_touches_from_read_tool() {
        let v: serde_json::Value = serde_json::json!({
            "role": "assistant",
            "message": {
                "content": [{
                    "type": "tool_use",
                    "name": "Read",
                    "input": { "path": "/home/dev/project/src/App.tsx" }
                }]
            }
        });
        let touches = extract_file_touches_from_message(&v);
        assert_eq!(touches.len(), 1);
        assert_eq!(touches[0].kind, "read");
        assert!(touches[0].path.ends_with("App.tsx"));
    }
}
