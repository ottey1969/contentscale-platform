<?php
define('CONTENTSCALE_ENABLE_STAGING_METADATA', true);
define('CONTENTSCALE_STAGING_METADATA_SECRET', str_repeat('fixture-', 6));
if (PHP_SAPI !== 'cli' || empty($argv[1])) {
    exit("Run with php tests/wordpress/staging-metadata.php /path/to/local/wordpress/wp-load.php\n");
}
$field = $argv[2] ?? 'title';
if (!in_array($field, array('title', 'description', 'focus_keyword'), true)) {
    exit(1);
}
$meta_key = 'rank_math_' . $field;
require $argv[1];
function fixture_assert($condition, $message) {
    if (!$condition) {
        throw new RuntimeException($message);
    }
}
fixture_assert(in_array(wp_get_environment_type(), array('local', 'staging'), true)
    && in_array(wp_parse_url(home_url(), PHP_URL_HOST), array('127.0.0.1', 'localhost', '[::1]'), true),
    'Local fixture required');
fixture_assert(function_exists('contentscale_staging_rank_math_change'), 'Staging writer missing');
$nl_fixture = getenv('WP_CONNECT_NL_FIXTURE') === '1';
$dispatch = wp_get_environment_type() === 'staging' || $nl_fixture ? 'rest_do_request' : 'contentscale_staging_dispatch';
$failed = function ($response) {
    return is_wp_error($response) || $response->get_status() >= 400;
};
$editor = get_user_by('login', 'fixture-editor');
fixture_assert($editor instanceof WP_User, 'Create a local fixture-editor user with the Editor role');
$post_status = wp_get_environment_type() === 'staging' && !$nl_fixture ? 'publish' : 'draft';
$id = wp_insert_post(array(
    'post_type' => 'page', 'post_title' => 'WP Connect metadata fixture',
    'post_content' => '<p>Fixture body</p>', 'post_status' => $post_status, 'post_author' => $editor->ID
), true);
fixture_assert(is_int($id) && $id > 0, 'Fixture draft creation failed');
if ($nl_fixture) {
    define('CONTENTSCALE_TEST_DRAFT_ID', $id);
    add_filter('home_url', function ($url) {
        return preg_replace('~^https?://[^/]+~', 'https://nl.contentscale.site', $url);
    });
}
try {
    $original = 'Fixture original';
    $proposed = 'Fixture updated';
    add_post_meta($id, $meta_key, $original, true);
    $post = get_post($id);
    $revision = array(
        'post_id' => $id, 'url' => get_permalink($id), 'status' => $post_status,
        'modified_gmt' => str_replace(' ', 'T', $post->post_modified_gmt),
        'raw_sha256' => hash('sha256', $post->post_content),
    );
    $plan = array(
        'status' => 'READY_FOR_STAGING_REVIEW', 'revision' => $revision,
        'review_sha256' => hash('sha256', (string) $id . ':' . wp_generate_uuid4()),
        'fields' => array($field => array('expected' => array('state' => 'present', 'value' => $original), 'proposed' => $proposed))
    );
    wp_set_current_user(0);
    fixture_assert(is_wp_error(contentscale_staging_rank_math_change($plan)), 'Anonymous write not blocked');
    wp_set_current_user($editor->ID);
    $wrong_revision = $plan;
    $wrong_revision['revision']['raw_sha256'] = str_repeat('b', 64);
    fixture_assert(is_wp_error(contentscale_staging_rank_math_change($wrong_revision)), 'Stale revision not blocked');
    $missing = $plan;
    $missing['fields'][$field]['expected'] = array('state' => 'absent');
    fixture_assert(is_wp_error(contentscale_staging_rank_math_change($missing)), 'Absent field write not blocked');
    $request = new WP_REST_Request('POST', '/contentscale-connect/v1/staging-apply/' . $id);
    $request->set_url_params(array('id' => (string) $id));
    $request->set_body(wp_json_encode($plan));
    fixture_assert($failed($dispatch($request)), 'Unsigned write not blocked');
    $timestamp = (string) time();
    $request->set_header('X-ContentScale-Timestamp', $timestamp);
    $request->set_header('X-ContentScale-Signature', hash_hmac('sha256',
        $timestamp . "\napply\n" . $id . "\n" . $request->get_body(), CONTENTSCALE_STAGING_METADATA_SECRET));
    if ($nl_fixture) {
        $other = new WP_REST_Request('POST', '/contentscale-connect/v1/staging-apply/' . ($id + 1));
        fixture_assert($failed($dispatch($other)), 'Unconfigured NL page was accepted');
    }
    $response = $dispatch($request);
    fixture_assert($response instanceof WP_REST_Response && $response->get_status() === 201, 'Signed dispatch failed');
    fixture_assert($failed($dispatch($request)), 'Repeated dispatch not blocked');
    $changed = $response->get_data();
    fixture_assert(!is_wp_error($changed) && $changed['status'] === 'APPLIED' && $changed['field'] === $field, 'Apply failed: ' . (is_wp_error($changed) ? $changed->get_error_code() : ''));
    fixture_assert(get_post_meta($id, $meta_key, true) === $proposed, 'Applied value differs');
    update_post_meta($id, $meta_key, 'Independent editor change');
    fixture_assert(is_wp_error(contentscale_staging_rank_math_change($plan, true)), 'Conflicting rollback not blocked');
    fixture_assert(get_post_meta($id, $meta_key, true) === 'Independent editor change', 'Conflicting rollback overwrote the editor');
    update_post_meta($id, $meta_key, $proposed);
    $request->set_route('/contentscale-connect/v1/staging-rollback/' . $id);
    fixture_assert($failed($dispatch($request)), 'Apply signature accepted for rollback');
    $request->set_header('X-ContentScale-Signature', hash_hmac('sha256',
        $timestamp . "\nrollback\n" . $id . "\n" . $request->get_body(), CONTENTSCALE_STAGING_METADATA_SECRET));
    $response = $dispatch($request);
    fixture_assert($response instanceof WP_REST_Response, 'Signed rollback failed');
    fixture_assert($failed($dispatch($request)), 'Repeated rollback not blocked');
    $rolled_back = $response->get_data();
    fixture_assert(!is_wp_error($rolled_back) && $rolled_back['status'] === 'ROLLED_BACK' && $rolled_back['field'] === $field, 'Rollback failed');
    fixture_assert(get_post_meta($id, $meta_key, true) === $original, 'Original value was not restored');
    fixture_assert(get_post_status($id) === $post_status, 'Publication status changed');
    echo "WordPress staging fixture ($field): anonymous refusal, apply, conflict refusal and exact rollback passed\n";
} finally {
    if (isset($plan)) {
        delete_option('contentscale_staging_apply_' . $plan['review_sha256']);
        delete_option('contentscale_staging_rollback_' . $plan['review_sha256']);
    }
    wp_delete_post($id, true);
}
