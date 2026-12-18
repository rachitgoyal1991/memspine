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
