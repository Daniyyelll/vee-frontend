<?php
/**
 * "Opening soon" (ARCHITECTURE.md §12.5 step 3): the switch, who may see the store
 * while it is on, and the rule that nobody else can order.
 *
 * The switch is the option `vee_holding_page` ("1" = on), set in wp-admin under
 * Appearance → Customize → Vee opening soon (theme inc/holding.php). It lives in Vee
 * Core, not the theme, because the checkout rule below must hold whichever theme is
 * active. The theme renders the holding page itself.
 *
 * Who sees the real store while it is on:
 * - staff (manage_woocommerce), on pages: WordPress knows them from their login
 *   cookie. (REST requests without a wp_rest nonce run as a guest, so staff place
 *   test orders through the preview link like anyone else.)
 * - anyone holding the preview link `/?vee-preview=<key>`, which sets an HttpOnly
 *   cookie for 30 days. Changing the key (Customize) locks every old link out.
 */

defined( 'ABSPATH' ) || exit;

const VEE_PREVIEW_COOKIE = 'vee_preview';
const VEE_PREVIEW_DAYS   = 30;

function vee_holding_on(): bool {
	return '1' === (string) get_option( 'vee_holding_page', '' );
}

/** The preview key, created the first time anyone needs it. */
function vee_preview_key(): string {
	$key = (string) get_option( 'vee_preview_key', '' );
	if ( strlen( $key ) < 24 ) {
		$key = wp_generate_password( 32, false, false );
		update_option( 'vee_preview_key', $key, true );
	}
	return $key;
}

function vee_has_preview_cookie(): bool {
	$cookie = isset( $_COOKIE[ VEE_PREVIEW_COOKIE ] ) ? sanitize_text_field( wp_unslash( $_COOKIE[ VEE_PREVIEW_COOKIE ] ) ) : '';
	return '' !== $cookie && hash_equals( vee_preview_key(), $cookie );
}

/** Whether this request may use the real store. Always true while the store is open. */
function vee_sees_store(): bool {
	return ! vee_holding_on() || vee_has_preview_cookie() || current_user_can( 'manage_woocommerce' );
}

/*
 * The preview link: a correct key sets the cookie and redirects to the same URL
 * without the key, so it does not stay in the address bar, history or a shared
 * screenshot. A wrong key does nothing (the visitor sees the holding page).
 */
add_action(
	'init',
	function () {
		if ( ! isset( $_GET['vee-preview'] ) || is_admin() || wp_doing_ajax() ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- a shared link, checked against the key.
			return;
		}
		$given = sanitize_text_field( wp_unslash( $_GET['vee-preview'] ) ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		if ( ! vee_holding_on() || ! hash_equals( vee_preview_key(), $given ) ) {
			return;
		}
		setcookie(
			VEE_PREVIEW_COOKIE,
			$given,
			array(
				'expires'  => time() + VEE_PREVIEW_DAYS * DAY_IN_SECONDS,
				'path'     => COOKIEPATH ? COOKIEPATH : '/',
				'secure'   => is_ssl(),
				'httponly' => true,
				'samesite' => 'Lax',
			)
		);
		nocache_headers();
		wp_safe_redirect( remove_query_arg( 'vee-preview' ), 302 );
		exit;
	},
	1
);

/** REST routes an anonymous visitor may use while the store is closed. */
const VEE_CLOSED_REST_ROUTES = '#^/vee/v1/launch-signups/?$#';

/*
 * While the store is closed, the REST API answers anonymous visitors only the launch
 * list sign-up. The storefront hides the store from guests, but the Store API and
 * WordPress's own REST API are public: without this, anyone could read the catalog,
 * prices and product photos (/wc/store/v1/products, /wp/v2/product, /wp/v2/media,
 * /wp/v2/search) or order through the Store API before launch. An allow-list, so a
 * plugin's new public route cannot slip through either.
 *
 * Staff and preview visitors are not affected (vee_sees_store). Logged-in users
 * (wp-admin sends a REST nonce, so WordPress knows them) keep the REST API, which
 * the block editor needs; only ordering stays closed to them unless they are staff.
 * Requests without that nonce run as anonymous, even from a logged-in browser.
 */
add_filter(
	'rest_pre_dispatch',
	function ( $result, $server, WP_REST_Request $request ) {
		if ( null !== $result || vee_sees_store() ) {
			return $result;
		}
		if ( 0 === get_current_user_id() && ! preg_match( VEE_CLOSED_REST_ROUTES, $request->get_route() ) ) {
			return new WP_Error( 'vee_store_closed', 'Vee is not open yet.', array( 'status' => 503 ) );
		}
		if ( 'POST' !== $request->get_method() ) {
			return $result;
		}
		$paths = array( $request->get_route() );
		if ( preg_match( '#^/wc/store(/v\d+)?/batch/?$#', $request->get_route() ) ) {
			foreach ( (array) $request->get_param( 'requests' ) as $sub ) {
				$paths[] = is_array( $sub ) ? (string) ( $sub['path'] ?? '' ) : '';
			}
		}
		foreach ( $paths as $path ) {
			if ( preg_match( '#^/wc/store(/v\d+)?/checkout#', $path ) ) {
				return new WP_Error( 'vee_store_closed', 'Vee is not open yet.', array( 'status' => 503 ) );
			}
		}
		return $result;
	},
	10,
	3
);

// WooCommerce's classic checkout (wc-ajax=checkout) is not used by the storefront,
// but it exists; it turns this exception into a checkout error.
add_action(
	'woocommerce_before_checkout_process',
	function () {
		if ( ! vee_sees_store() ) {
			throw new Exception( 'Vee is not open yet.' );
		}
	}
);
