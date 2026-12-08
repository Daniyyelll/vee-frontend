<?php
/**
 * Loads the React bundle built by `npm run build:theme` (ARCHITECTURE.md D1).
 *
 * Vite gives built files content-hashed names so browsers can cache them forever,
 * and lists those names in dist/.vite/manifest.json ("Backend Integration" in the
 * Vite docs). This file reads the manifest and enqueues the files it names.
 */

defined( 'ABSPATH' ) || exit;

const VEE_VITE_ENTRY = 'index.html';

/**
 * Files one manifest entry needs: its module, the CSS of the entry and of every chunk
 * it imports statically (entry first, as Vite documents), and the imported chunks to
 * preload. Pure, so it does not depend on WordPress.
 *
 * @param array  $manifest Decoded dist/.vite/manifest.json.
 * @param string $entry    Manifest key of the entry point.
 * @return array{file: string, css: string[], preload: string[]}|null Null if absent.
 */
function vee_vite_entry_files( array $manifest, string $entry ): ?array {
	if ( empty( $manifest[ $entry ]['file'] ) ) {
		return null;
	}
	$css     = array();
	$preload = array();
	$seen    = array();
	$visit   = function ( string $key ) use ( &$visit, &$css, &$preload, &$seen, $manifest, $entry ) {
		if ( isset( $seen[ $key ] ) || ! isset( $manifest[ $key ]['file'] ) ) {
			return;
		}
		$seen[ $key ] = true;
		foreach ( $manifest[ $key ]['css'] ?? array() as $file ) {
			$css[] = $file;
		}
		if ( $key !== $entry ) {
			$preload[] = $manifest[ $key ]['file'];
		}
		foreach ( $manifest[ $key ]['imports'] ?? array() as $import ) {
			$visit( $import );
		}
	};
	$visit( $entry );

	return array(
		'file'    => $manifest[ $entry ]['file'],
		'css'     => array_values( array_unique( $css ) ),
		'preload' => $preload,
	);
}

/**
 * The built entry's files, or null when the build is missing or unreadable.
 */
function vee_vite_files(): ?array {
	static $files = false;
	if ( false === $files ) {
		$path     = get_theme_file_path( 'dist/.vite/manifest.json' );
		$json     = is_readable( $path ) ? file_get_contents( $path ) : false; // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- local file.
		$manifest = $json ? json_decode( $json, true ) : null;
		$files    = is_array( $manifest ) ? vee_vite_entry_files( $manifest, VEE_VITE_ENTRY ) : null;
	}
	return $files;
}

function vee_dist_url( string $file ): string {
	return get_theme_file_uri( 'dist/' . ltrim( $file, '/' ) );
}

add_action(
	'wp_enqueue_scripts',
	function () {
		$files = vee_vite_files();
		if ( ! $files ) {
			return;
		}
		// Version null: the hashed file name already changes with the content.
		foreach ( $files['css'] as $index => $file ) {
			wp_enqueue_style( "vee-app-{$index}", vee_dist_url( $file ), array(), null );
		}
		// Vite emits ES modules, so this must print <script type="module">.
		wp_enqueue_script_module( 'vee-app', vee_dist_url( $files['file'] ), array(), null );
	}
);

add_action(
	'wp_head',
	function () {
		foreach ( vee_vite_files()['preload'] ?? array() as $file ) {
			printf( '<link rel="modulepreload" href="%s">' . "\n", esc_url( vee_dist_url( $file ) ) );
		}
	},
	2
);

/*
 * Without the build the page would be an empty white screen that a page cache could
 * keep serving. Answer 503 instead: caches skip it, crawlers retry later, and the
 * error log says why. Store API and wp-admin keep working; they never reach here.
 */
add_action(
	'template_redirect',
	function () {
		if ( vee_vite_files() ) {
			return;
		}
		error_log( 'Vee theme: dist/.vite/manifest.json is missing or invalid. Deploy a build from `npm run build:theme`.' ); // phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_error_log
		status_header( 503 );
		header( 'Retry-After: 300' );
		nocache_headers();
		echo '<!doctype html><meta charset="utf-8"><title>Vee</title><p>Vee is being updated. Please try again in a few minutes.</p>';
		exit;
	},
	0
);
