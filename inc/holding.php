<?php
/**
 * The "Opening soon" holding page (ARCHITECTURE.md §12.5 step 3), as the theme
 * shows it. The switch, the preview link and the checkout rule are in Vee Core
 * (vee-core/holding.php); the launch list is vee-core/launch-list.php.
 *
 * While the switch is on, a guest gets the holding page on every storefront URL:
 * HTTP 503 with Retry-After (search engines keep their index and come back),
 * noindex, never cached (the CDN must not hand it to staff or preview visitors, or
 * the store to guests), Rank Math's head removed and the boot JSON reduced to the
 * holding data, so nothing about the store shows in the page source before launch.
 * The policy pages stay readable: the sign-up's consent links the privacy policy.
 * They carry only their own text and `closed: true`, so React shows the policy page
 * alone and every link from it goes back to the server (the holding page): without
 * the flag, React would boot the whole storefront and in-app navigation would open
 * the closed store.
 *
 * Staff add ?vee-holding to any URL to see what guests see.
 */

defined( 'ABSPATH' ) || exit;

const VEE_HOLDING_HEADLINE = 'A moment, just for you. Almost.';
const VEE_HOLDING_TEXT     = 'Vee is a luxury cosmetics house inspired by the quiet beauty of nature. Leave your email and be the first to know when our doors open.';
const VEE_HOLDING_RETRY    = 3600; // seconds; how soon crawlers should look again

/** Whether the store is closed to this visitor (staff can ask to see it as guests do). */
function vee_closed_to_visitor(): bool {
	static $closed = null;
	if ( null !== $closed ) {
		return $closed;
	}
	if ( ! function_exists( 'vee_holding_on' ) || ! vee_holding_on() || is_admin() ) {
		$closed = false;
		return $closed;
	}
	$staff_preview = isset( $_GET['vee-holding'] ) && current_user_can( 'manage_woocommerce' ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only view switch.
	$closed        = $staff_preview || ! vee_sees_store();
	return $closed;
}

/** Whether this request gets the holding page: closed, and not a policy page. */
function vee_holding_request(): bool {
	return vee_closed_to_visitor() && ! is_page( VEE_CONTENT_PAGES );
}

add_action(
	'template_redirect',
	function () {
		if ( ! vee_closed_to_visitor() ) {
			return;
		}
		// A policy page while closed: guests and preview visitors get different
		// pages, so no shared cache may keep either.
		nocache_headers();
		if ( ! vee_holding_request() ) {
			return;
		}
		status_header( 503 );
		header( 'Retry-After: ' . VEE_HOLDING_RETRY );
		header( 'X-Robots-Tag: noindex' );
		nocache_headers(); // no-store, private: see the file comment.
		if ( ! defined( 'DONOTCACHEPAGE' ) ) {
			define( 'DONOTCACHEPAGE', true );
		}
		// Rank Math prints its title, description, canonical, Open Graph and
		// schema through this action; none of it may describe the hidden store.
		// It also took over WordPress's <title> and robots tags, so both come back
		// here: WordPress's title tag (pre_get_document_title below) and our own
		// robots tag (core's wp_robots off, so the page has exactly one).
		remove_all_actions( 'rank_math/head' );
		if ( ! has_action( 'wp_head', '_wp_render_title_tag' ) ) {
			add_action( 'wp_head', '_wp_render_title_tag', 1 );
		}
		remove_action( 'wp_head', 'wp_robots', 1 );
		add_action(
			'wp_head',
			function () {
				echo "<meta name='robots' content='noindex, nofollow'>\n";
			},
			1
		);
	},
	1 // Before the storefront's redirects (5) and WooCommerce's (10).
);

add_filter(
	'pre_get_document_title',
	fn( $title ) => vee_holding_request() ? 'Vee — Opening soon' : $title,
	PHP_INT_MAX // after Rank Math's own title
);

/** The links shown under the sign-up: https profiles only. */
function vee_holding_links(): array {
	$links = array();
	foreach ( array(
		'vee_holding_instagram' => 'Instagram',
		'vee_holding_tiktok'    => 'TikTok',
	) as $option => $label ) {
		$url = (string) get_option( $option, '' );
		if ( str_starts_with( $url, 'https://' ) ) {
			$links[] = array(
				'label' => $label,
				'url'   => $url,
			);
		}
	}
	return $links;
}

// Last, so it replaces whatever else the page would embed (product, landing, promo).
add_filter(
	'vee_boot_data',
	function ( array $data ): array {
		if ( ! vee_closed_to_visitor() ) {
			return $data;
		}
		if ( ! vee_holding_request() ) {
			// A policy page: its text only, nothing about the store.
			return array_filter(
				array(
					'page'     => $data['page'] ?? null,
					'closed'   => true,
					'policies' => $data['policies'] ?? array(),
				),
				fn( $value ) => null !== $value
			);
		}
		return array(
			'holding' => array(
				'headline' => (string) get_option( 'vee_holding_headline', VEE_HOLDING_HEADLINE ),
				'text'     => (string) get_option( 'vee_holding_text', VEE_HOLDING_TEXT ),
				'consent'  => VEE_SIGNUP_CONSENT,
				'links'    => vee_holding_links(),
			),
			// Its footer and the sign-up's privacy link show only published pages.
			'policies' => $data['policies'] ?? array(),
		);
	},
	PHP_INT_MAX
);

function vee_sanitize_checkbox( $value ): string {
	return $value ? '1' : '';
}

function vee_sanitize_https_url( $value ): string {
	$value = trim( (string) $value );
	return str_starts_with( $value, 'https://' ) ? esc_url_raw( $value, array( 'https' ) ) : '';
}

add_action(
	'customize_register',
	function ( WP_Customize_Manager $customize ) {
		$preview = add_query_arg( 'vee-preview', vee_preview_key(), home_url( '/' ) );
		$customize->add_section(
			'vee_opening',
			array(
				'title'       => 'Vee opening soon',
				'priority'    => 31,
				'description' => sprintf(
					'While "Show the holding page" is ticked, visitors see only an "Opening soon" page with a sign-up for the launch email; nobody can order. You (logged in) still see the store; add ?vee-holding to any address to see what visitors see. Sign-ups: WooCommerce → Launch sign-ups.<br><br><strong>Preview link</strong> (opens the store for 30 days on that browser; share it only with people you trust):<br><code style="word-break:break-all">%s</code>',
					esc_html( $preview )
				),
			)
		);

		$fields = array(
			'vee_holding_page'      => array( 'Show the holding page', 'checkbox', '', 'vee_sanitize_checkbox', 'Untick on launch day to open the store.' ),
			'vee_holding_headline'  => array( 'Headline', 'text', VEE_HOLDING_HEADLINE, 'sanitize_text_field', '' ),
			'vee_holding_text'      => array( 'Text', 'textarea', VEE_HOLDING_TEXT, 'sanitize_textarea_field', '' ),
			'vee_holding_instagram' => array( 'Instagram link (optional)', 'url', '', 'vee_sanitize_https_url', 'A full https:// address. Empty hides it.' ),
			'vee_holding_tiktok'    => array( 'TikTok link (optional)', 'url', '', 'vee_sanitize_https_url', 'A full https:// address. Empty hides it.' ),
		);
		foreach ( $fields as $id => list( $label, $type, $default, $sanitize, $description ) ) {
			$customize->add_setting(
				$id,
				array(
					'type'              => 'option', // Vee Core reads the switch whichever theme is active.
					'capability'        => 'manage_woocommerce',
					'default'           => $default,
					'sanitize_callback' => $sanitize,
				)
			);
			$customize->add_control(
				$id,
				array(
					'section'     => 'vee_opening',
					'label'       => $label,
					'type'        => $type,
					'description' => $description,
				)
			);
		}
	}
);
