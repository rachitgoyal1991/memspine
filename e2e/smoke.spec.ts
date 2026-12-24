import { expect, test, type Page } from "@playwright/test";
import { installTauriMock, type MockOptions } from "./tauri-mock";

// Smoke tests: the built app starts, every pane opens, and the main flows work against a
// fake backend. They do not replace the Rust unit tests; they catch a broken UI before a release.

const problems = new WeakMap<Page, string[]>();

async function start(page: Page, opts: MockOptions = {}) {
  const seen: string[] = [];
  problems.set(page, seen);
  page.on("pageerror", (e) => seen.push(`page error: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") seen.push(`console error: ${m.text()}`);
  });
  await installTauriMock(page, opts);
  await page.goto("/");
  await expect(page.getByText("List endpoints use cursor pagination").first()).toBeVisible();
}

test.afterEach(async ({ page }) => {
  const seen = problems.get(page) ?? [];
  const unmocked: string[] = await page.evaluate(() => (window as any).__mock?.errors ?? []).catch(() => []);
  expect([...seen, ...unmocked], "no script errors and no unmocked backend commands").toEqual([]);
});

const vaultPath = (page: Page) => page.getByPlaceholder("~/MemspineVault");
const nav = (page: Page, name: string) => page.locator("nav, aside, .sidebar").getByText(name, { exact: true }).first();

test("starts on Locks with the fixture vault and the welcome note", async ({ page }) => {
  await start(page);
  await expect(page.getByText("Welcome to memspine")).toBeVisible();
  await expect(page.getByText("claude mcp add memspine -- npx -y memspine-mcp")).toBeVisible();
  for (const title of [
    "List endpoints use cursor pagination",
    "List endpoints use offset pagination",
    "Retry failed jobs with backoff",
    "Never let an MCP release become latest",
  ]) {
    await expect(page.getByText(title).first()).toBeVisible();
  }
  await expect(page.getByText("Select a lock")).toBeVisible();
});

test("every pane opens without errors", async ({ page }) => {
  await start(page);
  for (const pane of ["Notes", "Graph", "Replay", "Repos", "Adapters", "Settings", "Locks"]) {
    await nav(page, pane).click();
    await expect(nav(page, pane), `${pane} is the active pane`).toHaveClass(/active|selected|current/);
  }
  await nav(page, "Notes").click();
  await expect(page.getByText("Welcome note").first()).toBeVisible();
  await nav(page, "Repos").click();
  await expect(page.getByText("acme-api").first()).toBeVisible();
  await nav(page, "Replay").click();
  await expect(page.getByText(/mindwalk/i).first()).toBeVisible();
});

test("lock search filters the list and says when nothing matches", async ({ page }) => {
  await start(page);
  const search = page.getByPlaceholder(/Search locks/i);
  await search.fill("backoff");
  await expect(page.getByText("Retry failed jobs with backoff").first()).toBeVisible();
  await expect(page.getByText("List endpoints use cursor pagination")).toHaveCount(0);
  await search.fill("zzz-no-such-lock");
  await expect(page.getByText("No locks match.")).toBeVisible();
  await search.fill("");
  await expect(page.getByText("List endpoints use cursor pagination").first()).toBeVisible();
});

test("opening a lock shows its decision, status and supersede links", async ({ page }) => {
  await start(page);
  await page.getByText("List endpoints use cursor pagination").first().click();
  await expect(page.getByText("Cursor pagination everywhere.")).toHaveCount(2); // list snippet + detail
  await expect(page.getByRole("button", { name: "Edit body" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save status" })).toBeVisible();
});

test("New lock creates a lock, bumps the version for a repeated title, and rejects a taken id", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "+ New lock" }).click();
  await page.getByLabel("Title").fill("Retry failed jobs with backoff");
  await expect(page.getByText("locks/retry-failed-jobs-with-backoff-v1.md")).toBeVisible();
  await page.getByRole("button", { name: "Create lock" }).click();
  // an existing lock already has this title but a different id, so this is -v1 and it opens
  await expect(page.getByRole("button", { name: "Edit body" })).toBeVisible();

  await page.getByRole("button", { name: "+ New lock" }).click();
  await page.getByLabel("Title").fill("Retry failed jobs with backoff");
  await page.getByRole("button", { name: "Create lock" }).click();
  await expect(page.getByText("retry-failed-jobs-with-backoff-v2").first()).toBeVisible();

  await page.getByRole("button", { name: "+ New lock" }).click();
  await page.getByLabel("Title").fill("Anything");
  await page.getByLabel(/^Id/).fill("cursor-pagination-v1");
  await page.getByRole("button", { name: "Create lock" }).click();
  await expect(page.getByText(/already exists/)).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Create lock" })).toHaveCount(0);
});

test("Edit body saves, will not save a blank body, and refuses to overwrite a file changed on disk", async ({ page }) => {
  await start(page);
  await page.getByText("Never let an MCP release become latest").first().click();
  await page.getByRole("button", { name: "Edit body" }).click();
  const editor = page.getByLabel("Lock body (markdown)");

  await editor.fill("   ");
  await expect(page.getByRole("button", { name: "Save body" })).toBeDisabled();

  await editor.fill("## Decision\n\nUse --latest=false, always.");
  await page.getByRole("button", { name: "Save body" }).click();
  // shown twice: the list snippet and the detail pane (which comes last in the page)
  await expect(page.getByText("Use --latest=false, always.").last()).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit body" })).toBeVisible();

  // the file changes behind the app's back, then the user saves a stale edit
  await page.getByRole("button", { name: "Edit body" }).click();
  await page.evaluate(() => (window as any).__mock.editOnDisk("locks/memspine-release-latest-v1.md"));
  await page.getByLabel("Lock body (markdown)").fill("My unsaved draft");
  await page.getByRole("button", { name: "Save body" }).click();
  await expect(page.getByText(/changed on disk/)).toBeVisible();
  await expect(page.getByLabel("Lock body (markdown)")).toHaveValue("My unsaved draft");
});

test("Settings: Browse fills the path and the folder check explains what Apply will do", async ({ page }) => {
  await start(page, { dialogResult: "/demo/Documents" });
  await nav(page, "Settings").click();
  await page.getByRole("button", { name: /Browse/ }).click();
  await expect(vaultPath(page)).toHaveValue("/demo/Documents");
  await expect(page.getByTestId("folder-check")).toContainText("41 other items");
  await expect(page.getByRole("button", { name: "Use this folder anyway" })).toBeVisible();

  await vaultPath(page).fill("/demo/Notes");
  await expect(page.getByTestId("folder-check")).toContainText("already a memspine vault");
  await expect(page.getByRole("button", { name: "Apply" })).toBeVisible();

  await vaultPath(page).fill("/demo/Empty");
  await expect(page.getByTestId("folder-check")).toContainText("empty");

  await vaultPath(page).fill("/demo/readme.txt");
  await expect(page.getByText("is a file, not a folder")).toBeVisible();
  await expect(page.getByRole("button", { name: "Apply" })).toBeDisabled();
});

test("Settings: a cancelled dialog leaves the path alone, and MEMSPINE_VAULT is called out", async ({ page }) => {
  await start(page, { dialogResult: null, envOverride: "/opt/other-vault" });
  await nav(page, "Settings").click();
  const path = vaultPath(page);
  const before = await path.inputValue();
  await page.getByRole("button", { name: /Browse/ }).click();
  await expect(path).toHaveValue(before);
  await expect(page.locator(".banner", { hasText: "takes priority" })).toContainText("/opt/other-vault");
});

test("Graph draws a canvas that fits its panel (not the whole window)", async ({ page }) => {
  await start(page);
  await nav(page, "Graph").click();
  const canvas = page.locator("canvas").first();
  await expect(canvas).toBeVisible();
  await expect.poll(async () => (await canvas.boundingBox())?.width ?? 0).toBeGreaterThan(300);
  const box = (await canvas.boundingBox())!;
  const viewport = page.viewportSize()!;
  // regression: the canvas used to be sized to the window and spill past its panel
  expect(box.x, "canvas starts to the right of the sidebar").toBeGreaterThan(150);
  expect(box.x + box.width, "canvas ends inside the window").toBeLessThanOrEqual(viewport.width + 1);
  expect(box.y + box.height, "canvas ends inside the window").toBeLessThanOrEqual(viewport.height + 1);
});

// ---- Replay, Repos, Adapters ----

test("Replay lists sessions, steps through a timeline and shows lock ids and the code footprint", async ({ page }) => {
  await start(page);
  await nav(page, "Replay").click();
  await expect(page.getByText("Select a session to replay decision moments.")).toBeVisible();
  await expect(page.getByText("Optional: install")).toBeVisible(); // mindwalk is optional
  await expect(page.getByRole("button", { name: "mindwalk map" })).toHaveCount(0);

  await page.getByRole("button", { name: /Grill: pagination review/ }).click();
  await expect(page.getByRole("heading", { name: "Opening question" })).toBeVisible();
  await expect(page.getByText("1 / 2")).toBeVisible();
  await expect(page.locator(".replay-lock-ids code", { hasText: "cursor-pagination-v1" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Prev/ })).toBeDisabled();

  await page.getByRole("button", { name: /Next/ }).click();
  await expect(page.getByRole("heading", { name: "Decision reached" })).toBeVisible();
  await expect(page.getByText("2 / 2")).toBeVisible();
  await expect(page.getByText("No lock IDs mentioned at this step.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Next/ })).toBeDisabled();
  // footprint: this step edited list.ts and read page.ts; the session so far touched list.ts as edited (edit beats read)
  await expect(page.locator(".replay-touch-list").first()).toContainText("src/api/page.ts");
  await expect(page.locator(".replay-cumulative li.touch-edited")).toContainText("src/api/list.ts");

  await page.getByLabel("Replay step").fill("0");
  await expect(page.getByText("1 / 2")).toBeVisible();
});

test("Replay: an empty session says so, and mindwalk buttons appear only when it is installed", async ({ page }) => {
  await start(page, { mindwalk: true });
  await nav(page, "Replay").click();
  await expect(page.getByText("Optional: install")).toHaveCount(0);
  await page.getByRole("button", { name: /Grill: pagination review/ }).click();
  await expect(page.getByRole("button", { name: "mindwalk map" })).toBeVisible();
  await page.getByRole("button", { name: /Transcript: retry design/ }).click();
  await expect(page.getByText("No replay steps in this session.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Show locks on Graph" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "mindwalk map" })).toHaveCount(0); // no repo_path for this one
});

test("Repos lists repos, their overlay notes and the locks that apply to them", async ({ page }) => {
  await start(page);
  await nav(page, "Repos").click();
  await expect(page.getByText("Select a repo")).toBeVisible();

  await page.getByRole("button", { name: /acme-api/ }).click();
  await expect(page.getByRole("heading", { name: "Overlay notes" })).toBeVisible();
  await expect(page.getByRole("button", { name: "acme-api overlay" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Retry failed jobs with backoff/ })).toBeVisible();
  await expect(page.getByText("Never let an MCP release become latest")).toHaveCount(0); // belongs to memspine only

  await page.getByRole("button", { name: /Retry failed jobs with backoff/ }).click();
  await expect(page.getByText("Decision lock", { exact: true })).toBeVisible();
  await expect(page.getByText("Exponential backoff, max five tries.")).toBeVisible();

  await page.getByRole("button", { name: /acme-api overlay/ }).click();
  await expect(page.getByText("Overlay note", { exact: true })).toBeVisible();
  await expect(page.getByText("Notes that only apply to acme-api.")).toBeVisible();

  await page.getByRole("button", { name: /^memspine/ }).click();
  await expect(page.getByRole("button", { name: /Never let an MCP release become latest/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Retry failed jobs with backoff/ })).toBeVisible(); // tagged with both repos
});

test("Adapters: scan adds to the inbox, promote makes a lock, dismiss removes it", async ({ page }) => {
  page.on("dialog", (d) => void d.accept());
  await start(page);
  await nav(page, "Adapters").click();
  await expect(page.getByRole("heading", { name: "Inbox (2)" })).toBeVisible();
  await expect(page.getByText("Select an inbox item to preview")).toBeVisible();

  await page.getByRole("button", { name: "Scan AGENTS.md" }).click();
  await expect(page.getByText("1 new AGENTS.md stub(s) in inbox.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Inbox (3)" })).toBeVisible();
  await page.getByRole("button", { name: "Scan transcripts" }).click();
  await expect(page.getByText("0 new transcripts stub(s) in inbox.")).toBeVisible();

  // promote as locked
  await page.getByRole("button", { name: /Cache TTL is 60 seconds/ }).click();
  await expect(page.getByText("Cache entries live 60 seconds.")).toBeVisible();
  await page.getByLabel(/Promote as/).selectOption("locked");
  await page.getByRole("button", { name: "Promote to locks" }).click();
  await expect(page.getByText("Promoted grill-cache-ttl → locks/ (locked).")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Inbox (2)" })).toBeVisible();
  await nav(page, "Locks").click();
  await expect(page.getByText("Cache TTL is 60 seconds").first()).toBeVisible();

  // dismiss
  await nav(page, "Adapters").click();
  await page.getByRole("button", { name: /Run lint before commit/ }).click();
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(page.getByText("Dismissed agents-lint-rule.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Run lint before commit/ })).toHaveCount(0);
});

// ---- Notes and Graph controls ----

test("Notes opens a note, filters with search, and says when nothing matches", async ({ page }) => {
  await start(page);
  await nav(page, "Notes").click();
  await expect(page.getByText("Select a note")).toBeVisible();

  await page.getByRole("button", { name: /Welcome note/ }).click();
  await expect(page.getByRole("heading", { name: "Welcome note" })).toBeVisible();
  await expect(page.locator("article.reader pre.body")).toContainText("Free notes live here.");

  const search = page.getByPlaceholder("Search notes (title, body)…");
  await search.fill("zzz-no-such-note");
  await expect(page.getByText("No notes match.")).toBeVisible();
  await search.fill("");
  await expect(page.getByRole("button", { name: /Welcome note/ })).toBeVisible();
});

test("Graph Display menu toggles 2D/3D and persists memspine.graph.mode", async ({ page }) => {
  await start(page);
  await nav(page, "Graph").click();
  await page.getByRole("button", { name: "Display" }).click();
  const modeGroup = page.getByRole("group", { name: "Graph mode" });
  const followTheme = page.getByRole("button", { name: "Follow theme" });

  await expect(modeGroup.getByRole("button", { name: "2D" })).toHaveClass(/active/);
  await expect(followTheme).toBeEnabled();

  await modeGroup.getByRole("button", { name: "3D" }).click();
  await expect(modeGroup.getByRole("button", { name: "3D" })).toHaveClass(/active/);
  await expect(followTheme).toBeDisabled();
  await expect(page.getByText("3D always uses CBM dark void")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("memspine.graph.mode"))).toBe("3d");

  // persistence across reload
  await page.reload();
  await expect(page.getByText("List endpoints use cursor pagination").first()).toBeVisible();
  await nav(page, "Graph").click();
  await page.getByRole("button", { name: "Display" }).click();
  await expect(page.getByRole("group", { name: "Graph mode" }).getByRole("button", { name: "3D" })).toHaveClass(/active/);

  await page.getByRole("group", { name: "Graph mode" }).getByRole("button", { name: "2D" }).click();
  expect(await page.evaluate(() => localStorage.getItem("memspine.graph.mode"))).toBe("2d");
  await expect(page.getByRole("button", { name: "Follow theme" })).toBeEnabled();
});

test("Graph Filters show Kind, Status, Repo, and Edge kind and support All/None", async ({ page }) => {
  await start(page);
  await nav(page, "Graph").click();
  const filters = page.locator("aside.graph-filters");
  for (const title of ["Kind", "Status", "Repo", "Edge kind"]) {
    await expect(filters.getByRole("heading", { name: title, exact: true })).toBeVisible();
  }

  const statusSection = filters.locator("section.graph-filter-section", { has: page.getByRole("heading", { name: "Status" }) });
  const lockedBox = statusSection.getByLabel(/locked/);
  await expect(lockedBox).toBeChecked();
  await statusSection.getByRole("button", { name: "None" }).click();
  await expect(lockedBox).not.toBeChecked();
  await statusSection.getByRole("button", { name: "All" }).click();
  await expect(lockedBox).toBeChecked();

  const repoSection = filters.locator("section.graph-filter-section", { has: page.getByRole("heading", { name: "Repo" }) });
  const acmeBox = repoSection.getByLabel(/acme-api/);
  await expect(acmeBox).toBeChecked();
  await acmeBox.uncheck();
  await expect(acmeBox).not.toBeChecked();
});


// ---- Errors are shown, not hidden ----

test("a vault that cannot load shows the real error, not the web preview", async ({ page }) => {
  await installTauriMock(page, { fail: { ensure_vault: "mkdir locks: access denied" } });
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("Could not load the vault: mkdir locks: access denied");
  await expect(page.getByText("web preview")).toHaveCount(0);
});

test("a plain browser without the app is still the web preview", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("web preview")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("skipped vault files are listed while the rest still loads", async ({ page }) => {
  await start(page, { problems: ["locks/bad.md: not UTF-8 text; re-save it as UTF-8"] });
  await page.getByText("1 vault file needs attention").click();
  await expect(page.getByText("locks/bad.md: not UTF-8 text")).toBeVisible();
});

test("Replay and Adapters show load and scan problems", async ({ page }) => {
  await start(page, { fail: { list_replay_sessions: "no home dir" }, scanSkipped: ["inbox-import/bad.md: file missing id"] });
  await nav(page, "Replay").click();
  await expect(page.getByText("no home dir")).toBeVisible();
  await nav(page, "Adapters").click();
  await page.getByRole("button", { name: /Scan inbox-import/ }).click();
  await expect(page.getByText("Skipped 1: inbox-import/bad.md: file missing id")).toBeVisible();
});
