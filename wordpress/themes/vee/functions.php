<?php
/**
 * Vee Shell theme setup. Phase 0 stub.
 */

defined( 'ABSPATH' ) || exit;

add_action(
	'after_setup_theme',
	function () {
		// Let WordPress (and the SEO plugin) own the <title> tag.
		add_theme_support( 'title-tag' );
	}
);