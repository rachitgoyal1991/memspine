import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

type NoteSummary = {
  id: string;
  title: string;
  path: string;
  snippet?: string | null;
};

type NoteDetail = {
  id: string;
  title: string;
  body: string;
  path: string;
};

export type NotesPaneProps = {
  native: boolean;
  reloadKey?: string;
  query?: string;
  vaultRoot?: string;
};

export function NotesPane({ native, reloadKey, query = "", vaultRoot }: NotesPaneProps) {
  const [notes, setNotes] = useState<NoteSummary[]>([]);
  const [selected, setSelected] = useState<NoteDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!native) {
      setNotes([]);
      return;
    }
    const t = window.setTimeout(() => {
      void (async () => {
        try {
          setError(null);
          const list = await invoke<NoteSummary[]>("search_notes", { query });
          setNotes(list);
        } catch (e) {
          setError(String(e));
        }
      })();
    }, 200);
    return () => window.clearTimeout(t);
  }, [native, reloadKey, query]);

  async function openNote(note: NoteSummary) {
    if (!native) return;
    setError(null);
    try {
      setSelected(await invoke<NoteDetail>("read_note", { path: note.path }));
    } catch (e) {
      setError(String(e));
    }
  }

  return (
    <div className="split">
      <ul className="list">
        {notes.map((note) => (
          <li key={note.path}>
            <button
              type="button"
              className={selected?.path === note.path ? "row active" : "row"}
              onClick={() => void openNote(note)}
            >
              <strong>{note.title}</strong>
              <span className="muted">{note.id}</span>
              {note.snippet ? (
                <span className="muted snippet">{note.snippet}</span>
              ) : null}
            </button>
          </li>
        ))}
        {notes.length === 0 && (
          <li className="empty">
            {query.trim() ? (
              "No notes match."
            ) : (
              <>
            No notes yet — add markdown under{" "}
            <code>{vaultRoot ? `${vaultRoot}/notes/` : "your vault's notes/ folder"}</code> and Refresh.
              </>
            )}
          </li>
        )}
      </ul>
      <article className="reader">
        {error && <p className="banner">{error}</p>}
        {selected ? (
          <>
            <h1>{selected.title}</h1>
            <p className="meta">
              <span className="muted">{selected.id}</span>
            </p>
            <pre className="body">{selected.body.trim()}</pre>
          </>
        ) : (
          <p className="empty">Select a note</p>
        )}
      </article>
    </div>
  );
}
