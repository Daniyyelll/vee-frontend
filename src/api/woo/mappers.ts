// Store API responses → Vee's own types. Components only ever see the Vee
// types, so WooCommerce's shapes stop at this file (ARCHITECTURE.md §1.3).

import type {
  Category,
  OptionValue,
  OrderQuote,
  OrderReceipt,
  Product,
  ProductOption,
  Review,
  SwatchShape,
  SwatchType,
  VariantChoice,
} from "../store";
import { bagKey } from "../variants";
import { addressDeliveryArea, SERVICE_AREA_MESSAGE } from "./delivery";
import { minorToDecimal } from "./money";
import { htmlToText } from "./text";
import type {
  WooCart,
  WooCartItem,
  WooCategory,
  WooOrder,
  WooProduct,
  WooReview,
  WooVeeProduct,
} from "./types";

// Optional HTML field → plain text, where nothing left means "none".
function optionalText(html: string): string | null {
  return htmlToText(html) || null;
}

// Joins the parts that are not empty, so "" never leaves a stray separator.
function joinFilled(parts: string[], separator: string): string {
  return parts.filter(Boolean).join(separator);
}

export function mapCategory(raw: WooCategory): Category {
  return {
    id: String(raw.id),
    categoryName: htmlToText(raw.name),
    description: optionalText(raw.description),
    slug: raw.slug,
  };
}

export function mapProduct(raw: WooProduct): Product {
  const imageUrls = raw.images.map((image) => image.src);
  const firstCategory = raw.categories[0];
  // Vee's stockQuantity only caps quantity inputs and drives "Available";
  // WooCommerce's purchase limit is exactly that cap.
  const sellable = raw.is_in_stock && raw.is_purchasable;
  const product: Product = {
    id: String(raw.id),
    productSlug: raw.slug,
    categoryId: firstCategory ? String(firstCategory.id) : "",
    productName: htmlToText(raw.name),
    description:
      optionalText(raw.description) ?? optionalText(raw.short_description),
    price: minorToDecimal(raw.prices.price, raw.prices.currency_minor_unit),
    currency: raw.prices.currency_code,
    stockQuantity: sellable ? raw.add_to_cart.maximum : 0,
    imageUrl: imageUrls[0] ?? null,
    imageUrls,
  };
  const vee = raw.extensions?.vee;
  const extension = vee && !Array.isArray(vee) ? vee : {};
  if (raw.type === "variable") {
    return { ...product, ...mapVariable(raw, extension) };
  }
  if (raw.type === "variation") {
    const parent = extension.parent as { id?: unknown } | undefined;
    return {
      ...product,
      parentId: String(parent?.id ?? raw.parent ?? ""),
      choices: mapChoices(extension.choices),
    };
  }
  return product;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

const text = (value: unknown) => (typeof value === "string" ? value : "");
const pixels = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(400, Math.round(value)))
    : 0;
// Vee Core already filters these; the storefront checks again before they
// reach a style attribute.
const color = (value: unknown) =>
  typeof value === "string" &&
  /^(#[0-9a-f]{3,8}|(rgba?|hsla?)\([0-9.%,\s/-]+\))$/i.test(value)
    ? value
    : null;
const imageUrl = (value: unknown) =>
  typeof value === "string" && /^https?:\/\//i.test(value) ? value : null;

const SWATCH_TYPES: SwatchType[] = ["color", "image", "label", "select"];
const SWATCH_SHAPES: SwatchShape[] = [
  "default",
  "square",
  "rounded",
  "circle",
  "custom",
];

function mapOption(raw: unknown): ProductOption | null {
  if (!isRecord(raw) || !text(raw.key) || !Array.isArray(raw.values)) {
    return null;
  }
  const values: OptionValue[] = raw.values.filter(isRecord).flatMap((item) =>
    text(item.value)
      ? [
          {
            value: text(item.value),
            name: text(item.name) || text(item.value),
            label: text(item.label) || text(item.name) || text(item.value),
            color: color(item.color),
            image: imageUrl(item.image),
          },
        ]
      : [],
  );
  return {
    key: text(raw.key),
    name: text(raw.name) || text(raw.key),
    type: SWATCH_TYPES.find((type) => type === raw.type) ?? "label",
    shape: SWATCH_SHAPES.find((shape) => shape === raw.shape) ?? "default",
    size: pixels(raw.size),
    width: pixels(raw.width),
    height: pixels(raw.height),
    values,
  };
}

function mapVariable(
  raw: WooProduct,
  extension: WooVeeProduct,
): Partial<Product> {
  const range = raw.prices.price_range;
  const unit = raw.prices.currency_minor_unit;
  const options = Array.isArray(extension.options)
    ? extension.options
        .map(mapOption)
        .filter((option): option is ProductOption => option !== null)
    : [];
  // Store API names a variation's attributes by their names, not keys.
  const keyByName = new Map(options.map((option) => [option.name, option.key]));
  const variations = (raw.variations ?? []).map((variation) => {
    const values: Record<string, string | null> = {};
    for (const attribute of variation.attributes) {
      const key = keyByName.get(attribute.name);
      if (key) values[key] = attribute.value || null;
    }
    // An option the variation does not mention is "Any" as well.
    for (const option of options) {
      if (!(option.key in values)) values[option.key] = null;
    }
    return { id: String(variation.id), values };
  });
  const defaults: Record<string, string> = {};
  if (isRecord(extension.defaults)) {
    for (const [key, value] of Object.entries(extension.defaults)) {
      if (typeof value === "string" && value) defaults[key] = value;
    }
  }
  return {
    options,
    variations,
    defaults,
    catalogOption:
      typeof extension.catalogOption === "string"
        ? extension.catalogOption
        : null,
    ...(range && range.max_amount !== range.min_amount
      ? {
          price: minorToDecimal(range.min_amount, unit),
          maxPrice: minorToDecimal(range.max_amount, unit),
        }
      : {}),
  };
}

function mapChoices(raw: unknown): VariantChoice[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRecord).flatMap((choice) =>
    text(choice.key)
      ? [
          {
            key: text(choice.key),
            name: text(choice.name) || text(choice.key),
            value: text(choice.value) || null,
            label: text(choice.label) || null,
            values: Array.isArray(choice.values)
              ? choice.values
                  .filter(isRecord)
                  .filter((item) => text(item.value))
                  .map((item) => ({
                    value: text(item.value),
                    label: text(item.label) || text(item.value),
                  }))
              : [],
          },
        ]
      : [],
  );
}

// Address fields are what the shopper typed, not WordPress-generated HTML, so
// they are not passed through htmlToText.
export function mapReceipt(raw: WooOrder): OrderReceipt {
  const shipping = raw.shipping_address;
  const totals = raw.totals;
  return {
    orderNumber: raw.id,
    totalPrice: minorToDecimal(totals.total_price, totals.currency_minor_unit),
    currency: totals.currency_code,
    recipientName: joinFilled([shipping.first_name, shipping.last_name], " "),
    recipientPhone: shipping.phone || raw.billing_address.phone,
    shippingAddress: joinFilled([shipping.address_1, shipping.address_2], ", "),
    deliveryArea: addressDeliveryArea(shipping),
  };
}

// WooCommerce computes every amount; this only converts them. Subtotals are
// before discount, matching how the checkout summary lists the discount.
export function mapQuote(raw: WooCart): OrderQuote {
  const totals = raw.totals;
  const money = (minor: string) =>
    minorToDecimal(minor, totals.currency_minor_unit);
  return {
    items: raw.items.map((item) => ({
      productId: bagKey(String(item.id), cartItemAny(item)),
      productName: htmlToText(item.name),
      ...variationText(item),
      quantity: item.quantity,
      unitPrice: minorToDecimal(
        item.prices.price,
        item.prices.currency_minor_unit,
      ),
      subtotal: minorToDecimal(
        item.totals.line_subtotal,
        item.totals.currency_minor_unit,
      ),
    })),
    subtotalPrice: money(totals.total_items),
    shippingFee: money(shippingMinor(raw)),
    discountAmount: money(totals.total_discount),
    totalPrice: money(totals.total_price),
    couponCode: raw.coupons[0]?.code ?? null,
    currency: totals.currency_code,
  };
}

/** A variation's values as WooCommerce names them, e.g. "Rose · 10 ml". */
function variationText(item: WooCartItem): { options?: string } {
  const options = (item.variation ?? [])
    .map((value) => htmlToText(value.value))
    .filter(Boolean)
    .join(" · ");
  return options ? { options } : {};
}

/** Values chosen for a variation's "Any" options (Vee Core), as slugs. */
export function cartItemAny(item: WooCartItem): Record<string, string> {
  const any = item.extensions?.vee?.any;
  const values: Record<string, string> = {};
  if (isRecord(any)) {
    for (const [key, value] of Object.entries(any)) {
      if (typeof value === "string" && value) values[key] = value;
    }
  }
  return values;
}

// A cart that needs delivery but has no chosen rate would otherwise show
// "0.00" shipping: free delivery that checkout then refuses.
function shippingMinor(raw: WooCart): string {
  if (!raw.needs_shipping) return raw.totals.total_shipping ?? "0";
  if (!raw.has_calculated_shipping || raw.totals.total_shipping === null) {
    throw new Error("Delivery could not be calculated. Please try again.");
  }
  const hasRate = raw.shipping_rates.every((pkg) =>
    pkg.shipping_rates.some((rate) => rate.selected),
  );
  if (!hasRate) throw new Error(SERVICE_AREA_MESSAGE);
  return raw.totals.total_shipping;
}

// Reviewer names are stored entity-encoded and review text is wpautop HTML.
// The Store API does not expose the reviewer's user ID; accounts (Phase 4)
// will need it for "edit my review".
export function mapReview(raw: WooReview): Review {
  const gmt = raw.date_created_gmt;
  return {
    id: String(raw.id),
    rating: raw.rating ?? 0,
    comment: optionalText(raw.review),
    username: htmlToText(raw.reviewer),
    createdAt: /(Z|[+-]\d{2}:?\d{2})$/i.test(gmt) ? gmt : `${gmt}Z`,
    productId: String(raw.product_id),
    userId: "",
  };
}
