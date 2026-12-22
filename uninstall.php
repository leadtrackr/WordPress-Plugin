<?php

/**
 * Runs when the plugin is deleted from the Plugins screen (not on deactivation
 * and not on an update). Removes everything the plugin stored, so a deleted
 * plugin leaves no project ID, API token or queued leads behind.
 */

if (!defined('WP_UNINSTALL_PLUGIN')) {
    exit;
}

/**
 * Remove the plugin's data from the site that is current at this moment.
 */
function leadtrackr_uninstall_site()
{
    global $wpdb;

    // Every option the plugin writes starts with leadtrackr_: the settings, the
    // encrypted API token, the per-builder form lists and the retry queue.
    // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
    $options = $wpdb->get_col($wpdb->prepare(
        "SELECT option_name FROM {$wpdb->options} WHERE option_name LIKE %s",
        $wpdb->esc_like('leadtrackr_') . '%'
    ));

    foreach ((array)$options as $option) {
        delete_option($option);
    }

    delete_transient('leadtrackr_queue_checked');
    wp_clear_scheduled_hook('leadtrackr_retry_leads');
}

if (is_multisite()) {
    // On a network every site has its own settings and its own queue.
    foreach (get_sites(array('fields' => 'ids', 'number' => 0)) as $leadtrackr_site_id) {
        switch_to_blog($leadtrackr_site_id);
        leadtrackr_uninstall_site();
        restore_current_blog();
    }
} else {
    leadtrackr_uninstall_site();
}
