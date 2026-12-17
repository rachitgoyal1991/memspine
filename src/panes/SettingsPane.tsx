import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

type VaultSettings = {
  vault_root?: string | null;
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
      setMindwalk(await invoke("mindwalk_status"));
    } catch (e) {
      setError(String(e));
    }
  }, [native]);

  useEffect(() => {
    void load();
  }, [load]);

  async function apply() {
    if (!native) return;
    setError(null);
    setMsg(null);
    try {
      const root = await invoke<string>("set_vault_root", { path: draft.trim() });
      setCurrent(root);
      setMsg(`Vault root set to ${root}`);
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
        <input
          className="search"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="~/MemspineVault"
          disabled={!native}
        />
      </label>
      <p className="muted">
        Active: <code>{current || "…"}</code>
      </p>
      <button type="button" className="btn" disabled={!native} onClick={() => void apply()}>
        Apply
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
