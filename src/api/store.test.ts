import { afterEach, expect, it, vi } from "vitest";
import { storeApi } from "./store";

afterEach(() => vi.unstubAllGlobals());

it("sends the backend's camel-case password, profile, and review contracts", async () => {
  const fetcher = vi
    .fn()
    .mockImplementation(
      async () => new Response(JSON.stringify({ data: null })),
    );
  vi.stubGlobal("fetch", fetcher);
  await storeApi.register(
    "Buyer",
    "buyer@example.com",
    "example-password",
    "01012345678",
  );
  await storeApi.updateProfile("credential", "Buyer", "Cairo", "01012345678");
  await storeApi.changePassword("credential", "old-example", "new-example");
  await storeApi.resetPassword("ABCD1234", "new-example");
  await storeApi.createReview("credential", "product", 4, "Comforting");
  await storeApi.updateReview("credential", "review", 5, "Updated");
  const bodies = fetcher.mock.calls.map(([, options]) =>
    JSON.parse(options.body),
  );
  expect(bodies).toEqual([
    {
      name: "Buyer",
      email: "buyer@example.com",
      password: "example-password",
      phone: "01012345678",
    },
    { name: "Buyer", address: "Cairo", phone: "01012345678" },
    { oldPassword: "old-example", newPassword: "new-example" },
    { code: "ABCD1234", newPassword: "new-example" },
    { productId: "product", rating: 4, comment: "Comforting" },
    { rating: 5, comment: "Updated" },
  ]);
  expect(fetcher.mock.calls[3][1].headers.Authorization).toBeUndefined();
});

// Phase 1: catalog, reviews, quotes, guest checkout and receipts run on
// WooCommerce's Store API (src/api/woo). Accounts keep their old calls.
const guestOrder = {
  name: "Buyer",
  email: "buyer@example.com",
  phone: "01012345678",
  shippingAddress: "12 Street 90",
  deliveryArea: "Cairo" as const,
  couponCode: null,
  expectedTotal: "250.00",
  items: [{ productId: "12", quantity: 1 }],
};

it.each([
  [
    "products",
    () => storeApi.products(),
    "/wp-json/wc/store/v1/products?per_page=100",
  ],
  [
    "product",
    () => storeApi.product("lip-balm"),
    "/wp-json/wc/store/v1/products/lip-balm",
  ],
  [
    "categories",
    () => storeApi.categories(),
    "/wp-json/wc/store/v1/products/categories",
  ],
  [
    "reviews",
    () => storeApi.reviews("12"),
    "/wp-json/wc/store/v1/products/reviews?product_id=12&per_page=20&offset=0",
  ],
  [
    "guestQuote",
    () => storeApi.guestQuote(guestOrder.items, null),
    "/wp-json/wc/store/v1/cart",
  ],
  [
    "guestCheckout",
    () => storeApi.guestCheckout(guestOrder, "unused-idempotency-key"),
    "/wp-json/wc/store/v1/cart",
  ],
  [
    "orderReceipt",
    () => storeApi.orderReceipt(21, "key=wc_order_k&billing_email=a%40b.test"),
    "/wp-json/wc/store/v1/order/21?key=wc_order_k&billing_email=a%40b.test",
  ],
])("%s goes to the WooCommerce Store API", async (_name, call, url) => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(new Response("{}", { status: 503 }));
  vi.stubGlobal("fetch", fetcher);

  await call().catch(() => undefined);

  expect(fetcher.mock.calls[0][0]).toBe(url);
  expect(fetcher.mock.calls[0][1].credentials).toBe("same-origin");
});
