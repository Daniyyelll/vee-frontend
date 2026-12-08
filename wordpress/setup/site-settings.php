<?php
/**
 * Applies the database settings the storefront depends on (docs/SITE_SETTINGS.md).
 *
 *   wp eval-file site-settings.php staging      # staging: noindex + test catalog
 *   wp eval-file site-settings.php production   # production: indexable, no test data
 *
 * Safe to run again: each line reports "set" or "ok" (already right), and nothing that
 * exists is created twice. It never touches the theme, plugins or users. Run it after
 * WooCommerce and Rank Math are active and the theme is deployed.
 */

defined( 'ABSPATH' ) || exit;

$vee_target = $args[0] ?? '';
if ( ! in_array( $vee_target, array( 'staging', 'production' ), true ) ) {
	WP_CLI::error( 'Say which site this is: wp eval-file site-settings.php staging|production' );
}
if ( ! class_exists( 'WooCommerce' ) ) {
	WP_CLI::error( 'WooCommerce is not active. Activate it first, then run this again.' );
}
// This rewrites store-wide settings (currency, shipping, pages). One hosting plan can
// hold several WordPress sites, so refuse to touch any site that isn't a Vee site.
if ( 'vee' !== get_stylesheet() ) {
	WP_CLI::error( sprintf( 'This site (%s) runs the "%s" theme, not Vee Shell. Nothing was changed. Check you are in the right site folder; on a new Vee site, activate Vee Shell first.', home_url(), get_stylesheet() ) );
}

/** Prints one result line. */
function vee_report( string $what, bool $changed ): void {
	WP_CLI::log( sprintf( '%-4s %s', $changed ? 'set' : 'ok', $what ) );
}

/** Updates an option when it differs. */
function vee_option( string $name, $value ): void {
	$changed = get_option( $name ) !== $value;
	if ( $changed ) {
		update_option( $name, $value );
	}
	vee_report( "$name = " . wp_json_encode( $value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ), $changed );
}

// Site identity and indexing.
vee_option( 'blogname', 'Vee' );
vee_option( 'blogdescription', 'A moment, just for you.' );
vee_option( 'blog_public', 'staging' === $vee_target ? '0' : '1' );

// WooCommerce: Egypt only, EGP, guest COD, no assumed location (ARCHITECTURE.md D7).
vee_option( 'woocommerce_default_country', 'EG:EGC' );
vee_option( 'woocommerce_currency', 'EGP' );
vee_option( 'woocommerce_allowed_countries', 'specific' );
vee_option( 'woocommerce_specific_allowed_countries', array( 'EG' ) );
vee_option( 'woocommerce_ship_to_countries', '' );
vee_option( 'woocommerce_default_customer_address', '' );
vee_option( 'woocommerce_shipping_cost_requires_address', 'yes' );
vee_option( 'woocommerce_calc_taxes', 'no' );
vee_option( 'woocommerce_enable_guest_checkout', 'yes' );
vee_option( 'woocommerce_coming_soon', 'no' ); // "coming soon" replaces the storefront

$vee_cod = get_option( 'woocommerce_cod_settings', array() );
$vee_cod = is_array( $vee_cod ) ? $vee_cod : array();
$vee_changed = 'yes' !== ( $vee_cod['enabled'] ?? '' );
if ( $vee_changed ) {
	$vee_cod['enabled'] = 'yes';
	update_option( 'woocommerce_cod_settings', $vee_cod );
}
vee_report( 'Cash on delivery enabled', $vee_changed );

// Shipping: one zone, Cairo + Giza, flat 80.00; the catch-all zone has no method.
$vee_zone = null;
foreach ( WC_Shipping_Zones::get_zones() as $vee_row ) {
	if ( 'Greater Cairo' === $vee_row['zone_name'] ) {
		$vee_zone = new WC_Shipping_Zone( $vee_row['id'] );
	}
}
$vee_changed = false;
if ( ! $vee_zone ) {
	$vee_zone = new WC_Shipping_Zone();
	$vee_zone->set_zone_name( 'Greater Cairo' );
	$vee_zone->set_zone_order( 0 );
	$vee_changed = true;
}
$vee_codes = array_map( fn( $location ) => $location->code, $vee_zone->get_zone_locations() );
sort( $vee_codes );
if ( array( 'EG:EGC', 'EG:EGGZ' ) !== $vee_codes ) {
	$vee_zone->set_locations(
		array(
			array(
				'code' => 'EG:EGC',
				'type' => 'state',
			),
			array(
				'code' => 'EG:EGGZ',
				'type' => 'state',
			),
		)
	);
	$vee_changed = true;
}
$vee_zone->save();
vee_report( 'Shipping zone "Greater Cairo" = Cairo + Giza', $vee_changed );

$vee_rate = null;
foreach ( $vee_zone->get_shipping_methods() as $vee_method ) {
	if ( 'flat_rate' === $vee_method->id ) {
		$vee_rate = $vee_method;
	}
}
$vee_instance = $vee_rate ? $vee_rate->instance_id : $vee_zone->add_shipping_method( 'flat_rate' );
$vee_key      = "woocommerce_flat_rate_{$vee_instance}_settings";
$vee_settings = get_option( $vee_key, array() );
$vee_settings = is_array( $vee_settings ) ? $vee_settings : array();
$vee_wanted   = array(
	'title'      => 'Delivery - Greater Cairo',
	'tax_status' => 'none',
	'cost'       => '80',
);
$vee_changed  = ! $vee_rate || array_intersect_key( $vee_settings, $vee_wanted ) != $vee_wanted; // phpcs:ignore Universal.Operators.StrictComparisons.LooseNotEqual -- key order may differ
if ( $vee_changed ) {
	update_option( $vee_key, array_merge( $vee_settings, $vee_wanted ) );
}
vee_report( 'Flat rate "Delivery - Greater Cairo" = 80', $vee_changed );

$vee_catch_all = count( ( new WC_Shipping_Zone( 0 ) )->get_shipping_methods() );
if ( $vee_catch_all ) {
	WP_CLI::warning( "The catch-all zone has $vee_catch_all shipping method(s); remove them in WooCommerce → Settings → Shipping, or orders outside Cairo and Giza go through." );
} else {
	vee_report( 'Catch-all zone has no shipping method', false );
}

// URLs: no trailing slash, /products/{slug}, /collection/{slug} (ARCHITECTURE.md §12.4).
global $wp_rewrite;
$vee_changed = '/%postname%' !== get_option( 'permalink_structure' );
if ( $vee_changed ) {
	$wp_rewrite->set_permalink_structure( '/%postname%' );
}
vee_report( 'Permalinks = /%postname%', $vee_changed );

$vee_links   = (array) get_option( 'woocommerce_permalinks', array() );
$vee_changed = '/products' !== ( $vee_links['product_base'] ?? '' ) || 'collection' !== ( $vee_links['category_base'] ?? '' );
if ( $vee_changed ) {
	$vee_links['product_base']  = '/products';
	$vee_links['category_base'] = 'collection';
	update_option( 'woocommerce_permalinks', $vee_links );
}
vee_report( 'Product base /products, category base collection', $vee_changed );

$vee_shop_id = wc_get_page_id( 'shop' );
if ( $vee_shop_id > 0 ) {
	$vee_changed = 'collection' !== get_post_field( 'post_name', $vee_shop_id ) || 'The collection' !== get_post_field( 'post_title', $vee_shop_id );
	if ( $vee_changed ) {
		wp_update_post(
			array(
				'ID'         => $vee_shop_id,
				'post_name'  => 'collection',
				'post_title' => 'The collection',
			)
		);
	}
	vee_report( 'Shop page = /collection, "The collection"', $vee_changed );
} else {
	WP_CLI::warning( 'WooCommerce has no Shop page. Run: wp wc tool run install_pages --user=<admin>, then this again.' );
}

$vee_confirmation = get_page_by_path( 'order-confirmation' );
$vee_changed      = ! $vee_confirmation || 'publish' !== $vee_confirmation->post_status;
if ( ! $vee_confirmation ) {
	wp_insert_post(
		array(
			'post_type'   => 'page',
			'post_status' => 'publish',
			'post_title'  => 'Order confirmation',
			'post_name'   => 'order-confirmation',
		)
	);
} elseif ( $vee_changed ) {
	wp_publish_post( $vee_confirmation );
}
vee_report( 'Page /order-confirmation published', $vee_changed );

// Policy pages (ARCHITECTURE.md §12.5 step 2). Created from the drafts in the theme
// only when missing, published or as a draft as the drafts file says; an existing
// page is the owner's: its text and whether it is published are never changed
// (staff take a page off the store by setting it to Draft). The one exception is
// WordPress's own privacy page while it still holds core's "Suggested text:" guide,
// which was never meant to be published: its text is replaced, its status kept.
$vee_drafts_file = get_theme_file_path( 'setup/policy-drafts.php' );
$vee_drafts      = is_readable( $vee_drafts_file ) ? require $vee_drafts_file : null;
if ( ! is_array( $vee_drafts ) ) {
	WP_CLI::warning( "Policy drafts not found at $vee_drafts_file (theme not deployed yet?). Policy pages not created." );
} else {
	foreach ( $vee_drafts as $vee_slug => $vee_draft ) {
		list( $vee_title, $vee_content ) = $vee_draft;
		$vee_live = (bool) ( $vee_draft[2] ?? true );
		$vee_page = get_page_by_path( $vee_slug, OBJECT, 'page' );
		if ( ! $vee_page ) {
			wp_insert_post(
				array(
					'post_type'    => 'page',
					'post_status'  => $vee_live ? 'publish' : 'draft',
					'post_title'   => $vee_title,
					'post_name'    => $vee_slug,
					'post_content' => $vee_content,
				)
			);
			vee_report( "Policy page /$vee_slug created from the draft" . ( $vee_live ? ' (published)' : ' (as a draft: publish it in wp-admin when ready)' ), true );
			continue;
		}
		$vee_core_guide = str_contains( $vee_page->post_content, 'privacy-policy-tutorial' );
		if ( $vee_core_guide ) {
			wp_update_post(
				array(
					'ID'           => $vee_page->ID,
					'post_title'   => $vee_title,
					'post_content' => $vee_content,
				)
			);
		}
		$vee_state = 'publish' === $vee_page->post_status ? 'published' : 'not published (' . $vee_page->post_status . '): the store does not link it';
		vee_report( "Policy page /$vee_slug exists, $vee_state" . ( $vee_core_guide ? "; WordPress's privacy guide replaced by the draft" : '' ), $vee_core_guide );
	}

	// WordPress and WooCommerce link these pages in their own screens and emails.
	$vee_privacy = get_page_by_path( 'privacy-policy', OBJECT, 'page' );
	$vee_terms   = get_page_by_path( 'terms', OBJECT, 'page' );
	if ( $vee_privacy ) {
		vee_option( 'wp_page_for_privacy_policy', (string) $vee_privacy->ID );
	}
	if ( $vee_terms ) {
		vee_option( 'woocommerce_terms_page_id', (string) $vee_terms->ID );
	}

	// WooCommerce's "Refund and Returns Policy" draft would be a second returns page
	// to keep in step with /returns. To the bin (restorable) while it is a draft.
	$vee_wc_returns = get_page_by_path( 'refund_returns', OBJECT, 'page' );
	$vee_changed    = $vee_wc_returns && 'draft' === $vee_wc_returns->post_status;
	if ( $vee_changed ) {
		wp_trash_post( $vee_wc_returns->ID );
	}
	vee_report( 'WooCommerce draft "Refund and Returns Policy" in the bin (Vee uses /returns)', $vee_changed );
}

// "Opening soon" (ARCHITECTURE.md §12.5 step 3): production starts closed, from its
// first minute. Only when the switch was never set, so running this again after
// launch never closes the store; after that only Customize changes it.
if ( 'production' === $vee_target ) {
	$vee_changed = false === get_option( 'vee_holding_page' );
	if ( $vee_changed ) {
		update_option( 'vee_holding_page', '1' );
	}
	vee_report( 'Holding page ' . ( vee_holding_on() ? 'ON' : 'off' ) . ( $vee_changed ? ' (first run: production starts closed)' : ' (as set in Customize)' ), $vee_changed );
}

// WordPress's sample content: dead URLs otherwise.
foreach ( array( 'hello-world' => 'post', 'sample-page' => 'page' ) as $vee_slug => $vee_type ) {
	$vee_sample = get_page_by_path( $vee_slug, OBJECT, $vee_type );
	if ( $vee_sample ) {
		wp_delete_post( $vee_sample->ID, true );
	}
	vee_report( "Sample $vee_type \"$vee_slug\" deleted", (bool) $vee_sample );
}

// Rank Math: titles like React's, sitemap of storefront URLs only (§12.4 step 4c).
$vee_titles  = get_option( 'rank-math-options-titles' );
$vee_sitemap = get_option( 'rank-math-options-sitemap' );
if ( is_array( $vee_titles ) && is_array( $vee_sitemap ) ) {
	// Rank Math prints nothing on the front end (no SEO head, no sitemap) until its
	// first screen is answered: connect an account, or skip. Both set this flag
	// (Conditional::is_invalid_registration() in Rank Math 1.0.283).
	vee_option( 'rank_math_registration_skip', '1' );
	$vee_wanted  = array(
		'title_separator'                => '—',
		'homepage_title'                 => '%sitename% %sep% %sitedesc%',
		'homepage_description'           => 'Explore Vee, a luxury cosmetics storefront inspired by the quiet beauty of nature.',
		'pt_product_archive_title'       => 'The collection %sep% %sitename%',
		'pt_product_archive_description' => 'Discover the Vee collection.',
	);
	$vee_changed = array_intersect_key( $vee_titles, $vee_wanted ) != $vee_wanted; // phpcs:ignore Universal.Operators.StrictComparisons.LooseNotEqual
	if ( $vee_changed ) {
		update_option( 'rank-math-options-titles', array_merge( $vee_titles, $vee_wanted ) );
	}
	vee_report( 'Rank Math titles and descriptions', $vee_changed );

	$vee_wanted  = array(
		'pt_post_sitemap'         => 'off',
		'pt_page_sitemap'         => 'on',
		'pt_product_sitemap'      => 'on',
		'tax_category_sitemap'    => 'off',
		'tax_product_cat_sitemap' => 'on',
	);
	$vee_changed = array_intersect_key( $vee_sitemap, $vee_wanted ) != $vee_wanted; // phpcs:ignore Universal.Operators.StrictComparisons.LooseNotEqual
	if ( $vee_changed ) {
		update_option( 'rank-math-options-sitemap', array_merge( $vee_sitemap, $vee_wanted ) );
	}
	vee_report( 'Rank Math sitemap: storefront types only', $vee_changed );
	if ( class_exists( '\RankMath\Sitemap\Cache' ) ) {
		\RankMath\Sitemap\Cache::invalidate_storage();
	}
} else {
	WP_CLI::warning( 'Rank Math options not found. Activate Rank Math SEO (and open it once in wp-admin), then run this again.' );
}

// Staging only: the site has no password (a password stops the CDN and LiteSpeed from
// caching, so staging would not behave like production; ARCHITECTURE.md §12.4 step 6).
// Instead: a banner every visitor sees, no email to whoever places an order, and the
// test category and product below.
if ( 'staging' === $vee_target ) {
	$vee_mods    = get_option( 'theme_mods_vee', array() );
	$vee_mods    = is_array( $vee_mods ) ? $vee_mods : array();
	$vee_changed = '' === (string) ( $vee_mods['vee_promo_text'] ?? '' );
	if ( $vee_changed ) {
		// Same shape as Appearance → Customize → Vee landing page → Promo message.
		$vee_mods['vee_promo_text'] = 'STAGING: a test store. Orders are not real and nothing ships.';
		$vee_mods['vee_promo_link'] = '';
		update_option( 'theme_mods_vee', $vee_mods );
	}
	vee_report( 'Staging banner (promo bar): "' . $vee_mods['vee_promo_text'] . '"', $vee_changed );

	// Customer emails off: a stranger's test order must not email them from Vee.
	// Staff emails (new order to the admin address) stay on.
	$vee_off = array();
	foreach ( WC()->mailer()->get_emails() as $vee_email ) {
		if ( ! $vee_email->is_customer_email() || $vee_email->is_manual() ) {
			continue;
		}
		$vee_key      = "woocommerce_{$vee_email->id}_settings";
		$vee_settings = get_option( $vee_key, array() );
		$vee_settings = is_array( $vee_settings ) ? $vee_settings : array();
		if ( 'no' !== ( $vee_settings['enabled'] ?? '' ) ) {
			$vee_settings['enabled'] = 'no';
			update_option( $vee_key, $vee_settings );
			$vee_off[] = $vee_email->id;
		}
	}
	vee_report( 'Customer emails off' . ( $vee_off ? ' (' . implode( ', ', $vee_off ) . ')' : '' ), (bool) $vee_off );

	$vee_term    = get_term_by( 'slug', 'lip-care', 'product_cat' );
	$vee_changed = ! $vee_term;
	if ( $vee_changed ) {
		$vee_term = get_term( wp_insert_term( 'Lip Care', 'product_cat', array( 'slug' => 'lip-care' ) )['term_id'], 'product_cat' );
	}
	vee_report( 'Test category "Lip Care" (/collection/lip-care)', $vee_changed );

	$vee_product_id = wc_get_product_id_by_sku( 'VEE-TEST-LIP-BALM' );
	$vee_existing   = get_page_by_path( 'lip-balm', OBJECT, 'product' );
	if ( ! $vee_product_id && $vee_existing ) {
		$vee_product_id = $vee_existing->ID;
	}
	$vee_changed = ! $vee_product_id;
	if ( $vee_changed ) {
		$vee_product = new WC_Product_Simple();
		$vee_product->set_name( 'Lip Balm' );
		$vee_product->set_slug( 'lip-balm' );
		$vee_product->set_sku( 'VEE-TEST-LIP-BALM' );
		$vee_product->set_regular_price( '170' );
		$vee_product->set_manage_stock( true );
		$vee_product->set_stock_quantity( 20 );
		$vee_product->set_category_ids( array( $vee_term->term_id ) );
		$vee_product->set_status( 'publish' );

		$vee_photo = get_theme_root() . '/vee/dist/images/lip-balm.png';
		if ( is_readable( $vee_photo ) ) {
			require_once ABSPATH . 'wp-admin/includes/file.php';
			require_once ABSPATH . 'wp-admin/includes/media.php';
			require_once ABSPATH . 'wp-admin/includes/image.php';
			$vee_tmp = wp_tempnam( 'lip-balm.png' );
			copy( $vee_photo, $vee_tmp );
			$vee_image = media_handle_sideload(
				array(
					'name'     => 'lip-balm.png',
					'tmp_name' => $vee_tmp,
				),
				0,
				'Lip Balm'
			);
			if ( is_wp_error( $vee_image ) ) {
				WP_CLI::warning( 'Photo not imported: ' . $vee_image->get_error_message() );
			} else {
				$vee_product->set_image_id( $vee_image );
			}
		} else {
			WP_CLI::warning( "Photo not found at $vee_photo (theme not deployed yet?). The product is created without one." );
		}
		$vee_product_id = $vee_product->save();
	}
	vee_report( 'Test product "Lip Balm" (/products/lip-balm)', $vee_changed );
}

flush_rewrite_rules( false );

// What the storefront needs from code, for the record.
$vee_locale = WC()->countries->get_country_locale()['EG']['postcode']['required'] ?? true;
WP_CLI::log( '' );
WP_CLI::log( 'Checks:' );
WP_CLI::log( '  Vee Core loaded (EG postcode optional): ' . ( false === $vee_locale ? 'yes' : 'NO - upload the loader / deploy the theme' ) );
WP_CLI::log( '  Active theme: ' . get_stylesheet() );
if ( function_exists( 'vee_holding_on' ) ) {
	WP_CLI::log( '  Holding page: ' . ( vee_holding_on() ? 'ON. Preview link: ' . add_query_arg( 'vee-preview', vee_preview_key(), home_url( '/' ) ) : 'off (store open)' ) );
}
// WordPress only raises PHP's memory limit to WP_MEMORY_LIMIT, never lowers it, and the
// CLI runs with its own php.ini. The limit web requests get is in WooCommerce → Status.
WP_CLI::log( '  WP_MEMORY_LIMIT: ' . WP_MEMORY_LIMIT . ' (a floor; web requests: WooCommerce → Status → WP memory limit, needs ≥ 256 MB)' );
WP_CLI::success( "Settings applied for $vee_target." );
