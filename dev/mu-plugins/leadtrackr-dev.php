<?php
/**
 * Plugin Name: LeadTrackr Dev Tools
 * Description: Test site only. Captures the leads the LeadTrackr plugin sends, so nothing reaches app.leadtrackr.io unless live mode is on.
 *
 * Symlinked into wp-content/mu-plugins by dev/setup.sh. Never ships with the plugin.
 */

if (!defined('ABSPATH')) {
    exit;
}

define('LT_DEV_CAPTURES_OPTION', 'lt_dev_captures');
define('LT_DEV_MODE_OPTION', 'lt_dev_mode');
define('LT_DEV_MAX_CAPTURES', 100);
define('LT_DEV_API_PREFIX', 'https://app.leadtrackr.io/api/leads/');

/**
 * "capture" (default): requests are stored and answered here with a 200.
 * "fail": answered here with a 503, to test the retry queue. "timeout": answered
 * as if LeadTrackr never replied. "reject": answered with a 401, as with a
 * wrong API token. "live": they go out.
 */
function lt_dev_mode()
{
    $mode = get_option(LT_DEV_MODE_OPTION, 'capture');
    return in_array($mode, array('live', 'fail', 'timeout', 'reject'), true) ? $mode : 'capture';
}

function lt_dev_captures()
{
    $stored = get_option(LT_DEV_CAPTURES_OPTION, array());
    return is_array($stored) ? $stored : array();
}

function lt_dev_store_capture($url, $args, $mode, $response_code)
{
    $headers = isset($args['headers']) && is_array($args['headers']) ? $args['headers'] : array();
    $body = isset($args['body']) && is_string($args['body']) ? json_decode($args['body'], true) : null;

    $captures = lt_dev_captures();
    $captures[] = array(
        'time' => gmdate('c'),
        'mode' => $mode,
        'endpoint' => str_replace(LT_DEV_API_PREFIX, '', $url),
        // Never the token itself, only whether one was sent.
        'apiKeySent' => !empty($headers['x-api-key']),
        'responseCode' => $response_code,
        'payload' => is_array($body) ? $body : (isset($args['body']) ? $args['body'] : null),
    );

    update_option(LT_DEV_CAPTURES_OPTION, array_slice($captures, -LT_DEV_MAX_CAPTURES), false);
}

// Capture mode: answer the request here, nothing leaves the machine.
add_filter('pre_http_request', function ($pre, $args, $url) {
    if (strpos($url, LT_DEV_API_PREFIX) !== 0 || lt_dev_mode() === 'live') {
        return $pre;
    }

    $mode = lt_dev_mode();
    if ($mode === 'timeout') {
        lt_dev_store_capture($url, $args, 'timeout', 0);
        return new WP_Error('http_request_failed', 'cURL error 28: Operation timed out (simulated by LeadTrackr Dev)');
    }
    if ($mode === 'fail' || $mode === 'reject') {
        $code = $mode === 'fail' ? 503 : 401;
        lt_dev_store_capture($url, $args, $mode, $code);
        return array(
            'headers' => array(),
            'body' => '{"error":"simulated"}',
            'response' => array('code' => $code, 'message' => 'Simulated'),
            'cookies' => array(),
            'filename' => null,
        );
    }

    lt_dev_store_capture($url, $args, 'capture', 200);

    return array(
        'headers' => array(),
        'body' => wp_json_encode(array('success' => true, 'captured' => true)),
        'response' => array('code' => 200, 'message' => 'OK'),
        'cookies' => array(),
        'filename' => null,
    );
}, 10, 3);

// Live mode: the request went out, record what was sent and what came back.
add_action('http_api_debug', function ($response, $context, $class, $args, $url) {
    if (strpos($url, LT_DEV_API_PREFIX) !== 0 || lt_dev_mode() !== 'live') {
        return;
    }

    $code = is_wp_error($response) ? 0 : (int)wp_remote_retrieve_response_code($response);
    lt_dev_store_capture($url, $args, 'live', $code);
}, 10, 5);

// Mails stay in Local's Mailpit; this only keeps form plugins from failing on a bad sender.
add_filter('wp_mail_from', function () {
    return 'wordpress@' . wp_parse_url(home_url(), PHP_URL_HOST);
});

add_action('admin_bar_menu', function ($bar) {
    if (!current_user_can('manage_options')) {
        return;
    }
    $live = lt_dev_mode() === 'live';
    $bar->add_node(array(
        'id' => 'lt-dev',
        'title' => $live ? 'LeadTrackr: LIVE' : 'LeadTrackr: ' . lt_dev_mode() . ' (' . count(lt_dev_captures()) . ')',
        'href' => admin_url('tools.php?page=lt-dev'),
        'meta' => array('title' => $live ? 'Leads are sent to app.leadtrackr.io' : 'Leads are captured locally'),
    ));
}, 100);

add_action('admin_menu', function () {
    add_management_page('LeadTrackr Dev', 'LeadTrackr Dev', 'manage_options', 'lt-dev', 'lt_dev_render_page');
});

add_action('admin_post_lt_dev_action', function () {
    if (!current_user_can('manage_options')) {
        wp_die('Not allowed.');
    }
    check_admin_referer('lt_dev_action');

    $do = isset($_POST['do']) ? sanitize_key($_POST['do']) : '';
    if ($do === 'clear') {
        update_option(LT_DEV_CAPTURES_OPTION, array(), false);
    } elseif (in_array($do, array('capture', 'live', 'fail', 'timeout', 'reject'), true)) {
        update_option(LT_DEV_MODE_OPTION, $do);
    }

    wp_safe_redirect(admin_url('tools.php?page=lt-dev'));
    exit;
});

function lt_dev_button($do, $label, $class = 'button')
{
    echo '<form method="post" action="' . esc_url(admin_url('admin-post.php')) . '" style="display:inline-block;margin-right:8px">';
    wp_nonce_field('lt_dev_action');
    echo '<input type="hidden" name="action" value="lt_dev_action">';
    echo '<input type="hidden" name="do" value="' . esc_attr($do) . '">';
    echo '<button class="' . esc_attr($class) . '">' . esc_html($label) . '</button></form>';
}

function lt_dev_render_page()
{
    $live = lt_dev_mode() === 'live';
    $captures = array_reverse(lt_dev_captures());

    echo '<div class="wrap"><h1>LeadTrackr Dev</h1>';
    $mode = lt_dev_mode();
    $about = array(
        'capture' => 'Leads are stored below and answered with a 200. Nothing is sent to app.leadtrackr.io.',
        'fail' => 'Every send is answered with a 503, so leads end up in the retry queue. Nothing is sent to app.leadtrackr.io.',
        'timeout' => 'Every send fails as if LeadTrackr never replied. Nothing is sent to app.leadtrackr.io.',
        'reject' => 'Every send is answered with a 401, as with a wrong API token. Nothing is sent to app.leadtrackr.io.',
        'live' => 'Leads are sent to app.leadtrackr.io, to the project in the plugin settings.',
    );
    echo '<p><strong>Mode: ' . esc_html($mode) . '.</strong> ' . esc_html($about[$mode]) . '</p><p>';
    foreach (array('capture', 'fail', 'timeout', 'reject', 'live') as $other) {
        if ($other !== $mode) {
            lt_dev_button($other, 'Switch to ' . $other . ' mode');
        }
    }
    lt_dev_button('clear', 'Clear captured leads');
    echo '</p>';

    $pages = get_posts(array(
        'post_type' => 'page',
        'meta_key' => '_lt_dev_builder',
        'numberposts' => 50,
        'orderby' => 'title',
        'order' => 'ASC',
    ));
    if ($pages) {
        echo '<h2>Test pages</h2><ul style="list-style:disc;margin-left:20px">';
        foreach ($pages as $page) {
            echo '<li><a href="' . esc_url(get_permalink($page)) . '" target="_blank">' . esc_html($page->post_title) . '</a></li>';
        }
        echo '</ul>';
    }

    echo '<h2>Leads sent by the plugin (' . count($captures) . ')</h2>';
    if (!$captures) {
        echo '<p>None yet. Submit one of the test forms.</p>';
    }
    foreach ($captures as $capture) {
        $payload = is_array($capture['payload']) ? $capture['payload'] : array();
        $form = isset($payload['formData']['formName']) ? $payload['formData']['formName'] : '(no form name)';
        echo '<details style="background:#fff;border:1px solid #c3c4c7;padding:10px 14px;margin-bottom:8px"><summary>';
        echo esc_html($capture['time'] . ' · ' . $form . ' · ' . $capture['endpoint'] . ' · ' . $capture['mode'] . ' · HTTP ' . $capture['responseCode']);
        echo $capture['apiKeySent'] ? ' · with API token' : ' · no API token';
        echo '</summary><pre style="overflow:auto">';
        echo esc_html(wp_json_encode($capture['payload'], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
        echo '</pre></details>';
    }
    echo '</div>';
}

if (defined('WP_CLI') && WP_CLI) {
    /**
     * --marked wraps the answer in markers, so a script can pick it out of
     * whatever notices other plugins print on the command line.
     */
    function lt_dev_cli_out($text, $assoc)
    {
        WP_CLI::line(empty($assoc['marked']) ? $text : '<<<LTDEV' . $text . 'LTDEV>>>');
    }

    /**
     * dev/wp lt-dev captures [--clear] | dev/wp lt-dev mode [capture|live]
     */
    WP_CLI::add_command('lt-dev captures', function ($args, $assoc) {
        if (!empty($assoc['clear'])) {
            update_option(LT_DEV_CAPTURES_OPTION, array(), false);
            WP_CLI::success('Captured leads cleared.');
            return;
        }
        lt_dev_cli_out(wp_json_encode(lt_dev_captures(), JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), $assoc);
    });

    WP_CLI::add_command('lt-dev mode', function ($args, $assoc) {
        if (isset($args[0])) {
            if (!in_array($args[0], array('capture', 'live', 'fail', 'timeout', 'reject'), true)) {
                WP_CLI::error('Use "capture", "live", "fail", "timeout" or "reject".');
            }
            update_option(LT_DEV_MODE_OPTION, $args[0]);
        }
        lt_dev_cli_out(lt_dev_mode(), $assoc);
    });
}
