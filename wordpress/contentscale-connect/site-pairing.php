<?php
if (!defined('ABSPATH')) { exit; }
require_once __DIR__ . '/link-write-core.php';

/*
 * Pairing code (owner 2026-12-03: "links plaatsen op elke gekoppelde klantsite, zonder wachtwoorden te delen").
 * A site administrator pastes the code from WP Connect under Settings -> ContentScale Connect. The plugin then creates
 * an Application Password for that administrator and sends it straight to ContentScale over HTTPS, in the request body.
 * Nobody copies a password, and it never appears in an address. ContentScale answers with a signing secret for this
 * site; only requests signed with it can place or restore a link, and only on this site's own pages.
 */

function contentscale_connect_endpoint() {
    $endpoint = defined('CONTENTSCALE_CONNECT_ENDPOINT') ? CONTENTSCALE_CONNECT_ENDPOINT
        : 'https://app.contentscale.site/api/wp-connect/pair';
    return is_string($endpoint) && wp_parse_url($endpoint, PHP_URL_SCHEME) === 'https' ? $endpoint : '';
}

function contentscale_connect_pairing() {
    $pairing = get_option('contentscale_connect_pairing');
    $secret = get_option('contentscale_connect_signing_secret');
    if (!is_array($pairing) || !is_string($secret) || !preg_match('/^[a-f0-9]{64}$/D', $secret)) {
        return null;
    }
    return $pairing;
}

/** Remove this site's connection: the Application Password ContentScale used, and the signing secret. */
function contentscale_connect_forget() {
    $pairing = get_option('contentscale_connect_pairing');
    if (is_array($pairing) && !empty($pairing['user_id']) && !empty($pairing['uuid'])
        && class_exists('WP_Application_Passwords')) {
        WP_Application_Passwords::delete_application_password((int) $pairing['user_id'], (string) $pairing['uuid']);
    }
    delete_option('contentscale_connect_pairing');
    delete_option('contentscale_connect_signing_secret');
}

function contentscale_connect_settings_url($args = array()) {
    return add_query_arg($args, admin_url('options-general.php?page=contentscale-connect'));
}

add_action('admin_menu', function () {
    add_options_page('ContentScale Connect', 'ContentScale Connect', 'manage_options', 'contentscale-connect',
        'contentscale_connect_settings_page');
});

function contentscale_connect_settings_page() {
    if (!current_user_can('manage_options')) {
        return;
    }
    $pairing = contentscale_connect_pairing();
    $notice = isset($_GET['cs_notice']) ? sanitize_key(wp_unslash($_GET['cs_notice'])) : '';
    $messages = array(
        'connected' => array('success', __('This site is connected to ContentScale. You can close this page.', 'contentscale-connect')),
        'disconnected' => array('success', __('The connection was removed. ContentScale can no longer change this site.', 'contentscale-connect')),
        'code' => array('error', __('That code is not valid. Copy the whole code from WP Connect, for example CS-ABCDE-FGHJK.', 'contentscale-connect')),
        'https' => array('error', __('This site must use HTTPS before it can be connected.', 'contentscale-connect')),
        'app_passwords' => array('error', __('Application Passwords are switched off on this site, so it cannot be connected.', 'contentscale-connect')),
        'expired' => array('error', __('This code was already used or has expired. Ask for a new code in WP Connect.', 'contentscale-connect')),
        'failed' => array('error', __('ContentScale could not confirm the connection. Nothing was changed. Try again with a new code.', 'contentscale-connect')),
        'free_connected' => array('success', __('Connected for free. Open a published page or post: the ContentScale box is in the sidebar.', 'contentscale-connect')),
        'free_failed' => array('error', __('The free connection did not work. Nothing was changed.', 'contentscale-connect') . ' ' . (string) get_option('contentscale_free_error', '')),
        'free_disconnected' => array('success', __('The free connection was removed.', 'contentscale-connect')),
    );
    echo '<div class="wrap"><h1>ContentScale Connect</h1>';
    contentscale_conversion_settings();
    if (isset($messages[$notice])) {
        printf('<div class="notice notice-%s"><p>%s</p></div>', esc_attr($messages[$notice][0]), esc_html($messages[$notice][1]));
    }
    if ($pairing) {
        $when = !empty($pairing['paired_at']) ? wp_date(get_option('date_format'), (int) $pairing['paired_at']) : '';
        $user = get_userdata((int) ($pairing['user_id'] ?? 0));
        echo '<p>' . esc_html(sprintf(
            /* translators: 1: date, 2: user name */
            __('Connected to ContentScale since %1$s, as %2$s.', 'contentscale-connect'),
            $when, $user ? $user->user_login : '?'
        )) . '</p>';
        echo '<p>' . esc_html__('ContentScale only places a link after it was approved and confirmed in WP Connect. Before each change the page content is saved, and every change can be restored.', 'contentscale-connect') . '</p>';
        echo '<form method="post" action="' . esc_url(admin_url('admin-post.php')) . '">';
        wp_nonce_field('contentscale_connect_disconnect');
        echo '<input type="hidden" name="action" value="contentscale_connect_disconnect">';
        submit_button(__('Disconnect', 'contentscale-connect'), 'secondary');
        echo '</form></div>';
        return;
    }
    if (function_exists('contentscale_free_connect_section')) {
        contentscale_free_connect_section();
    }
    echo '<p>' . esc_html__('Paste the pairing code you received from ContentScale. No password needs to be shared: this site creates a separate application password for ContentScale, which you can remove here at any time.', 'contentscale-connect') . '</p>';
    echo '<form method="post" action="' . esc_url(admin_url('admin-post.php')) . '">';
    wp_nonce_field('contentscale_connect_pair');
    echo '<input type="hidden" name="action" value="contentscale_connect_pair">';
    echo '<p><label for="contentscale_code"><strong>' . esc_html__('Pairing code', 'contentscale-connect') . '</strong></label><br>';
    echo '<input type="text" id="contentscale_code" name="contentscale_code" class="regular-text" autocomplete="off" placeholder="CS-ABCDE-FGHJK" required></p>';
    submit_button(__('Connect to ContentScale', 'contentscale-connect'));
    echo '</form></div>';
}

add_action('admin_post_contentscale_connect_pair', function () {
    if (!current_user_can('manage_options')) {
        wp_die(esc_html__('You are not allowed to do this.', 'contentscale-connect'), 403);
    }
    check_admin_referer('contentscale_connect_pair');
    $back = function ($notice) {
        wp_safe_redirect(contentscale_connect_settings_url(array('cs_notice' => $notice)));
        exit;
    };
    $code = strtoupper(preg_replace('/\s+/', '', sanitize_text_field(wp_unslash($_POST['contentscale_code'] ?? ''))));
    if (!preg_match('/^CS-[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/D', $code)) {
        $back('code');
    }
    $site_url = home_url('/');
    $endpoint = contentscale_connect_endpoint();
    if (wp_parse_url($site_url, PHP_URL_SCHEME) !== 'https' || $endpoint === '') {
        $back('https');
    }
    if (!class_exists('WP_Application_Passwords') || !function_exists('wp_is_application_passwords_available')
        || !wp_is_application_passwords_available()) {
        $back('app_passwords');
    }
    contentscale_connect_forget();
    $user = wp_get_current_user();
    $created = WP_Application_Passwords::create_new_application_password($user->ID, array('name' => 'ContentScale Connect'));
    if (is_wp_error($created) || !is_array($created) || empty($created[1]['uuid'])) {
        $back('app_passwords');
    }
    list($password, $item) = $created;
    // Server to server, in the body only: never in an address, a log line or the browser.
    $response = wp_safe_remote_post($endpoint, array(
        'timeout' => 25,
        'redirection' => 0,
        'headers' => array('Content-Type' => 'application/json', 'Accept' => 'application/json'),
        'body' => wp_json_encode(array(
            'code' => $code,
            'site_url' => $site_url,
            'user_login' => $user->user_login,
            'application_password' => $password,
        )),
    ));
    $status = is_wp_error($response) ? 0 : (int) wp_remote_retrieve_response_code($response);
    $data = is_wp_error($response) ? null : json_decode(wp_remote_retrieve_body($response), true);
    $secret = is_array($data) ? ($data['signing_secret'] ?? '') : '';
    if ($status !== 201 || !is_string($secret) || !preg_match('/^[a-f0-9]{64}$/D', $secret)) {
        WP_Application_Passwords::delete_application_password($user->ID, $item['uuid']);
        $issue = is_array($data) && isset($data['issues'][0]) ? (string) $data['issues'][0] : '';
        $back($issue === 'WP_CONNECT_PAIRING_CODE_INVALID' ? 'expired' : 'failed');
    }
    update_option('contentscale_connect_signing_secret', $secret, false);
    update_option('contentscale_connect_pairing', array(
        'user_id' => (int) $user->ID,
        'uuid' => (string) $item['uuid'],
        'paired_at' => time(),
        'site_id' => (int) ($data['site_id'] ?? 0),
    ), false);
    $back('connected');
});

add_action('admin_post_contentscale_connect_disconnect', function () {
    if (!current_user_can('manage_options')) {
        wp_die(esc_html__('You are not allowed to do this.', 'contentscale-connect'), 403);
    }
    check_admin_referer('contentscale_connect_disconnect');
    contentscale_connect_forget();
    wp_safe_redirect(contentscale_connect_settings_url(array('cs_notice' => 'disconnected')));
    exit;
});

/** One approved link on this site: only the paired user's Application Password, only signed with this site's secret. */
function contentscale_site_link_write(WP_REST_Request $request) {
    $pairing = contentscale_connect_pairing();
    $refused = new WP_Error('contentscale_link_forbidden', 'The link dispatch was refused.', array('status' => 403));
    if (!$pairing || get_current_user_id() !== (int) ($pairing['user_id'] ?? 0)
        || wp_parse_url(home_url('/'), PHP_URL_SCHEME) !== 'https') {
        return $refused;
    }
    if (function_exists('rest_get_authenticated_app_password')
        && rest_get_authenticated_app_password() !== (string) ($pairing['uuid'] ?? '')) {
        return $refused;
    }
    return contentscale_link_write_core($request, (string) get_option('contentscale_connect_signing_secret'),
        (string) wp_parse_url(home_url('/'), PHP_URL_HOST), 'cs-link', '/link-rollback/', 'contentscale_link');
}

add_action('rest_api_init', function () {
    if (!contentscale_connect_pairing()) {
        return;
    }
    register_rest_route('contentscale-connect/v1', '/link-(?:apply|rollback)/(?P<id>[1-9][0-9]*)', array(
        'methods' => WP_REST_Server::CREATABLE,
        'permission_callback' => function (WP_REST_Request $request) {
            return current_user_can('edit_post', (int) ($request->get_url_params()['id'] ?? 0));
        },
        'callback' => 'contentscale_site_link_write',
    ));
});

add_filter('plugin_action_links_' . plugin_basename(__DIR__ . '/contentscale-connect.php'), function ($links) {
    array_unshift($links, '<a href="' . esc_url(contentscale_connect_settings_url()) . '">' . esc_html__('Settings', 'contentscale-connect') . '</a>');
    return $links;
});
