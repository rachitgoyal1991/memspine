import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { findOrphanWikilinks, type RfgNode } from "./graphModel";

type LockDetail = {
  id: string;
  title: string;
  status: string;
  repos: string[];
  body: string;
  path: string;
  raw: string;
};

type NoteDetail = {
  id: string;
  title: string;
  body: string;
  path: string;
};

export type GraphDetailProps = {
  node: RfgNode | null;
  vaultRoot: string;
  knownIds: Set<string>;
  onClose: () => void;
  onOpenInLocks: (lock: { id: string; path: string }) => void;
};

function absolutePath(vaultRoot: string, relativePath: string): string {
  return `${vaultRoot.replace(/\/$/, "")}/${relativePath}`;
}

function previewBody(body: string, max = 400): string {
  const trimmed = body.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max)}…`;
}

export function GraphDetail({
  node,
  vaultRoot,
  knownIds,
  onClose,
  onOpenInLocks,
}: GraphDetailProps) {
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!node) {
      setBody("");
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const absPath = absolutePath(vaultRoot, node.path);

    void (async () => {
      setLoading(true);
      setError(null);
      setBody("");
      try {
        if (node.kind === "note") {
          const note = await invoke<NoteDetail>("read_note", { path: absPath });
          if (!cancelled) setBody(note.body);
        } else {
          const lock = await invoke<LockDetail>("read_lock", { path: absPath });
          if (!cancelled) setBody(lock.body);
        }
      } catch (e) {
        if (!cancelled) setError(String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [node, vaultRoot]);

  const orphans = useMemo(
    () => (body ? findOrphanWikilinks(body, knownIds) : []),
    [body, knownIds],
  );

  if (!node) return null;

  const absPath = absolutePath(vaultRoot, node.path);

  return (
    <div className="graph-detail">
      <header className="graph-detail-header">
        <h3>{node.title || node.id}</h3>
        <button type="button" className="linkish" onClick={onClose}>
          Close
        </button>
      </header>

      <p className="graph-detail-meta">
        <span className={`status ${node.status}`}>{node.status}</span>
        <span className="muted">{node.kind}</span>
        {(node.repos ?? []).length > 0 && (
          <span className="muted"> · {(node.repos ?? []).join(" · ")}</span>
        )}
      </p>

      <p className="graph-detail-path muted" title={absPath}>
        <code>{node.path}</code>
      </p>

      {orphans.length > 0 && (
        <p className="banner graph-detail-orphans">
          Orphan wikilinks: {orphans.map((id) => `[[${id}]]`).join(", ")}
        </p>
      )}

      {loading && <p className="muted graph-detail-body">Loading…</p>}

      {error && (
        <p className="muted graph-detail-body graph-detail-error">{error}</p>
      )}

      {!loading && !error && body && (
        <pre className="graph-detail-body">{previewBody(body)}</pre>
      )}

      {!loading && !error && !body && (
        <p className="muted graph-detail-body">No preview available.</p>
      )}

      {node.kind === "lock" && (
        <div className="graph-detail-actions">
          <button
            type="button"
            className="btn"
            disabled={!!error || loading}
            onClick={() =>
              onOpenInLocks({
                id: node.id,
                path: absPath,
              })
            }
          >
            Open in Locks
          </button>
        </div>
      )}
    </div>
  );
}
