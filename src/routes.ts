import type { Category } from "./api/store";
import { accountsEnabled } from "./features";

/*
 * The URLs the storefront renders. WordPress serves the same set (theme
 * inc/routes.php) and answers everything else with a 404, so the two lists must
 * agree: wordpress/tests/shell.test.mjs requests each URL from the server.
 */

const COLLECTION = "/collection";

/** URL segment for a category: its WooCommerce slug, or its id if it has none. */
function categorySegment(category: Pick<Category, "id" | "slug">): string {
  return category.slug || category.id;
}

/** `/collection`, or `/collection/{slug}` for one category. */
export function collectionPath(
  category?: Pick<Category, "id" | "slug"> | null,
): string {
  return category
    ? `${COLLECTION}/${encodeURIComponent(categorySegment(category))}`
    : COLLECTION;
}

function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/**
 * Category slug from `/collection/{slug}`. WooCommerce nests child categories as
 * `/collection/{parent}/{child}`, so the last segment names the category.
 */
export function categorySlugFromPath(path: string): string | null {
  const match = path.match(/^\/collection\/(.+)$/);
  const last = match?.[1].split("/").filter(Boolean).pop();
  return last ? decodeSegment(last) : null;
}

export function categoryForSlug<T extends Pick<Category, "id" | "slug">>(
  categories: T[],
  slug: string,
): T | undefined {
  return categories.find((category) => categorySegment(category) === slug);
}

export function productSlugFromPath(path: string): string | null {
  const match = path.match(/^\/products\/([^/]+)$/);
  return match ? decodeSegment(match[1]) : null;
}

export function isStorefrontPath(path: string): boolean {
  if (
    path === "/" ||
    path === COLLECTION ||
    path === "/checkout" ||
    path === "/order-confirmation"
  ) {
    return true;
  }
  if (categorySlugFromPath(path) || productSlugFromPath(path)) return true;
  if (path === "/profile" || path === "/reset-password") {
    return accountsEnabled();
  }
  return false;
}

/**
 * Document title for a storefront URL. Pages that know more (a product's name)
 * set their own once loaded; the server's <head> titles the first load (D2).
 */
export function pageTitle(path: string): string {
  if (!isStorefrontPath(path)) return "Page not found — Vee";
  if (path === COLLECTION || categorySlugFromPath(path)) {
    return "The collection — Vee";
  }
  if (path === "/checkout") return "Checkout — Vee";
  if (path === "/profile") return "Your profile — Vee";
  if (path === "/order-confirmation") return "Order placed — Vee";
  return "Vee — A moment, just for you.";
}
