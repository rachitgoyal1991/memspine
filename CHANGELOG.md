# Changelog

## 0.1.3 (2026-12-25)

App release: Windows and Obsidian-style lock files are read correctly, and problems are shown instead of hidden. Installers for macOS, Windows and Linux are attached to the [v0.1.3 release](https://github.com/rachitgoyal1991/memspine/releases/tag/v0.1.3).

### Fixed
- Locks saved with Windows (CRLF) line endings were read as if they had no frontmatter: a locked decision showed up as `proposed`, with no title, repos or links, and saving its status added a second frontmatter block
- `repos` and `supersedes` written as `- item` lists (the way Obsidian writes them), wrapped lists, `# comments`, single quotes, a BOM, `Locked` with a capital, and a closing `---` on the last line are now understood
- One unreadable file no longer breaks the whole vault. The app lists the files it skipped
- A vault that fails to load shows the error instead of switching to the web preview
- Scans skip a bad source file and say which one, instead of stopping
- Lock, note and inbox commands only touch files in their own vault folder, and ids that are paths (`../locks/x`) are refused
- Edits keep the file's line endings, and a file whose frontmatter is never closed is not edited

## 0.1.2 (2026-12-18)

App release: pick your vault folder, and sample locks stay deleted. Installers for macOS, Windows and Linux are attached to the [v0.1.2 release](https://github.com/rachitgoyal1991/memspine/releases/tag/v0.1.2). The v0.1.1 installers were rebuilt from this same code, so a copy of v0.1.1 downloaded earlier is older.

### Added
- **Browse…** button in Settings to pick the vault folder instead of typing a path
- Settings now describes the chosen folder before you apply it: already a vault, empty, new, or a folder with other files (the button then reads "Use this folder anyway", and your files are never touched)
- Settings warns when `MEMSPINE_VAULT` is set, since it overrides the in-app setting

### Fixed
- `~` on its own now expands to the home folder in the vault path
- Sample locks are added once, when a vault is first set up. Before, any sample you deleted came back the next time you clicked anything (the welcome note tells you to delete them)

## 0.1.1 (2026-12-18)

App release: create and edit locks without leaving the app. Installers for macOS, Windows and Linux are attached to the [v0.1.1 release](https://github.com/rachitgoyal1991/memspine/releases/tag/v0.1.1). The v0.1.0 installers are still available but are older builds.

### Added
- **New lock** in the Locks pane: create a decision lock from the app (title, optional id, proposed or locked, repos, markdown body). The id defaults to a slug of the title plus `-v1`, bumps to `-v2` if taken, and an explicit id is never overwritten.
- **Edit body** on a lock: edit its markdown in the app. Frontmatter is kept and `updated:` is bumped. A save is refused if the file changed on disk after you opened it (an agent or Obsidian edited it), so nobody's edit is silently overwritten, and the editor warns that locked locks are settled decisions.
- First-run welcome note with a copy-paste command to connect an agent over MCP

### Changed
- The Replay pane shows mindwalk as optional instead of as an error
- The Notes empty state shows the real vault path

### Fixed
- The graph canvas is sized to its panel instead of the window, so it is no longer off-centre or clipped
- The sidebar and page favicon use the new logo

## memspine-mcp 0.1.6 (2026-12-25)

MCP server only. Install with `npx -y memspine-mcp`, or use the `memspine.mcpb` bundle on the [mcp-v0.1.6 release](https://github.com/rachitgoyal1991/memspine/releases/tag/mcp-v0.1.6).

### Added
- `get_repo_brief`: every binding decision for one repo in a single call, global ones (no `repos` tag) included. Accepts a name, `owner/name`, a git URL or a folder path, lists drafts and replaced locks separately, and suggests the repo names in use when nothing matches. The server `instructions` tell agents to call it when starting work in a repo

### Fixed
- Locks saved with Windows (CRLF) line endings were read as if they had no frontmatter, so a locked decision was returned as `proposed` and `status: "locked"` or `repo` filters missed it
- `repos` and `supersedes` written as `- item` lists (the way Obsidian writes them), wrapped lists, `# comments`, single quotes, a BOM, `Locked` with a capital, and a closing `---` on the last line are now understood
- One unreadable file no longer fails every query. Files that had to be skipped are named in `unreadable`
- Two locked decisions that supersede each other no longer each name the other as `lineage.current`

## memspine-mcp 0.1.5 (2026-12-22)

MCP server only. Install with `npx -y memspine-mcp`, or use the `memspine.mcpb` bundle on the [mcp-v0.1.5 release](https://github.com/rachitgoyal1991/memspine/releases/tag/mcp-v0.1.5).

### Added
- Server publishes concise `instructions` on initialize so MCP clients know to consult `query_locks` before inventing policy, treat only `locked` as binding, check `lineage.is_current` on `get_lock`, treat inbox/notes as context only, and continue gracefully if unavailable.

## memspine-mcp 0.1.4 (2026-12-18)

MCP server only. Install with `npx -y memspine-mcp`, or use the `memspine.mcpb` bundle on the [mcp-v0.1.4 release](https://github.com/rachitgoyal1991/memspine/releases/tag/mcp-v0.1.4).

### Added
- `get_lock` returns a `lineage` block that walks the whole replacement chain in one call: `earlier`, `later`, `current` (the binding locked decision at the end) and `is_current`. Merges, a missing id and replacement loops are handled. A `proposed` replacement does not displace the locked decision it targets.

## memspine-mcp 0.1.3 (2026-12-18)

MCP server only. Install with `npx -y memspine-mcp`, or use the `memspine.mcpb` bundle on the [mcp-v0.1.3 release](https://github.com/rachitgoyal1991/memspine/releases/tag/mcp-v0.1.3).

### Added
- `query_locks` accepts `repo` (exact match on a lock's `repos`) and `limit`
- `get_lock` returns `repos`, `supersedes`, `superseded_by`, `created` and `updated`, so an agent can follow a replaced decision to the one that replaced it
- `query_locks` results include `repos` and `supersedes`; `query_inbox` and `query_notes` accept `limit`
- Search responses include `total` and `truncated`

### Changed
- Searches return at most 25 results by default (was unlimited), with locked decisions first, then proposed, then superseded
- A test suite (`npm test` in `mcp/`) runs the server over stdio against a throwaway vault

## memspine-mcp 0.1.2 (2026-12-18)

MCP server only. Install with `npx -y memspine-mcp`, or use the `memspine.mcpb` bundle on the [mcp-v0.1.2 release](https://github.com/rachitgoyal1991/memspine/releases/tag/mcp-v0.1.2).

### Changed
- Every tool and parameter description now says what it is for, how matching works, what it returns and how it fails
- All six tools are marked read-only

### Docs
- Claude Desktop config section in `mcp/README.md`, including the `PATH` fix for nvm and other version managers

## memspine-mcp 0.1.1 (2026-12-17)

MCP server only. The macOS app and the `.mcpb` bundle on the v0.1.0 release are unchanged.

### Added
- `memspine-mcp` on npm: `claude mcp add memspine -- npx -y memspine-mcp`
- The Official MCP Registry entry now lists both the npm package and the `.mcpb` bundle

### Changed
- The MCP server reports version 0.1.1

## 0.1.0 builds for Windows and Linux (2026-12-17)

The v0.1.0 release now has a new logo (the app previously shipped Tauri's placeholder icon), every installer rebuilt from current source in CI, and also has installers for macOS Intel (`.dmg`), Windows x64 (`.exe`, `.msi`) and ARM64 (`.exe`), and Linux x86_64 and ARM64 (`.AppImage`, `.deb`, `.rpm`), built by the new `release.yml` workflow. A new `ci.yml` runs the tests on Linux, Windows and macOS for every push. A test that compared paths with `/` was fixed so the suite passes on Windows.

## 0.1.0 (2026-12-17)

First public release.

### Added
- Desktop app (Tauri + React) over an Obsidian-compatible vault at `~/MemspineVault`
- Decision locks with `proposed`, `locked` and `superseded` statuses, a supersede picker and full-text search
- 2D/3D force graph of locks and wikilinks, with kind, status, supersedes and repo filters and a node budget
- Notes pane, per-repo overlays and a Repos pane built from overlay folders and lock `repos:` tags
- Inbox with manual promote, fed by adapters for grill sessions, `AGENTS.md`, agent transcripts and `inbox-import/` exports
- Replay pane: decision timeline with per-step code footprint, plus an optional mindwalk session embed
- Light, Dark and System appearance
- Local MCP server (`mcp/`) with `query_locks`, `get_lock`, `query_inbox`, `get_inbox_item`, `query_notes` and `get_note`
- Bundled sample decision locks describing memspine's own design

### Known limitations
- Installers are unsigned (macOS not notarized, Windows not code-signed)
- Hand-tested on macOS (Apple Silicon) and Linux ARM64 (Ubuntu 22.04 container); the Windows and Linux x86_64 installers are built in CI, which also runs the tests on Linux, Windows and macOS, but have not been launched by hand
