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
 * client. proxy_support stays off until we know which IP header Hostinger's CDN sets.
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