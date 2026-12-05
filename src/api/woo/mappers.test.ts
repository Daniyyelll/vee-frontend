import { describe, expect, it } from "vitest";
import categoriesFixture from "../../../wordpress/fixtures/store-categories.json";
import productFixture from "../../../wordpress/fixtures/store-product.json";
import { mapCategory, mapProduct } from "./mappers";
import type { WooProduct } from "./types";

const lipBalmImage =
  "http://localhost:8097/wp-content/uploads/2026/12/lip-balm.png";

// The return type makes tsc check the captured fixture against WooProduct.
function product(overrides: Partial<WooProduct> = {}): WooProduct {
  return { ...productFixture, ...overrides };
}

describe("mapCategory", () => {
  it("maps the captured category fixture", () => {
    expect(categoriesFixture.map(mapCategory)).toEqual([
      {
        id: "16",
        categoryName: "Lip Care",
        description: null,
        slug: "lip-care",
      },
    ]);
  });

  it("decodes the name and reduces the description to text", () => {
    const category = mapCategory({
      ...categoriesFixture[0],
      name: "Skin &amp; Body",
      description: "<p>For dry skin.</p>\n",
    });

    expect(category.categoryName).toBe("Skin & Body");
    expect(category.description).toBe("For dry skin.");
  });
});

describe("mapProduct", () => {
  it("maps the captured product fixture", () => {
    expect(mapProduct(product())).toEqual({
      id: "12",
      productSlug: "lip-balm",
      categoryId: "16",
      productName: "Lip Balm",
      description: null,
      price: "170.00",
      currency: "EGP",
      stockQuantity: 3,
      imageUrl: lipBalmImage,
      imageUrls: [lipBalmImage],
    });
  });

  it("decodes the product name", () => {
    expect(mapProduct(product({ name: "Rose &amp; Oud" })).productName).toBe(
      "Rose & Oud",
    );
  });

  it("reduces the HTML description to text", () => {
    const mapped = mapProduct(
      product({ description: "<p>Soft, tinted balm.</p>\n" }),
    );

    expect(mapped.description).toBe("Soft, tinted balm.");
  });

  it("falls back to the short description", () => {
    const mapped = mapProduct(
      product({ description: "", short_description: "<p>Tinted.</p>\n" }),
    );

    expect(mapped.description).toBe("Tinted.");
  });

  it("prefers the full description over the short one", () => {
    const mapped = mapProduct(
      product({ description: "<p>Full.</p>", short_description: "Short." }),
    );

    expect(mapped.description).toBe("Full.");
  });

  it("charges the current price, which is the sale price during a sale", () => {
    const prices = { ...productFixture.prices, price: "15000" };

    expect(mapProduct(product({ prices })).price).toBe("150.00");
  });

  it.each<[Partial<WooProduct>, string]>([
    [{ is_in_stock: false }, "out of stock"],
    [{ is_purchasable: false }, "not purchasable"],
  ])("has no stock to sell when %j (%s)", (overrides) => {
    expect(mapProduct(product(overrides)).stockQuantity).toBe(0);
  });

  it("keeps every photo in order", () => {
    const images = [{ src: "/a.png" }, { src: "/b.png" }];
    const mapped = mapProduct(product({ images }));

    expect(mapped.imageUrl).toBe("/a.png");
    expect(mapped.imageUrls).toEqual(["/a.png", "/b.png"]);
  });

  it("has no image URL when the product has no photos", () => {
    const mapped = mapProduct(product({ images: [] }));

    expect(mapped.imageUrl).toBeNull();
    expect(mapped.imageUrls).toEqual([]);
  });

  it("uses the first of several categories", () => {
    const categories = [{ id: 20 }, { id: 16 }];

    expect(mapProduct(product({ categories })).categoryId).toBe("20");
  });

  it("has an empty category id when the product has none", () => {
    expect(mapProduct(product({ categories: [] })).categoryId).toBe("");
  });
});
