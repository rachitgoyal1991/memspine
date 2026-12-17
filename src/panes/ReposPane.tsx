import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

type RepoSummary = { name: string; path: string };
type RepoFile = {
  id: string;
  title: string;
  path: string;
};
type RepoDetail = {
  id: string;
  title: string;
  body: string;
  path: string;
};
type LockSummary = {
  id: string;
  title: string;
  status: string;
  repos: string[];
  path: string;
};
type LockDetail = {
  id: string;
  title: string;
  status: string;
  repos: string[];
  body: string;
  path: string;
};

export type ReposPaneProps = {
  native: boolean;
  reloadKey?: string;
};

export function ReposPane({ native, reloadKey }: ReposPaneProps) {
  const [repos, setRepos] = useState<RepoSummary[]>([]);
  const [files, setFiles] = useState<RepoFile[]>([]);
  const [locks, setLocks] = useState<LockSummary[]>([]);
  const [activeRepo, setActiveRepo] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<RepoDetail | null>(null);
  const [selectedLock, setSelectedLock] = useState<LockDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRepos = useCallback(async () => {
    if (!native) {
      setRepos([]);
      return;
    }
    try {
      setRepos(await invoke<RepoSummary[]>("list_repos"));
    } catch (e) {
      setError(String(e));
    }
  }, [native]);

  useEffect(() => {
    void loadRepos();
  }, [loadRepos, reloadKey]);

  async function loadFile(file: RepoFile) {
    if (!native) return;
    setError(null);
    setSelectedLock(null);
    try {
      setSelectedFile(
        await invoke<RepoDetail>("read_repo_overlay", { path: file.path }),
      );
    } catch (e) {
      setError(String(e));
      setSelectedFile(null);
    }
  }

  async function loadLock(lock: LockSummary) {
    if (!native) return;
    setError(null);
    setSelectedFile(null);
    try {
      setSelectedLock(
        await invoke<LockDetail>("read_lock", { path: lock.path }),
      );
    } catch (e) {
      setError(String(e));
      setSelectedLock(null);
    }
  }

  async function pickRepo(name: string) {
    if (!native) return;
    setActiveRepo(name);
    setSelectedFile(null);
    setSelectedLock(null);
    setError(null);
    try {
      const [nextFiles, nextLocks] = await Promise.all([
        invoke<RepoFile[]>("list_repo_files", { repoName: name }),
        invoke<LockSummary[]>("list_locks_for_repo", { repoName: name }),
      ]);
      setFiles(nextFiles);
      setLocks(nextLocks);
      if (nextFiles.length > 0) {
        await loadFile(nextFiles[0]);
      } else if (nextLocks.length > 0) {
        await loadLock(nextLocks[0]);
      }
    } catch (e) {
      setError(String(e));
      setFiles([]);
      setLocks([]);
    }
  }

  return (
    <div className="split repos-pane">
      <div className="repos-list">
        <h2>Repos</h2>
        <ul className="list">
          {repos.map((repo) => (
            <li key={repo.name}>
              <button
                type="button"
                className={activeRepo === repo.name ? "row active" : "row"}
                onClick={() => void pickRepo(repo.name)}
              >
                <strong>{repo.name}</strong>
              </button>
            </li>
          ))}
          {repos.length === 0 && (
            <li className="empty">
              No repos yet — tag locks with <code>repos:</code> in frontmatter or
              add folders under <code>~/MemspineVault/repos/</code>.
            </li>
          )}
        </ul>
        {activeRepo && (
          <>
            <h3>{activeRepo}</h3>
            {files.length > 0 && (
              <>
                <h4 className="repos-section-label">Overlay notes</h4>
                <ul className="list">
                  {files.map((file) => (
                    <li key={file.path}>
                      <button
                        type="button"
                        className={
                          selectedFile?.path === file.path ? "row active" : "row"
                        }
                        onClick={() => void loadFile(file)}
                      >
                        {file.title}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {locks.length > 0 && (
              <>
                <h4 className="repos-section-label">Decision locks</h4>
                <ul className="list">
                  {locks.map((lock) => (
                    <li key={lock.path}>
                      <button
                        type="button"
                        className={
                          selectedLock?.path === lock.path ? "row active" : "row"
                        }
                        onClick={() => void loadLock(lock)}
                      >
                        <span className={`status ${lock.status}`}>
                          {lock.status}
                        </span>
                        <strong>{lock.title}</strong>
                        <span className="muted">{lock.id}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {files.length === 0 && locks.length === 0 && (
              <p className="empty">
                No overlay notes or tagged locks for <code>{activeRepo}</code>.
              </p>
            )}
          </>
        )}
      </div>
      <article className="reader">
        {error && <p className="banner">{error}</p>}
        {selectedFile ? (
          <>
            <p className="meta-label">Overlay note</p>
            <h1>{selectedFile.title}</h1>
            <pre className="body">{selectedFile.body.trim()}</pre>
          </>
        ) : selectedLock ? (
          <>
            <p className="meta-label">Decision lock</p>
            <h1>{selectedLock.title}</h1>
            <p className="meta">
              <span className={`status ${selectedLock.status}`}>
                {selectedLock.status}
              </span>
              {selectedLock.repos.length > 0 && (
                <span className="muted">{selectedLock.repos.join(" · ")}</span>
              )}
            </p>
            <pre className="body">{selectedLock.body.trim()}</pre>
          </>
        ) : activeRepo ? (
          <p className="empty">Select an overlay note or decision lock</p>
        ) : (
          <p className="empty">Select a repo</p>
        )}
      </article>
    </div>
  );
}
