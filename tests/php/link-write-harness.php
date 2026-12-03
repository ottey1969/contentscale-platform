<?php
// Runs the plugin's link write core against stand-ins for the few WordPress functions it uses.
// Input (argv[1]): JSON {post, host, label, secret, signed_secret, route, body, user_can}. Output: JSON result.
define('ABSPATH', __DIR__);
$in = json_decode($argv[1], true);
class WP_Error { public $code; public $data; function __construct($c, $m, $d) { $this->code = $c; $this->data = $d; } }
class WP_REST_Response { public $data; public $status; function __construct($d, $s) { $this->data = $d; $this->status = $s; } function header($k, $v) {} }
class WP_REST_Request {
    public $p; function __construct($p) { $this->p = $p; }
    function get_url_params() { return array('id' => $this->p['id']); }
    function get_route() { return $this->p['route']; }
    function get_header($h) { return $this->p['headers'][$h] ?? ''; }
    function get_body() { return $this->p['body']; }
}
$GLOBALS['post'] = (object) $in['post'];
$GLOBALS['options'] = $in['options'] ?? array();
function current_user_can($cap, $id) { return $GLOBALS['in']['user_can']; }
function clean_post_cache($id) {}
function do_action(...$a) {}
function get_post($id) { return $GLOBALS['post']->ID === $id ? clone $GLOBALS['post'] : null; }
function get_permalink($id) { return $GLOBALS['post']->link; }
function wp_parse_url($u) { return parse_url($u); }
function get_option($k) { return $GLOBALS['options'][$k] ?? false; }
function add_option($k, $v) { if (isset($GLOBALS['options'][$k])) return false; $GLOBALS['options'][$k] = $v; return true; }
function update_option($k, $v) { $GLOBALS['options'][$k] = $v; return true; }
function current_time($t, $gmt = false) { return '2026-12-03 10:00:00'; }
class FakeDb {
    public $posts = 'wp_posts'; public $postmeta = 'wp_postmeta'; public $args;
    function prepare($sql, ...$args) { $this->args = $args; return $sql; }
    function query($sql) {
        $p = $GLOBALS['post'];
        [$content, , $gmt, $id, , $old_gmt, $old_content] = $this->args;
        if ($id !== $p->ID || $old_gmt !== $p->post_modified_gmt || $old_content !== $p->post_content) return 0;
        $p->post_content = $content; $p->post_modified_gmt = $gmt; return 1;
    }
}
$GLOBALS['wpdb'] = new FakeDb();
$GLOBALS['in'] = $in;
require dirname(__DIR__, 2) . '/wordpress/contentscale-connect/link-write-core.php';
$ts = (string) time();
$op = strpos($in['route'], 'rollback') !== false ? 'rollback' : 'apply';
$sig = hash_hmac('sha256', $in['label'] . "\n$ts\n$op\n" . $in['post']['ID'] . "\n" . $in['body'], $in['signed_secret']);
$out = array();
foreach (array(1, 2) as $attempt) {
    $r = contentscale_link_write_core(new WP_REST_Request(array('id' => $in['post']['ID'], 'route' => $in['route'],
        'headers' => array('x-contentscale-timestamp' => $ts, 'x-contentscale-signature' => $sig), 'body' => $in['body'])),
        $in['secret'], $in['host'], $in['label'], $in['rollback_route'], 'contentscale_link');
    $out[] = $r instanceof WP_Error ? array('error' => $r->code, 'status' => $r->data['status'])
        : array('status' => $r->status, 'data' => $r->data);
}
echo json_encode(array('results' => $out, 'content' => $GLOBALS['post']->post_content, 'options' => (object) $GLOBALS['options']));
