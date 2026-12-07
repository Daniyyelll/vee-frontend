import { afterEach, expect, it, vi } from "vitest";
import {
  categoryForSlug,
  categorySlugFromPath,
  collectionPath,
  contentPageFromPath,
  isStorefrontPath,
  pageTitle,
  productSlugFromPath,
} from "./routes";

afterEach(() => {
  vi.unstubAllEnvs();
});

const lipCare = { id: "16", slug: "lip-care" };

it("builds collection URLs from category slugs, not ids", () => {
  expect(collectionPath()).toBe("/collection");
  expect(collectionPath(null)).toBe("/collection");
  expect(collectionPath(lipCare)).toBe("/collection/lip-care");
  expect(collectionPath({ id: "7", slug: "soins & huiles" })).toBe(
    "/collection/soins%20%26%20huiles",
  );
  expect(collectionPath({ id: "7", slug: null })).toBe("/collection/7");
});

it("reads the category slug from a collection URL", () => {
  expect(categorySlugFromPath("/collection/lip-care")).toBe("lip-care");
  // WooCommerce nests child categories: /collection/{parent}/{child}.
  expect(categorySlugFromPath("/collection/skin/serums")).toBe("serums");
  expect(categorySlugFromPath("/collection/soins%20%26%20huiles")).toBe(
    "soins & huiles",
  );
  expect(categorySlugFromPath("/collection")).toBeNull();
  expect(categorySlugFromPath("/collection/")).toBeNull();
  expect(categorySlugFromPath("/collection/%E0%A4%A")).toBeNull();
  expect(categorySlugFromPath("/products/lip-balm")).toBeNull();
});

it("finds a category by the slug in its URL", () => {
  const categories = [
    { id: "16", categoryName: "Lip Care", description: null, slug: "lip-care" },
    { id: "17", categoryName: "Skin", description: null, slug: null },
  ];
  expect(categoryForSlug(categories, "lip-care")?.id).toBe("16");
  expect(categoryForSlug(categories, "17")?.id).toBe("17");
  expect(categoryForSlug(categories, "16")).toBeUndefined();
  expect(categoryForSlug(categories, "nope")).toBeUndefined();
});

it("reads the product slug from a product URL", () => {
  expect(productSlugFromPath("/products/lip-balm")).toBe("lip-balm");
  expect(productSlugFromPath("/products/lip-balm/extra")).toBeNull();
  expect(productSlugFromPath("/products")).toBeNull();
});

it("knows which URLs the storefront renders", () => {
  for (const path of [
    "/",
    "/collection",
    "/collection/lip-care",
    "/products/lip-balm",
    "/checkout",
    "/order-confirmation",
  ]) {
    expect(isStorefrontPath(path), path).toBe(true);
  }
  for (const path of [
    "/nope",
    "/products",
    "/collection/",
    "/cart",
    "/my-account",
    "/sample-page",
  ]) {
    expect(isStorefrontPath(path), path).toBe(false);
  }
});

it("adds the account URLs only while accounts are on", () => {
  vi.stubEnv("VITE_FEATURE_ACCOUNTS", "false");
  expect(isStorefrontPath("/profile")).toBe(false);
  expect(isStorefrontPath("/reset-password")).toBe(false);
  vi.stubEnv("VITE_FEATURE_ACCOUNTS", "true");
  expect(isStorefrontPath("/profile")).toBe(true);
  expect(isStorefrontPath("/reset-password")).toBe(true);
});

it("titles each page, and calls an unknown URL not found", () => {
  vi.stubEnv("VITE_FEATURE_ACCOUNTS", "false");
  expect(pageTitle("/")).toBe("Vee — A moment, just for you.");
  expect(pageTitle("/collection")).toBe("The collection — Vee");
  expect(pageTitle("/collection/lip-care")).toBe("The collection — Vee");
  expect(pageTitle("/checkout")).toBe("Checkout — Vee");
  expect(pageTitle("/order-confirmation")).toBe("Order placed — Vee");
  expect(pageTitle("/nope")).toBe("Page not found — Vee");
  expect(pageTitle("/profile")).toBe("Page not found — Vee");
  vi.stubEnv("VITE_FEATURE_ACCOUNTS", "true");
  expect(pageTitle("/profile")).toBe("Your profile — Vee");
});

it("knows the policy pages staff edit in wp-admin", () => {
  expect(contentPageFromPath("/privacy-policy")).toBe("privacy-policy");
  expect(contentPageFromPath("/terms")).toBe("terms");
  expect(contentPageFromPath("/delivery")).toBe("delivery");
  expect(contentPageFromPath("/returns")).toBe("returns");
  for (const path of [
    "/",
    "/terms/",
    "/terms/extra",
    "/sample-page",
    "/cart",
  ]) {
    expect(contentPageFromPath(path), path).toBeNull();
  }
  for (const path of ["/privacy-policy", "/terms", "/delivery", "/returns"]) {
    expect(isStorefrontPath(path), path).toBe(true);
  }
});

it("titles the policy pages until their own title arrives", () => {
  expect(pageTitle("/privacy-policy")).toBe("Privacy policy — Vee");
  expect(pageTitle("/terms")).toBe("Terms of sale — Vee");
  expect(pageTitle("/delivery")).toBe("Delivery — Vee");
  expect(pageTitle("/returns")).toBe("Returns — Vee");
});
