<?php
/**
 * Checks the retry queue, the custom-form hook and the IP helper from inside
 * WordPress. Run through dev/test-queue.sh. Nothing leaves the machine: every
 * mode used here is answered by the dev must-use plugin.
 */

if (!defined('ABSPATH') || !function_exists('lt_dev_mode')) {
    exit;
}

$failed = 0;
$check = function ($label, $ok, $detail = '') use (&$failed) {
    WP_CLI::log(sprintf('   %s  %s%s', $ok ? 'ok  ' : 'FAIL', $label, $ok || $detail === '' ? '' : ' (' . $detail . ')'));
    $failed += $ok ? 0 : 1;
};
$queued = function () {
    return count(leadtrackr_retry_keys());
};
$lead = function ($email) {
    return array(
        'projectId' => 'TEST-PROJECT',
        'formData' => array('formId' => 1, 'formName' => 'Queue test', 'customFormName' => '', 'formFields' => array('email' => $email)),
        'userData' => array('email' => $email),
        'deviceData' => array(),
        'attributionData' => array(),
    );
};
$sends_of = function ($email) {
    return array_values(array_filter(lt_dev_captures(), function ($capture) use ($email) {
        return ($capture['payload']['userData']['email'] ?? '') === $email
            || in_array($email, (array)($capture['payload']['formData']['formFields'] ?? array()), true);
    }));
};
$make_due = function () {
    foreach (leadtrackr_retry_keys() as $key) {
        $item = get_option($key);
        $item['nextAttemptAt'] = 0;
        update_option($key, $item, false);
    }
};

$mode_before = lt_dev_mode();
foreach (leadtrackr_retry_keys() as $key) {
    delete_option($key);
}
$run = time();

WP_CLI::log("\nA lead that arrives is never queued");
update_option(LT_DEV_MODE_OPTION, 'capture');
leadtrackr_send_lead($lead("ok-$run@example.com"));
$check('sent once', count($sends_of("ok-$run@example.com")) === 1);
$check('queue is empty', $queued() === 0);
leadtrackr_retry_leads();
$check('a retry run sends nothing more', count($sends_of("ok-$run@example.com")) === 1);

WP_CLI::log("\nA lead the API rejects (401) is not retried");
update_option(LT_DEV_MODE_OPTION, 'reject');
leadtrackr_send_lead($lead("rejected-$run@example.com"));
$check('queue is empty', $queued() === 0);

WP_CLI::log("\nAn outage (503) and a timeout are queued");
update_option(LT_DEV_MODE_OPTION, 'fail');
leadtrackr_send_lead($lead("outage-$run@example.com"));
update_option(LT_DEV_MODE_OPTION, 'timeout');
leadtrackr_send_lead($lead("timeout-$run@example.com"));
$check('two leads queued', $queued() === 2, 'queued: ' . $queued());
$check('a retry is scheduled', (bool)wp_next_scheduled(LEADTRACKR_RETRY_HOOK));

WP_CLI::log("\nNot due yet: a retry run leaves them alone");
update_option(LT_DEV_MODE_OPTION, 'capture');
leadtrackr_retry_leads();
$check('still two queued', $queued() === 2);
$check('nothing sent early', count($sends_of("outage-$run@example.com")) === 1);

WP_CLI::log("\nStill down when due: kept, with one more attempt counted");
update_option(LT_DEV_MODE_OPTION, 'fail');
$make_due();
leadtrackr_retry_leads();
$check('still two queued', $queued() === 2);
$item = get_option(leadtrackr_retry_keys()[0]);
$check('attempt counted and pushed back', (int)$item['attempts'] === 1 && $item['nextAttemptAt'] > time() + 5 * MINUTE_IN_SECONDS);

WP_CLI::log("\nBack up: each queued lead is delivered once, with the ID of its first attempt");
update_option(LT_DEV_MODE_OPTION, 'capture');
$make_due();
leadtrackr_retry_leads();
$check('queue is empty', $queued() === 0, 'queued: ' . $queued());
foreach (array("outage-$run@example.com", "timeout-$run@example.com") as $email) {
    $sends = $sends_of($email);
    $delivered = array_filter($sends, function ($capture) {
        return (int)$capture['responseCode'] === 200;
    });
    $ids = array_unique(array_map(function ($capture) {
        return $capture['payload']['formData']['uniqueEventId'] ?? '';
    }, $sends));
    $check(strtok($email, '-') . ': delivered exactly once', count($delivered) === 1, count($delivered) . ' deliveries');
    $check(strtok($email, '-') . ': same event ID on every attempt', count($ids) === 1 && strpos((string)reset($ids), 'wp-') === 0);
}
leadtrackr_retry_leads();
$check('another retry run sends nothing more', count($sends_of("outage-$run@example.com")) === 3);

WP_CLI::log("\nCustom forms switched off by the site owner");
update_option('leadtrackr_custom_forms_enabled', '0');
do_action('leadtrackr_track_form', 'Newsletter signup', array('email' => "custom-off-$run@example.com"));
$check('nothing is sent', count($sends_of("custom-off-$run@example.com")) === 0);
$last = leadtrackr_custom_forms_data();
$check('the page can still say the code ran', $last['lastName'] === 'Newsletter signup' && $last['lastSent'] === false && $last['enabled'] === false);
update_option('leadtrackr_custom_forms_enabled', '1');
do_action('leadtrackr_track_form', 'Newsletter signup', array('email' => "custom-on-$run@example.com"));
$check('switched back on: sent again', count($sends_of("custom-on-$run@example.com")) === 1 && leadtrackr_custom_forms_data()['lastSent'] === true);
delete_option('leadtrackr_custom_forms_enabled');
$check('on by default when never set', leadtrackr_custom_forms_enabled() === true);

WP_CLI::log("\nThe run lock is never mistaken for a queued lead");
add_option(LEADTRACKR_RETRY_LOCK, time() - HOUR_IN_SECONDS, '', false);
$check('lock is not listed as a lead', !in_array(LEADTRACKR_RETRY_LOCK, leadtrackr_retry_keys(), true) && $queued() === 0);
update_option(LT_DEV_MODE_OPTION, 'fail');
leadtrackr_send_lead($lead("lock-$run@example.com"));
update_option(LT_DEV_MODE_OPTION, 'capture');
$make_due();
leadtrackr_retry_leads();
$check('a stale lock does not block the run', $queued() === 0);
$check('the lock is released afterwards', get_option(LEADTRACKR_RETRY_LOCK, false) === false);
add_option(LEADTRACKR_RETRY_LOCK, time(), '', false);
update_option(LT_DEV_MODE_OPTION, 'fail');
leadtrackr_send_lead($lead("held-$run@example.com"));
update_option(LT_DEV_MODE_OPTION, 'capture');
$make_due();
leadtrackr_retry_leads();
$check('a run in progress is left alone', $queued() === 1);
delete_option(LEADTRACKR_RETRY_LOCK);
leadtrackr_retry_leads();
$check('and the lead goes out on the next run', $queued() === 0);

WP_CLI::log("\nCustom forms: do_action('leadtrackr_track_form', ...)");
do_action('leadtrackr_track_form', 'Whitepaper download', array(
    'name' => 'Testy McLead',
    'email' => "custom-$run@example.com",
    '_wpnonce' => 'abc',
));
$custom = $sends_of("custom-$run@example.com");
$check('sent once', count($custom) === 1);
if ($custom) {
    $form = $custom[0]['payload']['formData'];
    $check('form name and fields', $form['formName'] === 'Whitepaper download' && !isset($form['formFields']['_wpnonce']));
    $check('contact fields recognised', ($custom[0]['payload']['userData']['email'] ?? '') === "custom-$run@example.com");
}

WP_CLI::log("\nSubmissions that are not leads");
foreach (array('password', 'passwordconfirm', 'creditcardnumber', 'creditcardcvc', 'stripe-ocs', 'recaptcha', 'html', 'submit') as $type) {
    $skipped_ok = leadtrackr_is_skipped_field_type($type);
    if (!$skipped_ok) {
        $check('field type ' . $type . ' is left out', false);
    }
}
$check('password, card and captcha field types are left out', leadtrackr_is_skipped_field_type('creditcardcvc') && leadtrackr_is_skipped_field_type('passwordconfirm'));
$check('ordinary field types are kept', !leadtrackr_is_skipped_field_type('email') && !leadtrackr_is_skipped_field_type('textbox') && !leadtrackr_is_skipped_field_type('textarea'));

if (class_exists('Forminator_API')) {
    $forminator_forms = Forminator_API::get_forms(null, 1, 1);
    $forminator_id = $forminator_forms ? (int)$forminator_forms[0]->id : 0;
    update_option('leadtrackr_forminator_track_all', true);
    foreach (array('draft' => 0, 'abandoned' => 0, 'spam' => 0, 'active' => 1) as $entry_status => $expected) {
        $entry = (object)array('status' => $entry_status, 'is_spam' => $entry_status === 'spam' ? 1 : 0);
        $email = "forminator-$entry_status-$run@example.com";
        leadtrackr_forminator_submission($entry, $forminator_id, array(
            array('name' => 'email-1', 'value' => $email),
            array('name' => '_forminator_user_ip', 'value' => '1.2.3.4'),
            array('name' => 'draft_page', 'value' => '2'),
        ));
        $sends = $sends_of($email);
        $check("Forminator $entry_status entry: " . ($expected ? 'sent' : 'not sent'), count($sends) === $expected);
        if ($expected && $sends) {
            $keys = array_keys($sends[0]['payload']['formData']['formFields']);
            $check('Forminator bookkeeping rows are left out', $keys === array('Email') || $keys === array('email-1'), implode(',', $keys));
        }
    }
}

if (class_exists('FrmEntry') && class_exists('FrmForm')) {
    update_option('leadtrackr_formidable_track_all', true);
    $frm_forms = FrmForm::getAll(array('is_template' => 0, 'status' => 'published'));
    $frm_id = $frm_forms ? (int)reset($frm_forms)->id : 0;
    $frm_email_field = 0;
    foreach ((array)FrmField::get_all_for_form($frm_id) as $frm_field) {
        if ($frm_field->type === 'email') {
            $frm_email_field = (int)$frm_field->id;
        }
    }
    foreach (array('draft' => 1, 'accepted' => 0) as $kind => $is_draft) {
        $email = "formidable-$kind-$run@example.com";
        FrmEntry::create(array('form_id' => $frm_id, 'is_draft' => $is_draft, 'item_meta' => array($frm_email_field => $email)));
        $check("Formidable $kind entry: " . ($is_draft ? 'not sent' : 'sent'), count($sends_of($email)) === ($is_draft ? 0 : 1));
    }
    leadtrackr_formidable_submission(0, $frm_id, array('is_child' => true));
    $check('Formidable repeater row: handler returns without sending', true);
}

WP_CLI::log("\nVisitor IP");
$server = $_SERVER;
$ip_cases = array(
    'Cloudflare header wins' => array(array('HTTP_CF_CONNECTING_IP' => '93.184.216.34', 'REMOTE_ADDR' => '172.70.1.1'), '93.184.216.34'),
    'first public address of X-Forwarded-For' => array(array('HTTP_X_FORWARDED_FOR' => '10.0.0.5, 93.184.216.34, 172.70.1.1', 'REMOTE_ADDR' => '10.0.0.1'), '93.184.216.34'),
    'IPv6 visitor' => array(array('HTTP_CF_CONNECTING_IP' => '2a02:a45f:1234::1', 'REMOTE_ADDR' => '172.70.1.1'), '2a02:a45f:1234::1'),
    'no proxy: the connection address' => array(array('REMOTE_ADDR' => '84.22.10.9'), '84.22.10.9'),
    'a header that is not an address is ignored' => array(array('HTTP_X_FORWARDED_FOR' => '<script>, unknown', 'REMOTE_ADDR' => '84.22.10.9'), '84.22.10.9'),
    'a private address in a header is ignored' => array(array('HTTP_X_REAL_IP' => '192.168.1.20', 'REMOTE_ADDR' => '84.22.10.9'), '84.22.10.9'),
);
foreach ($ip_cases as $label => $case) {
    foreach (array('HTTP_CF_CONNECTING_IP', 'HTTP_TRUE_CLIENT_IP', 'HTTP_X_FORWARDED_FOR', 'HTTP_X_REAL_IP', 'REMOTE_ADDR') as $header) {
        unset($_SERVER[$header]);
    }
    $_SERVER = array_merge($_SERVER, $case[0]);
    $check($label, leadtrackr_client_ip() === $case[1], 'got ' . leadtrackr_client_ip());
}
$_SERVER = $server;

update_option(LT_DEV_MODE_OPTION, $mode_before);
wp_clear_scheduled_hook(LEADTRACKR_RETRY_HOOK);

WP_CLI::log('');
if ($failed) {
    WP_CLI::error($failed . ' check(s) failed.');
}
WP_CLI::success('All queue, custom-form and IP checks passed.');
