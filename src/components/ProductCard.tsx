import { useState } from "react";
import { ArrowRight, Plus } from "lucide-react";
import { formatPrice, formatPriceRange, storeApi } from "../api/store";
import type { Product } from "../api/store";
import { findVariation, hasOptions, variantLabel } from "../api/variants";
import type { Choices } from "../api/variants";
import { navigateTo } from "../navigation";
import OptionPicker from "../swatches/OptionPicker";
import { bootSwatchSettings } from "../swatches/settings";
import ProductImage from "./ProductImage";

type Props = {
  product: Product;
  bagQuantity: number;
  /** A simple product, or a variation with its "Any" choices. */
  onAdd: (product: Product, any?: Choices) => void;
};

/** The product page, opened on the values chosen so far (as WooCommerce links). */
function productUrl(product: Product, choices: Choices): string {
  const path = `/products/${encodeURIComponent(product.productSlug)}`;
  const query = new URLSearchParams(
    Object.entries(choices).map(([key, value]) => [`attribute_${key}`, value]),
  ).toString();
  return query ? `${path}?${query}` : path;
}

export default function ProductCard({ product, bagQuantity, onAdd }: Props) {
  const [settings] = useState(bootSwatchSettings);
  const [choices, setChoices] = useState<Choices>({});
  const [variants, setVariants] = useState<Map<string, Product> | null>(null);
  const [loadingVariants, setLoadingVariants] = useState(false);

  const variable = hasOptions(product);
  const shop = settings.shop;
  const options = product.options ?? [];
  // Catalog mode shows one option: the product's own pick, else the first.
  const catalogKey = product.catalogOption ?? options[0]?.key;
  const cardOptions =
    variable && shop.enabled
      ? shop.catalogMode
        ? options.filter((option) => option.key === catalogKey).slice(0, 1)
        : options
      : [];
  const resolved = variable ? findVariation(product, choices) : null;
  const variant = resolved ? variants?.get(resolved.id) : undefined;
  // The photo follows the swatches: the chosen variation's, or the first one
  // matching what is chosen so far.
  const preview =
    variant ??
    (Object.keys(choices).length && variants
      ? product.variations
          ?.filter((item) =>
            Object.entries(choices).every(
              ([key, value]) =>
                item.values[key] == null || item.values[key] === value,
            ),
          )
          .map((item) => variants.get(item.id))
          .find((item) => item?.imageUrl)
      : undefined);
  const imageUrl = preview?.imageUrl ?? product.imageUrl;
  const productPath = productUrl(product, choices);
  const ready = !!variant && variant.stockQuantity > 0;

  function choose(next: Choices) {
    setChoices(next);
    if (variants || loadingVariants) return;
    // Stock and photos of the variations, fetched on the first choice only.
    setLoadingVariants(true);
    storeApi
      .variations(product.id)
      .then((list) => setVariants(new Map(list.map((item) => [item.id, item]))))
      .catch(() => {
        // The card keeps working; the product page checks stock again.
      })
      .finally(() => setLoadingVariants(false));
  }

  const picker = cardOptions.length > 0 && (
    <OptionPicker
      product={product}
      options={cardOptions}
      choices={choices}
      onChange={choose}
      inStock={(id) => {
        const entry = variants?.get(id);
        return entry ? entry.stockQuantity > 0 : undefined;
      }}
      context={shop}
      style={settings.style}
      labelPosition={shop.showLabel ? "stacked" : "none"}
      disableOutOfStock={settings.product.disableOutOfStock}
      autoConvert
      idPrefix={`card-${product.id}`}
      limit={shop.limit}
      moreHref={productPath}
      compact
      alignment={shop.alignment}
    />
  );
  const at = (position: typeof shop.position) =>
    shop.position === position ? picker : null;
  const variantName =
    variant && resolved
      ? `${product.productName} (${variantLabel(variant, resolved.any)})`
      : product.productName;

  return (
    <article className="product">
      <a
        href={productPath}
        className="product-image"
        onClick={(event) => navigateTo(event, productPath)}
        aria-label={`Discover ${product.productName}`}
      >
        <ProductImage src={imageUrl} alt={product.productName} />
        {product.stockQuantity === 0 && (
          <span className="product-tag">Out of stock</span>
        )}
        <span className="product-view">
          Discover <ArrowRight size={17} />
        </span>
      </a>
      <div className="product-info">
        <div>
          {at("before_title")}
          <a
            className="product-name"
            href={productPath}
            onClick={(event) => navigateTo(event, productPath)}
          >
            {product.productName}
          </a>
          {at("after_title")}
          {at("before_price")}
          <p className="product-price">
            {variant
              ? formatPrice(variant)
              : variable
                ? formatPriceRange(product, "from")
                : formatPrice(product)}
          </p>
          {at("after_price")}
        </div>
        {variable && !ready ? (
          // A variable product needs every option chosen: on the card when
          // its swatches allow it, else on the product page.
          <a
            className="icon-button add-product"
            href={productPath}
            onClick={(event) => navigateTo(event, productPath)}
            aria-label={`Choose options for ${product.productName}`}
          >
            <ArrowRight size={18} />
          </a>
        ) : (
          <button
            className="icon-button add-product"
            disabled={
              !variable &&
              (product.stockQuantity === 0 ||
                bagQuantity >= product.stockQuantity)
            }
            onClick={() =>
              variant ? onAdd(variant, resolved?.any) : onAdd(product)
            }
            aria-label={`Add ${variantName} to bag`}
          >
            <Plus size={18} />
          </button>
        )}
      </div>
    </article>
  );
}
