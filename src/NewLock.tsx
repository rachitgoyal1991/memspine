import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { parseRepos, previewId } from "./lockId";

export type CreatedLock = {
  id: string;
  title: string;
  status: string;
  repos: string[];
  path: string;
};

const TEMPLATE = "## Decision\n\n\n## Why\n\n";

export function NewLock({
  vaultRoot,
  onCreated,
  onCancel,
}: {
  vaultRoot: string;
  onCreated: (lock: CreatedLock) => void | Promise<void>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState("");
  const [id, setId] = useState("");
  const [status, setStatus] = useState<"proposed" | "locked">("proposed");
  const [repos, setRepos] = useState("");
  const [body, setBody] = useState(TEMPLATE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const idShown = id.trim() || previewId(title);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await invoke<CreatedLock>("create_lock", {
        title,
        id: id.trim() || null,
        status,
        repos: parseRepos(repos),
        body,
      });
      await onCreated(created);
    } catch (err) {
      setError(String(err));
      setBusy(false);
    }
  }

  return (
    <form className="new-lock" onSubmit={(e) => void submit(e)}>
      <h1>New lock</h1>
      <p className="muted">
        A lock is a decision you want agents (and teammates) to respect. Start as <b>proposed</b>; mark it{" "}
        <b>locked</b> once it is settled.
      </p>

      <label>
        Title
        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. List endpoints use cursor pagination"
          required
        />
      </label>

      <label>
        <span>
          Id <span className="muted">(optional)</span>
        </span>
        <input
          value={id}
          onChange={(e) => setId(e.target.value)}
          placeholder={previewId(title) || "made from the title"}
          spellCheck={false}
        />
      </label>
      <p className="muted new-lock-path">
        {idShown ? (
          <>
            Saved as <code>{vaultRoot ? `${vaultRoot}/` : ""}locks/{idShown}.md</code>
          </>
        ) : (
          "The file name comes from the id."
        )}
      </p>

      <div className="new-lock-row">
        <label>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value as "proposed" | "locked")}>
            <option value="proposed">proposed</option>
            <option value="locked">locked</option>
          </select>
        </label>
        <label className="grow">
          <span>
            Repos <span className="muted">(optional, comma separated)</span>
          </span>
          <input value={repos} onChange={(e) => setRepos(e.target.value)} placeholder="my-api, my-web" spellCheck={false} />
        </label>
      </div>

      <label>
        <span>
          Body <span className="muted">(markdown)</span>
        </span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={12} />
      </label>

      {error && <p className="banner">{error}</p>}

      <div className="new-lock-actions">
        <button type="submit" className="btn-outline" disabled={busy || !title.trim()}>
          {busy ? "Saving…" : "Create lock"}
        </button>
        <button type="button" className="linkish" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  );
}
