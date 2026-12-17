import type { AppearancePref } from "./appearance";

const OPTIONS: AppearancePref[] = ["light", "dark", "system"];

export function AppearanceToggle({
  pref,
  onChange,
}: {
  pref: AppearancePref;
  onChange: (p: AppearancePref) => void;
}) {
  return (
    <div className="appearance-toggle" role="group" aria-label="Appearance">
      {OPTIONS.map((opt) => (
        <button
          key={opt}
          type="button"
          className={pref === opt ? "appearance-btn active" : "appearance-btn"}
          onClick={() => onChange(opt)}
        >
          {opt === "system" ? "System" : opt === "light" ? "Light" : "Dark"}
        </button>
      ))}
    </div>
  );
}
