# Adapters — implementation note

_Swarm smoke (2026-08-03): build verify path validated via `verify_profile: memspine`._

**Production adapter scans live in Rust**, not in this folder.

| Adapter | Tauri command | Rust fn |
|---------|---------------|---------|
| Grill | `scan_grill_adapter` | `vault::scan_grill_sessions` |
| AGENTS.md | `scan_agents_md_adapter` | `vault::scan_agents_md_adapter` |
| Transcripts | `scan_transcripts_adapter` | `vault::scan_transcripts_adapter` |
| claude-mem | `scan_inbox_import_adapter` | `vault::scan_inbox_import_adapter` (reads `inbox-import/`) |
| CBM ADR | `scan_inbox_import_adapter` | same — link stub only, no ADR body copy |

UI: `src/panes/AdaptersPane.tsx` invokes the Tauri commands above.

State: `vault/.memspine/adapter-state.json` (agents-md hashes, transcript watermark).

**Do not** add TypeScript scan logic here — extend `src-tauri/src/vault.rs` and register in `lib.rs`.

**P2b bridge:** export stubs to `~/MemspineVault/inbox-import/` (see `scripts/scan-inbox-import-bridge.mjs`), then scan via Adapters pane.

See `docs/swarm-pilot/vault-capture-v2/T3-adapter-inbox-gaps.md` and `docs/superpowers/specs/2026-08-01-adapter-bridge-v2b.md` (P2b).
