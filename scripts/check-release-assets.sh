#!/usr/bin/env bash
# Check that a release has every installer the build should attach.
# Usage: scripts/check-release-assets.sh vX.Y.Z   (needs the gh CLI and a token)
# Exit 0: all 11 present. Exit 1: some missing (they are listed). Exit 2: usage or lookup error.
set -uo pipefail
tag="${1:-}"
[ -n "$tag" ] || { echo "usage: $0 vX.Y.Z" >&2; exit 2; }
ver="${tag#v}"
repo="${GITHUB_REPOSITORY:-rachitgoyal1991/memspine}"

expected=(
  "memspine_${ver}_aarch64.dmg"
  "memspine_${ver}_x64.dmg"
  "memspine_${ver}_x64-setup.exe"
  "memspine_${ver}_x64_en-US.msi"
  "memspine_${ver}_arm64-setup.exe"
  "memspine_${ver}_amd64.AppImage"
  "memspine_${ver}_amd64.deb"
  "memspine-${ver}-1.x86_64.rpm"
  "memspine_${ver}_aarch64.AppImage"
  "memspine_${ver}_arm64.deb"
  "memspine-${ver}-1.aarch64.rpm"
)

have="$(gh release view "$tag" --repo "$repo" --json assets --jq '.assets[].name')" || {
  echo "cannot read release $tag" >&2; exit 2; }

missing=0
for f in "${expected[@]}"; do
  if ! grep -qxF "$f" <<<"$have"; then echo "missing: $f"; missing=$((missing + 1)); fi
done

if [ "$missing" -eq 0 ]; then echo "OK: all ${#expected[@]} installers are attached to $tag"; exit 0; fi
echo "$missing of ${#expected[@]} installers are missing from $tag"; exit 1
