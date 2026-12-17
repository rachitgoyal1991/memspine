export type MindwalkEmbedStatus = {
  running: boolean;
  url?: string | null;
  mode?: string | null;
  label?: string | null;
  error?: string | null;
  native_session_count?: number | null;
};

export type MindwalkEmbedRequest = {
  kind: "serve" | "session" | "map";
  session_path?: string;
  repo_path?: string;
};

export type MindwalkViewMode = "idle" | "embed" | "cursor";

export const DEFAULT_MINDWALK_REPO = "";
