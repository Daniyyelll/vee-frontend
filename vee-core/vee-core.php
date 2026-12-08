<?php
/**
 * Plugin Name: Vee Core
 * Description: Store rules the Vee storefront depends on. Must-use, so it cannot be
 *              deactivated from wp-admin by accident (ARCHITECTURE.md D11).
 * Version: 0.0.1
 */

defined( 'ABSPATH' ) || exit;

/*
 * Egypt is absent from WooCommerce core's country-locale table, so it inherits the
 * global default where the postcode is required. Egyptian addresses do not use
 * postcodes. Shape mirrors core's own 'AE' entry.
 *
 * The storefront collects one full-name field: the first word becomes first_name and
 * the rest last_name, which is empty for a one-word name. Store API checkout reads
 * required address fields from this locale (OrderController::validate_address_fields),
 * so last_name must not be required for EG.
 */
add_filter(
	'woocommerce_get_country_locale',
	function ( $locale ) {
		$locale['EG']['postcode']  = array(
			'required' => false,
			'hidden'   => true,
		);
		$locale['EG']['last_name'] = array(
			'required' => false,
		);
		return $locale;
	}
);

/*
 * Store API rate limiting is off by default. Limit POSTs (cart and checkout) per
 * client. proxy_support stays off: Hostinger's CDN passes the real client address in
 * REMOTE_ADDR (Phase 2 gate), and trusting a forwarded header would be spoofable.
 */
add_filter(
	'woocommerce_store_api_rate_limit_options',
	function () {
		return array(
			'enabled'       => true,
			'proxy_support' => false,
			'limit'         => 25,
			'seconds'       => 10,
		);
	}
);

/*
 * WooCommerce's "Coming soon" mode must never run under the Vee theme. The theme still
 * renders the storefront, so the page looks fine, but WooCommerce marks store pages
 * `Cache-Control: max-age=60` (Hostinger's CDN then caches them) and enqueues its own
 * front-end assets. On staging the option turned itself back on after it had been set
 * to "no" (ARCHITECTURE.md §12.4 step 6), so it is pinned here rather than trusted to
 * the database. Keeping a site private is done another way (docs/SITE_SETTINGS.md).
 */
add_filter( 'pre_option_woocommerce_coming_soon', fn() => 'no' );

// "Opening soon": the switch, the preview link and the checkout rule; the launch list.
require_once __DIR__ . '/holding.php';
require_once __DIR__ . '/launch-list.php';

// Variation swatches set in wp-admin, handed to the storefront.
require_once __DIR__ . '/swatches.php';
