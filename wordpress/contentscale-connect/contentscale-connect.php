<?php
/**
 * Plugin Name: ContentScale Connect
 * Description: Read-only SEO audit endpoint for authorized ContentScale integrations.
 * Version: 0.1.0
 * Requires PHP: 7.4
 */
if (!defined('ABSPATH')) { exit; }

add_action('rest_api_init', function () {
    register_rest_route('contentscale-connect/v1', '/audit/(?P<id>[1-9][0-9]*)', array(
        'methods' => WP_REST_Server::READABLE,
        'permission_callback' => function (WP_REST_Request $request) {
            $id = absint($request['id']);
            $post = get_post($id);
            return $post && in_array($post->post_type, array('post', 'page'), true)
                && current_user_can('edit_post', $id);
        },
        'callback' => function (WP_REST_Request $request) {
            $id = absint($request['id']);
            $post = get_post($id);
            if (!$post || !in_array($post->post_type, array('post', 'page'), true)
                || !current_user_can('edit_post', $id)) {
                return new WP_Error('contentscale_forbidden', 'Access denied.', array('status' => 403));
            }
            $metadata = array();
            foreach (array('title', 'description', 'focus_keyword') as $key) {
                $value = get_post_meta($id, 'rank_math_' . $key, true);
                $metadata[$key] = is_string($value) ? $value : '';
            }
            $response = new WP_REST_Response(array(
                'id' => $id,
                'url' => get_permalink($id),
                'status' => $post->post_status,
                'rank_math' => $metadata,
            ), 200);
            $response->header('Cache-Control', 'private, no-store');
            return $response;
        },
    ));
});
