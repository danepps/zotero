#!/bin/bash
# Usage: ./build.sh 3.0.3
set -e
cd "$(dirname "$0")"
# Default to the version in manifest.json so an argument-less build never
# produces a stale, misleadingly-named artifact.
MANIFEST_VERSION=$(sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' manifest.json | head -n1)
VERSION=${1:-${MANIFEST_VERSION:?could not read version from manifest.json}}
mkdir -p releases
OUT="releases/Bluebook_Signals_v${VERSION}.xpi"
# zip -r updates an existing archive in place, which would keep entries for
# files that have since been removed; always start from a fresh file.
rm -f "$OUT"
zip -r "$OUT" \
    manifest.json bootstrap.js chrome.manifest chrome/ version/ COPYING.txt
echo "Built $OUT"
echo "Next steps:"
echo "  1. Create GitHub release tagged bluebook-signals-v${VERSION}"
echo "  2. Upload the XPI as a release asset"
echo "  3. Update update.json with the new version"
