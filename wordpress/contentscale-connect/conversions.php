<?php
if (!defined('ABSPATH')) { exit; }

function contentscale_conversion_pilot() {
    $site = untrailingslashit(home_url('/'));
    if (defined('CS_CONVERSION_HOST') && $site === 'https://' . CS_CONVERSION_HOST) { return true; }
    return in_array($site, array(
        'https://contentscale.site', 'https://nl.contentscale.site', 'https://es.contentscale.site',
    ), true);
}

function contentscale_conversion_settings() {
    if (!current_user_can('manage_options') || !contentscale_conversion_pilot()) { return; }
    echo '<h2>Conversion Intelligence</h2><form method="post" action="' . esc_url(admin_url('admin-post.php')) . '">';
    wp_nonce_field('cs_conversion_settings');
    echo '<input type="hidden" name="action" value="cs_conversion_settings">';
    echo '<label><input type="checkbox" name="enabled" value="1" ' . checked(get_option('cs_conversion_pilot'), '1', false) . '> ';
    echo esc_html__('Enable conversion counts for this website', 'contentscale-connect') . '</label>';
    echo '<p>' . esc_html__('Only after explicit statistics consent via WP Consent API. Sends page categories, contact clicks, tool clicks and Contact Form 7 steps to app.contentscale.site. No form values. Update your privacy notice before enabling.', 'contentscale-connect') . '</p>';
    submit_button(__('Save measurement settings', 'contentscale-connect'), 'secondary');
    echo '</form>';
}

add_action('admin_post_cs_conversion_settings', function () {
    if (!current_user_can('manage_options') || !contentscale_conversion_pilot()) { wp_die('Forbidden', '', array('response'=>403)); }
    check_admin_referer('cs_conversion_settings');
    update_option('cs_conversion_pilot', isset($_POST['enabled']) && $_POST['enabled'] === '1' ? '1' : '0');
    wp_safe_redirect(contentscale_connect_settings_url());
    exit;
});

add_action('wp_enqueue_scripts', function () {
    if (get_option('cs_conversion_pilot') !== '1' || !contentscale_conversion_pilot()
        || is_user_logged_in() || is_preview() || is_admin() || is_404() || post_password_required()) { return; }
    wp_enqueue_script('cs-site-conversions', plugins_url('conversions.js', __FILE__), array(), '0.13.0.1', true);
});
