#!/usr/bin/env bash
# Checks the retry queue, the custom-form hook and the visitor IP. See dev/tests/queue.php.
set -euo pipefail
. "$(dirname "$0")/lib.sh"
require_site
wp_site eval-file "$DEV_DIR/tests/queue.php" 2>/dev/null | grep -v -E "^PHP: |'trace' =>|^#0: |^',$|^\)\]$"
