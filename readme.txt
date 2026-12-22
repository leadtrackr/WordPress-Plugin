=== LeadTrackr ===
Requires at least: 6.0
Tested up to: 7.2
Requires PHP: 7.0
Stable tag: 1.2.0
License: GPL-2.0+
License URI: http://www.gnu.org/licenses/gpl-2.0.txt
Source code: https://github.com/leadtrackr/WordPress-Plugin

Capture form submissions and send them to LeadTrackr for offline conversion tracking and attribution.

## Use of Third-Party Service

This plugin relies on a third-party service provided by the plugin developer (LeadTrackr) to process and send form submissions. Specifically, form submissions are sent to the LeadTrackr API endpoint for the creation of leads. 

- API endpoint: `https://app.leadtrackr.io/api/leads/createLead`
- API endpoint when an API token is configured: `https://app.leadtrackr.io/api/leads/createServerSideLead`. This request also includes the visitor's IP address and user agent.
- The service processes lead creation requests using the submitted data.
- For more information, please review the [LeadTrackr Terms of Use](https://leadtrackr.io/tos) and [Privacy Policy](https://leadtrackr.io/privacy-policy).

By using this plugin, users agree to transmit data to this external service as part of the lead creation functionality.

## Remote Script

The optional LeadBot contact launcher is loaded from a third-party CDN, and only when it is switched on in the plugin settings. Sites that leave it off request nothing from this host. The one exception is the plugin's own settings page: when an administrator clicks "Show a live example" there, the script is loaded in that administrator's browser to show the example.

- Script: `https://cdn.jsdelivr.net/gh/leadtrackr/leadtrackr-leadbot@1/dist/lt-leadbot.min.js`
- Source code: https://github.com/leadtrackr/leadtrackr-leadbot
- Submissions made through the LeadBot are sent to the same LeadTrackr API described above.

## Data stored on your site

A lead that could not be delivered is kept in the site's own database, with the submitted form fields, until it is delivered or the last retry has failed, about two days later. At most 200 leads are kept this way. For a lead that arrives at the first attempt, nothing about the lead is stored. The plugin does keep a count of leads sent per day and the time of the last delivery, for the status on the settings page. Deleting the plugin removes all of this.

## Cookies

With Channel Flow tracking enabled, the plugin sets two first-party cookies on the visitor's browser:

- `lt_channelflow` — the visitor's marketing channel path (source, medium, campaign and landing page per session). Contains no personal information and no unique visitor identifier. Expires after 395 days.
- `lt_session` — indicates whether the visitor is still within the same browsing session. Contains no visitor information. Expires after 30 minutes of inactivity.
- `lt_consent` — the Google Consent Mode state (granted or denied per category) at the visitor's last pageview, so it can be recorded alongside the lead. Only set on sites that run Google Consent Mode, and only when a definite state can be read. Contains no visitor information. Expires after 30 minutes of inactivity.

Channel Flow tracking is enabled by default on new installations and left disabled on sites that update from an earlier version.

## Changelog

### 1.2.0

Tested with WordPress 7.2.

**Four more form builders.** Ninja Forms, Formidable Forms, Forminator and SureForms are now supported, each with its own tab: send every form, or pick forms and give them a custom name.

**Custom-coded forms.** A form built in your own theme or plugin code can be sent with one line, called while handling the visitor's submission: `do_action('leadtrackr_track_form', 'Whitepaper download', array('name' => $name, 'email' => $email));` The settings page has a switch to stop sending these forms without changing the code, and shows when the last one came in.

**Leads are kept when LeadTrackr cannot be reached.** A lead that could not be delivered stays on the site and is sent again in the background. The first retry follows after 2 minutes, and six more follow over about two days. Every submission carries its own ID, so a lead that did arrive is never created twice. A request LeadTrackr rejects, such as one with a wrong API token, is not retried. Retries run on WordPress's scheduled tasks (WP-Cron).

**A clearer settings page.** The settings now have a menu on the left with two groups: LeadTrackr itself (overview, connection, LeadBot) and the forms on your site. Only form plugins that are active are listed, each with how many of its forms are tracked. A custom name can now also be set while every form is tracked.

**A status card on the settings page.** One line that says whether leads are arriving, when the last one was sent and how many went out in the last 7 days. It also says when leads are waiting to be sent again, when LeadTrackr did not accept a lead and why, and when no form is tracked yet.

**The visitor's real IP address behind Cloudflare or a proxy.** Sites behind Cloudflare, a load balancer or a caching proxy sent the proxy's address with every lead. The address the proxy passes on is now used. Developers can adjust it with the `leadtrackr_client_ip` filter.

**Deleting the plugin removes its data.** The project ID, the API token, the form settings and any queued leads are removed when the plugin is deleted from the Plugins screen. Deactivating or updating keeps everything. After deleting, a new installation has to be connected and set up again.

Fixed:

* WPForms leads arrived without a first and last name when the form used a Name field with separate first and last inputs. Email, phone and company were not affected.
* Fluent Forms leads carried the form's security nonce as if it were a form field, on every form except the first one created on the site.

### 1.1.2

**A failure inside the plugin can no longer break a form.** Everything that runs inside a visitor's request — the six form integrations and the frontend scripts — is now wrapped so that whatever it throws is written to the error log and stops there. Tracking is worth less than the submission it observes: if LeadTrackr cannot record a lead, the visitor still sees their form go through.

Fixed:

* Sites configured by an earlier version could hold an empty value where a list of forms was expected. On PHP 8 that ended the request with a fatal error, so the form returned a 500 to the visitor and the lead was lost along with it. Stored form settings are now read as a list whatever the option holds, and rows that are not usable form records are skipped rather than deciding whether the form works.
* The plugin's own settings page failed to load on those same sites, which left the configuration unreachable exactly when it needed correcting.
* Saving the settings with the Project ID field empty overwrote a working project ID with nothing. Every lead on the site stopped from that moment, while the form kept submitting and the page still said saved. That save is now refused, and the API keeps what it has if a project ID arrives empty anyway.

### 1.1.0

**Channel Flow no longer needs Google Tag Manager.** The plugin records the visitor's journey itself, so a site without GTM gets a channel path too. One entry per session rather than per pageview, using the same definition GA4 uses: a new session after 30 minutes of inactivity, or when a new campaign brings the visitor in. Enabled by default on new installations and left off on sites that update, so nothing changes under an existing site's feet.

**The LeadBot can be switched on from the plugin.** A contact launcher for message, phone and WhatsApp, with settings for who is talking, which channels appear and how it looks. Nothing is requested from the CDN unless it is switched on.

**Leads carry more context.** The landing page of each session, the page the conversion happened on, and the Google Consent Mode state at that moment. Consent is recorded only — the plugin never blocks on it; that stays the CMP's job.

**Optional API token for server-side delivery.** With a token, leads are sent server-side, which adds the visitor's IP address and user agent. Sites that update keep working without one.

Fixed:

* Country domains of search engines were recorded as referrals instead of organic traffic, so a visitor arriving through google.nl showed up as `www.google.nl / referral`.
* Composite name fields were stored as a single value. Fluent Forms and WPForms submit first and last name as one object, which ended up in the first name field in one piece.
* Fields were matched in form order, so a company name appearing before the first name claimed that slot and the real first name was never stored.
* Campaigns using auto-tagging without UTM parameters are now attributed through the click ID in the URL.
* The Elementor form scan loaded every page builder blob on the site into memory, which could exhaust the memory limit on large sites.
* The settings page could not be saved on sites without pretty permalinks.
* Leads are no longer sent when no project ID is configured, and a failed delivery is logged instead of disappearing silently.
* Divi's tab was always available, even when Divi was not installed.
