# Contributing to memspine

Thanks for taking a look! memspine is a small project, so the process is light.

## Setup

You need Node 20+, Rust (stable) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS.

```bash
git clone https://github.com/rachitgoyal1991/memspine.git
cd memspine
npm install
npm run tauri dev
```

For the MCP server:

```bash
cd mcp && npm install && npm run build
```

## Before opening a PR

```bash
npm run build                          # type-check + frontend build
npm test                               # frontend tests (vitest)
(cd src-tauri && cargo test --lib)     # Rust tests
npm run e2e                            # browser smoke tests (Playwright, fake backend)
(cd mcp && npm test)                   # MCP server tests
```

- Keep PRs focused: one feature or fix each.
- Add or update a test when you change behaviour.
- Decisions about how memspine itself should work live as locks in `src-tauri/seeds/`. If your change contradicts one, say so in the PR and propose superseding it.

## Good places to start

Look for issues labelled [`good first issue`](https://github.com/rachitgoyal1991/memspine/labels/good%20first%20issue).

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
