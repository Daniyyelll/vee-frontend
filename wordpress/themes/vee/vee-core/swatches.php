<?php
/**
 * Variation swatches (ARCHITECTURE.md §12.6 step 3b).
 *
 * Staff set swatches up in CartFlows' free "Variation Swatches for WooCommerce"
 * (variation-swatches-woo): an attribute's type (colour, image, label or select),
 * each term's colour or image, shape and size per attribute, per-product overrides,
 * and the store-wide settings page. That plugin draws swatches only into
 * WooCommerce's own product templates, which this storefront never renders (the
 * theme also strips its scripts, inc/head.php). So Vee Core reads what staff set and
 * hands it to React:
 *
 * - Store API products, `extensions.vee`:
 *     variable product → `options` (in shop order, with swatch data), `defaults`,
 *                        `catalogOption`;
 *     variation        → `parent` and `choices` (what it is; "Any …" left open).
 * - Store API cart items, `extensions.vee.any`: the values chosen for a
 *   variation's "Any …" attributes, as slugs, so the storefront can tell two lines
 *   of one variation apart.
 * - Boot JSON `swatches`: the plugin's store-wide display settings.
 *
 * Read-only: nothing here writes the plugin's data. Without the plugin, options still
 * arrive (as type `label`), so the storefront keeps working with text buttons.
 *
 * Plugin storage read here (version 1.0.15, checked 2026-12-08):
 * - attribute type: `{prefix}woocommerce_attribute_taxonomies.attribute_type`
 * - term meta `cfvsw_color` (text) / `cfvsw_image` (URL)
 * - options `cfvsw_product_attribute_{shape,size,width,height}-{attribute id}`
 * - post meta `cfvsw_product_attr_{taxonomy | slug of a product-only name}`:
 *   `type` plus, per term ID (or slug of a product-only value), `color`, `image`
 *   (attachment ID) and `label`; `cfvsw_product_attr_catalog_attr`
 * - options `cfvsw_global`, `cfvsw_shop`, `cfvsw_style`
 */

defined( 'ABSPATH' ) || exit;

use Automattic\WooCommerce\StoreApi\Schemas\V1\CartItemSchema;
use Automattic\WooCommerce\StoreApi\Schemas\V1\ProductSchema;

/** True when CartFlows' Variation Swatches plugin is active. */
function vee_swatches_plugin_active(): bool {
	return defined( 'CFVSW_VER' );
}

/**
 * The plugin's settings merged with its own defaults (inc/helper.php), the same
 * way the plugin reads them.
 */
function vee_swatches_option( string $name ): array {
	$defaults = array(
		'cfvsw_global' => array(
			'enable_swatches'      => true,
			'enable_swatches_shop' => true,
			'auto_convert'         => true,
			'min_width'            => 24,
			'min_height'           => 24,
			'border_radius'        => 3,
			'border_width'         => 1,
			'disable_attr_type'    => 'blur',
			'tooltip'              => true,
			'html_design'          => 'none',
			'font_size'            => 12,
			'disable_out_of_stock' => true,
		),
		'cfvsw_shop'   => array(
			'override_global'      => false,
			'enable_swatches'      => true,
			'auto_convert'         => true,
			'min_width'            => 24,
			'min_height'           => 24,
			'border_radius'        => 24,
			'border_width'         => 1,
			'disable_attr_type'    => 'blur',
			'alignment'            => 'left',
			'label'                => false,
			'position'             => 'after_price',
			'limit'                => '',
			'font_size'            => 12,
			'special_attr_archive' => false,
			'special_attr_choose'  => '',
		),
		'cfvsw_style'  => array(
			'tooltip_background' => '#000000',
			'tooltip_font_color' => '#ffffff',
			'tooltip_font_size'  => 12,
			'tooltip_image'      => false,
			'border_color'       => '#000000',
			'label_font_size'    => '',
			'filters'            => false,
		),
	);
	$saved = get_option( $name, array() );
	return wp_parse_args( is_array( $saved ) ? $saved : array(), $defaults[ $name ] );
}

/** A CSS colour the storefront may use: hex, rgb()/rgba() or hsl()/hsla(); else null. */
function vee_swatches_color( $value ): ?string {
	$value = trim( (string) $value );
	if ( preg_match( '/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i', $value ) ) {
		return $value;
	}
	if ( preg_match( '/^(?:rgba?|hsla?)\(\s*[0-9.%,\s\/-]+\)$/i', $value ) ) {
		return $value;
	}
	return null;
}

/** An http(s) image URL, or null. */
function vee_swatches_url( $value ): ?string {
	$value = trim( (string) $value );
	if ( '' === $value || ! preg_match( '#^https?://#i', $value ) ) {
		return null;
	}
	$url = esc_url_raw( $value, array( 'http', 'https' ) );
	return '' === $url ? null : $url;
}

/** The plugin's slug for a product-only attribute name or value (Helper::create_slug). */
function vee_swatches_slug( string $text ): string {
	$slug = strtolower( trim( (string) preg_replace( '/[^\w\s]+/u', '', $text ) ) );
	return (string) preg_replace( '/-+/', '-', str_replace( ' ', '-', $slug ) );
}

/** px value from a setting, 0 when unset or invalid. */
function vee_swatches_px( $value ): int {
	return is_numeric( $value ) ? max( 0, min( 400, (int) $value ) ) : 0;
}

/** Display settings for the storefront (boot JSON `swatches`). */
function vee_swatches_settings(): array {
	$global = vee_swatches_option( 'cfvsw_global' );
	$shop   = vee_swatches_option( 'cfvsw_shop' );
	$style  = vee_swatches_option( 'cfvsw_style' );

	$sizes = function ( array $source ): array {
		$disabled = (string) $source['disable_attr_type'];
		return array(
			'minWidth'      => vee_swatches_px( $source['min_width'] ),
			'minHeight'     => vee_swatches_px( $source['min_height'] ),
			'radius'        => vee_swatches_px( $source['border_radius'] ),
			'borderWidth'   => vee_swatches_px( $source['border_width'] ),
			'fontSize'      => vee_swatches_px( $source['font_size'] ),
			// Empty means "hide", as in the plugin's Swatches::get_remove_attr_class().
			'disabledStyle' => in_array( $disabled, array( 'blur', 'blurCross', 'hide' ), true ) ? $disabled : 'hide',
		);
	};
	// The plugin's shop settings fall back to the global ones unless "override
	// global" is on: array_merge( shop, global ), so global wins (Swatches.php).
	$shop_sizes = $shop['override_global'] ? $shop : array_merge( $shop, $global );
	$limit      = is_numeric( $shop['limit'] ) ? max( 0, (int) $shop['limit'] ) : 0;
	$position   = (string) $shop['position'];
	$alignment  = (string) $shop['alignment'];
	$design     = (string) $global['html_design'];

	return array(
		'plugin'  => vee_swatches_plugin_active(),
		'product' => array_merge(
			$sizes( $global ),
			array(
				'enabled'           => (bool) $global['enable_swatches'],
				'autoConvert'       => (bool) $global['auto_convert'],
				'tooltip'           => (bool) $global['tooltip'],
				'labelPosition'     => in_array( $design, array( 'none', 'stacked', 'inline' ), true ) ? $design : 'none',
				'disableOutOfStock' => (bool) $global['disable_out_of_stock'],
			)
		),
		'shop'    => array_merge(
			$sizes( $shop_sizes ),
			array(
				'enabled'     => (bool) $global['enable_swatches_shop'],
				'tooltip'     => (bool) ( $shop_sizes['tooltip'] ?? $global['tooltip'] ),
				'showLabel'   => (bool) $shop['label'],
				'position'    => in_array( $position, array( 'before_title', 'after_title', 'before_price', 'after_price' ), true ) ? $position : 'before_title',
				'alignment'   => in_array( $alignment, array( 'left', 'center', 'right' ), true ) ? $alignment : 'left',
				'limit'       => $limit,
				'catalogMode' => (bool) $shop['special_attr_archive'],
			)
		),
		'style'   => array(
			'tooltipBackground' => vee_swatches_color( $style['tooltip_background'] ),
			'tooltipColor'      => vee_swatches_color( $style['tooltip_font_color'] ),
			'tooltipFontSize'   => vee_swatches_px( $style['tooltip_font_size'] ),
			'tooltipImage'      => (bool) $style['tooltip_image'],
			'borderColor'       => vee_swatches_color( $style['border_color'] ),
			'labelFontSize'     => vee_swatches_px( $style['label_font_size'] ),
		),
	);
}

/** The plugin's swatch type of a global attribute: '', select, label, color or image. */
function vee_swatches_attribute_type( int $attribute_id ): string {
	if ( ! $attribute_id ) {
		return '';
	}
	$attribute = wc_get_attribute( $attribute_id );
	return $attribute ? (string) $attribute->type : '';
}

/**
 * One option (attribute) of a variable product, as the storefront draws it.
 *
 * @param WC_Product           $product   The variable product.
 * @param WC_Product_Attribute $attribute One of its attributes used for variations.
 * @param string               $key       The attribute's key in variation data.
 */
function vee_swatches_option_data( WC_Product $product, WC_Product_Attribute $attribute, string $key ): array {
	$plugin    = vee_swatches_plugin_active();
	$global    = $attribute->is_taxonomy();
	$attr_id   = $global ? (int) $attribute->get_id() : 0;
	$meta_key  = 'cfvsw_product_attr_' . ( $global ? $attribute->get_name() : vee_swatches_slug( $attribute->get_name() ) );
	$override  = $plugin ? get_post_meta( $product->get_id(), $meta_key, true ) : array();
	$override  = is_array( $override ) ? $override : array();
	$type      = $plugin ? (string) ( $override['type'] ?? '' ) : '';
	if ( '' === $type ) {
		$type = $plugin ? vee_swatches_attribute_type( $attr_id ) : 'label';
	}
	if ( ! in_array( $type, array( 'select', 'label', 'color', 'image' ), true ) ) {
		$type = 'select';
	}

	$values = array();
	if ( $global ) {
		$terms = wc_get_product_terms( $product->get_id(), $attribute->get_name(), array( 'fields' => 'all' ) );
		foreach ( $terms as $term ) {
			if ( ! in_array( (int) $term->term_id, $attribute->get_options(), true ) ) {
				continue;
			}
			$values[] = array(
				'term'  => $term,
				'value' => $term->slug,
				'name'  => $term->name,
				'ref'   => (int) $term->term_id,
			);
		}
	} else {
		foreach ( $attribute->get_options() as $option ) {
			$values[] = array(
				'term'  => null,
				'value' => (string) $option,
				'name'  => (string) $option,
				'ref'   => vee_swatches_slug( (string) $option ),
			);
		}
	}

	$out = array();
	foreach ( $values as $item ) {
		$own   = $override[ $item['ref'] ] ?? array();
		$own   = is_array( $own ) ? $own : array();
		$color = null;
		$image = null;
		if ( $plugin && 'color' === $type ) {
			$color = vee_swatches_color( $own['color'] ?? '' );
			if ( null === $color && $item['term'] ) {
				$color = vee_swatches_color( get_term_meta( $item['term']->term_id, 'cfvsw_color', true ) );
			}
		}
		if ( $plugin && 'image' === $type ) {
			$attachment = isset( $own['image'] ) ? (int) $own['image'] : 0;
			$image      = $attachment ? vee_swatches_url( wp_get_attachment_url( $attachment ) ) : null;
			if ( null === $image && $item['term'] ) {
				$image = vee_swatches_url( get_term_meta( $item['term']->term_id, 'cfvsw_image', true ) );
			}
		}
		$label = trim( (string) ( $own['label'] ?? '' ) );
		$out[] = array(
			'value' => $item['value'],
			'name'  => wp_specialchars_decode( $item['name'], ENT_QUOTES ),
			'label' => '' !== $label ? $label : wp_specialchars_decode( $item['name'], ENT_QUOTES ),
			'color' => $color,
			'image' => $image,
		);
	}

	$shape = $plugin && $attr_id ? (string) get_option( "cfvsw_product_attribute_shape-{$attr_id}", 'default' ) : 'default';
	return array(
		'key'    => $key,
		'name'   => wp_specialchars_decode( wc_attribute_label( $attribute->get_name(), $product ), ENT_QUOTES ),
		'type'   => $type,
		'shape'  => in_array( $shape, array( 'default', 'square', 'rounded', 'circle', 'custom' ), true ) ? $shape : 'default',
		'size'   => $attr_id ? vee_swatches_px( get_option( "cfvsw_product_attribute_size-{$attr_id}", '' ) ) : 0,
		'width'  => $attr_id ? vee_swatches_px( get_option( "cfvsw_product_attribute_width-{$attr_id}", '' ) ) : 0,
		'height' => $attr_id ? vee_swatches_px( get_option( "cfvsw_product_attribute_height-{$attr_id}", '' ) ) : 0,
		'values' => $out,
	);
}

/** The attributes of a variable product that variations are made of, by key. */
function vee_swatches_variation_attributes( WC_Product $product ): array {
	return array_filter(
		$product->get_attributes(),
		fn( $attribute ) => $attribute instanceof WC_Product_Attribute && $attribute->get_variation()
	);
}

/** Store API `extensions.vee` for a product. */
function vee_swatches_product_extension( WC_Product $product ): array {
	if ( $product->is_type( 'variable' ) ) {
		$options = array();
		foreach ( vee_swatches_variation_attributes( $product ) as $key => $attribute ) {
			$options[] = vee_swatches_option_data( $product, $attribute, (string) $key );
		}
		$defaults = array();
		foreach ( $product->get_default_attributes() as $key => $value ) {
			if ( '' !== (string) $value ) {
				$defaults[ (string) $key ] = (string) $value;
			}
		}
		return array(
			'options'       => $options,
			'defaults'      => (object) $defaults,
			'catalogOption' => vee_swatches_catalog_option( $product, $options ),
		);
	}
	if ( $product->is_type( 'variation' ) ) {
		$parent = wc_get_product( $product->get_parent_id() );
		if ( ! $parent ) {
			return array();
		}
		$options = array();
		foreach ( vee_swatches_variation_attributes( $parent ) as $key => $attribute ) {
			$options[ (string) $key ] = vee_swatches_option_data( $parent, $attribute, (string) $key );
		}
		$choices = array();
		foreach ( $product->get_attributes() as $key => $value ) {
			$option = $options[ (string) $key ] ?? null;
			if ( ! $option ) {
				continue;
			}
			$chosen = null;
			foreach ( $option['values'] as $item ) {
				if ( '' !== (string) $value && $item['value'] === (string) $value ) {
					$chosen = $item;
				}
			}
			$choices[] = array(
				'key'    => $option['key'],
				'name'   => $option['name'],
				'value'  => $chosen ? $chosen['value'] : null,
				'label'  => $chosen ? $chosen['label'] : null,
				// "Any …": what the shopper may pick, so the bag can name the choice.
				'values' => $chosen ? array() : array_map(
					fn( $item ) => array(
						'value' => $item['value'],
						'label' => $item['label'],
					),
					$option['values']
				),
			);
		}
		return array(
			'parent'  => array(
				'id'   => $parent->get_id(),
				'slug' => $parent->get_slug(),
			),
			'choices' => $choices,
		);
	}
	return array();
}

/**
 * The option the plugin's "catalog mode" shows on collection cards: the product's
 * own choice, else the store-wide one when the product has it, else null (the
 * storefront then uses the first option), as Swatches::catalog_show_attr_shop_page().
 */
function vee_swatches_catalog_option( WC_Product $product, array $options ): ?string {
	if ( ! vee_swatches_plugin_active() ) {
		return null;
	}
	$keys  = array_column( $options, 'key' );
	$names = array();
	foreach ( vee_swatches_variation_attributes( $product ) as $key => $attribute ) {
		$names[ $attribute->get_name() ] = (string) $key;
	}
	$own = (string) get_post_meta( $product->get_id(), 'cfvsw_product_attr_catalog_attr', true );
	if ( isset( $names[ $own ] ) ) {
		return $names[ $own ];
	}
	$store = (string) vee_swatches_option( 'cfvsw_shop' )['special_attr_choose'];
	return in_array( $store, $keys, true ) ? $store : null;
}

/** Store API `extensions.vee` for a cart item: values chosen for "Any …". */
function vee_swatches_cart_item_extension( array $cart_item ): array {
	$product = $cart_item['data'] ?? null;
	$any     = array();
	if ( $product instanceof WC_Product && $product->is_type( 'variation' ) ) {
		$fixed = $product->get_attributes();
		foreach ( (array) ( $cart_item['variation'] ?? array() ) as $name => $value ) {
			$key = substr( (string) $name, strlen( 'attribute_' ) );
			if ( str_starts_with( (string) $name, 'attribute_' ) && '' === (string) ( $fixed[ $key ] ?? '' ) && '' !== (string) $value ) {
				$any[ $key ] = (string) $value;
			}
		}
	}
	return array( 'any' => (object) $any );
}

add_action(
	'woocommerce_blocks_loaded',
	function () {
		if ( ! function_exists( 'woocommerce_store_api_register_endpoint_data' ) ) {
			return;
		}
		woocommerce_store_api_register_endpoint_data(
			array(
				'endpoint'        => ProductSchema::IDENTIFIER,
				'namespace'       => 'vee',
				'data_callback'   => 'vee_swatches_product_extension',
				'schema_callback' => fn() => array(
					'options'       => array(
						'description' => 'Variable product: its options with swatch data, in shop order.',
						'type'        => 'array',
						'context'     => array( 'view', 'edit' ),
						'readonly'    => true,
					),
					'defaults'      => array(
						'description' => 'Variable product: option key → default value.',
						'type'        => 'object',
						'context'     => array( 'view', 'edit' ),
						'readonly'    => true,
					),
					'catalogOption' => array(
						'description' => 'Variable product: the option collection cards show in catalog mode.',
						'type'        => array( 'string', 'null' ),
						'context'     => array( 'view', 'edit' ),
						'readonly'    => true,
					),
					'parent'        => array(
						'description' => 'Variation: its product.',
						'type'        => 'object',
						'context'     => array( 'view', 'edit' ),
						'readonly'    => true,
					),
					'choices'       => array(
						'description' => 'Variation: its value per option; null value means "Any".',
						'type'        => 'array',
						'context'     => array( 'view', 'edit' ),
						'readonly'    => true,
					),
				),
				'schema_type'     => ARRAY_A,
			)
		);
		woocommerce_store_api_register_endpoint_data(
			array(
				'endpoint'        => CartItemSchema::IDENTIFIER,
				'namespace'       => 'vee',
				'data_callback'   => 'vee_swatches_cart_item_extension',
				'schema_callback' => fn() => array(
					'any' => array(
						'description' => 'Values chosen for the variation\'s "Any" attributes, as slugs.',
						'type'        => 'object',
						'context'     => array( 'view', 'edit' ),
						'readonly'    => true,
					),
				),
				'schema_type'     => ARRAY_A,
			)
		);
	}
);

// Public display settings for React; the holding page replaces the boot JSON anyway.
add_filter(
	'vee_boot_data',
	function ( array $data ): array {
		$data['swatches'] = vee_swatches_settings();
		return $data;
	}
);

// The plugin's own front end (swatch HTML, jQuery, add-to-cart AJAX script) is for
// WooCommerce's templates; tell it no storefront page needs it.
if ( ! is_admin() ) {
	add_filter( 'cfvsw_is_required_page', '__return_false' );
	add_filter( 'cfvsw_requires_global_settings', '__return_false' );
	add_filter( 'cfvsw_requires_shop_settings', '__return_false' );
}
