// Store API responses → Vee's own types. Components only ever see the Vee
// types, so WooCommerce's shapes stop at this file (ARCHITECTURE.md §1.3).

import type { Category, Product } from "../store";
import { minorToDecimal } from "./money";
import { htmlToText } from "./text";
import type { WooCategory, WooProduct } from "./types";

// Optional HTML field → plain text, where nothing left means "none".
function optionalText(html: string): string | null {
  return htmlToText(html) || null;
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
