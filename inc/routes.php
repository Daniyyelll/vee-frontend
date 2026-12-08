<?php
/**
 * URL rules the storefront needs from WordPress (ARCHITECTURE.md D1, §12.3).
 *
 * Every storefront URL is a real WordPress object, so WordPress's own query decides
 * what exists and unknown URLs stay real 404s:
 * - /products/{slug}: WooCommerce products (product base `/products`).
 * - /collection: WooCommerce's Shop page, renamed to `collection`.
 * - /collection/{slug}: product categories (category base `collection`).
 * - /checkout: WooCommerce's Checkout page.
 * - /order-confirmation: a plain page with that slug.
 * - /privacy-policy, /terms, /delivery, /returns: policy pages (inc/pages.php).
 * The pages and bases live in the database, so each site needs them; see
 * docs/SITE_SETTINGS.md. wordpress/tests/shell.test.mjs checks each URL.
 *
 * Anything else WordPress could render (posts, other pages, search, author and
 * date archives, pagination) answers 404: React has no page for it, so a 200
 * would be a "soft 404" that search engines penalise. This list mirrors
 * isStorefrontPath() in src/routes.ts.
 */

defined( 'ABSPATH' ) || exit;

/**
 * Whether the main query is a page the storefront renders. Called from
 * pre_handle_404, before the `wp` action, where WooCommerce's is_checkout() and
 * is_cart() still answer false by design; is_page() with WooCommerce's page ids
 * works at that point.
 */
function vee_is_storefront_request(): bool {
	if ( is_paged() ) {
		return false; // React shows whole lists; /page/2 has no page.
	}
	return is_front_page()
		|| is_product()
		|| is_shop()
		|| is_product_category()
		// Checkout endpoints (order-received, order-pay) arrive with Paymob in Phase 5.
		|| ( is_page( wc_get_page_id( 'checkout' ) ) && ! is_wc_endpoint_url() )
		|| is_page( VEE_ORDER_CONFIRMATION_PAGE )
		|| is_page( VEE_CONTENT_PAGES );
}

/*
 * The 404 decision runs in WordPress's own 404 step, before the `wp` action, so the
 * SEO plugin and everything else see a 404 from the start. Deciding later (in
 * template_redirect) left Rank Math printing the dropped page's title and
 * "index, follow" on the 404.
 */
add_filter(
	'pre_handle_404',
	function ( $preempt, WP_Query $query ) {
		// Only requests that would render the theme: feeds, robots.txt and the like
		// never reach the storefront rules. WordPress's own 404s stay its own.
		if ( $preempt || ! $query->is_main_query() || $query->is_feed() || $query->is_robots() || $query->is_favicon() || $query->is_embed() || $query->is_trackback() ) {
			return $preempt;
		}
		// The cart is redirected below, so it must not become a 404 first.
		if ( vee_is_storefront_request() || is_page( wc_get_page_id( 'cart' ) ) ) {
			return $preempt;
		}
		$query->set_404();
		status_header( 404 );
		nocache_headers(); // Same as WordPress's own 404s.
		return true;
	},
	10,
	2
);

add_action(
	'template_redirect',
	function () {
		// React has no cart page: the bag is a drawer and checkout shows the order.
		if ( is_cart() ) {
			wp_safe_redirect( wc_get_checkout_url(), 302 );
			exit;
		}

		// Links from before Phase 2 filtered the collection with ?category={slug or id}.
		if ( is_shop() && isset( $_GET['category'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only redirect.
			$value = sanitize_title( wp_unslash( $_GET['category'] ) ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			$term  = get_term_by( 'slug', $value, 'product_cat' );
			if ( ! $term && ctype_digit( $value ) ) {
				$term = get_term_by( 'id', (int) $value, 'product_cat' );
			}
			$link = $term ? get_term_link( $term ) : '';
			wp_safe_redirect( is_string( $link ) && $link ? $link : get_permalink( wc_get_page_id( 'shop' ) ), 301 );
			exit;
		}
	},
	5 // Before WooCommerce's own redirects (10).
);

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
