import { afterEach, describe, expect, it, vi } from "vitest";
import emptyCartFixture from "../../../wordpress/fixtures/store-cart-empty.json";
import cartFixture from "../../../wordpress/fixtures/store-cart-giza.json";
import categoriesFixture from "../../../wordpress/fixtures/store-categories.json";
import checkoutFixture from "../../../wordpress/fixtures/store-checkout-cod.json";
import receiptFixture from "../../../wordpress/fixtures/store-order-receipt.json";
import productFixture from "../../../wordpress/fixtures/store-product.json";
import { resetBoot } from "../../boot";
import { ApiError } from "../client";
import { resetWooSession } from "./client";
import { SERVICE_AREA_MESSAGE } from "./delivery";
import { mapReceipt } from "./mappers";
import {
  guestQuote,
  listCategories,
  listProducts,
  listReviews,
  getProduct,
  orderReceipt,
  placeGuestOrder,
} from "./storefront";
import type { GuestOrder } from "./storefront";
import type { WooCart } from "./types";

type Recorded = { method: string; path: string; body: any };
type Reply = { status?: number; body: unknown };
type Routes = Record<string, (body: any) => Reply | Promise<Reply>>;

// A fake Store API: routes are "METHOD /path?query" without the /wp-json base.
function fakeStore(routes: Routes) {
  const requests: Recorded[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const method = init.method ?? "GET";
    const path = url.replace(/^\/wp-json/, "");
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, path, body });
    const route = routes[`${method} ${path}`];
    const reply = route
      ? await route(body)
      : { status: 404, body: { code: "rest_no_route" } };
    return new Response(JSON.stringify(reply.body), {
      status: reply.status ?? 200,
      headers: { Nonce: "nonce-1" },
    });
  });
  return requests;
}

// Answers a batch with one reply per sub-request.
function batch(replies: (request: any) => Reply) {
  return (body: { requests: any[] }) => ({
    body: { responses: body.requests.map(replies) },
  });
}

function batched(requests: Recorded[]) {
  return requests
    .filter((request) => request.path === "/wc/store/v1/batch")
    .flatMap((request) =>
      request.body.requests.map(({ path, body }: any) => ({ path, body })),
    );
}

const giza: WooCart = cartFixture;
// A new visitor's real cart: no items, no address, so no shipping either.
const emptyCart: WooCart = emptyCartFixture;
const lipBalm = giza.items[0];

afterEach(() => {
  vi.unstubAllGlobals();
  resetWooSession();
});

describe("catalog", () => {
  it("lists up to 100 products", async () => {
    const requests = fakeStore({
      "GET /wc/store/v1/products?per_page=100": () => ({
        body: [productFixture],
      }),
    });

    const products = await listProducts();

    expect(products.map((product) => product.id)).toEqual(["12"]);
    expect(requests).toHaveLength(1);
  });

  it("loads one product by its slug", async () => {
    fakeStore({
      "GET /wc/store/v1/products/lip%20balm": () => ({ body: productFixture }),
    });

    await expect(getProduct("lip balm")).resolves.toMatchObject({
      productSlug: "lip-balm",
      price: "170.00",
    });
  });

  describe("with a product embedded in the page (boot JSON)", () => {
    function embed(text: string) {
      document.body.innerHTML = `<script type="application/json" id="vee-boot">${text}</script>`;
      resetBoot();
    }

    afterEach(() => {
      document.body.innerHTML = "";
      resetBoot();
    });

    it("uses it for the first request only, then asks the API", async () => {
      embed(JSON.stringify({ product: productFixture }));
      const requests = fakeStore({
        "GET /wc/store/v1/products/lip-balm": () => ({ body: productFixture }),
      });

      await expect(getProduct("lip-balm")).resolves.toMatchObject({
        productSlug: "lip-balm",
        price: "170.00",
      });
      expect(requests).toHaveLength(0);

      await getProduct("lip-balm");
      expect(requests).toHaveLength(1);
    });

    it("ignores it for another product", async () => {
      embed(JSON.stringify({ product: productFixture }));
      const requests = fakeStore({
        "GET /wc/store/v1/products/face-cream": () => ({
          body: { ...productFixture, slug: "face-cream" },
        }),
      });

      await expect(getProduct("face-cream")).resolves.toMatchObject({
        productSlug: "face-cream",
      });
      expect(requests).toHaveLength(1);
    });

    it.each([
      ["broken JSON", "{not json"],
      [
        "a product missing fields",
        JSON.stringify({ product: { slug: "lip-balm" } }),
      ],
      ["a list instead of an object", "[1, 2]"],
    ])("falls back to the API for %s", async (_name, text) => {
      embed(text);
      const requests = fakeStore({
        "GET /wc/store/v1/products/lip-balm": () => ({ body: productFixture }),
      });

      await expect(getProduct("lip-balm")).resolves.toMatchObject({
        productSlug: "lip-balm",
      });
      expect(requests).toHaveLength(1);
    });
  });

  it("reports an unknown product as not found", async () => {
    fakeStore({
      "GET /wc/store/v1/products/nope": () => ({
        status: 404,
        body: { code: "woocommerce_rest_product_invalid_slug" },
      }),
    });

    await expect(getProduct("nope")).rejects.toMatchObject({ status: 404 });
  });

  it("lists categories", async () => {
    fakeStore({
      "GET /wc/store/v1/products/categories": () => ({
        body: categoriesFixture,
      }),
    });

    await expect(listCategories()).resolves.toEqual([
      expect.objectContaining({ id: "16", categoryName: "Lip Care" }),
    ]);
  });

  it("pages reviews 20 at a time from an offset", async () => {
    const requests = fakeStore({
      "GET /wc/store/v1/products/reviews?product_id=12&per_page=20&offset=20":
        () => ({ body: [] }),
    });

    await expect(listReviews("12", 20)).resolves.toEqual([]);
    expect(requests).toHaveLength(1);
  });
});

describe("guestQuote", () => {
  it("gives a brand-new cart its items and an address in one batch", async () => {
    const requests = fakeStore({
      "GET /wc/store/v1/cart": () => ({ body: emptyCart }),
      "POST /wc/store/v1/batch": batch(() => ({ status: 201, body: giza })),
    });

    const quote = await guestQuote([{ productId: "12", quantity: 1 }], null);

    // An empty cart reports needs_shipping=false, but it will need shipping
    // once the items land, and the quote must include delivery.
    expect(batched(requests)).toEqual([
      { path: "/wc/store/v1/cart/add-item", body: { id: 12, quantity: 1 } },
      {
        path: "/wc/store/v1/cart/update-customer",
        body: {
          shipping_address: { country: "EG", state: "EGC", city: "Cairo" },
        },
      },
    ]);
    expect(quote.totalPrice).toBe("250.00");
  });

  it("removes dropped items and corrects changed quantities", async () => {
    const extra = { ...lipBalm, id: 99, key: "line-99" };
    const requests = fakeStore({
      "GET /wc/store/v1/cart": () => ({
        body: { ...giza, items: [lipBalm, extra] },
      }),
      "POST /wc/store/v1/batch": batch(() => ({ body: giza })),
    });

    await guestQuote([{ productId: "12", quantity: 3 }], null);

    expect(batched(requests)).toEqual([
      { path: "/wc/store/v1/cart/remove-item", body: { key: "line-99" } },
      {
        path: "/wc/store/v1/cart/update-item",
        body: { key: lipBalm.key, quantity: 3 },
      },
    ]);
  });

  it("changes nothing when the server cart already matches the bag", async () => {
    const requests = fakeStore({
      "GET /wc/store/v1/cart": () => ({ body: giza }),
    });

    const quote = await guestQuote([{ productId: "12", quantity: 1 }], null);

    expect(requests.map((request) => request.method)).toEqual(["GET"]);
    expect(quote.shippingFee).toBe("80.00");
  });

  it("swaps an old coupon for the requested one", async () => {
    const requests = fakeStore({
      "GET /wc/store/v1/cart": () => ({
        body: { ...giza, coupons: [{ code: "old" }] },
      }),
      "POST /wc/store/v1/batch": batch(() => ({ body: giza })),
    });

    await guestQuote([{ productId: "12", quantity: 1 }], " WELCOME10 ");

    expect(batched(requests)).toEqual([
      { path: "/wc/store/v1/cart/remove-coupon", body: { code: "old" } },
      { path: "/wc/store/v1/cart/apply-coupon", body: { code: "welcome10" } },
    ]);
  });

  it("keeps a coupon that is already applied", async () => {
    const requests = fakeStore({
      "GET /wc/store/v1/cart": () => ({
        body: { ...giza, coupons: [{ code: "welcome10" }] },
      }),
    });

    await guestQuote([{ productId: "12", quantity: 1 }], "welcome10");

    expect(batched(requests)).toEqual([]);
  });

  it("gives a cart without an address a provisional in-zone one", async () => {
    const requests = fakeStore({
      "GET /wc/store/v1/cart": () => ({
        body: { ...giza, has_calculated_shipping: false },
      }),
      "POST /wc/store/v1/batch": batch(() => ({ body: giza })),
    });

    await guestQuote([{ productId: "12", quantity: 1 }], null);

    expect(batched(requests)).toEqual([
      {
        path: "/wc/store/v1/cart/update-customer",
        body: {
          shipping_address: { country: "EG", state: "EGC", city: "Cairo" },
        },
      },
    ]);
  });

  it("reports the first change WooCommerce rejected", async () => {
    fakeStore({
      "GET /wc/store/v1/cart": () => ({ body: giza }),
      "POST /wc/store/v1/batch": batch(() => ({
        status: 400,
        body: {
          code: "woocommerce_rest_cart_coupon_error",
          message: "Coupon &quot;nope&quot; does not exist!",
        },
      })),
    });

    const error = await guestQuote(
      [{ productId: "12", quantity: 1 }],
      "nope",
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      message: 'Coupon "nope" does not exist!',
    });
  });

  it("runs one cart sync at a time so add-item never doubles a line", async () => {
    let cart = emptyCart;
    const requests = fakeStore({
      "GET /wc/store/v1/cart": () => ({ body: cart }),
      "POST /wc/store/v1/batch": batch(() => {
        cart = giza;
        return { status: 201, body: giza };
      }),
    });
    const bag = [{ productId: "12", quantity: 1 }];

    await Promise.all([guestQuote(bag, null), guestQuote(bag, null)]);

    expect(requests.map((request) => request.method)).toEqual([
      "GET",
      "POST",
      "GET",
    ]);
  });
});

describe("placeGuestOrder", () => {
  const order: GuestOrder = {
    name: "Mona Ali Hassan",
    email: "test@example.test",
    phone: "01000000000",
    shippingAddress: "12 Street 90",
    deliveryArea: "Giza",
    couponCode: null,
    expectedTotal: "250.00",
    items: [{ productId: "12", quantity: 1 }],
  };
  const address = {
    first_name: "Mona",
    last_name: "Ali Hassan",
    company: "",
    address_1: "12 Street 90",
    address_2: "",
    city: "Giza",
    state: "EGGZ",
    postcode: "",
    country: "EG",
    phone: "01000000000",
  };
  const receiptPath =
    "/wc/store/v1/order/21?key=wc_order_LJWH9n3xGMLjj&billing_email=test%40example.test";

  function shop(overrides: Routes = {}) {
    return fakeStore({
      "GET /wc/store/v1/cart": () => ({ body: giza }),
      "POST /wc/store/v1/batch": batch(() => ({ body: giza })),
      "POST /wc/store/v1/checkout": () => ({ body: checkoutFixture }),
      [`GET ${receiptPath}`]: () => ({ body: receiptFixture }),
      ...overrides,
    });
  }

  it("sets the real address, then places a COD order for the confirmed total", async () => {
    const requests = shop();

    const placed = await placeGuestOrder(order);

    expect(batched(requests)).toEqual([
      {
        path: "/wc/store/v1/cart/update-customer",
        body: {
          shipping_address: address,
          billing_address: { ...address, email: order.email },
        },
      },
    ]);
    const checkout = requests.find((r) => r.path === "/wc/store/v1/checkout");
    expect(checkout?.body).toEqual({
      billing_address: { ...address, email: order.email },
      shipping_address: address,
      payment_method: "cod",
      expected_total: "25000",
    });
    expect(placed).toEqual({
      ...mapReceipt(receiptFixture),
      receiptToken:
        "key=wc_order_LJWH9n3xGMLjj&billing_email=test%40example.test",
      guestEmail: order.email,
      user: null,
    });
  });

  it("sends a one-word name as the first name only", async () => {
    const requests = shop();

    await placeGuestOrder({ ...order, name: "  Mona  " });

    const checkout = requests.find((r) => r.path === "/wc/store/v1/checkout");
    expect(checkout?.body.billing_address).toMatchObject({
      first_name: "Mona",
      last_name: "",
    });
  });

  it("stops before checkout when WooCommerce offers no delivery", async () => {
    const undeliverable = { ...giza, shipping_rates: [{ shipping_rates: [] }] };
    const requests = shop({
      "POST /wc/store/v1/batch": batch(() => ({ body: undeliverable })),
    });

    await expect(placeGuestOrder(order)).rejects.toThrow(SERVICE_AREA_MESSAGE);
    expect(requests.some((r) => r.path === "/wc/store/v1/checkout")).toBe(
      false,
    );
  });

  it("still confirms a placed order when its receipt cannot be loaded", async () => {
    shop({ [`GET ${receiptPath}`]: () => ({ status: 500, body: {} }) });

    await expect(placeGuestOrder(order)).resolves.toMatchObject({
      orderNumber: 21,
      totalPrice: "250.00",
      currency: "EGP",
      recipientName: "Mona Ali Hassan",
      recipientPhone: "01000000000",
      shippingAddress: "12 Street 90",
      deliveryArea: "Giza",
      guestEmail: order.email,
    });
  });
});

describe("orderReceipt", () => {
  const token = "key=wc_order_LJWH9n3xGMLjj&billing_email=test%40example.test";

  it("loads a guest order with its key and billing email", async () => {
    fakeStore({
      "GET /wc/store/v1/order/21?key=wc_order_LJWH9n3xGMLjj&billing_email=test%40example.test":
        () => ({ body: receiptFixture }),
    });

    await expect(orderReceipt(21, token)).resolves.toEqual(
      mapReceipt(receiptFixture),
    );
  });

  it("treats a token saved by the old backend as not found", async () => {
    const requests = fakeStore({});

    await expect(orderReceipt(42, "old-opaque-token")).rejects.toMatchObject({
      status: 404,
    });
    expect(requests).toHaveLength(0);
  });

  it("treats a wrong key or email as not found", async () => {
    fakeStore({
      "GET /wc/store/v1/order/21?key=wc_order_LJWH9n3xGMLjj&billing_email=test%40example.test":
        () => ({
          status: 401,
          body: { code: "woocommerce_rest_invalid_billing_email" },
        }),
    });

    await expect(orderReceipt(21, token)).rejects.toMatchObject({
      status: 404,
    });
  });
});
