<?php
/**
 * Landing images and the promo message, edited in wp-admin under
 * Appearance → Customize → "Vee landing page" (ARCHITECTURE.md §12.4, step 4).
 *
 * Values are theme settings; they reach React through the page's boot JSON
 * (inc/boot.php), so no API endpoint is needed. Every value is public by nature
 * (it is shown to every visitor), which is what makes it safe to embed in cached
 * HTML. Empty or deleted values fall back to the bundled images in the build.
 */

defined( 'ABSPATH' ) || exit;

const VEE_LANDING_SLOTS = array(
	'hero'   => 'Hero image (top of the landing page)',
	'ritual' => 'Ritual image (lower on the landing page)',
);

// Which part of a photo stays in view when the layout crops it: object-position %.
const VEE_IMAGE_FOCUS = array(
	'center' => array( 50, 50 ),
	'top'    => array( 50, 20 ),
	'bottom' => array( 50, 80 ),
	'left'   => array( 25, 50 ),
	'right'  => array( 75, 50 ),
);

const VEE_DEFAULT_CAPTION = 'Visual concept. Products shown are illustrative.';
const VEE_PROMO_MAX_LENGTH = 140;

function vee_sanitize_promo_text( $value ): string {
	return mb_substr( sanitize_text_field( (string) $value ), 0, VEE_PROMO_MAX_LENGTH );
}

/**
 * A same-site path ("/collection/lip-care") or an http(s) URL; anything else
 * (javascript:, //other-host, data:) is dropped.
 */
function vee_sanitize_promo_link( $value ): string {
	$value = trim( (string) $value );
	if ( '' === $value ) {
		return '';
	}
	if ( preg_match( '#^/(?!/)#', $value ) ) {
		return esc_url_raw( $value );
	}
	if ( preg_match( '#^https?://#i', $value ) ) {
		return esc_url_raw( $value, array( 'http', 'https' ) );
	}
	return '';
}

function vee_sanitize_focus( $value ): string {
	return isset( VEE_IMAGE_FOCUS[ $value ] ) ? (string) $value : 'center';
}

add_action(
	'customize_register',
	function ( WP_Customize_Manager $customize ) {
		$customize->add_section(
			'vee_landing',
			array(
				'title'       => 'Vee landing page',
				'priority'    => 30,
				'description' => 'Changes show on the site after you press Publish. If the page looks unchanged, clear the page cache.',
			)
		);

		$customize->add_setting(
			'vee_promo_text',
			array(
				'default'           => '',
				'sanitize_callback' => 'vee_sanitize_promo_text',
			)
		);
		$customize->add_control(
			'vee_promo_text',
			array(
				'section'     => 'vee_landing',
				'label'       => 'Promo message',
				'description' => sprintf( 'Shown in a bar across the top of every page. Leave empty to hide the bar. Up to %d characters.', VEE_PROMO_MAX_LENGTH ),
				'type'        => 'text',
			)
		);

		$customize->add_setting(
			'vee_promo_link',
			array(
				'default'           => '',
				'sanitize_callback' => 'vee_sanitize_promo_link',
			)
		);
		$customize->add_control(
			'vee_promo_link',
			array(
				'section'     => 'vee_landing',
				'label'       => 'Promo link (optional)',
				'description' => 'A page on this site, such as /collection/lip-care, or a full https:// address.',
				'type'        => 'text',
			)
		);

		foreach ( VEE_LANDING_SLOTS as $slot => $label ) {
			$customize->add_setting(
				"vee_{$slot}_image",
				array(
					'default'           => 0,
					'sanitize_callback' => 'absint',
				)
			);
			$customize->add_control(
				new WP_Customize_Media_Control(
					$customize,
					"vee_{$slot}_image",
					array(
						'section'     => 'vee_landing',
						'label'       => $label,
						'description' => 'Remove it to show the bundled image again.',
						'mime_type'   => 'image',
					)
				)
			);

			$customize->add_setting(
				"vee_{$slot}_alt",
				array(
					'default'           => '',
					'sanitize_callback' => 'sanitize_text_field',
				)
			);
			$customize->add_control(
				"vee_{$slot}_alt",
				array(
					'section'     => 'vee_landing',
					'label'       => 'Image description',
					'description' => 'What the photo shows, for people using screen readers. Empty uses the Media Library "Alternative Text".',
					'type'        => 'text',
				)
			);

			$customize->add_setting(
				"vee_{$slot}_focus",
				array(
					'default'           => 'center',
					'sanitize_callback' => 'vee_sanitize_focus',
				)
			);
			$customize->add_control(
				"vee_{$slot}_focus",
				array(
					'section' => 'vee_landing',
					'label'   => 'Keep in view when cropped',
					'type'    => 'select',
					'choices' => array(
						'center' => 'Centre',
						'top'    => 'Top',
						'bottom' => 'Bottom',
						'left'   => 'Left',
						'right'  => 'Right',
					),
				)
			);
		}

		$customize->add_setting(
			'vee_landing_caption',
			array(
				'default'           => VEE_DEFAULT_CAPTION,
				'sanitize_callback' => 'sanitize_text_field',
			)
		);
		$customize->add_control(
			'vee_landing_caption',
			array(
				'section'     => 'vee_landing',
				'label'       => 'Image caption',
				'description' => 'Small text under both images. Leave empty to hide it, for example once the photos are real products.',
				'type'        => 'text',
			)
		);
	}
);

/**
 * The landing settings for React: a slot appears only when it has an image that
 * still exists, so a deleted photo falls back to the bundled one.
 */
function vee_landing_data(): array {
	$landing = array(
		'caption' => (string) get_theme_mod( 'vee_landing_caption', VEE_DEFAULT_CAPTION ),
	);
	foreach ( array_keys( VEE_LANDING_SLOTS ) as $slot ) {
		$id  = absint( get_theme_mod( "vee_{$slot}_image", 0 ) );
		$url = $id ? wp_get_attachment_image_url( $id, 'large' ) : false;
		if ( ! $url ) {
			continue;
		}
		$alt = (string) get_theme_mod( "vee_{$slot}_alt", '' );
		if ( '' === $alt ) {
			$alt = (string) get_post_meta( $id, '_wp_attachment_image_alt', true );
		}
		list( $focal_x, $focal_y ) = VEE_IMAGE_FOCUS[ vee_sanitize_focus( get_theme_mod( "vee_{$slot}_focus", 'center' ) ) ];
		$landing[ $slot ]          = array(
			'imageUrl' => $url,
			'srcSet'   => (string) wp_get_attachment_image_srcset( $id, 'large' ),
			'altText'  => $alt,
			'focalX'   => $focal_x,
			'focalY'   => $focal_y,
		);
	}
	return $landing;
}

add_filter(
	'vee_boot_data',
	function ( array $data ): array {
		$promo = (string) get_theme_mod( 'vee_promo_text', '' );
		if ( '' !== $promo ) {
			$data['promo'] = array(
				'text' => $promo,
				'link' => (string) get_theme_mod( 'vee_promo_link', '' ),
			);
		}
		if ( is_front_page() ) {
			$data['landing'] = vee_landing_data();
		}
		return $data;
	}
);
