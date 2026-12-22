#!/usr/bin/env bash
# Follows the site's debug.log. Only LeadTrackr lines by default; "dev/logs.sh --all" shows everything.
set -euo pipefail
. "$(dirname "$0")/lib.sh"
log="$WP_PATH/wp-content/debug.log"
touch "$log"
if [ "${1:-}" = "--all" ]; then
  exec tail -n 50 -f "$log"
fi
tail -n 2000 -f "$log" | grep --line-buffered -i -E "leadtrackr|fatal|parse error"
