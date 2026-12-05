// Store API responses → Vee's own types. Components only ever see the Vee
// types, so WooCommerce's shapes stop at this file (ARCHITECTURE.md §1.3).

import type {
  Category,
  OrderQuote,
  OrderReceipt,
  Product,
  Review,
} from "../store";
import { addressDeliveryArea, SERVICE_AREA_MESSAGE } from "./delivery";
import { minorToDecimal } from "./money";
import { htmlToText } from "./text";
import type {
  WooCart,
  WooCategory,
  WooOrder,
  WooProduct,
  WooReview,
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
  return {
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
      productId: String(item.id),
      productName: htmlToText(item.name),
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
