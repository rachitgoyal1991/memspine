#!/usr/bin/env bash
# Build mcp/mcpb-out/memspine.mcpb: an MCP bundle for Claude Desktop, Smithery
# and the Official MCP Registry. Needs Node 18+ and network access for npm.
set -euo pipefail
cd "$(dirname "$0")"

npm ci --no-audit --no-fund
npm run build

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/server"
cp dist/index.js "$STAGE/server/index.js"
cp manifest.json icon.png package.json package-lock.json "$STAGE/"
(cd "$STAGE" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)

mkdir -p mcpb-out
npx -y @anthropic-ai/mcpb@2.1.2 validate "$STAGE/manifest.json"
npx -y @anthropic-ai/mcpb@2.1.2 pack "$STAGE" mcpb-out/memspine.mcpb
shasum -a 256 mcpb-out/memspine.mcpb
