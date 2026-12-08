import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Plus } from "lucide-react";
import { ApiError, messageOf } from "../api/client";
import { formatPrice, formatPriceRange, storeApi } from "../api/store";
import type { Category, Product } from "../api/store";
import { findVariation, hasOptions, initialChoices } from "../api/variants";
import type { Choices } from "../api/variants";
import OptionPicker from "../swatches/OptionPicker";
import { bootSwatchSettings } from "../swatches/settings";
import { navigateTo } from "../navigation";
import { collectionPath } from "../routes";
import ProductGallery from "../components/ProductGallery";
import ReviewsPanel from "../components/ReviewsPanel";
import "./product.css";

type Props = {
  slug: string;
  categories: Category[];
  /** A simple product, or a variation with its "Any" choices. */
  onAdd: (product: Product, any?: Choices) => void;
  onSignIn: () => void;
  onLoaded: (product: Product) => void;
};

export default function ProductPage({
  slug,
  categories,
  onAdd,
  onSignIn,
  onLoaded,
}: Props) {
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);
  const [reload, setReload] = useState(0);
  const [settings] = useState(bootSwatchSettings);
  const [choices, setChoices] = useState<Choices>({});
  const [variants, setVariants] = useState<Map<string, Product> | null>(null);
  const [variantsError, setVariantsError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setProduct(null);
    setError("");
    setMissing(false);
    setVariants(null);
    setVariantsError("");
    storeApi
      .product(slug, controller.signal)
      .then(async (item) => {
        if (controller.signal.aborted) return;
        // Opened from a variation link (?attribute_pa_shade=rose), or with
        // defaults set in wp-admin.
        setChoices(initialChoices(item, window.location.search));
        setProduct(item);
        onLoaded(item);
        if (!hasOptions(item)) return;
        try {
          const list = await storeApi.variations(item.id, controller.signal);
          if (!controller.signal.aborted) {
            setVariants(new Map(list.map((entry) => [entry.id, entry])));
          }
        } catch (cause) {
          if (!controller.signal.aborted) setVariantsError(messageOf(cause));
        }
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setMissing(cause instanceof ApiError && cause.status === 404);
          setError(messageOf(cause));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [slug, reload, onLoaded]);

  useEffect(() => {
    document.title = product ? `${product.productName} — Vee` : "Vee";
  }, [product]);

  const category = product
    ? categories.find((item) => item.id === product.categoryId)
    : undefined;
  const options = product?.options ?? [];
  const resolved = product ? findVariation(product, choices) : null;
  const variant = resolved ? variants?.get(resolved.id) : undefined;
  const missingOptions = options.filter((option) => !choices[option.key]);
  // The chosen variation's own photo leads; the product's photos follow.
  const shown = useMemo(() => {
    if (!product || !variant?.imageUrl) return product;
    const urls = [
      variant.imageUrl,
      ...(product.imageUrls ?? []).filter((url) => url !== variant.imageUrl),
    ];
    return { ...product, imageUrl: urls[0], imageUrls: urls };
  }, [product, variant]);
  const variable = !!product && hasOptions(product);
  const forSale = variable ? variant : product;
  const available = !!forSale && forSale.stockQuantity > 0;
  let status = "";
  if (product && !variable) {
    status = available ? "Available" : "Currently out of stock";
  } else if (product) {
    if (product.stockQuantity === 0) status = "Currently out of stock";
    else if (missingOptions.length)
      status = `Choose ${missingOptions
        .map((option) => option.name.toLowerCase())
        .join(" and ")}`;
    else if (!resolved) status = "This combination is not available";
    else if (!variant)
      status = variantsError
        ? "Availability could not be checked"
        : "Checking availability…";
    else status = available ? "Available" : "Currently out of stock";
  }

  return (
    <main id="main" className="product-page">
      <nav className="product-breadcrumb" aria-label="Breadcrumb">
        <a
          href="/collection"
          onClick={(event) => navigateTo(event, "/collection")}
        >
          The collection
        </a>
        <ArrowRight size={14} aria-hidden="true" />
        {product && category ? (
          <a
            href={collectionPath(category)}
            onClick={(event) => navigateTo(event, collectionPath(category))}
          >
            {category.categoryName}
          </a>
        ) : (
          <span aria-current="page">Product</span>
        )}
      </nav>

      {loading ? (
        <div className="product-page-loading" role="status">
          <div className="product-image-skeleton" aria-hidden="true" />
          <div className="product-copy-skeleton" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <span className="visually-hidden">Loading this product…</span>
        </div>
      ) : error ? (
        <section
          className="product-page-message"
          aria-labelledby="product-message-title"
        >
          <h1 id="product-message-title">
            {missing
              ? "This product is no longer available."
              : "A momentary pause."}
          </h1>
          <p>
            {missing
              ? "Return to the collection to discover what is available now."
              : error}
          </p>
          {missing ? (
            <a
              className="solid-link"
              href="/collection"
              onClick={(event) => navigateTo(event, "/collection")}
            >
              Explore the collection <ArrowRight size={17} />
            </a>
          ) : (
            <button
              className="text-link"
              onClick={() => setReload((value) => value + 1)}
            >
              Try again <ArrowRight size={16} />
            </button>
          )}
        </section>
      ) : product ? (
        <>
          <section className="product-stage" aria-labelledby="product-title">
            <div className="product-media">
              <ProductGallery
                key={`${product.id}-${shown?.imageUrl ?? ""}`}
                product={shown ?? product}
              />
            </div>
            <div className="product-purchase">
              <h1 id="product-title">{product.productName}</h1>
              <p className="product-page-price" aria-live="polite">
                {variant ? formatPrice(variant) : formatPriceRange(product)}
              </p>
              {product.description && (
                <p className="product-page-description">
                  {product.description}
                </p>
              )}
              {options.length > 0 && (
                <>
                  <OptionPicker
                    product={product}
                    options={options}
                    choices={choices}
                    onChange={setChoices}
                    inStock={(id) => {
                      const entry = variants?.get(id);
                      return entry ? entry.stockQuantity > 0 : undefined;
                    }}
                    context={settings.product}
                    style={settings.style}
                    labelPosition={settings.product.labelPosition}
                    disableOutOfStock={settings.product.disableOutOfStock}
                    autoConvert={settings.product.autoConvert}
                    idPrefix={`product-${product.id}`}
                  />
                  {Object.keys(choices).length > 0 && (
                    <button
                      type="button"
                      className="option-clear"
                      onClick={() => setChoices({})}
                    >
                      Clear selection
                    </button>
                  )}
                </>
              )}
              <p
                className={`product-page-stock ${
                  available
                    ? "in-stock"
                    : variable && product.stockQuantity > 0
                      ? "pending"
                      : "out-of-stock"
                }`}
                aria-live="polite"
              >
                {status}
              </p>
              <button
                className="solid-link product-page-add"
                disabled={!available}
                onClick={() => {
                  if (forSale) onAdd(forSale, resolved?.any);
                }}
              >
                {available
                  ? "Add to bag"
                  : variable && product.stockQuantity > 0 && !variant
                    ? "Choose your options"
                    : "Out of stock"}
                {available && <Plus size={17} />}
              </button>
              <a
                className="product-back-link"
                href="/collection"
                onClick={(event) => navigateTo(event, "/collection")}
              >
                <ArrowLeft size={16} /> Continue browsing
              </a>
            </div>
          </section>
          <ReviewsPanel productId={product.id} onSignIn={onSignIn} />
        </>
      ) : null}
    </main>
  );
}
