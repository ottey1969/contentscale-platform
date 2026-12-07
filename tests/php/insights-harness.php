<?php
// Runs the plugin's ContentScale request (insights.php) against stand-ins for the WordPress functions it uses.
// Input (argv[1]): JSON {action, url, country, language, site_id, secret, free_account, free_secret, host}. Output: JSON {endpoint, headers, body}
// of the request the plugin would send, or {result} when it refuses before sending.
define('ABSPATH', __DIR__);
define('CONTENTSCALE_CONNECT_ENDPOINT', 'https://app.contentscale.site/api/wp-connect/pair');
$in = json_decode($argv[1], true);
$GLOBALS['in'] = $in;
$GLOBALS['sent'] = null;
function add_action($h, $f, $p = 10, $a = 1) {}
function add_meta_box() {}
function __($t, $d = null) { return $t; }
function esc_html__($t, $d = null) { return $t; }
function home_url($p = '/') { return 'https://' . $GLOBALS['in']['host'] . '/'; }
function wp_parse_url($u, $c = -1) { return $c === -1 ? parse_url($u) : parse_url($u, $c); }
function wp_json_encode($v) { return json_encode($v, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE); }
function get_option($k, $d = null) {
    if ($k === 'contentscale_connect_signing_secret') return $GLOBALS['in']['secret'];
    if ($k === 'contentscale_free_account') return !empty($GLOBALS['in']['free_account']) ? array('account_id' => $GLOBALS['in']['free_account']) : null;
    if ($k === 'contentscale_free_secret') return $GLOBALS['in']['free_secret'] ?? null;
    return $d;
}
function contentscale_connect_pairing() { return $GLOBALS['in']['site_id'] ? array('site_id' => $GLOBALS['in']['site_id'], 'user_id' => 1) : null; }
function contentscale_connect_endpoint() { return CONTENTSCALE_CONNECT_ENDPOINT; }
function wp_remote_post($url, $args) { $GLOBALS['sent'] = array('endpoint' => $url, 'headers' => $args['headers'], 'body' => $args['body'], 'redirection' => $args['redirection']); return array('ok' => true); }
function is_wp_error($x) { return false; }
function wp_remote_retrieve_response_code($r) { return 200; }
function wp_remote_retrieve_body($r) { return '{"success":true}'; }
require __DIR__ . '/../../wordpress/contentscale-connect/free-connect.php';
require __DIR__ . '/../../wordpress/contentscale-connect/insights.php';
$result = contentscale_insights_request($in['action'], $in['url'], $in['country'] ?? '', $in['language'] ?? '');
echo json_encode(array('sent' => $GLOBALS['sent'], 'result' => $result));
