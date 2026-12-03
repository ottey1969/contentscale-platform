<?php
if (!defined('ABSPATH')) { exit; }

/*
 * SEO title and meta description (owner 2026-12-03: "ja bouwen"). For a site paired with ContentScale only: the paired
 * user's Application Password, signed with the site's secret. One Rank Math field per request (rank_math_title or
 * rank_math_description), written only when the stored value is still exactly the backed-up one (or still absent), and
 * restored the same way. The WordPress page title (post_title) is never touched.
 */

function contentscale_meta_seo_plugin() {
    $rank_math = defined('RANK_MATH_VERSION') || class_exists('RankMath');
    $yoast = defined('WPSEO_VERSION');
    return $rank_math && $yoast ? 'both' : ($rank_math ? 'rank_math' : ($yoast ? 'yoast' : 'none'));
}

/** State of one stored value: absent (no row), present (exactly one text) or unsupported (anything else). */
function contentscale_meta_field_state($id, $key) {
    $values = get_post_meta($id, $key, false);
    if (!$values) {
        return array('state' => 'absent', 'value' => '');
    }
    if (count($values) === 1 && is_string($values[0]) && $values[0] !== '') {
        return array('state' => 'present', 'value' => $values[0]);
    }
    return array('state' => 'unsupported', 'value' => '');
}

/** Read-only: the page behind a public address, and its current Rank Math title and description. */
function contentscale_meta_source(WP_REST_Request $request) {
    if (!contentscale_paired_request_ok()) {
        return new WP_Error('contentscale_meta_forbidden', 'Not allowed.', array('status' => 403));
    }
    $url = (string) $request->get_param('url');
    $id = $url !== '' && strlen($url) <= 2048 ? (int) url_to_postid($url) : 0;
    $post = $id ? get_post($id) : null;
    if (!$post || !in_array($post->post_type, array('page', 'post'), true) || $post->post_status !== 'publish'
        || get_permalink($id) !== $url) {
        return new WP_Error('contentscale_meta_not_found', 'No published page or post at this address.', array('status' => 404));
    }
    if (!current_user_can('edit_post', $id)) {
        return new WP_Error('contentscale_meta_forbidden', 'Not allowed.', array('status' => 403));
    }
    clean_post_cache($id);
    wp_cache_delete($id, 'post_meta');
    $response = new WP_REST_Response(array(
        'post_id' => $id, 'link' => get_permalink($id), 'type' => $post->post_type, 'status' => $post->post_status,
        'seo_plugin' => contentscale_meta_seo_plugin(),
        'fields' => array(
            'title' => contentscale_meta_field_state($id, 'rank_math_title'),
            'description' => contentscale_meta_field_state($id, 'rank_math_description'),
        ),
    ), 200);
    $response->header('Cache-Control', 'private, no-store');
    return $response;
}

/** Apply or restore exactly one reviewed value. */
function contentscale_meta_write(WP_REST_Request $request) {
    $refused = new WP_Error('contentscale_meta_forbidden', 'The dispatch was refused.', array('status' => 403));
    if (!contentscale_paired_request_ok()) {
        return $refused;
    }
    $secret = (string) get_option('contentscale_connect_signing_secret');
    $id = (int) ($request->get_url_params()['id'] ?? 0);
    $rollback = strpos($request->get_route(), '/meta-rollback/') !== false;
    $operation = $rollback ? 'rollback' : 'apply';
    $timestamp = (string) $request->get_header('x-contentscale-timestamp');
    $signature = (string) $request->get_header('x-contentscale-signature');
    $body = $request->get_body();
    if (!$id || !current_user_can('edit_post', $id) || strlen($secret) < 32 || strlen($body) > 8192
        || !preg_match('/^[0-9]{10}$/D', $timestamp) || abs(time() - (int) $timestamp) > 60
        || !hash_equals(hash_hmac('sha256', "cs-meta\n$timestamp\n$operation\n$id\n" . $body, $secret), $signature)) {
        return $refused;
    }

    $plan = json_decode($body, true);
    $limits = array('title' => 200, 'description' => 500);
    $field = $plan['field'] ?? '';
    $review = $plan['review_sha256'] ?? '';
    $state = $plan['expected']['state'] ?? '';
    $old = $plan['expected']['value'] ?? null;
    $next = $plan['proposed'] ?? null;
    if (!is_string($field) || !isset($limits[$field]) || !is_string($review) || !preg_match('/^[a-f0-9]{64}$/D', $review)
        || !in_array($state, array('absent', 'present'), true) || !is_string($old) || ($state === 'absent') !== ($old === '')
        || !is_string($next) || $next === '' || trim($next) !== $next || strlen($next) > $limits[$field] * 4
        || preg_match('/[<>\x00-\x1f\x7f]/', $next) || preg_match('/[<>\x00-\x1f\x7f]/', $old) || $old === $next
        || !is_string($plan['source'] ?? null)) {
        return new WP_Error('contentscale_meta_invalid', 'Invalid plan.', array('status' => 400));
    }

    $conflict = new WP_Error('contentscale_meta_conflict', 'The stored value no longer matches the review.', array('status' => 409));
    if (contentscale_meta_seo_plugin() !== 'rank_math') {
        return new WP_Error('contentscale_meta_rank_math_required', 'Rank Math is not the active SEO plugin.', array('status' => 409));
    }
    clean_post_cache($id);
    wp_cache_delete($id, 'post_meta');
    $post = get_post($id);
    if (!$post || !in_array($post->post_type, array('page', 'post'), true) || $post->post_status !== 'publish'
        || get_permalink($id) !== $plan['source']) {
        return $conflict;
    }
    $key = 'rank_math_' . $field;
    $before = $state === 'absent' ? array() : array($old);
    $expected = $rollback ? array($next) : $before;
    $replacement = $rollback ? $before : array($next);
    if (get_post_meta($id, $key, false) !== $expected) {
        return $conflict;
    }
    $apply_key = "contentscale_meta_apply_{$id}_{$review}";
    $claim_key = "contentscale_meta_{$operation}_{$id}_{$review}";
    if (($rollback && get_option($apply_key) !== hash('sha256', $next)) || !add_option($claim_key, 'claimed', '', false)) {
        return $conflict;
    }

    // Each call below changes the row only when it still holds the expected value.
    if (!$rollback && $state === 'absent') {
        $written = add_post_meta($id, $key, wp_slash($next), true);
    } elseif (!$rollback) {
        $written = update_post_meta($id, $key, wp_slash($next), $old);
    } elseif ($state === 'absent') {
        $written = delete_post_meta($id, $key, $next);
    } else {
        $written = update_post_meta($id, $key, wp_slash($old), $next);
    }
    wp_cache_delete($id, 'post_meta');
    if (!$written) {
        return $conflict;
    }
    // Page caches keep the old <head>. Clear this page only.
    do_action('litespeed_purge_post', $id);
    if (function_exists('rocket_clean_post')) { rocket_clean_post($id); }
    if (get_post_meta($id, $key, false) !== $replacement) {
        return new WP_Error('contentscale_meta_unverified', 'The final stored value could not be verified.', array('status' => 502));
    }
    update_option($claim_key, hash('sha256', $rollback ? $old : $next), false);
    $response = new WP_REST_Response(array(
        'status' => $rollback ? 'ROLLED_BACK' : 'APPLIED', 'post_id' => $id, 'field' => $field,
    ), 201);
    $response->header('Cache-Control', 'private, no-store');
    return $response;
}

add_action('rest_api_init', function () {
    if (!function_exists('contentscale_connect_pairing') || !contentscale_connect_pairing()) {
        return;
    }
    register_rest_route('contentscale-connect/v1', '/meta-source', array(
        'methods' => WP_REST_Server::READABLE, 'permission_callback' => 'is_user_logged_in', 'callback' => 'contentscale_meta_source',
    ));
    register_rest_route('contentscale-connect/v1', '/meta-(?:apply|rollback)/(?P<id>[1-9][0-9]*)', array(
        'methods' => WP_REST_Server::CREATABLE,
        'permission_callback' => function (WP_REST_Request $request) {
            return current_user_can('edit_post', (int) ($request->get_url_params()['id'] ?? 0));
        },
        'callback' => 'contentscale_meta_write',
    ));
});
