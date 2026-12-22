<?php
/**
 * Creates one test form and one page per form builder that is active.
 * Run through dev/setup.sh (wp eval-file). Safe to run again: existing forms
 * and pages are found by title / meta and updated in place.
 */

if (!defined('ABSPATH')) {
    exit;
}

/** Create or update the page that shows one builder's form. */
function lt_seed_page($builder, $title, $content, $meta = array())
{
    $existing = get_posts(array(
        'post_type' => 'page',
        'post_status' => 'any',
        'meta_key' => '_lt_dev_builder',
        'meta_value' => $builder,
        'numberposts' => 1,
    ));

    $post = array(
        'post_type' => 'page',
        'post_status' => 'publish',
        'post_title' => $title,
        'post_name' => 'test-' . $builder,
        'post_content' => $content,
    );
    if ($existing) {
        $post['ID'] = $existing[0]->ID;
    }

    $page_id = wp_insert_post(wp_slash($post), true);
    if (is_wp_error($page_id)) {
        WP_CLI::warning($builder . ': ' . $page_id->get_error_message());
        return 0;
    }

    update_post_meta($page_id, '_lt_dev_builder', $builder);
    foreach ($meta as $key => $value) {
        update_post_meta($page_id, $key, $value);
    }

    WP_CLI::log(sprintf('%-16s page %d  %s', $builder, $page_id, get_permalink($page_id)));
    return $page_id;
}

function lt_seed_shortcode($shortcode)
{
    return "<!-- wp:shortcode -->\n" . $shortcode . "\n<!-- /wp:shortcode -->";
}

$done = array();
$skipped = array();

// --- Contact Form 7 ---------------------------------------------------------
if (class_exists('WPCF7_ContactForm')) {
    $title = 'LT Test: Contact Form 7';
    $found = get_posts(array('post_type' => 'wpcf7_contact_form', 'title' => $title, 'numberposts' => 1));
    $form = $found ? WPCF7_ContactForm::get_instance($found[0]->ID) : WPCF7_ContactForm::get_template(array('title' => $title));

    $properties = $form->get_properties();
    $properties['form'] = implode("\n\n", array(
        '<label>First name [text* first-name autocomplete:given-name]</label>',
        '<label>Last name [text* last-name autocomplete:family-name]</label>',
        '<label>Email [email* email autocomplete:email]</label>',
        '<label>Phone [tel phone]</label>',
        '<label>Company [text company]</label>',
        '<label>Message [textarea message]</label>',
        '[submit "Send"]',
    ));
    $properties['mail']['body'] = "From: [first-name] [last-name] <[email]>\nPhone: [phone]\nCompany: [company]\n\n[message]";
    $properties['mail']['additional_headers'] = 'Reply-To: [email]';
    $form->set_properties($properties);
    $form->set_title($title);
    $form_id = $form->save();

    lt_seed_page('contact-form-7', 'Contact Form 7', lt_seed_shortcode('[contact-form-7 id="' . $form_id . '"]'));
    $done[] = 'contact-form-7';
} else {
    $skipped[] = 'contact-form-7';
}

// --- WPForms ----------------------------------------------------------------
if (function_exists('wpforms') && wpforms()->obj('form')) {
    $title = 'LT Test: WPForms';
    $found = get_posts(array('post_type' => 'wpforms', 'title' => $title, 'numberposts' => 1));
    $form_id = $found ? $found[0]->ID : wpforms()->obj('form')->add($title);

    if ($form_id) {
        $data = array(
            'id' => $form_id,
            'field_id' => 6,
            'fields' => array(
                1 => array('id' => '1', 'type' => 'name', 'label' => 'Name', 'format' => 'first-last', 'required' => '1', 'size' => 'medium'),
                2 => array('id' => '2', 'type' => 'email', 'label' => 'Email', 'required' => '1', 'size' => 'medium'),
                3 => array('id' => '3', 'type' => 'text', 'label' => 'Phone', 'size' => 'medium'),
                4 => array('id' => '4', 'type' => 'text', 'label' => 'Company', 'size' => 'medium'),
                5 => array('id' => '5', 'type' => 'textarea', 'label' => 'Message', 'size' => 'medium'),
            ),
            'settings' => array(
                'form_title' => $title,
                'submit_text' => 'Send',
                'submit_text_processing' => 'Sending...',
                'ajax_submit' => '1',
                'antispam_v3' => '0',
                'notification_enable' => '1',
                'notifications' => array(1 => array(
                    'email' => '{admin_email}',
                    'subject' => 'New entry: ' . $title,
                    'sender_name' => get_bloginfo('name'),
                    'sender_address' => '{admin_email}',
                    'message' => '{all_fields}',
                )),
                'confirmations' => array(1 => array(
                    'type' => 'message',
                    'message' => '<p>Thanks, the form was sent.</p>',
                    'message_scroll' => '1',
                )),
            ),
        );
        wpforms()->obj('form')->update($form_id, $data);
        lt_seed_page('wpforms', 'WPForms', lt_seed_shortcode('[wpforms id="' . $form_id . '"]'));
        $done[] = 'wpforms';
    } else {
        WP_CLI::warning('wpforms: the form could not be created.');
    }
} else {
    $skipped[] = 'wpforms';
}

// --- Fluent Forms -----------------------------------------------------------
if (defined('FLUENTFORM') && class_exists('\FluentForm\App\Services\Form\FormService')) {
    global $wpdb;
    $title = 'LT Test: Fluent Forms';
    $table = $wpdb->prefix . 'fluentform_forms';
    $form_id = (int)$wpdb->get_var($wpdb->prepare("SELECT id FROM {$table} WHERE title = %s ORDER BY id LIMIT 1", $title));

    if (!$form_id) {
        try {
            $created = (new \FluentForm\App\Services\Form\FormService())->store(array(
                'type' => 'form',
                'predefined' => 'basic_contact_form',
                'title' => $title,
            ));
            $form_id = (int)$created->id;
            $wpdb->update($table, array('title' => $title), array('id' => $form_id));
        } catch (\Throwable $e) {
            WP_CLI::warning('fluent-forms: ' . $e->getMessage());
        }
    }

    if ($form_id) {
        lt_seed_page('fluent-forms', 'Fluent Forms', lt_seed_shortcode('[fluentform id="' . $form_id . '"]'));
        $done[] = 'fluent-forms';
    }
} else {
    $skipped[] = 'fluent-forms';
}

// --- Gravity Forms ----------------------------------------------------------
if (class_exists('GFAPI')) {
    $title = 'LT Test: Gravity Forms';
    $form_id = 0;
    foreach (GFAPI::get_forms() as $existing_form) {
        if ($existing_form['title'] === $title) {
            $form_id = (int)$existing_form['id'];
            break;
        }
    }

    if (!$form_id) {
        $result = GFAPI::add_form(array(
            'title' => $title,
            'labelPlacement' => 'top_label',
            'button' => array('type' => 'text', 'text' => 'Send'),
            'fields' => array(
                array('id' => 1, 'type' => 'text', 'label' => 'First Name', 'isRequired' => true),
                array('id' => 2, 'type' => 'text', 'label' => 'Last Name', 'isRequired' => true),
                array('id' => 3, 'type' => 'email', 'label' => 'Email', 'isRequired' => true),
                array('id' => 4, 'type' => 'phone', 'label' => 'Phone', 'phoneFormat' => 'international'),
                array('id' => 5, 'type' => 'text', 'label' => 'Company'),
                array('id' => 6, 'type' => 'textarea', 'label' => 'Message'),
            ),
        ));
        if (is_wp_error($result)) {
            WP_CLI::warning('gravity-forms: ' . $result->get_error_message());
        } else {
            $form_id = (int)$result;
        }
    }

    if ($form_id) {
        lt_seed_page('gravity-forms', 'Gravity Forms', lt_seed_shortcode('[gravityform id="' . $form_id . '" title="false" ajax="true"]'));
        $done[] = 'gravity-forms';
    }
} else {
    $skipped[] = 'gravity-forms';
}

// --- Elementor Pro form widget ----------------------------------------------
if (defined('ELEMENTOR_PRO_VERSION') && defined('ELEMENTOR_VERSION')) {
    $field = function ($id, $type, $label, $required = false) {
        return array(
            '_id' => 'lt' . $id,
            'custom_id' => $id,
            'field_type' => $type,
            'field_label' => $label,
            'placeholder' => $label,
            'required' => $required ? 'true' : '',
            'width' => '100',
        );
    };

    $elements = array(array(
        'id' => 'lt5ec710',
        'elType' => 'section',
        'settings' => array(),
        'elements' => array(array(
            'id' => 'lt5c0100',
            'elType' => 'column',
            'settings' => array('_column_size' => 100),
            'elements' => array(array(
                'id' => 'lt5f0a11',
                'elType' => 'widget',
                'widgetType' => 'form',
                'settings' => array(
                    'form_name' => 'LT Test: Elementor',
                    'form_fields' => array(
                        $field('name', 'text', 'Name', true),
                        $field('email', 'email', 'Email', true),
                        $field('phone', 'tel', 'Phone'),
                        $field('company', 'text', 'Company'),
                        $field('message', 'textarea', 'Message'),
                    ),
                    'button_text' => 'Send',
                    'submit_actions' => array(),
                ),
                'elements' => array(),
            )),
        )),
    ));

    $page_id = lt_seed_page('elementor', 'Elementor', '', array(
        '_elementor_edit_mode' => 'builder',
        '_elementor_template_type' => 'wp-page',
        '_elementor_version' => ELEMENTOR_VERSION,
        '_elementor_pro_version' => ELEMENTOR_PRO_VERSION,
    ));
    if ($page_id) {
        update_post_meta($page_id, '_elementor_data', wp_slash(wp_json_encode($elements)));
        delete_post_meta($page_id, '_elementor_css');
        $done[] = 'elementor';
    }
} else {
    $skipped[] = 'elementor';
}

// --- Ninja Forms (its own default "Contact Me" form) -------------------------
if (function_exists('Ninja_Forms')) {
    $ninja_forms = Ninja_Forms()->form()->get_forms();
    if ($ninja_forms) {
        $form_id = $ninja_forms[0]->get_id();
        lt_seed_page('ninja-forms', 'Ninja Forms', lt_seed_shortcode('[ninja_form id="' . $form_id . '"]'));
        $done[] = 'ninja-forms';
    } else {
        WP_CLI::warning('ninja-forms: no form found.');
    }
} else {
    $skipped[] = 'ninja-forms';
}

// --- Formidable Forms (its own default "Contact Us" form) ---------------------
if (class_exists('FrmForm') && class_exists('FrmAppController')) {
    global $wpdb;
    if (!$wpdb->get_var("SHOW TABLES LIKE '{$wpdb->prefix}frm_forms'")) {
        FrmAppController::install();
    }
    $frm_forms = FrmForm::getAll(array('is_template' => 0, 'status' => 'published'));
    if ($frm_forms) {
        $form_id = (int)reset($frm_forms)->id;
        lt_seed_page('formidable', 'Formidable Forms', lt_seed_shortcode('[formidable id="' . $form_id . '"]'));
        $done[] = 'formidable';
    } else {
        WP_CLI::warning('formidable: no form found.');
    }
} else {
    $skipped[] = 'formidable';
}

// --- Forminator -------------------------------------------------------------
if (class_exists('Forminator_API')) {
    $title = 'LT Test: Forminator';
    $form_id = 0;
    $existing_forms = Forminator_API::get_forms(null, 1, 100);
    foreach (is_array($existing_forms) ? $existing_forms : array() as $existing_form) {
        if (isset($existing_form->settings['formName']) && $existing_form->settings['formName'] === $title) {
            $form_id = (int)$existing_form->id;
            break;
        }
    }

    if (!$form_id) {
        $wrap = function ($n, $field) {
            return array('wrapper_id' => 'wrapper-lt-' . $n, 'fields' => array(array_merge(array('cols' => '12'), $field)));
        };
        $result = Forminator_API::add_form($title, array(
            $wrap(1, array('element_id' => 'name-1', 'type' => 'name', 'required' => 'true', 'field_label' => 'Name',
                'multiple_name' => 'true', 'fname' => 'true', 'lname' => 'true',
                'fname_label' => 'First Name', 'lname_label' => 'Last Name')),
            $wrap(2, array('element_id' => 'email-1', 'type' => 'email', 'required' => 'true', 'field_label' => 'Email', 'validation' => 'true')),
            $wrap(3, array('element_id' => 'phone-1', 'type' => 'phone', 'field_label' => 'Phone', 'validation' => 'none')),
            $wrap(4, array('element_id' => 'text-1', 'type' => 'text', 'field_label' => 'Company', 'input_type' => 'line')),
            $wrap(5, array('element_id' => 'textarea-1', 'type' => 'textarea', 'field_label' => 'Message')),
        ), array(
            'formName' => $title,
            'form-type' => 'default',
            'submission-behaviour' => 'behaviour-thankyou',
            'thankyou-message' => 'Thanks, the form was sent.',
            'submitData' => array('custom-submit-text' => 'Send'),
            'enable-ajax' => 'true',
            'validation-inline' => true,
            'store_submissions' => '1',
            'honeypot' => 'false',
        ));
        if (is_wp_error($result)) {
            WP_CLI::warning('forminator: ' . $result->get_error_message());
        } else {
            $form_id = (int)$result;
        }
    }

    if ($form_id) {
        lt_seed_page('forminator', 'Forminator', lt_seed_shortcode('[forminator_form id="' . $form_id . '"]'));
        $done[] = 'forminator';
    }
} else {
    $skipped[] = 'forminator';
}

// --- SureForms --------------------------------------------------------------
if (post_type_exists('sureforms_form')) {
    $title = 'LT Test: SureForms';
    $found = get_posts(array('post_type' => 'sureforms_form', 'title' => $title, 'post_status' => 'any', 'numberposts' => 1));

    $block = function ($type, $id, $label, $required = false) {
        return '<!-- wp:srfm/' . $type . ' ' . serialize_block_attributes(array(
            'block_id' => $id,
            'label' => $label,
            'slug' => sanitize_title($label),
            'required' => $required,
        )) . ' /-->';
    };
    $post = array(
        'post_type' => 'sureforms_form',
        'post_status' => 'publish',
        'post_title' => $title,
        'post_content' => implode("\n", array(
            $block('input', 'lt5f0001', 'First Name', true),
            $block('input', 'lt5f0002', 'Last Name', true),
            $block('email', 'lt5f0003', 'Email', true),
            $block('phone', 'lt5f0004', 'Phone'),
            $block('input', 'lt5f0005', 'Company'),
            $block('textarea', 'lt5f0006', 'Message'),
        )),
    );
    if ($found) {
        $post['ID'] = $found[0]->ID;
    }
    $form_id = wp_insert_post(wp_slash($post), true);
    if (is_wp_error($form_id)) {
        WP_CLI::warning('sureforms: ' . $form_id->get_error_message());
    } else {
        lt_seed_page('sureforms', 'SureForms', lt_seed_shortcode('[sureforms id="' . $form_id . '"]'));
        $done[] = 'sureforms';
    }
} else {
    $skipped[] = 'sureforms';
}

// --- Front page: links to every test page ------------------------------------
$pages = get_posts(array(
    'post_type' => 'page',
    'meta_key' => '_lt_dev_builder',
    'numberposts' => 50,
    'orderby' => 'title',
    'order' => 'ASC',
));

$items = '';
foreach ($pages as $page) {
    $items .= '<!-- wp:list-item --><li><a href="' . esc_url(get_permalink($page)) . '">' . esc_html($page->post_title) . '</a></li><!-- /wp:list-item -->';
}
$index = "<!-- wp:paragraph -->\n<p>One page per form builder. Submit a form, then look at what the plugin sent under Tools, LeadTrackr Dev.</p>\n<!-- /wp:paragraph -->\n\n"
    . '<!-- wp:list --><ul class="wp-block-list">' . $items . '</ul><!-- /wp:list -->';

$front = get_posts(array('post_type' => 'page', 'post_status' => 'any', 'meta_key' => '_lt_dev_index', 'numberposts' => 1));
$front_post = array(
    'post_type' => 'page',
    'post_status' => 'publish',
    'post_title' => 'LeadTrackr plugin test forms',
    'post_name' => 'test-forms',
    'post_content' => $index,
);
if ($front) {
    $front_post['ID'] = $front[0]->ID;
}
$front_id = wp_insert_post(wp_slash($front_post));
update_post_meta($front_id, '_lt_dev_index', 1);
update_option('show_on_front', 'page');
update_option('page_on_front', $front_id);

WP_CLI::success('Forms ready: ' . implode(', ', $done) . ($skipped ? '. Not installed: ' . implode(', ', $skipped) : ''));
