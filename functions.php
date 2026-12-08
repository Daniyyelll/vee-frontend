<?php
/**
 * Vee Shell theme: serves the React storefront from WordPress (ARCHITECTURE.md D1).
 * WordPress resolves the URL and prints <head>; React renders the body.
 */

defined( 'ABSPATH' ) || exit;

require_once __DIR__ . '/inc/vite.php';
require_once __DIR__ . '/inc/head.php';
require_once __DIR__ . '/inc/routes.php';
require_once __DIR__ . '/inc/boot.php';
require_once __DIR__ . '/inc/pages.php';
require_once __DIR__ . '/inc/holding.php';
require_once __DIR__ . '/inc/customizer.php';
require_once __DIR__ . '/inc/seo.php';
require_once __DIR__ . '/inc/cache.php';

add_action(
	'after_setup_theme',
	function () {
		// Let WordPress (and the SEO plugin) own the <title> tag.
		add_theme_support( 'title-tag' );
	}
);
