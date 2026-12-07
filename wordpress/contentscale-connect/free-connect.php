<?php
if (!defined('ABSPATH')) { exit; }

/*
 * Connect for free (owner 2026-12-07: "nobody waits for a code; safe but automatic"). One click by a site administrator:
 * ContentScale gives a challenge for this site's https address; this site shows it for five minutes at
 * /?contentscale_challenge=<id>; ContentScale reads it there itself and only then gives this site its own signing secret.
 * The free connection is read-only: score, core answer, a draft to copy and Google positions in the editor. No WordPress
 * password is created or sent, and ContentScale cannot change anything on this site with it.
 */

function contentscale_free_endpoint($step) {
    $pair = contentscale_connect_endpoint();
    if ($pair === '' || !in_array($step, array('start', 'finish'), true)) {
        return '';
    }
    return preg_replace('#/api/wp-connect/pair$#', '/api/wp-plugin/connect/' . $step, $pair);
}

/** The free connection: array(account_id) with a valid secret, or null. */
function contentscale_free_account() {
    $account = get_option('contentscale_free_account');
    $secret = get_option('contentscale_free_secret');
    if (!is_array($account) || empty($account['account_id']) || !is_string($secret) || !preg_match('/^[a-f0-9]{64}$/D', $secret)) {
        return null;
    }
    return $account;
}

/** Shows the pending challenge for exactly its id, as plain text; nothing else is ever shown here. */
add_action('init', function () {
    if (!isset($_GET['contentscale_challenge'])) {
        return;
    }
    $id = sanitize_key(wp_unslash($_GET['contentscale_challenge']));
    $pending = get_transient('contentscale_free_challenge');
    if (!is_array($pending) || !preg_match('/^[a-f0-9]{24}$/D', $id) || !hash_equals((string) ($pending['id'] ?? ''), $id)) {
        return;
    }
    nocache_headers();
    header('Content-Type: text/plain; charset=utf-8');
    header('X-Robots-Tag: noindex');
    echo $pending['token']; // phpcs:ignore WordPress.Security.EscapeOutput -- 48 hex characters, checked when stored.
    exit;
}, 0);

function contentscale_free_connect_section() {
    $account = contentscale_free_account();
    echo '<h2>' . esc_html__('Free: score, core answer and positions in the editor', 'contentscale-connect') . '</h2>';
    if ($account) {
        echo '<p>' . esc_html__('Connected for free. Open a published page or post: the ContentScale box is in the sidebar. This connection is read-only: ContentScale cannot change anything on this site.', 'contentscale-connect') . '</p>';
        echo '<form method="post" action="' . esc_url(admin_url('admin-post.php')) . '">';
        wp_nonce_field('contentscale_free_disconnect');
        echo '<input type="hidden" name="action" value="contentscale_free_disconnect">';
        submit_button(__('Remove the free connection', 'contentscale-connect'), 'secondary');
        echo '</form>';
        return;
    }
    echo '<p>' . esc_html__('One click. ContentScale checks that this site is yours by reading a short code that this site shows for five minutes. No password is shared, and nothing on this site can be changed.', 'contentscale-connect') . '</p>';
    echo '<form method="post" action="' . esc_url(admin_url('admin-post.php')) . '">';
    wp_nonce_field('contentscale_free_connect');
    echo '<input type="hidden" name="action" value="contentscale_free_connect">';
    submit_button(__('Connect for free', 'contentscale-connect'), 'primary');
    echo '</form><hr>';
    echo '<h2>' . esc_html__('Full connection (links and SEO titles, with a code from ContentScale)', 'contentscale-connect') . '</h2>';
}

add_action('admin_post_contentscale_free_connect', function () {
    if (!current_user_can('manage_options')) {
        wp_die(esc_html__('You are not allowed to do this.', 'contentscale-connect'), 403);
    }
    check_admin_referer('contentscale_free_connect');
    $back = function ($notice) {
        wp_safe_redirect(contentscale_connect_settings_url(array('cs_notice' => $notice)));
        exit;
    };
    $site_url = home_url('/');
    if (wp_parse_url($site_url, PHP_URL_SCHEME) !== 'https' || contentscale_free_endpoint('start') === '') {
        $back('https');
    }
    $call = function ($step, $body) {
        $r = wp_safe_remote_post(contentscale_free_endpoint($step), array('timeout' => 30, 'redirection' => 0,
            'headers' => array('Content-Type' => 'application/json', 'Accept' => 'application/json'), 'body' => wp_json_encode($body)));
        return is_wp_error($r) ? array(0, null) : array((int) wp_remote_retrieve_response_code($r), json_decode(wp_remote_retrieve_body($r), true));
    };
    list($status, $start) = $call('start', array('site_url' => $site_url));
    $id = is_array($start) ? (string) ($start['challenge_id'] ?? '') : '';
    $token = is_array($start) ? (string) ($start['challenge'] ?? '') : '';
    if ($status !== 200 || !preg_match('/^[a-f0-9]{24}$/D', $id) || !preg_match('/^[a-f0-9]{48}$/D', $token)) {
        update_option('contentscale_free_error', is_array($start) ? (string) ($start['error'] ?? '') : '', false);
        $back('free_failed');
    }
    set_transient('contentscale_free_challenge', array('id' => $id, 'token' => $token), 5 * MINUTE_IN_SECONDS);
    list($status, $done) = $call('finish', array('site_url' => $site_url, 'challenge_id' => $id));
    delete_transient('contentscale_free_challenge');
    $secret = is_array($done) ? (string) ($done['secret'] ?? '') : '';
    $account_id = is_array($done) ? (int) ($done['account_id'] ?? 0) : 0;
    if ($status !== 200 || $account_id < 1 || !preg_match('/^[a-f0-9]{64}$/D', $secret)) {
        update_option('contentscale_free_error', is_array($done) ? (string) ($done['error'] ?? '') : '', false);
        $back('free_failed');
    }
    update_option('contentscale_free_secret', $secret, false);
    update_option('contentscale_free_account', array('account_id' => $account_id, 'connected_at' => time()), false);
    delete_option('contentscale_free_error');
    $back('free_connected');
});

add_action('admin_post_contentscale_free_disconnect', function () {
    if (!current_user_can('manage_options')) {
        wp_die(esc_html__('You are not allowed to do this.', 'contentscale-connect'), 403);
    }
    check_admin_referer('contentscale_free_disconnect');
    delete_option('contentscale_free_account');
    delete_option('contentscale_free_secret');
    wp_safe_redirect(contentscale_connect_settings_url(array('cs_notice' => 'free_disconnected')));
    exit;
});
