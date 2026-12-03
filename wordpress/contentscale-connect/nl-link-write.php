<?php
if (!defined('ABSPATH')) { exit; }
require_once __DIR__ . '/link-write-core.php';

/** Apply or reverse exactly one signed anchor insertion on nl.contentscale.site (shared secret from wp-config). */
function contentscale_nl_link_write(WP_REST_Request $request) {
    $secret = defined('CONTENTSCALE_STAGING_METADATA_SECRET') ? CONTENTSCALE_STAGING_METADATA_SECRET : '';
    if (!defined('CONTENTSCALE_ENABLE_NL_LINK_WRITES') || CONTENTSCALE_ENABLE_NL_LINK_WRITES !== true
        || home_url('/') !== 'https://nl.contentscale.site/') {
        return new WP_Error('contentscale_link_forbidden', 'The link dispatch was refused.', array('status' => 403));
    }
    return contentscale_link_write_core($request, is_string($secret) ? $secret : '', 'nl.contentscale.site',
        'nl-link', '/nl-link-rollback/', 'contentscale_nl_link');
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
