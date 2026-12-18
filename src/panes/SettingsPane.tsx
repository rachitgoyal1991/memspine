import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

type VaultSettings = {
  vault_root?: string | null;
};

type FolderCheck = {
  path: string;
  exists: boolean;
  is_vault: boolean;
  entries: number;
};

export type SettingsPaneProps = {
  native: boolean;
  onApplied?: (root: string) => void;
};

export function SettingsPane({ native, onApplied }: SettingsPaneProps) {
  const [draft, setDraft] = useState("");
  const [current, setCurrent] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [check, setCheck] = useState<FolderCheck | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [recheck, setRecheck] = useState(0);
  const [envOverride, setEnvOverride] = useState<string | null>(null);
  const [mindwalk, setMindwalk] = useState<{
    installed: boolean;
    binary?: string | null;
    install_hint: string;
  } | null>(null);

  const load = useCallback(async () => {
    if (!native) return;
    try {
      const root = await invoke<string>("get_vault_root");
      setCurrent(root);
      setDraft(root);
      const settings = await invoke<VaultSettings>("get_vault_settings");
      if (settings.vault_root) {
        setDraft(settings.vault_root);
      }
      setEnvOverride(await invoke<string | null>("vault_env_override"));
      setMindwalk(await invoke("mindwalk_status"));
    } catch (e) {
      setError(String(e));
    }
  }, [native]);

  useEffect(() => {
    void load();
  }, [load]);

  // Look at the typed or picked folder (read-only) so the user sees what Apply would do.
  useEffect(() => {
    if (!native || !draft.trim()) {
      setCheck(null);
      setCheckError(null);
      return;
    }
    let stale = false;
    const t = setTimeout(() => {
      invoke<FolderCheck>("inspect_vault_folder", { path: draft.trim() })
        .then((c) => {
          if (stale) return;
          setCheck(c);
          setCheckError(null);
        })
        .catch((e) => {
          if (stale) return;
          setCheck(null);
          setCheckError(String(e));
        });
    }, 250);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [draft, native, recheck]);

  async function browse() {
    if (!native) return;
    setError(null);
    setMsg(null);
    try {
      const picked = await open({
        directory: true,
        multiple: false,
        defaultPath: current || undefined,
        title: "Choose your memspine vault folder",
      });
      if (typeof picked === "string") setDraft(picked);
    } catch (e) {
      setError(String(e));
    }
  }

  // A folder that already holds other files and is not a vault would get locks/, notes/,
  // inbox/ and a few sample locks added to it. Say so, and make the button say so too.
  const foreign = !!check && check.exists && !check.is_vault && check.entries > 0;

  async function apply() {
    if (!native) return;
    setError(null);
    setMsg(null);
    try {
      const root = await invoke<string>("set_vault_root", { path: draft.trim() });
      setCurrent(root);
      setMsg(`Vault root set to ${root}`);
      setRecheck((n) => n + 1); // the folder is a vault now; refresh what the note above says
      onApplied?.(root);
    } catch (e) {
      setError(String(e));
    }
  }

  return (
    <div className="settings-pane placeholder">
      <h2>Settings</h2>
      <p className="muted">
        Vault path override (app config). <code>MEMSPINE_VAULT</code> env wins for
        MCP.
      </p>
      <label className="settings-field">
        Vault root
        <span className="settings-row">
          <input
            className="search"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="~/MemspineVault"
            disabled={!native}
          />
          <button type="button" className="btn" disabled={!native} onClick={() => void browse()}>
            Browse…
          </button>
        </span>
      </label>
      <p className="muted">
        Active: <code>{current || "…"}</code>
      </p>
      {envOverride && (
        <p className="banner">
          <code>MEMSPINE_VAULT</code> is set to <code>{envOverride}</code>, which takes priority over this
          setting, so the active vault will not change.
        </p>
      )}
      {checkError && <p className="banner">{checkError}</p>}
      {check && !checkError && (
        <p className={foreign ? "banner" : "muted"} data-testid="folder-check">
          {!check.exists
            ? "This folder does not exist yet. It will be created as a new vault, with a few sample locks you can delete."
            : check.is_vault
              ? "This folder is already a memspine vault. Its locks will be used as they are."
              : check.entries === 0
                ? "This folder is empty. It will be set up as a new vault, with a few sample locks you can delete."
                : `This folder has ${check.entries} other ${check.entries === 1 ? "item" : "items"} and is not a vault. Applying adds locks/, notes/, inbox/ and a few sample locks to it. Your files are not touched.`}
        </p>
      )}
      <button
        type="button"
        className="btn"
        disabled={!native || !draft.trim() || !!checkError}
        onClick={() => void apply()}
      >
        {foreign ? "Use this folder anyway" : "Apply"}
      </button>
      {msg && <p className="ok">{msg}</p>}
      {error && <p className="banner">{error}</p>}

      <hr className="settings-divider" />

      <h3>mindwalk (code footprint)</h3>
      <p className="muted">
        External tool for 3D repo session replay. memspine Replay shows a
        lightweight file footprint; use mindwalk for the full citymap. See{" "}
        <code>docs/MINDWALK.md</code>.
      </p>
      {mindwalk?.installed ? (
        <p className="ok">
          Installed{mindwalk.binary ? `: ${mindwalk.binary}` : ""}
        </p>
      ) : (
        <p className="banner settings-install-hint">
          Not installed.{" "}
          <code>{mindwalk?.install_hint ?? "See docs/MINDWALK.md"}</code>
        </p>
      )}
    </div>
  );
}
