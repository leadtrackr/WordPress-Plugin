#!/usr/bin/env bash
# PHP syntax check plus WordPress.org's own Plugin Check, on the built package (what users install).
set -euo pipefail
. "$(dirname "$0")/lib.sh"
require_site

say "PHP syntax"
php -l "$REPO_DIR/leadtrackr.php"

say "Package"
"$DEV_DIR/package.sh" >/dev/null
check_dir="$WP_PATH/wp-content/plugins/leadtrackr-package-check"
rm -rf "$check_dir"
unzip -q "$DEV_DIR/out/leadtrackr.zip" -d "$DEV_DIR/out/unzipped"
mv "$DEV_DIR/out/unzipped/leadtrackr" "$check_dir"
rm -rf "$DEV_DIR/out/unzipped"
trap 'rm -rf "$check_dir"' EXIT

say "WordPress.org Plugin Check"
wp_site plugin is-installed plugin-check 2>/dev/null || wp_site plugin install plugin-check --quiet
wp_site plugin activate plugin-check --quiet 2>/dev/null || true
wp_site plugin check leadtrackr-package-check 2>/dev/null | grep -v -E "^PHP: |'trace' =>|^#0: |^',$|^\)\]$" || true
