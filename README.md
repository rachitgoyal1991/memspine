<p align="center"><img src="src-tauri/icons/128x128@2x.png" alt="memspine logo" width="96" height="96"></p>

# memspine

**A local-first decision OS for AI agents.** Lock in the decisions your team (and your agents) already made, keep them in an Obsidian-compatible vault, and let agents read them over MCP before they invent policy.

> Basically a memory for agents that keep forgetting what we agreed on.

**Website:** [rachitgoyal1991.github.io/memspine](https://rachitgoyal1991.github.io/memspine/)

[![CI](https://github.com/rachitgoyal1991/memspine/actions/workflows/ci.yml/badge.svg)](https://github.com/rachitgoyal1991/memspine/actions/workflows/ci.yml)
[![rachitgoyal1991/memspine MCP server](https://glama.ai/mcp/servers/rachitgoyal1991/memspine/badges/score.svg)](https://glama.ai/mcp/servers/rachitgoyal1991/memspine)

![memspine demo](docs/media/demo.gif)

## Install

Download from the [latest release](https://github.com/rachitgoyal1991/memspine/releases/latest):

| Platform | File |
|---|---|
| macOS, Apple Silicon | `memspine_0.1.3_aarch64.dmg` |
| macOS, Intel | `memspine_0.1.3_x64.dmg` |
| Windows, x64 | `memspine_0.1.3_x64-setup.exe` or `memspine_0.1.3_x64_en-US.msi` |
| Windows, ARM64 | `memspine_0.1.3_arm64-setup.exe` |
| Linux, x86_64 | `memspine_0.1.3_amd64.AppImage`, `memspine_0.1.3_amd64.deb` or `memspine-0.1.3-1.x86_64.rpm` |
| Linux, ARM64 | `memspine_0.1.3_aarch64.AppImage`, `memspine_0.1.3_arm64.deb` or `memspine-0.1.3-1.aarch64.rpm` |

**macOS:** open the DMG and drag memspine to Applications. The app isn't notarized yet, so macOS will warn on first launch. Right-click the app → **Open**, or run:

```bash
xattr -dr com.apple.quarantine /Applications/memspine.app
```

**Windows:** the installers aren't code-signed yet, so SmartScreen may say "Windows protected your PC". Choose **More info → Run anyway**.

**Linux:** for the AppImage, run `chmod +x memspine_0.1.3_amd64.AppImage` and then start it. For the packages, use `sudo apt install ./memspine_0.1.3_amd64.deb` or `sudo dnf install ./memspine-0.1.3-1.x86_64.rpm` (swap in the `arm64` / `aarch64` files on ARM).

Every installer is built by [GitHub Actions](.github/workflows/release.yml), and the test suite runs on Linux, Windows and macOS for every push. I've run the app by hand on macOS, and launched the Linux ARM64 build in an Ubuntu 22.04 container (it installs, creates the vault, and renders the locks and the 2D and 3D graph). The Windows and Linux x86_64 installers have only been built and unit-tested so far, so please [open an issue](https://github.com/rachitgoyal1991/memspine/issues) if something is off on your platform. You can also build from source (see [Dev](#dev)).

## What it does

- **Decision locks**: markdown files with YAML frontmatter (`id`, `status`, `supersedes`, `repos`, `links`). `proposed → locked → superseded`, with a supersede picker.
- **Graph**: 2D/3D force graph of locks and `[[wikilinks]]`, with kind/status/repo filters and a node budget for big vaults.
- **Notes, repos and inbox**: Obsidian-compatible notes, per-repo overlays, and an inbox where adapter finds wait for a human to promote them.
- **Adapters**: scan grill sessions, `AGENTS.md` files and agent transcripts for candidate decisions (nothing is auto-ingested).
- **Replay**: a decision timeline with the code footprint of each step.
- **MCP server**: `query_locks`, `get_lock`, `get_repo_brief`, `query_inbox`, `get_inbox_item`, `query_notes`, `get_note`, so agents check locks first.

## Connect your agent (MCP)

The MCP server is on npm as [`memspine-mcp`](https://www.npmjs.com/package/memspine-mcp) and needs Node 18+.

**Claude Code:**

```bash
claude mcp add memspine -- npx -y memspine-mcp
```

**Cursor** (`~/.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "memspine": { "command": "npx", "args": ["-y", "memspine-mcp"] }
  }
}
```

**Claude Desktop and other bundle-aware clients:** use the `memspine.mcpb` bundle on the [release page](https://github.com/rachitgoyal1991/memspine/releases/tag/mcp-v0.1.6). To build the server from source instead, see [mcp/README.md](mcp/README.md).

The vault path defaults to `~/MemspineVault`; override it with `MEMSPINE_VAULT`.

## How it fits

| Layer | Role |
|-------|------|
| **Desktop app** (this repo) | Obsidian-like UI + local commands |
| **Vault** (`~/MemspineVault`) | Markdown notes + decision locks (Obsidian-compatible folder) |
| **Code graph** | Code knowledge graph + ADRs, linked by reference (memspine doesn't copy them) |
| **Adapters** | AGENTS.md, grill sessions, claude-mem, transcripts → inbox → promote into locks |

## Dev

```bash
git clone https://github.com/rachitgoyal1991/memspine.git
cd memspine
npm install
npm run tauri dev
```

Web-only UI (no native shell):

```bash
npm run dev
```

## Vault layout

Created on first launch at `~/MemspineVault`:

```
MemspineVault/
  locks/           # Decision locks (authoritative)
  notes/           # Free notes
  repos/           # Per-repo overlays (one folder per repo)
  inbox/           # Promotions pending review
  graph.json       # Backlink index (generated)
```

More detail: [docs/architecture.md](docs/architecture.md), [docs/decision-lock.schema.md](docs/decision-lock.schema.md), [mcp/README.md](mcp/README.md).

## MCP directories

memspine's MCP server is listed on:

- [Glama](https://glama.ai/mcp/servers/rachitgoyal1991/memspine): browse its tools and check its quality score.
- The [Official MCP Registry](https://registry.modelcontextprotocol.io/v0/servers?search=memspine) as `io.github.rachitgoyal1991/memspine`.

## Contributing

Issues and PRs welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE).
