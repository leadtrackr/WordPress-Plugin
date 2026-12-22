#!/usr/bin/env bash
# Builds dev/out/leadtrackr.zip with the same contents as the GitHub release workflow.
set -euo pipefail
REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$REPO_DIR/dev/out"

"$REPO_DIR/dev/build.sh" >/dev/null
rm -rf "$OUT" && mkdir -p "$OUT/leadtrackr/app"
cp "$REPO_DIR/readme.txt" "$REPO_DIR/leadtrackr.php" "$REPO_DIR/uninstall.php" "$OUT/leadtrackr/"
cp -R "$REPO_DIR/app/dist" "$OUT/leadtrackr/app/"
cp -R "$REPO_DIR/assets" "$OUT/leadtrackr/"
(cd "$OUT" && zip -qr leadtrackr.zip leadtrackr && rm -rf leadtrackr)
echo "$OUT/leadtrackr.zip"
