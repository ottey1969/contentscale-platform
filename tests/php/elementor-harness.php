<?php
// Runs the plugin's Elementor link route (and the link-source route) against stand-ins for the WordPress functions it uses.
// Input (argv[1]): JSON {mode:'write'|'source', post, meta, options, route, body, secret, signed_secret, paired_user, current_user,
// app_password_uuid, host}. Output: JSON {results, meta, options, cleared}.
define('ABSPATH', __DIR__);
$in = json_decode($argv[1], true);
$GLOBALS['in'] = $in;
$GLOBALS['meta'] = $in['meta'];
$GLOBALS['options'] = $in['options'] ?? array();
$GLOBALS['cleared'] = array();
$GLOBALS['post'] = (object) $in['post'];
class WP_Error { public $code; public $data; function __construct($c, $m, $d) { $this->code = $c; $this->data = $d; } }
class WP_REST_Response { public $data; public $status; function __construct($d, $s) { $this->data = $d; $this->status = $s; } function header($k, $v) {} }
class WP_REST_Request {
    public $p; function __construct($p) { $this->p = $p; }
    function get_url_params() { return array('id' => $this->p['id']); }
    function get_route() { return $this->p['route']; }
    function get_header($h) { return $this->p['headers'][$h] ?? ''; }
    function get_body() { return $this->p['body']; }
}
function wp_json_encode($v) { return json_encode($v); }
function current_user_can($cap, $id) { return true; }
function get_current_user_id() { return $GLOBALS['in']['current_user']; }
function contentscale_connect_pairing() { return array('user_id' => $GLOBALS['in']['paired_user'], 'uuid' => 'uuid-1'); }
function rest_get_authenticated_app_password() { return $GLOBALS['in']['app_password_uuid']; }
function home_url($p) { return 'https://' . $GLOBALS['in']['host'] . '/'; }
function wp_parse_url($u, $c = -1) { return $c === -1 ? parse_url($u) : parse_url($u, $c); }
function clean_post_cache($id) {}
function wp_cache_delete($id, $g) {}
function get_post($id) { return $GLOBALS['post']->ID === $id ? clone $GLOBALS['post'] : null; }
function get_permalink($id) { return $GLOBALS['post']->link; }
function get_post_meta($id, $k, $single) { return $GLOBALS['meta'][$k] ?? ''; }
function delete_post_meta($id, $k) { $GLOBALS['cleared'][] = $k; unset($GLOBALS['meta'][$k]); }
function do_action($name, ...$a) { $GLOBALS['cleared'][] = $name; }
function get_option($k) { return $GLOBALS['options'][$k] ?? false; }
function add_option($k, $v) { if (isset($GLOBALS['options'][$k])) return false; $GLOBALS['options'][$k] = $v; return true; }
function update_option($k, $v) { $GLOBALS['options'][$k] = $v; return true; }
function current_time($t, $gmt = false) { return '2026-12-03 10:00:00'; }
function add_action() {}
class FakeDb {
    public $posts = 'wp_posts'; public $postmeta = 'wp_postmeta'; public $args;
    function prepare($sql, ...$args) { $this->args = $args; return $sql; }
    function query($sql) {
        if (strpos($sql, 'postmeta') !== false) {
            [$new, $id, $old] = $this->args;
            if (($GLOBALS['meta']['_elementor_data'] ?? null) !== $old) return 0;
            $GLOBALS['meta']['_elementor_data'] = $new; return 1;
        }
        [, $gmt, $id, $old] = $this->args;
        if ($GLOBALS['post']->post_modified_gmt !== $old) return 0;
        $GLOBALS['post']->post_modified_gmt = $gmt; return 1;
    }
}
$GLOBALS['wpdb'] = new FakeDb();
$GLOBALS['options']['contentscale_connect_signing_secret'] = $in['secret'];
require dirname(__DIR__, 2) . '/wordpress/contentscale-connect/elementor-link-write.php';
$id = $in['post']['ID'];
$out = array();
if ($in['mode'] === 'source') {
    $r = contentscale_link_source(new WP_REST_Request(array('id' => $id, 'route' => '', 'headers' => array(), 'body' => '')));
    $out[] = $r instanceof WP_Error ? array('error' => $r->code, 'status' => $r->data['status']) : array('status' => $r->status, 'data' => $r->data);
} else {
    $ts = (string) time();
    $op = strpos($in['route'], 'rollback') !== false ? 'rollback' : 'apply';
    $sig = hash_hmac('sha256', "cs-elementor\n$ts\n$op\n$id\n" . $in['body'], $in['signed_secret']);
    foreach (array(1, 2) as $attempt) {
        $r = contentscale_elementor_link_write(new WP_REST_Request(array('id' => $id, 'route' => $in['route'],
            'headers' => array('x-contentscale-timestamp' => $ts, 'x-contentscale-signature' => $sig), 'body' => $in['body'])));
        $out[] = $r instanceof WP_Error ? array('error' => $r->code, 'status' => $r->data['status']) : array('status' => $r->status, 'data' => $r->data);
    }
}
echo json_encode(array('results' => $out, 'meta' => $GLOBALS['meta'], 'options' => (object) $GLOBALS['options'],
    'cleared' => $GLOBALS['cleared'], 'modified' => $GLOBALS['post']->post_modified_gmt));
