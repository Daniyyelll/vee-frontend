<?php
/**
 * Plugin Name: Vee Core loader
 * Description: Loads Vee Core from themes/vee/vee-core/. Copy this file once into each site's wp-content/mu-plugins/; Vee Core itself arrives by Git deploy with the theme.
 *
 * WordPress runs only the top-level files in mu-plugins, and mu-plugins also holds
 * Hostinger's own must-use plugins, so Git must never own that folder (ARCHITECTURE.md
 * R9). Hostinger allows one Git deployment per website, so Vee Core ships inside the
 * theme's folder (D9). It is still a must-use plugin: this loader runs it whichever
 * theme is active, and it cannot be deactivated from wp-admin (D11).
 */

defined( 'ABSPATH' ) || exit;

$vee_core_file = WP_CONTENT_DIR . '/themes/vee/vee-core/vee-core.php';

if ( is_readable( $vee_core_file ) ) {
	require_once $vee_core_file;
} else {
	// Without Vee Core, Egyptian checkouts require a postcode again and fail. Say so
	// loudly instead of failing silently.
	error_log( 'Vee Core loader: themes/vee/vee-core/vee-core.php is missing. Deploy the deploy-<target> branch into wp-content/themes/vee.' ); // phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_error_log
	add_action(
		'admin_notices',
		function () {
			echo '<div class="notice notice-error"><p><strong>Vee Core is missing.</strong> Checkout will not work until the theme deploy (which carries Vee Core) completes.</p></div>';
		}
	);
}

unset( $vee_core_file );
