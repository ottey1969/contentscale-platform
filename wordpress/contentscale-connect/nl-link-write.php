<?php
if (!defined('ABSPATH')) { exit; }

/** Apply or reverse exactly one signed anchor insertion without overwriting a concurrent edit. */
function contentscale_nl_link_write(WP_REST_Request $request) {
    global $wpdb;
    $id = (int) ($request->get_url_params()['id'] ?? 0);
    $rollback = strpos($request->get_route(), '/nl-link-rollback/') !== false;
    $operation = $rollback ? 'rollback' : 'apply';
    $timestamp = (string) $request->get_header('x-contentscale-timestamp');
    $signature = (string) $request->get_header('x-contentscale-signature');
    $body = $request->get_body();
    $secret = defined('CONTENTSCALE_STAGING_METADATA_SECRET') ? CONTENTSCALE_STAGING_METADATA_SECRET : '';
    if (!defined('CONTENTSCALE_ENABLE_NL_LINK_WRITES') || CONTENTSCALE_ENABLE_NL_LINK_WRITES !== true
        || home_url('/') !== 'https://nl.contentscale.site/' || !$id || !current_user_can('edit_post', $id)
        || !is_string($secret) || strlen($secret) < 32 || strlen($body) > 8192
        || !preg_match('/^[0-9]{10}$/D', $timestamp) || abs(time() - (int) $timestamp) > 60
        || !hash_equals(hash_hmac('sha256', "nl-link\n$timestamp\n$operation\n$id\n" . $body, $secret), $signature)) {
        return new WP_Error('contentscale_link_forbidden', 'The link dispatch was refused.', array('status' => 403));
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
        || ($target_parts['scheme'] ?? '') !== 'https' || ($target_parts['host'] ?? '') !== 'nl.contentscale.site'
        || array_intersect(array('user','pass','port','fragment'), array_keys($target_parts))
        || !is_string($plan['modified_gmt'] ?? null)
        || !preg_match('/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/D', $plan['modified_gmt'])) {
        return new WP_Error('contentscale_link_invalid', 'Invalid link plan.', array('status' => 400));
    }

    clean_post_cache($id);
    $post = get_post($id);
    $expected_hash = $rollback ? $after : $before;
    $replacement_hash = $rollback ? $before : $after;
    $conflict = new WP_Error('contentscale_link_conflict', 'The WordPress revision no longer matches.', array('status' => 409));
    if (!$post || !in_array($post->post_type, array('page','post'), true) || $post->post_status !== 'publish'
        || get_permalink($id) !== ($plan['source'] ?? null) || $target === $plan['source']
        || str_replace(' ', 'T', $post->post_modified_gmt) !== $plan['modified_gmt']
        || hash('sha256', $post->post_content) !== $expected_hash) {
        return $conflict;
    }
    $href = str_replace(array('&','<','>','"'), array('&amp;','&lt;','&gt;','&quot;'), $target);
    $link = '<a href="' . $href . '">' . $anchor . '</a>';
    $expected = $rollback ? $link : $anchor;
    $replacement = $rollback ? $anchor : $link;
    if (substr($post->post_content, $offset, strlen($expected)) !== $expected) {
        return $conflict;
    }
    $updated = substr_replace($post->post_content, $replacement, $offset, strlen($expected));
    if (hash('sha256', $updated) !== $replacement_hash) {
        return $conflict;
    }

    $apply_key = "contentscale_nl_link_apply_{$id}_{$review}";
    $claim_key = "contentscale_nl_link_{$operation}_{$id}_{$review}";
    if (($rollback && get_option($apply_key) !== $after)
        || !add_option($claim_key, 'claimed', '', false)) {
        return $conflict;
    }

    // The standard REST update cannot compare and update the same row atomically.
    $modified_gmt = current_time('mysql', true);
    $updated_rows = $wpdb->query($wpdb->prepare(
        "UPDATE {$wpdb->posts} AS p SET post_content = %s, post_modified = %s, post_modified_gmt = %s
         WHERE p.ID = %d AND p.post_status = 'publish' AND p.post_type = %s
         AND p.post_modified_gmt = %s AND BINARY p.post_content = BINARY %s
         AND p.post_name = %s AND p.post_parent = %d
         AND NOT EXISTS (SELECT 1 FROM {$wpdb->postmeta} AS m WHERE m.post_id = p.ID
          AND (m.meta_key IN ('_elementor_edit_mode','_elementor_data')
           OR (m.meta_key = '_wp_page_template' AND m.meta_value LIKE %s)))",
        $updated, current_time('mysql'), $modified_gmt, $id, $post->post_type,
        $post->post_modified_gmt, $post->post_content, $post->post_name, $post->post_parent, '%elementor%'
    ));
    if ($updated_rows !== 1) {
        return $conflict;
    }
    clean_post_cache($id);
    $saved = get_post($id);
    if (!$saved || hash('sha256', $saved->post_content) !== $replacement_hash || $saved->post_status !== 'publish'
        || $saved->post_modified_gmt !== $modified_gmt || get_permalink($id) !== $plan['source']) {
        return new WP_Error('contentscale_link_unverified', 'The final WordPress revision could not be verified.', array('status' => 502));
    }
    update_option($claim_key, $replacement_hash, false);
    $response = new WP_REST_Response(array(
        'status' => $rollback ? 'ROLLED_BACK' : 'APPLIED', 'post_id' => $id,
        'raw_sha256' => $replacement_hash, 'modified_gmt' => str_replace(' ', 'T', $modified_gmt)
    ), 201);
    $response->header('Cache-Control', 'private, no-store');
    return $response;
}

add_action('rest_api_init', function () {
    if (!defined('CONTENTSCALE_ENABLE_NL_LINK_WRITES') || CONTENTSCALE_ENABLE_NL_LINK_WRITES !== true
        || home_url('/') !== 'https://nl.contentscale.site/') {
        return;
    }
    register_rest_route('contentscale-connect/v1', '/nl-link-(?:apply|rollback)/(?P<id>[1-9][0-9]*)', array(
        'methods' => WP_REST_Server::CREATABLE,
        'permission_callback' => function (WP_REST_Request $request) {
            return current_user_can('edit_post', (int) ($request->get_url_params()['id'] ?? 0));
        },
        'callback' => 'contentscale_nl_link_write',
    ));
});
