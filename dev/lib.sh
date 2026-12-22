#!/usr/bin/env bash
# Shared helpers for the dev scripts. Source it, do not run it.

DEV_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$DEV_DIR/.." && pwd)"
LOCAL_DATA="$HOME/Library/Application Support/Local"
LOCAL_APP="/Applications/Local.app/Contents/Resources/extraResources"

if [ ! -f "$DEV_DIR/.env" ]; then
  echo "dev/.env is missing. Copy dev/.env.example to dev/.env first." >&2
  exit 1
fi
set -a
# shellcheck disable=SC1091
. "$DEV_DIR/.env"
set +a

SITE_ROOT="$HOME/Local Sites/$SITE_SLUG"
WP_PATH="$SITE_ROOT/app/public"
SITE_URL="http://$SITE_DOMAIN"

die() { echo "Error: $*" >&2; exit 1; }
say() { printf '\n== %s\n' "$*"; }

# One GraphQL call to the running Local app. $1 = query, $2 = variables (JSON).
local_api() {
  local info="$LOCAL_DATA/graphql-connection-info.json"
  [ -f "$info" ] || die "Local is not running. Open the Local app first."
  local vars="${2:-}"
  [ -n "$vars" ] || vars='{}'
  QUERY="$1" VARS="$vars" INFO="$info" python3 - <<'PY'
import json, os, sys, urllib.request
info = json.load(open(os.environ["INFO"]))
body = json.dumps({"query": os.environ["QUERY"], "variables": json.loads(os.environ["VARS"])}).encode()
req = urllib.request.Request(info["url"], body, {
    "Content-Type": "application/json",
    "Authorization": "Bearer " + info["authToken"],
})
try:
    out = json.load(urllib.request.urlopen(req, timeout=60))
except Exception as e:
    sys.exit("Local did not answer (%s). Is the Local app open?" % e)
if out.get("errors"):
    sys.exit("Local: " + out["errors"][0]["message"])
print(json.dumps(out["data"]))
PY
}

# Prints "<id> <status>" of the test site, or nothing when it does not exist.
site_info() {
  local_api '{ sites { id domain status } }' | DOMAIN="$SITE_DOMAIN" python3 -c '
import json, os, sys
for s in json.load(sys.stdin)["sites"]:
    if s["domain"] == os.environ["DOMAIN"]:
        print(s["id"], s["status"])'
}

site_id() { site_info | cut -d" " -f1; }

# Puts Local's PHP, MySQL and WP-CLI for this site on the PATH.
use_site_env() {
  local id="$1" versions php_dir mysql_dir
  versions="$(SITE="$id" DATA="$LOCAL_DATA" python3 -c '
import json, os
s = json.load(open(os.environ["DATA"] + "/sites.json"))[os.environ["SITE"]]["services"]
db = next(v for v in s.values() if v.get("role") == "db")
print(s["php"]["version"], db["name"], db["version"])')"
  set -- $versions
  php_dir="$(ls -d "$LOCAL_DATA/lightning-services/php-$1"*/bin/darwin*/bin 2>/dev/null | tail -1)"
  mysql_dir="$(ls -d "$LOCAL_DATA/lightning-services/$2-$3"*/bin/darwin*/bin 2>/dev/null | tail -1)"
  [ -n "$php_dir" ] || die "Local's PHP $1 was not found."
  export PHPRC="$LOCAL_DATA/run/$id/conf/php"
  export MYSQL_HOME="$LOCAL_DATA/run/$id/conf/mysql"
  export WP_CLI_CONFIG_PATH="$LOCAL_APP/bin/wp-cli/config.yaml"
  export WP_CLI_DISABLE_AUTO_CHECK_UPDATE=1
  export PATH="$php_dir:${mysql_dir:+$mysql_dir:}$LOCAL_APP/bin/wp-cli/posix:$PATH"
}

# Makes sure the site exists and runs, then loads its environment.
require_site() {
  local info id status
  info="$(site_info)"
  [ -n "$info" ] || die "The test site does not exist yet. Run dev/setup.sh."
  id="${info%% *}"; status="${info##* }"
  if [ "$status" != "running" ]; then
    echo "Starting $SITE_DOMAIN ..."
    local_api 'mutation($id: ID!){ startSite(id: $id){ id } }' "{\"id\":\"$id\"}" >/dev/null
    for _ in $(seq 1 30); do
      [ "$(site_info | cut -d' ' -f2)" = "running" ] && break
      sleep 2
    done
  fi
  use_site_env "$id"
}

wp_site() { wp --path="$WP_PATH" "$@"; }
