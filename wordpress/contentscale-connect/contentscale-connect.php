<?php
/**
 * Plugin Name: ContentScale Connect
 * Description: Read-only SEO audit endpoint for authorized ContentScale integrations.
 * Version: 0.3.0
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
