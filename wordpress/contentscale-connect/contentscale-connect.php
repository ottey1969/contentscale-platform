<?php
/**
 * Plugin Name: ContentScale Connect
 * Description: Read-only SEO audit endpoint for authorized ContentScale integrations.
 * Version: 0.4.0
 * Requires PHP: 7.4
 */
if (!defined('ABSPATH')) { exit; }

add_action('rest_api_init', function () {
    register_rest_route('contentscale-connect/v1', '/audit/(?P<id>[1-9][0-9]*)', array(
        'methods' => WP_REST_Server::READABLE,
        'permission_callback' => function (WP_REST_Request $request) {
            $id = filter_var($request->get_url_params()['id'], FILTER_VALIDATE_INT);
            $post = $id ? get_post($id) : null;
            return $post && in_array($post->post_type, array('post', 'page'), true)
                && current_user_can('edit_post', $id);
        },
        'callback' => function (WP_REST_Request $request) {
            $id = filter_var($request->get_url_params()['id'], FILTER_VALIDATE_INT);
            $post = $id ? get_post($id) : null;
            if (!$post || !in_array($post->post_type, array('post', 'page'), true)
                || !current_user_can('edit_post', $id)) {
                return new WP_Error('contentscale_forbidden', 'Access denied.', array('status' => 403));
            }
            $metadata = array();
            $storage = array();
            foreach (array('title', 'description', 'focus_keyword') as $key) {
                $values = get_post_meta($id, 'rank_math_' . $key, false);
                $value = $values[0] ?? '';
                $metadata[$key] = is_string($value) ? $value : '';
                $storage[$key] = !$values ? 'absent'
                    : (count($values) === 1 && is_string($value) ? 'present' : 'unsupported');
            }
            $social = array();
            foreach (array('facebook_title', 'facebook_description', 'facebook_image',
                'twitter_title', 'twitter_description', 'twitter_image', 'twitter_use_facebook') as $key) {
                $value = get_post_meta($id, 'rank_math_' . $key, true);
                $social[$key] = is_string($value) ? $value : '';
            }
            $canonical = get_post_meta($id, 'rank_math_canonical_url', true);
            $response = new WP_REST_Response(array(
                'id' => $id,
                'url' => get_permalink($id),
                'status' => $post->post_status,
                'rank_math' => $metadata,
                'rank_math_storage' => $storage,
                'canonical' => is_string($canonical) ? $canonical : '',
                'social' => $social,
            ), 200);
            $response->header('Cache-Control', 'private, no-store');
            return $response;
        },
    ));
});

/**
 * Apply or restore one existing Rank Math value on an opted-in test site.
 * This worker has no REST registration. The caller must verify the saved
 * approval in ContentScale before invoking it.
 */
function contentscale_staging_rank_math_change(array $plan, bool $rollback = false) {
    $environment = wp_get_environment_type();
    $host = strtolower(rtrim((string) wp_parse_url(home_url(), PHP_URL_HOST), '.'));
    $is_fixture = $environment === 'local' && in_array($host, array('localhost', '127.0.0.1', '[::1]'), true);
    if (!defined('CONTENTSCALE_ENABLE_STAGING_METADATA') || CONTENTSCALE_ENABLE_STAGING_METADATA !== true
        || ($environment !== 'staging' && !$is_fixture)
        || $host === 'perfectroofingteam.com' || substr($host, -strlen('.perfectroofingteam.com')) === '.perfectroofingteam.com') {
        return new WP_Error('contentscale_staging_disabled', 'Staging metadata changes are disabled.');
    }

    $revision = $plan['revision'] ?? null;
    $fields = $plan['fields'] ?? null;
    $id = $revision['post_id'] ?? null;
    $hash = $plan['review_sha256'] ?? null;
    if (($plan['status'] ?? null) !== 'READY_FOR_STAGING_REVIEW' || !is_int($id) || $id <= 0
        || !is_string($hash) || !preg_match('/^[a-f0-9]{64}$/D', $hash)
        || !is_array($fields) || count($fields) !== 1) {
        return new WP_Error('contentscale_plan_invalid', 'A reviewed single-field plan is required.');
    }
    $field = array_key_first($fields);
    $limits = array('title' => 200, 'description' => 500, 'focus_keyword' => 200);
    $change = $fields[$field];
    $old = $change['expected']['value'] ?? null;
    $next = $change['proposed'] ?? null;
    // Native update_post_meta treats an empty previous value as an unconditional update.
    if (!isset($limits[$field]) || ($change['expected']['state'] ?? null) !== 'present'
        || !is_string($old) || empty($old) || !is_string($next) || empty($next)
        || strlen($next) > $limits[$field] * 4 || preg_match('/[<>\x00-\x1f\x7f]/', $next)
        || $old === $next) {
        return new WP_Error('contentscale_field_unsupported', 'This field cannot be changed by the staging worker.');
    }

    if (!current_user_can('edit_post', $id)) {
        return new WP_Error('contentscale_forbidden', 'Access denied.');
    }
    clean_post_cache($id);
    $post = get_post($id);
    if (!$post || !in_array($post->post_type, array('post', 'page'), true) || $post->post_status !== 'draft'
        || ($revision['status'] ?? null) !== 'draft' || get_permalink($id) !== ($revision['url'] ?? null)
        || str_replace(' ', 'T', $post->post_modified_gmt) !== ($revision['modified_gmt'] ?? null)
        || hash('sha256', $post->post_content) !== ($revision['raw_sha256'] ?? null)) {
        return new WP_Error('contentscale_revision_changed', 'The draft revision does not match the review.');
    }

    $key = 'rank_math_' . $field;
    $expected = $rollback ? $next : $old;
    $replacement = $rollback ? $old : $next;
    if (get_post_meta($id, $key, false) !== array($expected)) {
        return new WP_Error('contentscale_metadata_changed', 'The stored value does not match the review.');
    }
    if (!update_post_meta($id, $key, wp_slash($replacement), $expected)) {
        return new WP_Error('contentscale_metadata_changed', 'The conditional update failed.');
    }
    wp_cache_delete($id, 'post_meta');
    if (get_post_meta($id, $key, false) !== array($replacement)) {
        return new WP_Error('contentscale_write_unverified', 'The final stored value could not be verified.');
    }
    return array('status' => $rollback ? 'ROLLED_BACK' : 'APPLIED', 'post_id' => $id, 'field' => $field);
}
