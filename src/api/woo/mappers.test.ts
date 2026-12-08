import { describe, expect, it } from "vitest";
import categoriesFixture from "../../../wordpress/fixtures/store-categories.json";
import cartFixture from "../../../wordpress/fixtures/store-cart-giza.json";
import receiptFixture from "../../../wordpress/fixtures/store-order-receipt.json";
import productFixture from "../../../wordpress/fixtures/store-product.json";
import reviewsFixture from "../../../wordpress/fixtures/store-reviews-lip-balm.json";
import variableFixture from "../../../wordpress/fixtures/store-product-variable.json";
import variableLocalFixture from "../../../wordpress/fixtures/store-product-variable-local.json";
import variationAnyFixture from "../../../wordpress/fixtures/store-variation-any.json";
import variationsCartFixture from "../../../wordpress/fixtures/store-cart-variations.json";
import { SERVICE_AREA_MESSAGE } from "./delivery";
import {
  mapCategory,
  mapProduct,
  mapQuote,
  mapReceipt,
  mapReview,
} from "./mappers";
import type { WooAddress, WooCart, WooOrder, WooProduct } from "./types";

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

// Same idea for WooCart; `totals` overrides merge into the captured totals.
function cart(
  overrides: Partial<WooCart> = {},
  totals: Partial<WooCart["totals"]> = {},
): WooCart {
  return {
    ...cartFixture,
    ...overrides,
    totals: { ...cartFixture.totals, ...totals },
  };
}

describe("mapQuote", () => {
  it("maps the captured Giza cart fixture", () => {
    expect(mapQuote(cart())).toEqual({
      items: [
        {
          productId: "12",
          productName: "Lip Balm",
          quantity: 1,
          unitPrice: "170.00",
          subtotal: "170.00",
        },
      ],
      subtotalPrice: "170.00",
      shippingFee: "80.00",
      discountAmount: "0.00",
      totalPrice: "250.00",
      couponCode: null,
      currency: "EGP",
    });
  });

  it("uses WooCommerce's line subtotal for several units", () => {
    const [item] = cartFixture.items;
    const items = [
      {
        ...item,
        quantity: 2,
        totals: { ...item.totals, line_subtotal: "34000" },
      },
    ];

    expect(mapQuote(cart({ items })).items[0]).toMatchObject({
      quantity: 2,
      unitPrice: "170.00",
      subtotal: "340.00",
    });
  });

  it("decodes item names", () => {
    const items = [{ ...cartFixture.items[0], name: "Rose &amp; Oud" }];

    expect(mapQuote(cart({ items })).items[0].productName).toBe("Rose & Oud");
  });

  it("reports the applied coupon and WooCommerce's discounted total", () => {
    const quote = mapQuote(
      cart(
        { coupons: [{ code: "welcome10" }] },
        { total_discount: "1700", total_price: "23300" },
      ),
    );

    expect(quote).toMatchObject({
      couponCode: "welcome10",
      subtotalPrice: "170.00",
      discountAmount: "17.00",
      totalPrice: "233.00",
    });
  });

  it("charges no shipping when nothing in the cart needs shipping", () => {
    const quote = mapQuote(
      cart(
        { needs_shipping: false, shipping_rates: [] },
        { total_shipping: null },
      ),
    );

    expect(quote.shippingFee).toBe("0.00");
  });

  it("refuses to quote before shipping is calculated", () => {
    const uncalculated = cart(
      { has_calculated_shipping: false, shipping_rates: [] },
      { total_shipping: null },
    );

    expect(() => mapQuote(uncalculated)).toThrow(/delivery/i);
  });

  it("explains the service area instead of quoting free delivery", () => {
    const outside = cart(
      { shipping_rates: [{ shipping_rates: [] }] },
      { total_shipping: "0", total_price: "17000" },
    );

    expect(() => mapQuote(outside)).toThrow(SERVICE_AREA_MESSAGE);
  });
});

// Shaped like ProductReviewSchema.php's response (the fixture has no reviews).
const reviewResponse = {
  id: 7,
  date_created: "2026-12-05T03:00:00",
  formatted_date_created: "December 5, 2026",
  date_created_gmt: "2026-12-05T01:00:00",
  product_id: 12,
  product_name: "Lip Balm",
  product_permalink: "http://localhost:8097/products/lip-balm/",
  reviewer: "Mona &amp; Sara",
  review: "<p>Soft &amp; light.</p>\n",
  rating: 5,
  verified: true,
};

describe("mapReview", () => {
  // Captured in Phase 1 step 6 from a probe review on Lip Balm. Its reviewer
  // name was stored pre-encoded, so it shows the API passes names through.
  it("maps the captured review fixture", () => {
    expect(reviewsFixture.map(mapReview)).toEqual([
      {
        id: "52",
        rating: 4,
        comment: "Soft & light. Lovely",
        username: "Probe & Reviewer",
        createdAt: "2026-12-05T01:26:04Z",
        productId: "12",
        userId: "",
      },
    ]);
  });

  it("maps a Store API review", () => {
    expect(mapReview(reviewResponse)).toEqual({
      id: "7",
      rating: 5,
      comment: "Soft & light.",
      username: "Mona & Sara",
      createdAt: "2026-12-05T01:00:00Z",
      productId: "12",
      userId: "",
    });
  });

  it("treats a review without a rating or text as empty", () => {
    const mapped = mapReview({ ...reviewResponse, rating: null, review: "" });

    expect(mapped.rating).toBe(0);
    expect(mapped.comment).toBeNull();
  });

  it("keeps a time zone that WooCommerce already supplied", () => {
    const mapped = mapReview({
      ...reviewResponse,
      date_created_gmt: "2026-12-05T01:00:00+00:00",
    });

    expect(mapped.createdAt).toBe("2026-12-05T01:00:00+00:00");
  });
});

describe("variable products (Vee Core extensions.vee)", () => {
  // Captured from wordpress/fixtures/seed-variations.php; the type annotations
  // make tsc check the fixtures against the Woo types.
  const tintRaw: WooProduct = variableFixture;
  const glowRaw: WooProduct = variableLocalFixture;
  const berryRaw: WooProduct = variationAnyFixture;

  it("maps options in shop order, with swatch data and wp-admin's defaults", () => {
    const tint = mapProduct(tintRaw);

    expect(tint.price).toBe("150.00");
    expect(tint.maxPrice).toBe("250.00");
    expect(tint.defaults).toEqual({ pa_shade: "nude" });
    expect(tint.catalogOption).toBeNull();
    expect(tint.options).toEqual([
      {
        key: "pa_shade",
        name: "Shade",
        type: "color",
        shape: "circle",
        size: 32,
        width: 0,
        height: 0,
        values: [
          {
            value: "berry",
            name: "Berry",
            label: "Berry",
            color: "#7b2340",
            image: null,
          },
          {
            value: "nude",
            name: "Nude",
            label: "Nude",
            color: "#d9a58b",
            image: null,
          },
          {
            value: "rose",
            name: "Rose",
            label: "Rose",
            color: "#c45a6a",
            image: null,
          },
        ],
      },
      expect.objectContaining({ key: "pa_size", type: "label" }),
    ]);
  });

  it("keys each variation's values by option key; Any is null", () => {
    const tint = mapProduct(tintRaw);

    expect(tint.variations).toHaveLength(5);
    expect(tint.variations).toContainEqual({
      id: expect.any(String),
      values: { pa_shade: "berry", pa_size: null },
    });
    expect(tint.variations).toContainEqual({
      id: expect.any(String),
      values: { pa_shade: "rose", pa_size: "10-ml" },
    });
  });

  it("maps a product-only option and the product's own swatch overrides", () => {
    const glow = mapProduct(glowRaw);
    const [finish, scent] = glow.options!;

    expect(finish).toMatchObject({ key: "pa_finish", type: "image" });
    expect(finish.values.every((item) => item.image?.startsWith("http"))).toBe(
      true,
    );
    expect(scent).toMatchObject({ key: "scent", type: "color" });
    expect(scent.values).toEqual([
      {
        value: "Vanilla",
        name: "Vanilla",
        label: "Vanilla",
        color: "#f3e5ab",
        image: null,
      },
      {
        value: "Rose Petal",
        name: "Rose Petal",
        label: "Rose Petal",
        color: "#e8a0b0",
        image: null,
      },
    ]);
    expect(glow.variations![0].values).toEqual({
      pa_finish: "matte",
      scent: "Vanilla",
    });
  });

  it("maps a variation: its product and its choices, Any left open", () => {
    const berry = mapProduct(berryRaw);

    expect(berry.parentId).toBe(String(tintRaw.id));
    expect(berry.price).toBe("160.00");
    expect(berry.stockQuantity).toBe(4);
    expect(berry.choices).toEqual([
      {
        key: "pa_shade",
        name: "Shade",
        value: "berry",
        label: "Berry",
        values: [],
      },
      {
        key: "pa_size",
        name: "Size",
        value: null,
        label: null,
        values: [
          { value: "10-ml", label: "10 ml" },
          { value: "5-ml", label: "5 ml" },
        ],
      },
    ]);
  });

  it("refuses swatch colours and images that are not plain values", () => {
    const hostile = structuredClone(tintRaw) as WooProduct & {
      extensions: { vee: { options: { values: Record<string, unknown>[] }[] } };
    };
    const [rose] = hostile.extensions.vee.options[0].values;
    rose.color = "red;background:url(javascript:alert(1))";
    hostile.extensions.vee.options[0].values[1].color = "url(x)";
    hostile.extensions.vee.options[0].values[2].image = "javascript:alert(1)";

    const values = mapProduct(hostile).options![0].values;
    expect(values.map((item) => item.color)).toEqual([null, null, "#c45a6a"]);
    expect(values[2].image).toBeNull();
  });

  it("still maps a variable product from a site without Vee Core's data", () => {
    const bare = mapProduct({ ...tintRaw, extensions: {} });

    expect(bare.options).toEqual([]);
    expect(bare.variations?.[0].values).toEqual({});
  });

  it("names cart lines by bag key and lists their values", () => {
    const cart: WooCart = {
      ...cartFixture,
      items: variationsCartFixture.items,
    };

    expect(mapQuote(cart).items).toEqual([
      expect.objectContaining({
        productId: `${berryRaw.id}?pa_size=10-ml`,
        productName: "Velvet Lip Tint",
        options: "Berry · 10 ml",
      }),
      expect.objectContaining({
        productId: String(variationsCartFixture.items[1].id),
        options: "Nude · 5 ml",
        quantity: 2,
      }),
    ]);
  });
});
