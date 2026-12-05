<?php
/**
 * Plugin Name: Vee Core loader
 * Description: Loads Vee Core from mu-plugins/vee-core/. Copy this file once into each site's wp-content/mu-plugins/; Vee Core itself arrives by Git deploy.
 *
 * WordPress runs only the top-level files in mu-plugins. Vee Core deploys into its own
 * folder because a Hostinger Git deploy replaces the whole target folder, and
 * mu-plugins also holds Hostinger's own must-use plugins (ARCHITECTURE.md R9).
 */

defined( 'ABSPATH' ) || exit;

if ( is_readable( __DIR__ . '/vee-core/vee-core.php' ) ) {
	require_once __DIR__ . '/vee-core/vee-core.php';
} else {
	// Without Vee Core, Egyptian checkouts require a postcode again and fail. Say so
	// loudly instead of failing silently.
	error_log( 'Vee Core loader: mu-plugins/vee-core/vee-core.php is missing. Deploy the deploy-*-vee-core branch.' ); // phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_error_log
	add_action(
		'admin_notices',
		function () {
			echo '<div class="notice notice-error"><p><strong>Vee Core is missing.</strong> Checkout will not work until the vee-core deploy completes.</p></div>';
		}
	);
}
