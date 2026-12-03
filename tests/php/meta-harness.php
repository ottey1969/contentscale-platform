<?php
// Runs the plugin's SEO title/description routes (meta-source, meta-apply, meta-rollback) against stand-ins for the
// WordPress functions they use. Input (argv[1]): JSON {mode:'source'|'write', post, meta, options, route, body, url,
// secret, signed_secret, paired_user, current_user, app_password_uuid, host, seo:'rank_math'|'yoast'|'both'|'none'}.
// Output: JSON {results, meta, options, cleared}. Post meta is a list of values per key, as WordPress stores it.
define('ABSPATH', __DIR__);
$in = json_decode($argv[1], true);
$GLOBALS['in'] = $in;
$GLOBALS['meta'] = $in['meta'] ?? array();
$GLOBALS['options'] = $in['options'] ?? array();
$GLOBALS['cleared'] = array();
$GLOBALS['post'] = (object) $in['post'];
if (in_array($in['seo'] ?? 'rank_math', array('rank_math', 'both'), true)) { define('RANK_MATH_VERSION', '1.0.230'); }
if (in_array($in['seo'] ?? 'rank_math', array('yoast', 'both'), true)) { define('WPSEO_VERSION', '23.0'); }
class WP_Error { public $code; public $data; function __construct($c, $m, $d = array()) { $this->code = $c; $this->data = $d; } }
class WP_REST_Response { public $data; public $status; function __construct($d, $s) { $this->data = $d; $this->status = $s; } function header($k, $v) {} }
class WP_REST_Request {
    public $p; function __construct($p) { $this->p = $p; }
    function get_url_params() { return array('id' => $this->p['id'] ?? null); }
    function get_param($k) { return $this->p['query'][$k] ?? null; }
    function get_route() { return $this->p['route']; }
    function get_header($h) { return $this->p['headers'][$h] ?? ''; }
    function get_body() { return $this->p['body']; }
}
function wp_json_encode($v) { return json_encode($v); }
function wp_slash($v) { return addslashes($v); }
function wp_unslash($v) { return stripslashes($v); }
function current_user_can($cap, $id) { return true; }
function get_current_user_id() { return $GLOBALS['in']['current_user']; }
function contentscale_connect_pairing() { return array('user_id' => $GLOBALS['in']['paired_user'], 'uuid' => 'uuid-1'); }
function rest_get_authenticated_app_password() { return $GLOBALS['in']['app_password_uuid']; }
function home_url($p = '/') { return 'https://' . $GLOBALS['in']['host'] . '/'; }
function wp_parse_url($u, $c = -1) { return $c === -1 ? parse_url($u) : parse_url($u, $c); }
function clean_post_cache($id) {}
function wp_cache_delete($id, $g) {}
function get_post($id) { return $GLOBALS['post']->ID === $id ? clone $GLOBALS['post'] : null; }
function get_permalink($id) { return $GLOBALS['post']->link; }
function url_to_postid($url) { return $url === $GLOBALS['post']->link ? $GLOBALS['post']->ID : 0; }
function get_post_meta($id, $k, $single = false) {
    $values = $GLOBALS['meta'][$k] ?? array();
    return $single ? ($values[0] ?? '') : $values;
}
function add_post_meta($id, $k, $v, $unique = false) {
    if ($unique && !empty($GLOBALS['meta'][$k])) return false;
    $GLOBALS['meta'][$k][] = wp_unslash($v); return 1;
}
function update_post_meta($id, $k, $v, $prev = '') {
    $values = $GLOBALS['meta'][$k] ?? array();
    $v = wp_unslash($v);
    if ($prev === '') { $GLOBALS['meta'][$k] = array($v); return true; }
    $i = array_search($prev, $values, true);
    if ($i === false || $values[$i] === $v) return false;
    $GLOBALS['meta'][$k][$i] = $v; return true;
}
function delete_post_meta($id, $k, $v = '') {
    $values = $GLOBALS['meta'][$k] ?? array();
    if ($v === '') { $had = !empty($values); unset($GLOBALS['meta'][$k]); return $had; }
    $left = array_values(array_filter($values, function ($x) use ($v) { return $x !== $v; }));
    if (count($left) === count($values)) return false;
    if ($left) { $GLOBALS['meta'][$k] = $left; } else { unset($GLOBALS['meta'][$k]); }
    return true;
}
function do_action($name, ...$a) { $GLOBALS['cleared'][] = $name; }
function get_option($k) { return $GLOBALS['options'][$k] ?? false; }
function add_option($k, $v) { if (isset($GLOBALS['options'][$k])) return false; $GLOBALS['options'][$k] = $v; return true; }
function update_option($k, $v) { $GLOBALS['options'][$k] = $v; return true; }
function add_action() {}
$GLOBALS['options']['contentscale_connect_signing_secret'] = $in['secret'];
require dirname(__DIR__, 2) . '/wordpress/contentscale-connect/elementor-link-write.php';
require dirname(__DIR__, 2) . '/wordpress/contentscale-connect/meta-write.php';
$id = $in['post']['ID'];
$out = array();
$show = function ($r) { return $r instanceof WP_Error ? array('error' => $r->code, 'status' => $r->data['status'] ?? null) : array('status' => $r->status, 'data' => $r->data); };
if ($in['mode'] === 'source') {
    $out[] = $show(contentscale_meta_source(new WP_REST_Request(array('route' => '', 'headers' => array(), 'body' => '', 'query' => array('url' => $in['url'])))));
} else {
    $ts = (string) time();
    $op = strpos($in['route'], 'rollback') !== false ? 'rollback' : 'apply';
    $sig = hash_hmac('sha256', "cs-meta\n$ts\n$op\n$id\n" . $in['body'], $in['signed_secret']);
    foreach (array(1, 2) as $attempt) {
        $out[] = $show(contentscale_meta_write(new WP_REST_Request(array('id' => $id, 'route' => $in['route'],
            'headers' => array('x-contentscale-timestamp' => $ts, 'x-contentscale-signature' => $sig), 'body' => $in['body']))));
    }
}
echo json_encode(array('results' => $out, 'meta' => (object) $GLOBALS['meta'], 'options' => (object) $GLOBALS['options'], 'cleared' => $GLOBALS['cleared']));
