use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use crate::replay::mindwalk_binary;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct MindwalkEmbedStatus {
    pub running: bool,
    pub url: Option<String>,
    pub mode: Option<String>,
    pub label: Option<String>,
    pub error: Option<String>,
    pub native_session_count: Option<usize>,
}

struct EmbedProcess {
    child: Child,
    url: String,
    mode: String,
    label: String,
}

static EMBED: Mutex<Option<EmbedProcess>> = Mutex::new(None);

fn empty_status() -> MindwalkEmbedStatus {
    MindwalkEmbedStatus {
        running: false,
        url: None,
        mode: None,
        label: None,
        error: None,
        native_session_count: None,
    }
}

fn native_session_count(port: u16) -> Option<usize> {
    let body = http_get_body(port, "/api/sessions").ok()?;
    let list = serde_json::from_str::<Vec<SessionListItem>>(&body).ok()?;
    Some(list.len())
}

fn status_from_running(p: &EmbedProcess) -> MindwalkEmbedStatus {
    let port = p
        .url
        .split(':')
        .nth(2)
        .and_then(|rest| rest.split('/').next())
        .and_then(|s| s.parse::<u16>().ok());
    let native_session_count = if p.mode == "serve" {
        port.and_then(native_session_count)
    } else {
        None
    };
    MindwalkEmbedStatus {
        running: true,
        url: Some(p.url.clone()),
        mode: Some(p.mode.clone()),
        label: Some(p.label.clone()),
        error: None,
        native_session_count,
    }
}

pub fn embed_status() -> MindwalkEmbedStatus {
    let Ok(mut guard) = EMBED.lock() else {
        return empty_status();
    };
    let Some(proc) = guard.as_mut() else {
        return empty_status();
    };
    match proc.child.try_wait() {
        Ok(Some(_status)) => {
            guard.take();
            MindwalkEmbedStatus {
                running: false,
                url: None,
                mode: None,
                label: None,
                error: Some("mindwalk process exited".into()),
                native_session_count: None,
            }
        }
        Ok(None) => status_from_running(proc),
        Err(e) => {
            guard.take();
            MindwalkEmbedStatus {
                running: false,
                url: None,
                mode: None,
                label: None,
                error: Some(e.to_string()),
                native_session_count: None,
            }
        }
    }
}

pub fn embed_stop() -> MindwalkEmbedStatus {
    if let Ok(mut guard) = EMBED.lock() {
        if let Some(mut proc) = guard.take() {
            let _ = proc.child.kill();
            let _ = proc.child.wait();
        }
    }
    empty_status()
}

fn pick_free_port() -> Result<u16, String> {
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    Ok(listener.local_addr().map_err(|e| e.to_string())?.port())
}

fn wait_for_port(port: u16, timeout_ms: u64) -> Result<(), String> {
    let deadline = Instant::now() + Duration::from_millis(timeout_ms);
    while Instant::now() < deadline {
        if TcpStream::connect(("127.0.0.1", port)).is_ok() {
            return Ok(());
        }
        thread::sleep(Duration::from_millis(40));
    }
    Err(format!(
        "mindwalk did not start listening on 127.0.0.1:{port} within {timeout_ms}ms"
    ))
}

fn http_get_body(port: u16, path: &str) -> Result<String, String> {
    let mut stream =
        TcpStream::connect(("127.0.0.1", port)).map_err(|e| format!("connect: {e}"))?;
    stream
        .set_read_timeout(Some(Duration::from_secs(3)))
        .map_err(|e| e.to_string())?;
    let req = format!(
        "GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\nAccept: application/json\r\n\r\n"
    );
    stream
        .write_all(req.as_bytes())
        .map_err(|e| format!("write: {e}"))?;
    let mut buf = Vec::new();
    stream
        .read_to_end(&mut buf)
        .map_err(|e| format!("read: {e}"))?;
    let raw = String::from_utf8_lossy(&buf);
    raw.split("\r\n\r\n")
        .nth(1)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "empty HTTP response".into())
}

#[derive(Deserialize)]
struct SessionListItem {
    key: String,
    path: String,
}

fn resolve_session_url(port: u16, session_path: &str) -> String {
    let base = format!("http://127.0.0.1:{port}/");
    let Ok(body) = http_get_body(port, "/api/sessions") else {
        return session_fallback_url(port, session_path);
    };
    let Ok(list) = serde_json::from_str::<Vec<SessionListItem>>(&body) else {
        return session_fallback_url(port, session_path);
    };
    let target = PathBuf::from(session_path);
    let target_canon = target.canonicalize().unwrap_or(target);
    for item in list {
        let item_path = PathBuf::from(&item.path);
        let item_canon = item_path.canonicalize().unwrap_or(item_path);
        if item_canon == target_canon {
            return format!(
                "http://127.0.0.1:{port}/?session={}",
                urlencoding_encode(&item.key)
            );
        }
    }
    let _ = base;
    session_fallback_url(port, session_path)
}

fn session_fallback_url(port: u16, session_path: &str) -> String {
    let stem = Path::new(session_path)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("session");
    format!(
        "http://127.0.0.1:{port}/?session={}",
        urlencoding_encode(stem)
    )
}

fn urlencoding_encode(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

fn spawn_mindwalk(
    args: &[&str],
    mode: &str,
    label: String,
    session_path_for_url: Option<&str>,
) -> Result<MindwalkEmbedStatus, String> {
    embed_stop();
    let bin = mindwalk_binary().ok_or_else(|| {
        let s = crate::replay::mindwalk_status();
        format!("mindwalk not installed. {}", s.install_hint)
    })?;
    let port = pick_free_port()?;
    let port_s = port.to_string();

    let mut cmd = Command::new(&bin);
    cmd.arg(args[0])
        .arg("--no-open")
        .arg("--port")
        .arg(&port_s);
    for arg in &args[1..] {
        cmd.arg(arg);
    }
    cmd.stdout(Stdio::null()).stderr(Stdio::null());

    let mut child = cmd.spawn().map_err(|e| format!("spawn mindwalk: {e}"))?;

    if let Err(e) = wait_for_port(port, 8000) {
        let _ = child.kill();
        let _ = child.wait();
        return Err(e);
    }

    let final_url = match mode {
        "session" => resolve_session_url(
            port,
            session_path_for_url.unwrap_or(""),
        ),
        "map" => format!("http://127.0.0.1:{port}/?map=1"),
        _ => format!("http://127.0.0.1:{port}/"),
    };

    let proc = EmbedProcess {
        child,
        url: final_url,
        mode: mode.to_string(),
        label,
    };
    let status = status_from_running(&proc);
    if let Ok(mut guard) = EMBED.lock() {
        *guard = Some(proc);
    }
    Ok(status)
}

pub fn embed_serve() -> Result<MindwalkEmbedStatus, String> {
    spawn_mindwalk(&["serve"], "serve", "All sessions".into(), None)
}

pub fn embed_session(session_path: &str) -> Result<MindwalkEmbedStatus, String> {
    let path = PathBuf::from(session_path);
    if !path.exists() {
        return Err(format!("session file not found: {session_path}"));
    }
    let label = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("session")
        .to_string();
    spawn_mindwalk(
        &["open", session_path],
        "session",
        label,
        Some(session_path),
    )
}

pub fn embed_map(repo_path: &str) -> Result<MindwalkEmbedStatus, String> {
    let path = PathBuf::from(repo_path);
    if !path.is_dir() {
        return Err(format!("repo path not found: {repo_path}"));
    }
    let label = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("repo")
        .to_string();
    spawn_mindwalk(&["map", repo_path], "map", label, None)
}

pub fn ensure_stopped_on_exit() {
    embed_stop();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn urlencoding_handles_spaces() {
        assert_eq!(urlencoding_encode("a b"), "a%20b");
    }
}
