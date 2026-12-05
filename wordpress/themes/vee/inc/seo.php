<?php
/**
 * Search-engine rules that must hold on every site, so they live in code rather
 * than in Rank Math's settings (which docs/SITE_SETTINGS.md covers).
 */

defined( 'ABSPATH' ) || exit;

/*
 * The only WordPress page in the sitemap is the Shop page (/collection). The other
 * pages WooCommerce and Vee need are never search results: /checkout and
 * /order-confirmation are noindex, /cart redirects, /my-account is a 404 until
 * Phase 4 (inc/routes.php). Rank Math cannot see the noindex set in code, so it
 * would list them. Content pages (privacy, terms) will be added here in Phase 3.
 */
add_filter(
	'rank_math/sitemap/entry',
	function ( $url, $type, $item ) {
		// Rank Math reads rows straight from the database, so $item is a plain
		// object with post fields, not a WP_Post.
		if ( 'post' === $type && isset( $item->ID, $item->post_type ) && 'page' === $item->post_type
			&& (int) $item->ID !== wc_get_page_id( 'shop' ) ) {
			return false;
		}
		return $url;
	},
	10,
	3
);
