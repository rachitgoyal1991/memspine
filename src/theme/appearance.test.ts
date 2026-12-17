import { describe, expect, it } from "vitest";
import { resolveAppearance } from "./appearance";

describe("resolveAppearance", () => {
  it("returns light/dark when pref is explicit", () => {
    expect(resolveAppearance("light", true)).toBe("light");
    expect(resolveAppearance("dark", false)).toBe("dark");
  });

  it("follows media when pref is system", () => {
    expect(resolveAppearance("system", true)).toBe("dark");
    expect(resolveAppearance("system", false)).toBe("light");
  });
});
