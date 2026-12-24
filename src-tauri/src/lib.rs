mod mindwalk_embed;
mod replay;
mod session_map;
pub mod vault;

use mindwalk_embed::MindwalkEmbedStatus;
use replay::{
    MindwalkStatus, ReplaySessionSummary, ReplayStep,
};
use session_map::SessionMap;
use vault::{
    DecisionLockDetail, DecisionLockSummary, InboxItem, NoteDetail, NoteSummary, RepoSummary,
    VaultGraph, VaultSettings,
};

fn root() -> std::path::PathBuf {
    vault::resolve_vault_root()
}

#[tauri::command]
fn get_vault_root() -> String {
    root().display().to_string()
}

#[tauri::command]
fn ensure_vault() -> Result<String, String> {
    let r = root();
    vault::ensure_vault(&r)?;
    Ok(r.display().to_string())
}

#[tauri::command]
fn vault_problems() -> Vec<String> {
    vault::vault_problems(&root())
}

#[tauri::command]
fn get_vault_settings() -> Result<VaultSettings, String> {
    vault::get_vault_settings()
}

#[tauri::command]
fn inspect_vault_folder(path: String) -> Result<vault::FolderCheck, String> {
    vault::inspect_vault_folder(&path)
}

#[tauri::command]
fn vault_env_override() -> Option<String> {
    vault::env_vault_override()
}

#[tauri::command]
fn set_vault_root(path: String) -> Result<String, String> {
    vault::set_vault_root(&path)
}

#[tauri::command]
fn list_locks() -> Result<Vec<DecisionLockSummary>, String> {
    let r = root();
    vault::ensure_vault(&r)?;
    vault::list_locks(&r)
}

#[tauri::command]
fn list_locks_for_repo(repo_name: String) -> Result<Vec<DecisionLockSummary>, String> {
    let r = root();
    vault::ensure_vault(&r)?;
    vault::list_locks_for_repo(&r, &repo_name)
}

#[tauri::command]
fn read_lock(path: String) -> Result<DecisionLockDetail, String> {
    vault::checked_vault_path(&root(), &path, &["locks", "inbox"])?;
    vault::read_lock(&path)
}

#[tauri::command]
fn create_lock(
    title: String,
    id: Option<String>,
    status: String,
    repos: Vec<String>,
    body: String,
) -> Result<DecisionLockDetail, String> {
    let r = root();
    vault::ensure_vault(&r)?;
    vault::create_lock(&r, &title, id.as_deref(), &status, &repos, &body)
}

#[tauri::command]
fn update_lock_status(path: String, status: String) -> Result<DecisionLockDetail, String> {
    let r = root();
    let detail = vault::update_lock_status(&r, &path, &status)?;
    let _ = vault::rebuild_graph(&r);
    Ok(detail)
}

#[tauri::command]
fn update_lock_body(
    path: String,
    expected_raw: String,
    body: String,
) -> Result<DecisionLockDetail, String> {
    let r = root();
    vault::update_lock_body(&r, &path, &expected_raw, &body)
}

#[tauri::command]
fn update_lock_supersedes(
    path: String,
    supersedes: Vec<String>,
) -> Result<DecisionLockDetail, String> {
    let r = root();
    let detail = vault::update_lock_supersedes(&r, &path, supersedes)?;
    let _ = vault::rebuild_graph(&r);
    Ok(detail)
}

#[tauri::command]
fn search_locks(query: String) -> Result<Vec<DecisionLockSummary>, String> {
    let r = root();
    vault::ensure_vault(&r)?;
    vault::search_locks(&r, &query)
}

#[tauri::command]
fn search_notes(query: String) -> Result<Vec<NoteSummary>, String> {
    let r = root();
    vault::ensure_vault(&r)?;
    vault::search_notes(&r, &query)
}

#[tauri::command]
fn list_notes() -> Result<Vec<NoteSummary>, String> {
    let r = root();
    vault::ensure_vault(&r)?;
    vault::list_notes(&r)
}

#[tauri::command]
fn read_note(path: String) -> Result<NoteDetail, String> {
    vault::checked_vault_path(&root(), &path, &["notes"])?;
    vault::read_note(&path)
}

#[tauri::command]
fn list_repos() -> Result<Vec<RepoSummary>, String> {
    let r = root();
    vault::ensure_vault(&r)?;
    vault::list_repos(&r)
}

#[tauri::command]
fn list_repo_files(repo_name: String) -> Result<Vec<NoteSummary>, String> {
    let r = root();
    vault::list_repo_files(&r, &repo_name)
}

#[tauri::command]
fn read_repo_overlay(path: String) -> Result<NoteDetail, String> {
    vault::checked_vault_path(&root(), &path, &["repos"])?;
    vault::read_repo_overlay(&path)
}

#[tauri::command]
fn get_graph() -> Result<VaultGraph, String> {
    let r = root();
    vault::ensure_vault(&r)?;
    vault::load_graph(&r)
}

#[tauri::command]
fn rebuild_graph() -> Result<VaultGraph, String> {
    let r = root();
    vault::ensure_vault(&r)?;
    vault::rebuild_graph(&r)
}

#[tauri::command]
fn promote_inbox_item(
    inbox_path: String,
    status: String,
    overwrite_proposed: bool,
) -> Result<DecisionLockDetail, String> {
    let r = root();
    vault::ensure_vault(&r)?;
    vault::promote_inbox_item(&r, &inbox_path, &status, overwrite_proposed)
}

#[tauri::command]
fn dismiss_inbox_item(inbox_path: String) -> Result<(), String> {
    let r = root();
    vault::ensure_vault(&r)?;
    vault::dismiss_inbox_item(&r, &inbox_path)
}

#[tauri::command]
fn list_inbox() -> Result<Vec<InboxItem>, String> {
    let r = root();
    vault::ensure_vault(&r)?;
    vault::list_inbox(&r)
}

#[tauri::command]
fn scan_grill_adapter() -> Result<vault::ScanResult, String> {
    let r = root();
    vault::ensure_vault(&r)?;
    vault::scan_grill_sessions(&r)
}

#[tauri::command]
fn scan_agents_md_adapter() -> Result<vault::ScanResult, String> {
    let r = root();
    vault::ensure_vault(&r)?;
    vault::scan_agents_md_adapter(&r)
}

#[tauri::command]
fn scan_transcripts_adapter() -> Result<vault::ScanResult, String> {
    let r = root();
    vault::ensure_vault(&r)?;
    vault::scan_transcripts_adapter(&r)
}

#[tauri::command]
fn scan_inbox_import_adapter() -> Result<vault::ScanResult, String> {
    let r = root();
    vault::ensure_vault(&r)?;
    vault::scan_inbox_import_adapter(&r)
}

#[tauri::command]
fn mindwalk_status() -> MindwalkStatus {
    replay::mindwalk_status()
}

#[tauri::command]
fn mindwalk_embed_status() -> MindwalkEmbedStatus {
    mindwalk_embed::embed_status()
}

#[tauri::command]
fn mindwalk_embed_stop() -> MindwalkEmbedStatus {
    mindwalk_embed::embed_stop()
}

#[tauri::command]
fn mindwalk_embed_serve() -> Result<MindwalkEmbedStatus, String> {
    mindwalk_embed::embed_serve()
}

#[tauri::command]
fn mindwalk_embed_session(session_path: String) -> Result<MindwalkEmbedStatus, String> {
    mindwalk_embed::embed_session(&session_path)
}

#[tauri::command]
fn mindwalk_embed_map(repo_path: String) -> Result<MindwalkEmbedStatus, String> {
    mindwalk_embed::embed_map(&repo_path)
}

#[tauri::command]
fn mindwalk_open_session(session_path: String) -> Result<String, String> {
    let status = mindwalk_embed::embed_session(&session_path)?;
    Ok(format!(
        "Embedded mindwalk session: {}",
        status.url.unwrap_or_default()
    ))
}

#[tauri::command]
fn mindwalk_open_map(repo_path: String) -> Result<String, String> {
    let status = mindwalk_embed::embed_map(&repo_path)?;
    Ok(format!(
        "Embedded mindwalk repo map: {}",
        status.url.unwrap_or_default()
    ))
}

#[tauri::command]
fn list_replay_sessions() -> Result<Vec<ReplaySessionSummary>, String> {
    replay::list_replay_sessions()
}

#[tauri::command]
fn get_replay_timeline(source: String, path: String) -> Result<Vec<ReplayStep>, String> {
    replay::get_replay_timeline(&source, &path)
}

#[tauri::command]
fn build_session_map(
    repo_path: String,
    session_path: String,
    source: String,
) -> Result<SessionMap, String> {
    session_map::build_session_map(&repo_path, &session_path, &source)
}

#[tauri::command]
fn export_cursor_mindwalk_trace(
    repo_path: String,
    session_path: String,
    source: String,
) -> Result<String, String> {
    session_map::export_cursor_mindwalk_trace(&repo_path, &session_path, &source)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            get_vault_root,
            ensure_vault,
            vault_problems,
            get_vault_settings,
            set_vault_root,
            inspect_vault_folder,
            vault_env_override,
            list_locks,
            list_locks_for_repo,
            read_lock,
            create_lock,
            update_lock_status,
            update_lock_body,
            update_lock_supersedes,
            search_locks,
            search_notes,
            list_notes,
            read_note,
            list_repos,
            list_repo_files,
            read_repo_overlay,
            get_graph,
            rebuild_graph,
            list_inbox,
            promote_inbox_item,
            dismiss_inbox_item,
            scan_grill_adapter,
            scan_agents_md_adapter,
            scan_transcripts_adapter,
            scan_inbox_import_adapter,
            mindwalk_status,
            mindwalk_embed_status,
            mindwalk_embed_stop,
            mindwalk_embed_serve,
            mindwalk_embed_session,
            mindwalk_embed_map,
            mindwalk_open_session,
            mindwalk_open_map,
            list_replay_sessions,
            get_replay_timeline,
            build_session_map,
            export_cursor_mindwalk_trace,
        ])
        .on_window_event(|_window, event| {
            if matches!(event, tauri::WindowEvent::CloseRequested { .. }) {
                mindwalk_embed::ensure_stopped_on_exit();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
