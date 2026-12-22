#!/usr/bin/env bash
# Brings WordPress and the form plugins to their latest versions, then runs the form tests.
# This is the check to run when a new WordPress version is out.
set -euo pipefail
. "$(dirname "$0")/lib.sh"
require_site

quiet() { "$@" 2>&1 | grep -E "^(Success|Warning|Error)" || true; }

say "WordPress core"
quiet wp_site core update
quiet wp_site core update-db

say "Plugins and themes"
quiet wp_site plugin update --all --exclude=leadtrackr
quiet wp_site theme update --all
echo "Paid plugins (Gravity Forms, Elementor Pro) only update with a licence; replace their folder to update them."

say "Versions"
wp_version="$(wp_site core version 2>/dev/null | tail -1)"
tested="$(grep -i '^Tested up to:' "$REPO_DIR/readme.txt" | awk '{print $NF}')"
plugin_version="$(grep -i 'Version:' "$REPO_DIR/leadtrackr.php" | head -1 | awk '{print $NF}')"
stable="$(grep -i '^Stable tag:' "$REPO_DIR/readme.txt" | awk '{print $NF}')"
echo "WordPress here:        $wp_version"
echo "readme Tested up to:   $tested"
echo "plugin Version:        $plugin_version"
echo "readme Stable tag:     $stable"
[ "${wp_version%.*}" = "$tested" ] || [ "$wp_version" = "$tested" ] || echo "-> readme.txt 'Tested up to' is behind this WordPress version."
[ "$plugin_version" = "$stable" ] || echo "-> leadtrackr.php Version and readme.txt Stable tag differ."
wp_site plugin list --status=active --fields=name,version,update --format=table 2>/dev/null

say "Form tests"
SITE_URL="$SITE_URL" python3 "$DEV_DIR/test.py"
