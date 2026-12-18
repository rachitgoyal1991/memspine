import { describe, expect, it } from "vitest";
import { parseRepos, previewId, slugify } from "./lockId";

describe("lockId", () => {
  it("slugifies like the backend", () => {
    expect(slugify("Cursor-based pagination!")).toBe("cursor-based-pagination");
    expect(slugify("  --Hello,   World--  ")).toBe("hello-world");
    expect(slugify("***")).toBe("");
    expect(slugify("a".repeat(200)).length).toBeLessThanOrEqual(48);
  });

  it("previews the default id", () => {
    expect(previewId("Use cursors")).toBe("use-cursors-v1");
    expect(previewId("???")).toBe("");
  });

  it("parses repos separated by commas or spaces", () => {
    expect(parseRepos("my-api, my-web  other")).toEqual(["my-api", "my-web", "other"]);
    expect(parseRepos("")).toEqual([]);
  });
});
