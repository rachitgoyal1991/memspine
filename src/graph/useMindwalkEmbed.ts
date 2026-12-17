import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { ReplaySession } from "../panes/ReplayPane";
import {
  DEFAULT_MINDWALK_REPO,
  type MindwalkEmbedRequest,
  type MindwalkEmbedStatus,
  type MindwalkViewMode,
} from "./mindwalkTypes";

function isMemspineReplaySession(s: ReplaySession): boolean {
  return s.source === "transcript" || s.source === "grill";
}

type UseMindwalkEmbedOptions = {
  native: boolean;
  embedRequest?: MindwalkEmbedRequest | null;
  onEmbedRequestConsumed?: () => void;
};

export function useMindwalkEmbed({
  native,
  embedRequest,
  onEmbedRequestConsumed,
}: UseMindwalkEmbedOptions) {
  const [status, setStatus] = useState<MindwalkEmbedStatus | null>(null);
  const [installed, setInstalled] = useState<boolean | null>(null);
  const [claudeCodexTraces, setClaudeCodexTraces] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ReplaySession[]>([]);
  const [viewMode, setViewMode] = useState<MindwalkViewMode>("idle");
  const [repoDraft, setRepoDraft] = useState(DEFAULT_MINDWALK_REPO);
  const [cursorSession, setCursorSession] = useState<ReplaySession | null>(null);

  const memspineSessions = useMemo(
    () => sessions.filter(isMemspineReplaySession),
    [sessions],
  );

  const refreshStatus = useCallback(async () => {
    if (!native) return;
    try {
      setStatus(await invoke<MindwalkEmbedStatus>("mindwalk_embed_status"));
    } catch (e) {
      setError(String(e));
    }
  }, [native]);

  const loadMeta = useCallback(async () => {
    if (!native) return;
    try {
      const mw = await invoke<{
        installed: boolean;
        claude_codex_traces?: boolean;
      }>("mindwalk_status");
      setInstalled(mw.installed);
      setClaudeCodexTraces(Boolean(mw.claude_codex_traces));
      setSessions(await invoke<ReplaySession[]>("list_replay_sessions"));
      await refreshStatus();
    } catch (e) {
      setError(String(e));
    }
  }, [native, refreshStatus]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const runEmbed = useCallback(
    async (fn: () => Promise<MindwalkEmbedStatus>) => {
      if (!native) return;
      setLoading(true);
      setError(null);
      setViewMode("embed");
      setCursorSession(null);
      try {
        setStatus(await fn());
      } catch (e) {
        setError(String(e));
        await refreshStatus();
      } finally {
        setLoading(false);
      }
    },
    [native, refreshStatus],
  );

  useEffect(() => {
    if (!embedRequest || !native || !installed) return;
    void (async () => {
      if (embedRequest.kind === "serve") {
        await runEmbed(() =>
          invoke<MindwalkEmbedStatus>("mindwalk_embed_serve"),
        );
      } else if (embedRequest.kind === "session" && embedRequest.session_path) {
        const match = sessions.find((s) => s.path === embedRequest.session_path);
        if (match && isMemspineReplaySession(match)) {
          setViewMode("cursor");
          setCursorSession(match);
          if (match.repo_path) setRepoDraft(match.repo_path);
        } else {
          await runEmbed(() =>
            invoke<MindwalkEmbedStatus>("mindwalk_embed_session", {
              sessionPath: embedRequest.session_path,
            }),
          );
        }
      } else if (embedRequest.kind === "map" && embedRequest.repo_path) {
        setRepoDraft(embedRequest.repo_path);
        await runEmbed(() =>
          invoke<MindwalkEmbedStatus>("mindwalk_embed_map", {
            repoPath: embedRequest.repo_path,
          }),
        );
      }
      onEmbedRequestConsumed?.();
    })();
  }, [
    embedRequest,
    native,
    installed,
    runEmbed,
    onEmbedRequestConsumed,
    sessions,
  ]);

  const stop = useCallback(async () => {
    setLoading(true);
    try {
      setStatus(await invoke<MindwalkEmbedStatus>("mindwalk_embed_stop"));
      setViewMode("idle");
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  const openCursorSession = useCallback((session: ReplaySession) => {
    setViewMode("cursor");
    setCursorSession(session);
    if (session.repo_path) setRepoDraft(session.repo_path);
    void invoke<MindwalkEmbedStatus>("mindwalk_embed_stop").then(setStatus);
  }, []);

  const showEmptyNativeBanner =
    viewMode === "embed" &&
    status?.mode === "serve" &&
    status.running &&
    status.native_session_count === 0;

  const browseMindwalkSessions = useCallback(async () => {
    await runEmbed(() => invoke<MindwalkEmbedStatus>("mindwalk_embed_serve"));
  }, [runEmbed]);

  return {
    status,
    installed,
    claudeCodexTraces,
    loading,
    error,
    setError,
    sessions,
    memspineSessions,
    viewMode,
    repoDraft,
    setRepoDraft,
    cursorSession,
    loadMeta,
    runEmbed,
    stop,
    openCursorSession,
    showEmptyNativeBanner,
    browseMindwalkSessions,
  };
}
