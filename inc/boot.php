<?php
/**
 * Boot JSON (ARCHITECTURE.md D2): public data for the current URL, embedded in the
 * page so React's first render needs no API round trip (risk R5, PHP latency).
 *
 * The page is cached HTML shared by every visitor, so the boot JSON holds only
 * public catalog data: never nonces, carts or anything about the visitor.
 * React reads it in src/boot.ts and falls back to the API when it is missing.
 */

defined( 'ABSPATH' ) || exit;

/**
 * A Store API GET answered inside this request, as the same data the browser would
 * receive over HTTP. Null on any error, so a page never fails because of it.
 */
function vee_store_api_get( string $route, array $query = array() ): ?array {
	$request = new WP_REST_Request( 'GET', $route );
	$request->set_query_params( $query );
	$response = rest_do_request( $request );
	if ( $response->is_error() || 200 !== $response->get_status() ) {
		return null;
	}
	$data = rest_get_server()->response_to_data( $response, false );
	return is_array( $data ) ? $data : null;
}

function vee_boot_data(): array {
	$data = array();
	if ( is_product() ) {
		$product = vee_store_api_get( '/wc/store/v1/products/' . get_queried_object_id() );
		if ( $product ) {
			$data['product'] = $product;
			// A variable product's variations (price, stock, image each), so the
			// options work on first paint. Same request React makes otherwise.
			if ( 'variable' === ( $product['type'] ?? '' ) ) {
				$variations = vee_store_api_get(
					'/wc/store/v1/products',
					array(
						'type'     => 'variation',
						'parent'   => array( (int) $product['id'] ),
						'per_page' => 100,
					)
				);
				if ( null !== $variations ) {
					$data['variations'] = $variations;
				}
			}
		}
	}
	/**
	 * Filters the boot JSON. Add only public data: this page may be cached.
	 *
	 * @param array $data Boot data keyed by purpose.
	 */
	return apply_filters( 'vee_boot_data', $data );
}

add_action(
	'wp_head',
	function () {
		// JSON_HEX_TAG writes < and > as \u003C / \u003E, so no value can close the
		// <script> element early; JSON.parse restores them.
		$json = wp_json_encode( (object) vee_boot_data(), JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE );
		printf( '<script type="application/json" id="vee-boot">%s</script>' . "\n", $json ? $json : '{}' ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- JSON with HTML-significant characters hex-escaped.
	},
	1
);
