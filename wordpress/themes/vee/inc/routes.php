<?php
/**
 * URL rules the storefront needs from WordPress (ARCHITECTURE.md D1, §12.3).
 *
 * Every storefront URL is a real WordPress object, so WordPress's own query decides
 * what exists and unknown URLs stay real 404s:
 * - /products/{slug}: WooCommerce products (product base `/products`).
 * - /collection: WooCommerce's Shop page, renamed to `collection`.
 * - /checkout: WooCommerce's Checkout page.
 * - /order-confirmation: a plain page with that slug.
 * The pages live in the database, so each site needs them; see
 * docs/SITE_SETTINGS.md. wordpress/tests/shell.test.mjs checks each URL.
 */

defined( 'ABSPATH' ) || exit;

/*
 * The confirmation shows one shopper's order, so no cache may store it and search
 * engines must not index it. WooCommerce already marks /checkout, /cart and
 * /my-account as uncacheable itself.
 */
const VEE_ORDER_CONFIRMATION_PAGE = 'order-confirmation';

add_action(
	'template_redirect',
	function () {
		if ( ! is_page( VEE_ORDER_CONFIRMATION_PAGE ) ) {
			return;
		}
		nocache_headers();
		if ( ! defined( 'DONOTCACHEPAGE' ) ) {
			define( 'DONOTCACHEPAGE', true ); // Honoured by LiteSpeed Cache (§7).
		}
	}
);

// WordPress core prints robots meta through wp_robots; Rank Math replaces it with
// its own, so set noindex in both.
add_filter(
	'wp_robots',
	function ( array $robots ) {
		return is_page( VEE_ORDER_CONFIRMATION_PAGE ) ? wp_robots_no_robots( $robots ) : $robots;
	}
);
add_filter(
	'rank_math/frontend/robots',
	function ( $robots ) {
		if ( is_page( VEE_ORDER_CONFIRMATION_PAGE ) ) {
			$robots['index']  = 'noindex';
			$robots['follow'] = 'nofollow';
		}
		return $robots;
	}
);

/*
 * WooCommerce sends /checkout to /cart when the server cart is empty. The bag lives
 * in React until the cart bridge syncs it at quote time, so the server cart is
 * often still empty when the shopper opens checkout.
 */
add_filter( 'woocommerce_checkout_redirect_empty_cart', '__return_false' );
