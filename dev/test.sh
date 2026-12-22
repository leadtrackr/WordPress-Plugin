#!/usr/bin/env bash
# Submits every test form and checks the lead the plugin sent. See dev/test.py.
set -euo pipefail
. "$(dirname "$0")/lib.sh"
require_site
SITE_URL="$SITE_URL" exec python3 "$DEV_DIR/test.py" "$@"
