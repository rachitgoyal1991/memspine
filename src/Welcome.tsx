import { useState } from "react";

const KEY = "memspine.welcome.dismissed";

function mcpCommand(vaultRoot: string): string {
  const custom = vaultRoot && !/[\\/]MemspineVault\/?$/.test(vaultRoot);
  return custom
    ? `claude mcp add memspine -e MEMSPINE_VAULT="${vaultRoot}" -- npx -y memspine-mcp`
    : "claude mcp add memspine -- npx -y memspine-mcp";
}

/** One-time hint for new users: what the sample locks are and how to connect an agent. */
export function Welcome({ vaultRoot }: { vaultRoot: string }) {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(KEY) === "1";
    } catch {
      return false;
    }
  });
  const [copied, setCopied] = useState(false);
  if (hidden) return null;

  const cmd = mcpCommand(vaultRoot);
  const dismiss = () => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* private mode: just hide for this session */
    }
    setHidden(true);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked: the command is still selectable below */
    }
  };

  return (
    <aside className="welcome" aria-label="Welcome to memspine">
      <div className="welcome-head">
        <strong>Welcome to memspine</strong>
        <button type="button" className="linkish" onClick={dismiss}>
          Dismiss
        </button>
      </div>
      <p>
        The locks below are <b>samples</b>: they record memspine&apos;s own design decisions, so you can see
        what a decision looks like. Click <b>+ New lock</b> to add your own (or drop markdown files
        into <code>locks/</code> in your vault), then delete the samples you don&apos;t want.
      </p>
      <p>Let a coding agent check your decisions before it invents policy:</p>
      <div className="welcome-cmd">
        <code>{cmd}</code>
        <button type="button" className="btn-outline" onClick={() => void copy()}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </aside>
  );
}
