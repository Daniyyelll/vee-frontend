import { describe, expect, it } from "vitest";
import categoriesFixture from "../../../wordpress/fixtures/store-categories.json";
import receiptFixture from "../../../wordpress/fixtures/store-order-receipt.json";
import productFixture from "../../../wordpress/fixtures/store-product.json";
import { mapCategory, mapProduct, mapReceipt } from "./mappers";
import type { WooAddress, WooOrder, WooProduct } from "./types";

const lipBalmImage =
  "http://localhost:8097/wp-content/uploads/2026/12/lip-balm.png";

// The return type makes tsc check the captured fixture against WooProduct.
function product(overrides: Partial<WooProduct> = {}): WooProduct {
  return { ...productFixture, ...overrides };
}

// Same idea for WooOrder; overrides apply to the shipping address.
function receipt(shipping: Partial<WooAddress> = {}): WooOrder {
  return {
    ...receiptFixture,
    shipping_address: { ...receiptFixture.shipping_address, ...shipping },
  };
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

describe("mapReceipt", () => {
  it("maps the captured order receipt fixture", () => {
    expect(mapReceipt(receipt())).toEqual({
      orderNumber: 21,
      totalPrice: "420.00",
      currency: "EGP",
      recipientName: "Test Customer",
      recipientPhone: "01000000000",
      shippingAddress: "12 Street 90",
      deliveryArea: "New Cairo",
    });
  });

  it("joins the second address line when there is one", () => {
    expect(
      mapReceipt(receipt({ address_2: "Apartment 4" })).shippingAddress,
    ).toBe("12 Street 90, Apartment 4");
  });

  it("does not leave a trailing space when there is no last name", () => {
    expect(
      mapReceipt(receipt({ first_name: "Mona", last_name: "" })).recipientName,
    ).toBe("Mona");
  });

  it("falls back to the billing phone when shipping has none", () => {
    const order = receipt({ phone: "" });
    order.billing_address = { ...order.billing_address, phone: "01111111111" };

    expect(mapReceipt(order).recipientPhone).toBe("01111111111");
  });

  it("has no delivery area for an address outside the service area", () => {
    const outside = receipt({ state: "EGALX", city: "Alexandria" });

    expect(mapReceipt(outside).deliveryArea).toBeNull();
  });
});
