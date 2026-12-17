export type AppearancePref = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export const APPEARANCE_KEY = "memspine.appearance";

export function resolveAppearance(
  pref: AppearancePref,
  mediaDark: boolean,
): ResolvedTheme {
  if (pref === "light" || pref === "dark") return pref;
  return mediaDark ? "dark" : "light";
}

export function readAppearance(): AppearancePref {
  try {
    const v = localStorage.getItem(APPEARANCE_KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch {
    /* ignore */
  }
  return "system";
}

export function writeAppearance(pref: AppearancePref): void {
  try {
    localStorage.setItem(APPEARANCE_KEY, pref);
  } catch {
    /* ignore */
  }
}

export function applyResolvedTheme(theme: ResolvedTheme): void {
  document.documentElement.dataset.theme = theme;
}
