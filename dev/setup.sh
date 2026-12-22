#!/usr/bin/env bash
# Creates the Local test site (once) and brings it to the expected state.
# Safe to run again at any time: every step checks what is already there.
set -euo pipefail
. "$(dirname "$0")/lib.sh"

FREE_PLUGINS="contact-form-7 wpforms-lite fluentform ninja-forms formidable forminator sureforms"

say "Local site"
if [ -z "$(site_info)" ]; then
  echo "Creating $SITE_DOMAIN in Local ..."
  input="$(SITE_PATH="$SITE_ROOT" python3 -c '
import json, os
e = os.environ
print(json.dumps({"input": {
    "name": e["SITE_NAME"], "path": e["SITE_PATH"], "domain": e["SITE_DOMAIN"],
    "environment": "preferred", "goToSite": False,
    "wpAdminUsername": e["WP_ADMIN_USER"], "wpAdminPassword": e["WP_ADMIN_PASSWORD"],
    "wpAdminEmail": e["WP_ADMIN_EMAIL"],
}}))')"
  local_api 'mutation($input: AddSiteInput!){ addSite(input: $input){ id } }' "$input" >/dev/null
  for _ in $(seq 1 90); do
    [ "$(site_info | cut -d' ' -f2)" = "running" ] && [ -f "$WP_PATH/wp-config.php" ] && break
    sleep 2
  done
  [ -f "$WP_PATH/wp-config.php" ] || die "Local did not finish creating the site."
  sleep 5
fi

# Local creates a site on its default PHP. Put it on the version from dev/.env:
# Local downloads a version it does not have yet when the site starts.
want_php="${SITE_PHP_VERSION:-}"
id="$(site_id)"
have_php="$(SITE="$id" DATA="$LOCAL_DATA" python3 -c '
import json, os
print(json.load(open(os.environ["DATA"] + "/sites.json"))[os.environ["SITE"]]["services"]["php"]["version"])')"
if [ -n "$want_php" ] && [ "$want_php" != "$have_php" ]; then
  echo "Switching PHP $have_php -> $want_php (downloads it the first time) ..."
  local_api 'mutation($id: ID!){ stopSite(id: $id){ id } }' "{\"id\":\"$id\"}" >/dev/null
  sleep 5
  partial="$(SITE="$id" DATA="$LOCAL_DATA" PHP="$want_php" python3 -c '
import json, os
s = json.load(open(os.environ["DATA"] + "/sites.json"))[os.environ["SITE"]]["services"]
s["php"]["version"] = os.environ["PHP"]
print(json.dumps({"id": os.environ["SITE"], "p": {"services": s}}))')"
  local_api 'mutation($id: ID!, $p: JSON){ updateSite(id: $id, sitePartial: $p){ id } }' "$partial" >/dev/null
  local_api 'mutation($id: ID!){ startSite(id: $id){ id } }' "{\"id\":\"$id\"}" >/dev/null
  for _ in $(seq 1 120); do
    ls -d "$LOCAL_DATA/lightning-services/php-$want_php"*/bin/darwin*/bin >/dev/null 2>&1 \
      && [ "$(site_info | cut -d' ' -f2)" = "running" ] && break
    sleep 3
  done
  sleep 5
fi
require_site
echo "WordPress $(wp_site core version 2>/dev/null | tail -1), PHP $(php -r 'echo PHP_VERSION;') on $SITE_URL"

say "Plugin build"
if [ ! -f "$REPO_DIR/app/dist/assets/index.js" ]; then
  "$DEV_DIR/build.sh"
else
  echo "app/dist is present (dev/build.sh rebuilds it)."
fi

say "Links into the site"
link() {
  if [ -L "$2" ] && [ "$(readlink "$2")" = "$1" ]; then return; fi
  rm -rf "$2"
  ln -s "$1" "$2"
  echo "linked $(basename "$2")"
}
mkdir -p "$WP_PATH/wp-content/mu-plugins"
link "$REPO_DIR" "$WP_PATH/wp-content/plugins/leadtrackr"
link "$DEV_DIR/mu-plugins/leadtrackr-dev.php" "$WP_PATH/wp-content/mu-plugins/leadtrackr-dev.php"

say "WordPress config"
wp_site config set WP_DEBUG true --raw --quiet
wp_site config set WP_DEBUG_LOG true --raw --quiet
wp_site config set WP_DEBUG_DISPLAY false --raw --quiet
wp_site config set WP_ENVIRONMENT_TYPE local --quiet
wp_site rewrite structure '/%postname%/' --quiet
wp_site option update blogname "$SITE_NAME" --quiet
wp_site option update blog_public 0 --quiet
wp_site theme is-installed twentytwentyfive && wp_site theme activate twentytwentyfive --quiet

say "Form plugins"
for plugin in $FREE_PLUGINS; do
  if wp_site plugin is-installed "$plugin"; then
    wp_site plugin activate "$plugin" --quiet
  else
    wp_site plugin install "$plugin" --activate --quiet
  fi
done

# Paid plugins are copied from another local site that has them (paths in dev/.env).
copy_plugin() {
  local name="$1" source="$2"
  if wp_site plugin is-installed "$name"; then
    wp_site plugin activate "$name" --quiet || true
  elif [ -n "$source" ] && [ -d "$source" ]; then
    cp -R "$source" "$WP_PATH/wp-content/plugins/$name"
    wp_site plugin activate "$name" --quiet || true
    echo "copied $name"
  else
    echo "skipped $name (no source set in dev/.env)"
  fi
}
copy_plugin gravityforms "${GRAVITYFORMS_SOURCE:-}"
copy_plugin elementor "${ELEMENTOR_SOURCE:-}"
copy_plugin elementor-pro "${ELEMENTOR_PRO_SOURCE:-}"

# A zip dropped in dev/licensed/ (downloaded from the vendor account) replaces
# the installed copy: this is how the paid plugins get their latest version.
for zip in "$DEV_DIR"/licensed/*.zip; do
  [ -f "$zip" ] || continue
  wp_site plugin install "$zip" --force --activate --quiet 2>/dev/null && echo "installed $(basename "$zip")"
  mkdir -p "$DEV_DIR/licensed/installed" && mv "$zip" "$DEV_DIR/licensed/installed/"
done

# Welcome wizards that hijack the first admin page after activation.
for transient in wpforms_activation_redirect elementor_activation_redirect fluentform_activation_redirect _wpcf7_activation_redirect nf_activation_redirect frm_activation_redirect forminator_activation_redirect srfm_do_activation_redirect; do
  wp_site transient delete "$transient" --quiet 2>/dev/null || true
done
wp_site option update wpforms_activation_redirect 1 --quiet 2>/dev/null || true

say "LeadTrackr plugin"
wp_site plugin activate leadtrackr --quiet
wp_site option update leadtrackr_project_id "${LT_PROJECT_ID:-TEST-PROJECT}" --quiet
for option in gf cf7 elementor wpforms fluent ninja formidable forminator sureforms; do
  wp_site option update "leadtrackr_${option}_track_all" 1 --quiet
done
# With a token the plugin uses the server-side endpoint, as on customer sites,
# and the settings page unlocks its form tabs. The default is a made-up value:
# in capture mode it never leaves the machine.
wp_site eval 'update_option("leadtrackr_api_token", leadtrackr_encrypt_token(getenv("LT_API_TOKEN") ?: "dev-test-token-not-real"));' >/dev/null 2>&1
echo "project id: $(wp_site option get leadtrackr_project_id 2>/dev/null | tail -1), mode: $(wp_site lt-dev mode 2>/dev/null | grep -E '^(capture|live)$')"

say "Test forms and pages"
wp_site eval-file "$DEV_DIR/seed/forms.php" --user="$WP_ADMIN_USER"
wp_site rewrite flush --quiet

say "Done"
wp_site plugin list --status=active --fields=name,version --format=table
echo
echo "Site:     $SITE_URL"
echo "Admin:    $SITE_URL/wp-admin  (login in dev/.env)"
echo "Captures: $SITE_URL/wp-admin/tools.php?page=lt-dev"
