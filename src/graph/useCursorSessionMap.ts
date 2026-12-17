import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { ReplaySession } from "../panes/ReplayPane";
import type { SessionMapData } from "./sessionMapModel";

const PLAYBACK_SPEEDS = [0.5, 1, 2, 4];

type UseCursorSessionMapOptions = {
  native: boolean;
  session: ReplaySession | null;
  repoPath: string;
};

export function useCursorSessionMap({
  native,
  session,
  repoPath,
}: UseCursorSessionMapOptions) {
  const [sessionMap, setSessionMap] = useState<SessionMapData | null>(null);
  const [playSeq, setPlaySeq] = useState(0);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [mapLoading, setMapLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [exportPath, setExportPath] = useState<string | null>(null);

  const maxPlaySeq = useMemo(() => {
    if (sessionMap?.events.length) {
      return sessionMap.events[sessionMap.events.length - 1]?.seq ?? 0;
    }
    if (sessionMap?.marks.length) {
      return sessionMap.marks.length - 1;
    }
    return 0;
  }, [sessionMap]);

  const loadSessionMap = useCallback(
    async (s: ReplaySession, repoOverride?: string) => {
      if (!native) return;
      setMapLoading(true);
      setError(null);
      setPlaying(false);
      setExportPath(null);
      setSelectedFilePath(null);
      try {
        const repo = (repoOverride ?? s.repo_path ?? repoPath) || "";
        const map = await invoke<SessionMapData>("build_session_map", {
          repoPath: repo,
          sessionPath: s.path,
          source: s.source,
        });
        setSessionMap(map);
        setPlaySeq(0);
      } catch (e) {
        setError(String(e));
        setSessionMap(null);
      } finally {
        setMapLoading(false);
      }
    },
    [native, repoPath],
  );

  useEffect(() => {
    if (!session || !native) {
      setSessionMap(null);
      setPlaySeq(0);
      setSelectedFilePath(null);
      return;
    }
    void loadSessionMap(
      session,
      (session.repo_path ?? repoPath) || undefined,
    );
  }, [session, native, loadSessionMap, repoPath]);

  useEffect(() => {
    if (!playing || !sessionMap?.events.length) return;
    const ms = 600 / PLAYBACK_SPEEDS[speedIdx]!;
    const id = window.setInterval(() => {
      setPlaySeq((p) => {
        if (p >= maxPlaySeq) {
          setPlaying(false);
          return p;
        }
        const next = sessionMap.events.find((e) => e.seq > p);
        return next?.seq ?? maxPlaySeq;
      });
    }, ms);
    return () => window.clearInterval(id);
  }, [playing, sessionMap, maxPlaySeq, speedIdx]);

  useEffect(() => {
    if (!sessionMap) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        setPlaySeq((p) => Math.min(maxPlaySeq, p + (e.shiftKey ? 10 : 1)));
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        setPlaySeq((p) => Math.max(0, p - (e.shiftKey ? 10 : 1)));
      } else if (e.code === "Home") {
        setPlaySeq(0);
      } else if (e.code === "End") {
        setPlaySeq(maxPlaySeq);
      } else if (e.key === "s" || e.key === "S") {
        setSpeedIdx((i) => (i + 1) % PLAYBACK_SPEEDS.length);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sessionMap, maxPlaySeq]);

  const currentEvent = sessionMap?.events.find((e) => e.seq === playSeq);
  const showDeck =
    !!sessionMap &&
    (sessionMap.events.length > 0 || sessionMap.marks.length > 0);

  const exportTrace = useCallback(async () => {
    if (!session || !native) return;
    try {
      const path = await invoke<string>("export_cursor_mindwalk_trace", {
        sessionPath: session.path,
        repoPath: repoPath || session.repo_path || "",
        source: session.source,
      });
      setExportPath(path);
    } catch (e) {
      setError(String(e));
    }
  }, [session, native, repoPath]);

  const jumpToSeq = useCallback((seq: number) => {
    setPlaying(false);
    setPlaySeq(seq);
  }, []);

  return {
    sessionMap,
    playSeq,
    setPlaySeq,
    selectedFilePath,
    setSelectedFilePath,
    mapLoading,
    playing,
    setPlaying,
    speedIdx,
    setSpeedIdx,
    error,
    exportPath,
    maxPlaySeq,
    currentEvent,
    showDeck,
    exportTrace,
    jumpToSeq,
    playbackSpeeds: PLAYBACK_SPEEDS,
  };
}
