<?php
if (!defined('ABSPATH')) { exit; }

/*
 * ContentScale in the editor (owner 2026-12-07: "a WordPress plugin of my tools"). A box next to every post and page of a
 * site paired with ContentScale: the GRAAF ContentScore of the public page, its core answer and what holds it back, a
 * better core answer written from the page's own text (never placed: the editor copies it), and the page's Google
 * positions. The browser only talks to this site (admin-ajax, nonce, edit rights); this site asks ContentScale, signed with
 * the pairing secret, for its own public pages only. Nothing on the page is changed.
 */

function contentscale_insights_endpoint($action) {
    $pair = contentscale_connect_endpoint();
    if ($pair === '' || !in_array($action, array('page', 'draft', 'draft_confirmed', 'track'), true)) {
        return '';
    }
    return preg_replace('#/pair$#', '/insights/' . $action, $pair);
}

/** The signed message: the same fields in the same order as src/wp-insights.cjs. */
function contentscale_insights_signature($secret, $timestamp, $site_id, $action, $url, $country, $language) {
    return hash_hmac('sha256', implode("\n", array('cs-insights', $timestamp, $site_id, $action, $url, $country, $language)), $secret);
}

/** Ask ContentScale about one public page of this site. Returns array(status, decoded body). */
/** How this site signs: the full pairing (owner's code) first, else the free connection. Null when not connected. */
function contentscale_insights_identity() {
    $pairing = contentscale_connect_pairing();
    $secret = get_option('contentscale_connect_signing_secret');
    if ($pairing && !empty($pairing['site_id']) && is_string($secret)) {
        return array('header' => 'X-ContentScale-Site', 'id' => (string) (int) $pairing['site_id'], 'signed_id' => (string) (int) $pairing['site_id'], 'secret' => $secret);
    }
    $free = function_exists('contentscale_free_account') ? contentscale_free_account() : null;
    if ($free) {
        $id = (string) (int) $free['account_id'];
        return array('header' => 'X-ContentScale-Account', 'id' => $id, 'signed_id' => 'a' . $id, 'secret' => (string) get_option('contentscale_free_secret'));
    }
    return null;
}

function contentscale_insights_request($action, $url, $country = '', $language = '') {
    $who = contentscale_insights_identity();
    $endpoint = contentscale_insights_endpoint($action);
    if (!$who || $endpoint === '') {
        return array(409, array('success' => false, 'error' => __('Connect this site to ContentScale first (Settings → ContentScale Connect).', 'contentscale-connect')));
    }
    $site_host = strtolower((string) wp_parse_url(home_url('/'), PHP_URL_HOST));
    if (strtolower((string) wp_parse_url($url, PHP_URL_HOST)) !== $site_host || wp_parse_url($url, PHP_URL_SCHEME) !== 'https') {
        return array(400, array('success' => false, 'error' => __('Only public pages of this site (https).', 'contentscale-connect')));
    }
    $timestamp = (string) time();
    $response = wp_remote_post($endpoint, array(
        'timeout' => 100,
        'redirection' => 0,
        'headers' => array(
            'Content-Type' => 'application/json',
            $who['header'] => $who['id'],
            'X-ContentScale-Timestamp' => $timestamp,
            'X-ContentScale-Signature' => contentscale_insights_signature($who['secret'], $timestamp, $who['signed_id'], $action, $url, $country, $language),
        ),
        'body' => wp_json_encode(array('url' => $url, 'country' => $country, 'language' => $language)),
    ));
    if (is_wp_error($response)) {
        return array(502, array('success' => false, 'error' => __('ContentScale could not be reached. Try again in a minute.', 'contentscale-connect')));
    }
    $status = (int) wp_remote_retrieve_response_code($response);
    $data = json_decode((string) wp_remote_retrieve_body($response), true);
    if (!is_array($data)) {
        $data = array('success' => false, 'error' => __('Unexpected answer from ContentScale.', 'contentscale-connect'));
    }
    return array($status, $data);
}

add_action('add_meta_boxes', function () {
    foreach (array('post', 'page') as $type) {
        add_meta_box('contentscale-insights', 'ContentScale', 'contentscale_insights_box', $type, 'side', 'default');
    }
});

function contentscale_insights_box($post) {
    if (!contentscale_insights_identity()) {
        echo '<p>' . esc_html__('Connect this site to ContentScale (free, one click) to see the score, the core answer and the Google positions of this page.', 'contentscale-connect') . '</p>';
        echo '<p><a href="' . esc_url(contentscale_connect_settings_url()) . '">' . esc_html__('Connect', 'contentscale-connect') . '</a></p>';
        return;
    }
    if ($post->post_status !== 'publish') {
        echo '<p>' . esc_html__('ContentScale reads the public page: publish it first.', 'contentscale-connect') . '</p>';
        return;
    }
    $locale = strtolower(substr((string) get_locale(), 0, 2));
    printf('<div id="contentscale-insights-app" data-post="%d" data-language="%s" data-country="%s"></div>',
        (int) $post->ID, esc_attr($locale), esc_attr($locale === 'en' ? 'us' : $locale));
}

add_action('admin_enqueue_scripts', function ($hook) {
    if (!in_array($hook, array('post.php', 'post-new.php'), true) || !contentscale_insights_identity()) {
        return;
    }
    $data = get_plugin_data(__DIR__ . '/contentscale-connect.php', false, false);
    wp_enqueue_script('contentscale-insights', plugins_url('insights.js', __FILE__), array(), $data['Version'] ?? '1', true);
    wp_localize_script('contentscale-insights', 'ContentScaleInsights', array(
        'ajax' => admin_url('admin-ajax.php'),
        'nonce' => wp_create_nonce('contentscale_insights'),
    ));
});

foreach (array('page', 'draft', 'draft_confirmed', 'track') as $contentscale_action) {
    add_action('wp_ajax_contentscale_insights_' . $contentscale_action, function () use ($contentscale_action) {
        check_ajax_referer('contentscale_insights', 'nonce');
        $id = isset($_POST['post']) ? (int) $_POST['post'] : 0;
        $post = $id ? get_post($id) : null;
        if (!$post || !in_array($post->post_type, array('post', 'page'), true) || !current_user_can('edit_post', $id)) {
            wp_send_json(array('success' => false, 'error' => __('Access denied.', 'contentscale-connect')), 403);
        }
        if ($post->post_status !== 'publish') {
            wp_send_json(array('success' => false, 'error' => __('Publish the page first.', 'contentscale-connect')), 409);
        }
        $country = isset($_POST['country']) ? strtolower(sanitize_key(wp_unslash($_POST['country']))) : '';
        $language = isset($_POST['language']) ? strtolower(sanitize_key(wp_unslash($_POST['language']))) : '';
        if (!preg_match('/^[a-z]{2}$/', $country)) { $country = ''; }
        if (!preg_match('/^[a-z]{2}$/', $language)) { $language = ''; }
        list($status, $data) = contentscale_insights_request($contentscale_action, (string) get_permalink($id),
            $contentscale_action === 'track' ? $country : '', $contentscale_action === 'track' ? $language : '');
        wp_send_json($data, $status >= 200 && $status < 600 ? $status : 502);
    });
}
