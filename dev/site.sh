#!/usr/bin/env bash
# Start, stop or open the Local test site: dev/site.sh start|stop|restart|status|open|admin
set -euo pipefail
. "$(dirname "$0")/lib.sh"

id="$(site_id)"
[ -n "$id" ] || die "The test site does not exist yet. Run dev/setup.sh."

case "${1:-status}" in
  start)   require_site; echo "running: $SITE_URL" ;;
  stop)    local_api 'mutation($id: ID!){ stopSite(id: $id){ id } }' "{\"id\":\"$id\"}" >/dev/null; echo "stopped" ;;
  restart) local_api 'mutation($id: ID!){ restartSite(id: $id){ id } }' "{\"id\":\"$id\"}" >/dev/null; echo "restarted" ;;
  status)  echo "$SITE_DOMAIN: $(site_info | cut -d' ' -f2)" ;;
  open)    require_site; open "$SITE_URL" ;;
  admin)   require_site; open "$SITE_URL/wp-admin/admin.php?page=leadtrackr" ;;
  *)       die "Use: start, stop, restart, status, open or admin." ;;
esac
