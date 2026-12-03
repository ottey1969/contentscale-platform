<?php
if (!defined('ABSPATH')) { exit; }

/*
 * Elementor pages (owner 2026-12-03). Elementor keeps the page in the post meta `_elementor_data` (JSON). ContentScale
 * places one approved link inside one Text Editor widget as an exact text operation on that stored JSON string: the
 * anchor (in json_encode form) is replaced by the link (in json_encode form). Nothing else is re-encoded, so the SHA-256
 * of the whole meta value before and after is exact, and the update is a compare-and-swap on the database row.
 * Only for a site paired with ContentScale, only the paired user's Application Password, signed with the site's secret.
 */

function contentscale_json_fragment($value) {
    return substr(wp_json_encode((string) $value), 1, -1);
}

function contentscale_paired_request_ok() {
    $pairing = function_exists('contentscale_connect_pairing') ? contentscale_connect_pairing() : null;
    if (!$pairing || get_current_user_id() !== (int) ($pairing['user_id'] ?? 0)
        || wp_parse_url(home_url('/'), PHP_URL_SCHEME) !== 'https') {
        return false;
    }
    if (function_exists('rest_get_authenticated_app_password')
        && rest_get_authenticated_app_password() !== (string) ($pairing['uuid'] ?? '')) {
        return false;
    }
    return true;
}

/** Read-only: which builder a page uses, and for Elementor the exact stored JSON and its hash. */
function contentscale_link_source(WP_REST_Request $request) {
    $id = (int) ($request->get_url_params()['id'] ?? 0);
    if (!$id || !contentscale_paired_request_ok() || !current_user_can('edit_post', $id)) {
        return new WP_Error('contentscale_link_forbidden', 'Not allowed.', array('status' => 403));
    }
    clean_post_cache($id);
    $post = get_post($id);
    if (!$post || !in_array($post->post_type, array('page', 'post'), true)) {
        return new WP_Error('contentscale_link_not_found', 'Not found.', array('status' => 404));
    }
    $data = get_post_meta($id, '_elementor_data', true);
    $builder = get_post_meta($id, '_elementor_edit_mode', true) === 'builder' && is_string($data) && $data !== '' ? 'elementor' : 'classic';
    $response = new WP_REST_Response(array(
        'post_id' => $id,
        'link' => get_permalink($id),
        'type' => $post->post_type,
        'status' => $post->post_status,
        'modified_gmt' => str_replace(' ', 'T', $post->post_modified_gmt),
        'builder' => $builder,
        'elementor_data' => $builder === 'elementor' ? $data : null,
        'data_sha256' => $builder === 'elementor' ? hash('sha256', $data) : null,
    ), 200);
    $response->header('Cache-Control', 'private, no-store');
    return $response;
}

/** Apply or reverse exactly one signed anchor insertion in `_elementor_data`. */
function contentscale_elementor_link_write(WP_REST_Request $request) {
    global $wpdb;
    $refused = new WP_Error('contentscale_link_forbidden', 'The link dispatch was refused.', array('status' => 403));
    if (!contentscale_paired_request_ok()) {
        return $refused;
    }
    $secret = (string) get_option('contentscale_connect_signing_secret');
    $host = (string) wp_parse_url(home_url('/'), PHP_URL_HOST);
    $id = (int) ($request->get_url_params()['id'] ?? 0);
    $rollback = strpos($request->get_route(), '/link-elementor-rollback/') !== false;
    $operation = $rollback ? 'rollback' : 'apply';
    $timestamp = (string) $request->get_header('x-contentscale-timestamp');
    $signature = (string) $request->get_header('x-contentscale-signature');
    $body = $request->get_body();
    if ($host === '' || !$id || !current_user_can('edit_post', $id) || strlen($secret) < 32 || strlen($body) > 8192
        || !preg_match('/^[0-9]{10}$/D', $timestamp) || abs(time() - (int) $timestamp) > 60
        || !hash_equals(hash_hmac('sha256', "cs-elementor\n$timestamp\n$operation\n$id\n" . $body, $secret), $signature)) {
        return $refused;
    }

    $plan = json_decode($body, true);
    $review = $plan['review_sha256'] ?? '';
    $before = $plan['before_sha256'] ?? '';
    $after = $plan['after_sha256'] ?? '';
    $offset = $plan['offset'] ?? null;
    $anchor = $plan['anchor_html'] ?? '';
    $target = $plan['target'] ?? '';
    $target_parts = is_string($target) ? wp_parse_url($target) : false;
    if (!is_string($review) || !preg_match('/^[a-f0-9]{64}$/D', $review)
        || !is_string($before) || !preg_match('/^[a-f0-9]{64}$/D', $before)
        || !is_string($after) || !preg_match('/^[a-f0-9]{64}$/D', $after)
        || !is_int($offset) || $offset < 0 || !is_string($anchor) || $anchor === '' || strlen($anchor) > 960
        || preg_match('/[<>\x00-\x1f\x7f]/', $anchor)
        || ($target_parts['scheme'] ?? '') !== 'https' || strtolower($target_parts['host'] ?? '') !== strtolower($host)
        || array_intersect(array('user', 'pass', 'port', 'fragment'), array_keys($target_parts))
        || !is_string($plan['modified_gmt'] ?? null)
        || !preg_match('/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/D', $plan['modified_gmt'])) {
        return new WP_Error('contentscale_link_invalid', 'Invalid link plan.', array('status' => 400));
    }

    clean_post_cache($id);
    wp_cache_delete($id, 'post_meta');
    $post = get_post($id);
    $data = get_post_meta($id, '_elementor_data', true);
    $expected_hash = $rollback ? $after : $before;
    $replacement_hash = $rollback ? $before : $after;
    $conflict = new WP_Error('contentscale_link_conflict', 'The WordPress revision no longer matches.', array('status' => 409));
    if (!$post || !in_array($post->post_type, array('page', 'post'), true) || $post->post_status !== 'publish'
        || get_post_meta($id, '_elementor_edit_mode', true) !== 'builder' || !is_string($data)
        || get_permalink($id) !== ($plan['source'] ?? null) || $target === $plan['source']
        || str_replace(' ', 'T', $post->post_modified_gmt) !== $plan['modified_gmt']
        || hash('sha256', $data) !== $expected_hash) {
        return $conflict;
    }
    $href = str_replace(array('&', '<', '>', '"'), array('&amp;', '&lt;', '&gt;', '&quot;'), $target);
    $plain = contentscale_json_fragment($anchor);
    $link = contentscale_json_fragment('<a href="' . $href . '">' . $anchor . '</a>');
    $expected = $rollback ? $link : $plain;
    $replacement = $rollback ? $plain : $link;
    if (substr($data, $offset, strlen($expected)) !== $expected) {
        return $conflict;
    }
    $updated = substr_replace($data, $replacement, $offset, strlen($expected));
    if (hash('sha256', $updated) !== $replacement_hash || !is_array(json_decode($updated, true))) {
        return $conflict;
    }

    $apply_key = "contentscale_elementor_link_apply_{$id}_{$review}";
    $claim_key = "contentscale_elementor_link_{$operation}_{$id}_{$review}";
    if (($rollback && get_option($apply_key) !== $after) || !add_option($claim_key, 'claimed', '', false)) {
        return $conflict;
    }

    // Compare-and-swap on the meta row: only if it still holds exactly the backed-up value.
    $rows = $wpdb->query($wpdb->prepare(
        "UPDATE {$wpdb->postmeta} SET meta_value = %s
         WHERE post_id = %d AND meta_key = '_elementor_data' AND BINARY meta_value = BINARY %s",
        $updated, $id, $data
    ));
    if ($rows !== 1) {
        return $conflict;
    }
    $modified_gmt = current_time('mysql', true);
    $wpdb->query($wpdb->prepare(
        "UPDATE {$wpdb->posts} SET post_modified = %s, post_modified_gmt = %s WHERE ID = %d AND post_modified_gmt = %s",
        current_time('mysql'), $modified_gmt, $id, $post->post_modified_gmt
    ));
    clean_post_cache($id);
    wp_cache_delete($id, 'post_meta');
    // Elementor caches rendered widgets per page; page caches keep the old HTML. Clear both for this page only.
    delete_post_meta($id, '_elementor_element_cache');
    do_action('litespeed_purge_post', $id);
    if (function_exists('rocket_clean_post')) { rocket_clean_post($id); }

    $saved = get_post_meta($id, '_elementor_data', true);
    $saved_post = get_post($id);
    if (!is_string($saved) || hash('sha256', $saved) !== $replacement_hash || !$saved_post
        || $saved_post->post_status !== 'publish' || get_permalink($id) !== $plan['source']) {
        return new WP_Error('contentscale_link_unverified', 'The final WordPress revision could not be verified.', array('status' => 502));
    }
    update_option($claim_key, $replacement_hash, false);
    $response = new WP_REST_Response(array(
        'status' => $rollback ? 'ROLLED_BACK' : 'APPLIED', 'post_id' => $id,
        'raw_sha256' => $replacement_hash, 'modified_gmt' => str_replace(' ', 'T', $saved_post->post_modified_gmt)
    ), 201);
    $response->header('Cache-Control', 'private, no-store');
    return $response;
}

add_action('rest_api_init', function () {
    if (!function_exists('contentscale_connect_pairing') || !contentscale_connect_pairing()) {
        return;
    }
    $can_edit = function (WP_REST_Request $request) {
        return current_user_can('edit_post', (int) ($request->get_url_params()['id'] ?? 0));
    };
    register_rest_route('contentscale-connect/v1', '/link-source/(?P<id>[1-9][0-9]*)', array(
        'methods' => WP_REST_Server::READABLE, 'permission_callback' => $can_edit, 'callback' => 'contentscale_link_source',
    ));
    register_rest_route('contentscale-connect/v1', '/link-elementor-(?:apply|rollback)/(?P<id>[1-9][0-9]*)', array(
        'methods' => WP_REST_Server::CREATABLE, 'permission_callback' => $can_edit, 'callback' => 'contentscale_elementor_link_write',
    ));
});
