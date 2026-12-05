<?php
/**
 * What the shell prints in <head> besides the SEO plugin's tags.
 *
 * React owns every pixel, so the page loads only the theme's own build. WordPress
 * and WooCommerce enqueue front-end CSS/JS for pages they render themselves (block
 * styles, jQuery, cart fragments...); here they would only cost download time on
 * shared hosting and fight the storefront's CSS.
 */

defined( 'ABSPATH' ) || exit;

/**
 * Dequeue every script and style the theme did not add. An allow-list rather than a
 * list of known handles, so a newly installed plugin cannot slip its assets in.
 * Runs again before head and footer output because some are enqueued late.
 */
function vee_keep_only_theme_assets() {
	// Customize's live preview loads its own scripts into the page; keep them.
	if ( is_customize_preview() ) {
		return;
	}
	foreach ( wp_styles()->queue as $handle ) {
		if ( ! str_starts_with( $handle, 'vee-' ) ) {
			wp_dequeue_style( $handle );
		}
	}
	foreach ( wp_scripts()->queue as $handle ) {
		if ( ! str_starts_with( $handle, 'vee-' ) ) {
			wp_dequeue_script( $handle );
		}
	}
}
add_action( 'wp_enqueue_scripts', 'vee_keep_only_theme_assets', PHP_INT_MAX );
add_action( 'wp_print_styles', 'vee_keep_only_theme_assets', 0 );
add_action( 'wp_print_footer_scripts', 'vee_keep_only_theme_assets', 0 );
add_action( 'wp_footer', 'vee_keep_only_theme_assets', 0 );

// Emoji support script and styles: browsers render emoji natively.
remove_action( 'wp_head', 'print_emoji_detection_script', 7 );
remove_action( 'wp_print_styles', 'print_emoji_styles' );
remove_action( 'wp_enqueue_scripts', 'wp_enqueue_emoji_styles' );

// Version and discovery links the storefront does not use. Hiding the generator
// also stops advertising exact WordPress/WooCommerce versions.
remove_action( 'wp_head', 'wp_generator' );
remove_action( 'wp_head', 'rsd_link' );
remove_action( 'wp_head', 'wlwmanifest_link' );
remove_action( 'wp_head', 'wp_shortlink_wp_head' );
remove_action( 'wp_head', 'feed_links_extra', 3 );
remove_action( 'wp_head', 'wp_oembed_add_discovery_links' );

// Speculative loading (WordPress 6.8+) prefetches a link's HTML as the shopper
// presses it. React handles those clicks itself, so each prefetch would be a wasted
// PHP request on shared hosting.
add_filter( 'wp_speculation_rules_configuration', '__return_null' );

// The admin bar injects its own CSS and shifts the layout; staff use wp-admin.
add_filter( 'show_admin_bar', '__return_false' );

/*
 * Icons and web manifest, from the build (the same files index.html links in dev).
 * A Site Icon set in wp-admin wins over the bundled icons.
 */
add_action(
	'wp_head',
	function () {
		echo '<meta name="theme-color" content="#fff9f8">' . "\n";
		if ( ! has_site_icon() ) {
			printf( '<link rel="icon" href="%s" type="image/svg+xml" sizes="any">' . "\n", esc_url( vee_dist_url( 'favicon.svg' ) ) );
			printf( '<link rel="icon" href="%s" type="image/png" sizes="96x96">' . "\n", esc_url( vee_dist_url( 'favicon-96x96.png' ) ) );
			printf( '<link rel="icon" href="%s" sizes="any">' . "\n", esc_url( vee_dist_url( 'favicon.ico' ) ) );
			printf( '<link rel="apple-touch-icon" href="%s">' . "\n", esc_url( vee_dist_url( 'apple-touch-icon.png' ) ) );
		}
		printf( '<link rel="manifest" href="%s">' . "\n", esc_url( vee_dist_url( 'site.webmanifest' ) ) );
	},
	5
);
