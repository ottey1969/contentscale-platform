<?php
if (PHP_SAPI !== 'cli' || empty($argv[1]) || empty($argv[2])) {
    exit(1);
}
define('CONTENTSCALE_ENABLE_NL_LINK_WRITES', true);
define('CONTENTSCALE_STAGING_METADATA_SECRET', str_repeat('fixture-', 6));
require $argv[1];
if (!in_array(wp_parse_url(home_url(), PHP_URL_HOST), array('localhost', '127.0.0.1', '[::1]'), true)) {
    throw new RuntimeException('Local fixture required');
}
require_once $argv[2];
add_filter('home_url', function ($url) {
    return preg_replace('~^https?://[^/]+~', 'https://nl.contentscale.site', $url);
});
function check_link_fixture($value, $message) {
    if (!$value) {
        throw new RuntimeException($message);
    }
}
$editor = get_user_by('login', 'fixture-editor');
check_link_fixture($editor instanceof WP_User, 'Fixture editor required');
wp_set_current_user($editor->ID);
$original = '<p>Een concrete aanpak.</p>';
$target = 'https://nl.contentscale.site/doel/';
$changed = str_replace('concrete aanpak', '<a href="' . $target . '">concrete aanpak</a>', $original);
$id = wp_insert_post(array('post_type'=>'page','post_status'=>'publish','post_author'=>$editor->ID,
    'post_title'=>'NL Link Fixture','post_content'=>$original), true);
check_link_fixture(is_int($id) && $id > 0, 'Fixture page required');
$review = hash('sha256', wp_generate_uuid4());
try {
    $plan = array('source'=>get_permalink($id),'target'=>$target,'review_sha256'=>$review,
        'modified_gmt'=>str_replace(' ', 'T', get_post($id)->post_modified_gmt),
        'before_sha256'=>hash('sha256', $original),'after_sha256'=>hash('sha256', $changed),
        'offset'=>strpos($original, 'concrete aanpak'),'anchor_html'=>'concrete aanpak');
    $dispatch = function ($operation, $payload, $signed = true) use ($id) {
        $req = new WP_REST_Request('POST', '/contentscale-connect/v1/nl-link-' . $operation . '/' . $id);
        $req->set_url_params(array('id'=>(string) $id));
        $req->set_body(wp_json_encode($payload));
        if ($signed) {
            $time = (string) time();
            $req->set_header('X-ContentScale-Timestamp', $time);
            $req->set_header('X-ContentScale-Signature', hash_hmac('sha256',
                "nl-link\n$time\n$operation\n$id\n" . $req->get_body(), CONTENTSCALE_STAGING_METADATA_SECRET));
        }
        return rest_do_request($req);
    };
    check_link_fixture($dispatch('apply',$plan,false)->get_status() === 403, 'Unsigned apply accepted');
    check_link_fixture($dispatch('rollback',$plan)->get_status() === 409, 'Rollback before apply accepted');
    update_post_meta($id, '_elementor_edit_mode', 'builder');
    $elementor = $plan;
    $elementor['review_sha256'] = hash('sha256', 'elementor:' . $review);
    check_link_fixture($dispatch('apply',$elementor)->get_status() === 409, 'Elementor apply accepted');
    delete_option("contentscale_nl_link_apply_{$id}_" . $elementor['review_sha256']);
    delete_post_meta($id, '_elementor_edit_mode');
    $applied = $dispatch('apply',$plan);
    check_link_fixture($applied->get_status() === 201 && get_post($id)->post_content === $changed, 'Apply failed');
    $plan['modified_gmt'] = $applied->get_data()['modified_gmt'];
    global $wpdb;
    $wpdb->update($wpdb->posts, array('post_content'=>$changed . '<p>Editor change.</p>'), array('ID'=>$id));
    check_link_fixture($dispatch('rollback',$plan)->get_status() === 409, 'Rollback accepted a changed source');
    $wpdb->update($wpdb->posts, array('post_content'=>$changed), array('ID'=>$id));
    $restored = $dispatch('rollback',$plan);
    check_link_fixture($restored->get_status() === 201 && get_post($id)->post_content === $original, 'Rollback failed');
    $plan['modified_gmt'] = $restored->get_data()['modified_gmt'];
    check_link_fixture($dispatch('apply',$plan)->get_status() === 409, 'Replay accepted');
    check_link_fixture(get_post_status($id) === 'publish', 'Publication status changed');
    echo "NL link fixture: signed apply, editor conflict, exact rollback and replay protection passed\n";
} finally {
    wp_delete_post($id, true);
    delete_option("contentscale_nl_link_apply_{$id}_{$review}");
    delete_option("contentscale_nl_link_rollback_{$id}_{$review}");
}
