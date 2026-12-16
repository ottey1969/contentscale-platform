<?php
/**
 * Plugin Name: ContentScale Connect
 * Description: Connect this site to ContentScale with a pairing code. In the editor: the GRAAF ContentScore, the core answer and the Google positions of each published page. Approved internal links (also on Elementor pages) and approved Rank Math SEO titles and meta descriptions are placed with a backup, checked on the public page and can be restored.
 * Version: 0.13.0.1
 * Requires PHP: 7.4
 */
if (!defined('ABSPATH')) { exit; }
require_once __DIR__ . "/nl-link-write.php";
require_once __DIR__ . "/site-pairing.php";
require_once __DIR__ . "/elementor-link-write.php";
require_once __DIR__ . "/meta-write.php";
require_once __DIR__ . "/free-connect.php";
require_once __DIR__ . "/insights.php";
require_once __DIR__ . "/conversions.php";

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
 * This worker expects its caller to verify the saved
 * approval in ContentScale before invoking it.
 */
function contentscale_configured_test_draft($id) {
    return home_url('/') === 'https://nl.contentscale.site/'
        && is_int($id) && $id > 0 && defined('CONTENTSCALE_TEST_DRAFT_ID')
        && CONTENTSCALE_TEST_DRAFT_ID === $id;
}

function contentscale_staging_rank_math_change(array $plan, bool $rollback = false) {
    $environment = wp_get_environment_type();
    $host = strtolower(rtrim((string) wp_parse_url(home_url(), PHP_URL_HOST), '.'));
    $is_fixture = $environment === 'local' && in_array($host, array('localhost', '127.0.0.1', '[::1]'), true);
    $test_draft = contentscale_configured_test_draft($plan['revision']['post_id'] ?? null);
    if (!defined('CONTENTSCALE_ENABLE_STAGING_METADATA') || CONTENTSCALE_ENABLE_STAGING_METADATA !== true
        || (!$test_draft && (($environment !== 'staging' && !$is_fixture) || $host === 'nl.contentscale.site'))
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
    if (!$post || !in_array($post->post_type, array('post', 'page'), true) || !in_array($post->post_status, ($is_fixture || $test_draft) ? array('draft') : array('draft', 'publish'), true)
        || ($test_draft && $post->post_type !== 'page')
        || ($revision['status'] ?? null) !== $post->post_status || get_permalink($id) !== ($revision['url'] ?? null)
        || str_replace(' ', 'T', $post->post_modified_gmt) !== ($revision['modified_gmt'] ?? null)
        || hash('sha256', $post->post_content) !== ($revision['raw_sha256'] ?? null)) {
        return new WP_Error('contentscale_revision_changed', 'The staging revision does not match the review.');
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

/** Verify a short-lived ContentScale dispatch before performing a staging write. */
function contentscale_staging_dispatch(WP_REST_Request $request) {
    $id = filter_var($request->get_url_params()['id'] ?? null, FILTER_VALIDATE_INT);
    $rollback = strpos($request->get_route(), '/staging-rollback/') !== false;
    $operation = $rollback ? 'rollback' : 'apply';
    $timestamp = $request->get_header('x-contentscale-timestamp');
    $signature = $request->get_header('x-contentscale-signature');
    $raw = $request->get_body();
    $secret = defined('CONTENTSCALE_STAGING_METADATA_SECRET') ? CONTENTSCALE_STAGING_METADATA_SECRET : '';
    if (!$id || !is_string($secret) || strlen($secret) < 32 || strlen($raw) > 8192
        || !preg_match('/^[0-9]{10}$/D', (string) $timestamp) || abs(time() - (int) $timestamp) > 60
        || !preg_match('/^[a-f0-9]{64}$/D', (string) $signature)
        || !hash_equals(hash_hmac('sha256', $timestamp . "\n" . $operation . "\n" . $id . "\n" . $raw, $secret), $signature)) {
        return new WP_Error('contentscale_dispatch_invalid', 'Invalid staging dispatch.', array('status' => 403));
    }
    $plan = json_decode($raw, true);
    if (!is_array($plan) || ($plan['revision']['post_id'] ?? null) !== $id
        || !is_string($plan['review_sha256'] ?? null) || !preg_match('/^[a-f0-9]{64}$/D', $plan['review_sha256'])) {
        return new WP_Error('contentscale_dispatch_invalid', 'Invalid staging dispatch.', array('status' => 400));
    }
    $applied_key = 'contentscale_staging_apply_' . $plan['review_sha256'];
    if ($rollback && get_option($applied_key) !== 'applied') {
        return new WP_Error('contentscale_dispatch_not_applied', 'The staging change has not been confirmed.', array('status' => 409));
    }
    // Each operation is claimed once, including failures that require manual reconciliation.
    if (!add_option('contentscale_staging_' . $operation . '_' . $plan['review_sha256'], 'claimed', '', false)) {
        return new WP_Error('contentscale_dispatch_claimed', 'This review already has a staging dispatch.', array('status' => 409));
    }
    $result = contentscale_staging_rank_math_change($plan, $rollback);
    if (is_wp_error($result)) {
        $result->add_data(array('status' => 409));
        return $result;
    }
    if (!$rollback) {
        update_option($applied_key, 'applied', false);
    }
    $response = new WP_REST_Response($result, 201);
    $response->header('Cache-Control', 'private, no-store');
    return $response;
}

add_action('rest_api_init', function () {
    $test_mode = defined('CONTENTSCALE_TEST_DRAFT_ID') && contentscale_configured_test_draft(CONTENTSCALE_TEST_DRAFT_ID);
    if ((!$test_mode && wp_get_environment_type() !== 'staging')
        || !defined('CONTENTSCALE_ENABLE_STAGING_METADATA') || CONTENTSCALE_ENABLE_STAGING_METADATA !== true
        || !defined('CONTENTSCALE_STAGING_METADATA_SECRET')) {
        return;
    }
    register_rest_route('contentscale-connect/v1', '/staging-(?:apply|rollback)/(?P<id>[1-9][0-9]*)', array(
        'methods' => WP_REST_Server::CREATABLE,
        'permission_callback' => function (WP_REST_Request $request) {
            $id = filter_var($request->get_url_params()['id'] ?? null, FILTER_VALIDATE_INT);
            $post = $id ? get_post($id) : null;
            if (!$post || !current_user_can('edit_post', $id)) {
                return false;
            }
            if (strtolower(rtrim((string) wp_parse_url(home_url(), PHP_URL_HOST), '.')) === 'nl.contentscale.site') {
                return contentscale_configured_test_draft($id) && $post->post_type === 'page' && $post->post_status === 'draft';
            }
            return wp_get_environment_type() === 'staging' && in_array($post->post_status, array('draft', 'publish'), true);
        },
        'callback' => 'contentscale_staging_dispatch',
    ));
});
