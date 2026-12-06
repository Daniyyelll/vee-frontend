<?php
/**
 * Page cache after a deploy (ARCHITECTURE.md §7).
 *
 * Every build gives the bundle new content-hashed file names, and a Hostinger Git
 * deploy replaces the theme folder. Pages LiteSpeed cached before the deploy still
 * name the previous build's files. CI keeps those files for one more deploy
 * (scripts/keep-previous-assets.sh) so the cached pages keep working, and this purges
 * the page cache on the first request after a new build that runs PHP (a cache miss,
 * a Store API call, wp-admin), so cached pages move to the new build soon after.
 * Hostinger's Git deploy cannot run a hook of its own.
 */

defined( 'ABSPATH' ) || exit;

/**
 * Purges every cached page once per new build. Cheap on every request: the build id
 * is an autoloaded option and the manifest is a few kilobytes.
 */
function vee_purge_cache_on_new_build(): void {
	$manifest = get_theme_file_path( 'dist/.vite/manifest.json' );
	if ( ! is_readable( $manifest ) ) {
		return; // inc/vite.php answers 503 until the build arrives.
	}
	$build = md5_file( $manifest );
	if ( false === $build || get_option( 'vee_build' ) === $build ) {
		return;
	}
	update_option( 'vee_build', $build, true );
	// LiteSpeed Cache's API. Without the plugin (the local stack) nothing listens.
	do_action( 'litespeed_purge_all' );
}
add_action( 'init', 'vee_purge_cache_on_new_build' );
