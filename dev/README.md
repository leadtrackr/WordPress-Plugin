# Plugin test environment

A WordPress site in [Local](https://localwp.com) that runs this plugin from the
repository folder, with one test form per supported form builder. macOS, Local
must be open.

## First time

```bash
cp dev/.env.example dev/.env   # set a password; paths to paid plugins are optional
dev/setup.sh
```

`dev/setup.sh` creates the site in Local on the PHP version from `dev/.env`, links
the repository into `wp-content/plugins/leadtrackr`, installs the form plugins,
turns on "track all" for every builder and creates the test forms and pages. Run
it again at any time: it only changes what is missing.

Paid plugins (Gravity Forms, Elementor Pro) are copied from another local site
when `dev/.env` points at one. Divi has no test page yet.

To put a paid plugin on its latest version, download its zip from the vendor
account, drop it in `dev/licensed/` and run `dev/setup.sh`. Free plugins update
with `dev/update.sh`.

## Daily use

| Command | What it does |
| --- | --- |
| `dev/site.sh start\|stop\|open\|admin` | Start or stop the site, open it, open the plugin settings |
| `dev/build.sh --watch` | Rebuild the settings page (`app/`) on every change |
| `dev/test.sh [builder] [-v]` | Submit every test form and check the lead the plugin sent |
| `dev/logs.sh [--all]` | Follow `debug.log` (LeadTrackr lines only by default) |
| `dev/wp <command>` | WP-CLI on the test site |
| `dev/update.sh` | Update WordPress and the form plugins, compare versions, run the tests |
| `dev/check.sh` | PHP syntax check and WordPress.org's Plugin Check on the built package |
| `dev/package.sh` | Build `dev/out/leadtrackr.zip`, the same contents as the release workflow |

PHP changes in `leadtrackr.php` are live at once: the plugin folder is a link to
this repository.

## Capture mode and live mode

The site starts in **capture mode**: a must-use plugin
(`dev/mu-plugins/leadtrackr-dev.php`) answers every request to
`app.leadtrackr.io/api/leads/*` itself and stores what the plugin sent. Nothing
leaves the machine. See the leads under Tools, LeadTrackr Dev, or with
`dev/wp lt-dev captures`.

To send to a real project: set `LT_PROJECT_ID` in `dev/.env`, run
`dev/setup.sh`, then `dev/wp lt-dev mode live`. Back with
`dev/wp lt-dev mode capture`. In live mode `dev/test.sh` creates real leads.

## When a new WordPress version is out

1. `dev/update.sh`: updates the site and runs the form tests.
2. `dev/check.sh`: what WordPress.org's own checker says.
3. Raise `Tested up to` in `readme.txt` (and `Version` / `Stable tag` together when the code changed).

## PHP version

`SITE_PHP_VERSION` in `dev/.env` (a version Local offers, for example `8.4.28`
or `8.3.37`). Change it and run `dev/setup.sh`: the site is stopped, switched
and started again, and Local downloads the version when it does not have it.
Contact Form 7 needs PHP 8.3 or newer.
