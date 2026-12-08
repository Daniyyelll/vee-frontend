<?php
/**
 * Local development only: variable products that exercise every swatch path the
 * storefront supports (ARCHITECTURE.md §12.6 step 3b). Safe to re-run: existing
 * products, attributes and terms are reused, never duplicated.
 *
 *   docker compose run --rm -T cli wp eval-file - < fixtures/seed-variations.php
 *
 * Needs WooCommerce and, for the swatch settings to mean anything, CartFlows'
 * "Variation Swatches for WooCommerce" (variation-swatches-woo) active.
 */

defined( 'ABSPATH' ) || exit;

/** A global attribute with its swatch type, shape and size, plus its terms. */
function vee_seed_attribute( string $slug, string $name, string $type, array $terms, array $shape = array() ): int {
	$id = wc_attribute_taxonomy_id_by_name( $slug );
	if ( ! $id ) {
		$id = wc_create_attribute(
			array(
				'name' => $name,
				'slug' => $slug,
			)
		);
	}
	// WooCommerce accepts the plugin's types only on its Attributes screen (the
	// plugin adds them there), so write the type the way that screen would.
	global $wpdb;
	$wpdb->update( $wpdb->prefix . 'woocommerce_attribute_taxonomies', array( 'attribute_type' => $type ), array( 'attribute_id' => $id ) );
	delete_transient( 'wc_attribute_taxonomies' );
	WC_Cache_Helper::invalidate_cache_group( 'woocommerce-attributes' );
	$taxonomy = wc_attribute_taxonomy_name( $slug );
	if ( ! taxonomy_exists( $taxonomy ) ) {
		register_taxonomy( $taxonomy, array( 'product' ), array( 'hierarchical' => false ) );
	}
	foreach ( $shape as $key => $value ) {
		update_option( "cfvsw_product_attribute_{$key}-{$id}", $value );
	}
	foreach ( $terms as $term_name => $meta ) {
		$term = term_exists( $term_name, $taxonomy );
		if ( ! $term ) {
			$term = wp_insert_term( $term_name, $taxonomy );
		}
		foreach ( $meta as $key => $value ) {
			update_term_meta( (int) $term['term_id'], $key, $value );
		}
	}
	return $id;
}

function vee_seed_term_ids( string $taxonomy, array $names ): array {
	return array_map( fn( $name ) => (int) get_term_by( 'name', $name, $taxonomy )->term_id, $names );
}

function vee_seed_global_attribute( int $id, string $taxonomy, array $names ): WC_Product_Attribute {
	$attribute = new WC_Product_Attribute();
	$attribute->set_id( $id );
	$attribute->set_name( $taxonomy );
	$attribute->set_options( vee_seed_term_ids( $taxonomy, $names ) );
	$attribute->set_visible( true );
	$attribute->set_variation( true );
	return $attribute;
}

/** Creates or rewrites a variable product and replaces its variations. */
function vee_seed_product( string $slug, string $name, array $attributes, array $defaults, array $variations, int $image ): int {
	$existing = get_page_by_path( $slug, OBJECT, 'product' );
	$product  = $existing ? new WC_Product_Variable( $existing->ID ) : new WC_Product_Variable();
	$product->set_name( $name );
	$product->set_slug( $slug );
	$product->set_status( 'publish' );
	$product->set_description( "{$name}: a local test product for variation swatches." );
	$product->set_image_id( $image );
	$product->set_attributes( $attributes );
	$product->set_default_attributes( $defaults );
	$id = $product->save();
	foreach ( $product->get_children() as $child ) {
		wc_get_product( $child )->delete( true );
	}
	foreach ( $variations as $data ) {
		$variation = new WC_Product_Variation();
		$variation->set_parent_id( $id );
		$variation->set_attributes( $data['attributes'] );
		$variation->set_regular_price( $data['price'] );
		$variation->set_manage_stock( true );
		$variation->set_stock_quantity( $data['stock'] );
		if ( ! empty( $data['image'] ) ) {
			$variation->set_image_id( $data['image'] );
		}
		$variation->save();
	}
	WC_Product_Variable::sync( $id );
	wc_delete_product_transients( $id );
	return $id;
}

$balm_image  = 13;
$pack_image  = 32;
$balm_url    = wp_get_attachment_url( $balm_image );
$pack_url    = wp_get_attachment_url( $pack_image );

$shade  = vee_seed_attribute(
	'shade',
	'Shade',
	'color',
	array(
		'Rose'  => array( 'cfvsw_color' => '#c45a6a' ),
		'Nude'  => array( 'cfvsw_color' => '#d9a58b' ),
		'Berry' => array( 'cfvsw_color' => '#7b2340' ),
	),
	array(
		'shape' => 'circle',
		'size'  => '32',
	)
);
$finish = vee_seed_attribute(
	'finish',
	'Finish',
	'image',
	array(
		'Matte' => array( 'cfvsw_image' => $balm_url ),
		'Gloss' => array( 'cfvsw_image' => $pack_url ),
	),
	array( 'shape' => 'rounded' )
);
$size   = vee_seed_attribute(
	'size',
	'Size',
	'label',
	array(
		'5 ml'  => array(),
		'10 ml' => array(),
	)
);

// Shade (colour) x Size (label); Berry comes in "any size" at one price.
$tint = vee_seed_product(
	'velvet-lip-tint',
	'Velvet Lip Tint',
	array(
		vee_seed_global_attribute( $shade, 'pa_shade', array( 'Rose', 'Nude', 'Berry' ) ),
		vee_seed_global_attribute( $size, 'pa_size', array( '5 ml', '10 ml' ) ),
	),
	array( 'pa_shade' => 'nude' ),
	array(
		array(
			'attributes' => array(
				'pa_shade' => 'rose',
				'pa_size'  => '5-ml',
			),
			'price'      => '150',
			'stock'      => 5,
			'image'      => $pack_image,
		),
		array(
			'attributes' => array(
				'pa_shade' => 'rose',
				'pa_size'  => '10-ml',
			),
			'price'      => '250',
			'stock'      => 0,
		),
		array(
			'attributes' => array(
				'pa_shade' => 'nude',
				'pa_size'  => '5-ml',
			),
			'price'      => '150',
			'stock'      => 3,
		),
		array(
			'attributes' => array(
				'pa_shade' => 'nude',
				'pa_size'  => '10-ml',
			),
			'price'      => '250',
			'stock'      => 2,
		),
		array(
			'attributes' => array(
				'pa_shade' => 'berry',
				'pa_size'  => '',
			),
			'price'      => '160',
			'stock'      => 4,
		),
	),
	$balm_image
);

// Finish (image) and a product-only "Scent" attribute shown as colours by a
// per-product override; the override also recolours one Finish term.
$scent = new WC_Product_Attribute();
$scent->set_name( 'Scent' );
$scent->set_options( array( 'Vanilla', 'Rose Petal' ) );
$scent->set_visible( true );
$scent->set_variation( true );
$glow = vee_seed_product(
	'glow-balm',
	'Glow Balm',
	array(
		vee_seed_global_attribute( $finish, 'pa_finish', array( 'Matte', 'Gloss' ) ),
		$scent,
	),
	array(),
	array(
		array(
			'attributes' => array(
				'pa_finish' => 'matte',
				'scent'     => 'Vanilla',
			),
			'price'      => '120',
			'stock'      => 6,
		),
		array(
			'attributes' => array(
				'pa_finish' => 'gloss',
				'scent'     => 'Vanilla',
			),
			'price'      => '130',
			'stock'      => 6,
			'image'      => $pack_image,
		),
		array(
			'attributes' => array(
				'pa_finish' => 'gloss',
				'scent'     => 'Rose Petal',
			),
			'price'      => '130',
			'stock'      => 1,
		),
	),
	$balm_image
);
update_post_meta(
	$glow,
	'cfvsw_product_attr_scent',
	array(
		'type'       => 'color',
		'vanilla'    => array( 'color' => '#f3e5ab' ),
		'rose-petal' => array( 'color' => '#e8a0b0' ),
	)
);
$gloss = get_term_by( 'slug', 'gloss', 'pa_finish' );
update_post_meta(
	$glow,
	'cfvsw_product_attr_pa_finish',
	array(
		'type'           => 'image',
		$gloss->term_id => array( 'image' => (string) $balm_image ),
	)
);

echo "velvet-lip-tint {$tint}, glow-balm {$glow}\n";
