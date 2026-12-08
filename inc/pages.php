<?php
/**
 * Policy pages (ARCHITECTURE.md §12.5 step 2): privacy policy, terms of sale,
 * delivery and returns. Staff write them in wp-admin as ordinary pages; the theme
 * serves exactly these slugs (inc/routes.php) and embeds the page in the boot JSON
 * (inc/boot.php), and React renders it in the store's layout (src/content/).
 * src/routes.ts lists the same slugs.
 */

defined( 'ABSPATH' ) || exit;

const VEE_CONTENT_PAGES = array( 'privacy-policy', 'terms', 'delivery', 'returns' );

/** Footer order of the policy pages. */
const VEE_POLICY_ORDER = array( 'delivery', 'returns', 'terms', 'privacy-policy' );

/**
 * The policy pages that are published, in footer order: what the storefront may
 * link. Staff take a page off the store by setting it to Draft (a draft answers
 * 404, so a link to it would break); publishing it brings every link back.
 *
 * @return array<int, array{slug: string, title: string}>
 */
function vee_published_policies(): array {
	$policies = array();
	foreach ( VEE_POLICY_ORDER as $slug ) {
		$post = get_page_by_path( $slug, OBJECT, 'page' );
		if ( $post instanceof WP_Post && 'publish' === $post->post_status && '' === $post->post_password ) {
			$policies[] = array(
				'slug'  => $slug,
				'title' => html_entity_decode( get_the_title( $post ), ENT_QUOTES | ENT_HTML5, 'UTF-8' ),
			);
		}
	}
	return $policies;
}

/**
 * The only markup a policy page may send to the storefront. No attribute but a
 * link's href: classes, styles, ids and event handlers are all dropped, and so is
 * every element not listed (scripts, images, iframes, forms). Administrators may
 * type raw HTML in WordPress (the unfiltered_html capability), so this is what
 * keeps a pasted snippet off the storefront. React filters again on its side
 * (src/content/richText.tsx).
 */
function vee_content_allowed_html(): array {
	$plain = array();
	foreach ( array( 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'strong', 'b', 'em', 'i', 'br', 'hr', 'blockquote', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td' ) as $tag ) {
		$plain[ $tag ] = array();
	}
	$plain['a'] = array( 'href' => true );
	return $plain;
}

/** A policy page as the storefront needs it: plain title, reduced HTML, last edit. */
function vee_content_page_data( WP_Post $post ): array {
	// the_content renders blocks and shortcodes the way WordPress would.
	$html = apply_filters( 'the_content', $post->post_content ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- core hook.
	// wp_kses removes a tag it does not allow but keeps the text inside it, which
	// would print a script's or style's code as words. Drop those with their content.
	$html = preg_replace( '#<(script|style|template|noscript|iframe|object|svg|math|textarea|select)\b[^>]*>.*?</\1\s*>#is', '', $html );
	$html = wp_kses( $html, vee_content_allowed_html(), array( 'http', 'https', 'mailto', 'tel' ) );
	// Same element names React keeps, so both filters agree on the result.
	$html = preg_replace(
		array( '#<(/?)h1>#', '#<(/?)h[56]>#', '#<(/?)b>#', '#<(/?)i>#' ),
		array( '<$1h2>', '<$1h4>', '<$1strong>', '<$1em>' ),
		$html
	);
	// Empty paragraphs and blank lines the block editor leaves between blocks.
	$html = trim( preg_replace( array( '#<p>\s*</p>#', "#\n{2,}#" ), array( '', "\n" ), $html ) );

	return array(
		'slug'     => $post->post_name,
		'title'    => html_entity_decode( get_the_title( $post ), ENT_QUOTES | ENT_HTML5, 'UTF-8' ),
		'html'     => $html,
		'modified' => get_post_modified_time( 'Y-m-d', false, $post ),
	);
}

add_filter(
	'vee_boot_data',
	function ( array $data ): array {
		$data['policies'] = vee_published_policies();
		if ( is_page( VEE_CONTENT_PAGES ) ) {
			$post = get_queried_object();
			if ( $post instanceof WP_Post ) {
				$data['page'] = vee_content_page_data( $post );
			}
		}
		return $data;
	}
);
