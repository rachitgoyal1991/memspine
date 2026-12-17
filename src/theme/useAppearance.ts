import { useCallback, useEffect, useState } from "react";
import {
  applyResolvedTheme,
  readAppearance,
  resolveAppearance,
  writeAppearance,
  type AppearancePref,
  type ResolvedTheme,
} from "./appearance";

function mediaDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function useAppearance(): {
  pref: AppearancePref;
  setPref: (p: AppearancePref) => void;
  resolved: ResolvedTheme;
} {
  const [pref, setPrefState] = useState<AppearancePref>(() => readAppearance());
  const [systemDark, setSystemDark] = useState(() => mediaDark());

  const resolved = resolveAppearance(pref, systemDark);

  useEffect(() => {
    applyResolvedTheme(resolved);
  }, [resolved]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setSystemDark(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const setPref = useCallback((p: AppearancePref) => {
    writeAppearance(p);
    setPrefState(p);
  }, []);

  return { pref, setPref, resolved };
}
