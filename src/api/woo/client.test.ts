import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../client";
import { wooBatch, wooRequest, resetWooSession } from "./client";
import { SERVICE_AREA_MESSAGE } from "./delivery";

type Call = [string, RequestInit];

function json(body: unknown, init: { status?: number; nonce?: string } = {}) {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: init.nonce ? { Nonce: init.nonce } : {},
  });
}

function stubFetch(...responses: Response[]) {
  const fetcher =
    vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
  for (const response of responses) fetcher.mockResolvedValueOnce(response);
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

function header(call: Call, name: string) {
  return new Headers(call[1].headers).get(name);
}

function calls(fetcher: ReturnType<typeof stubFetch>) {
  return fetcher.mock.calls as Call[];
}

afterEach(() => {
  vi.unstubAllGlobals();
  resetWooSession();
});

describe("wooRequest", () => {
  it("reads Store API JSON from the same origin", async () => {
    const fetcher = stubFetch(json([{ id: 12 }]));

    await expect(wooRequest("/wc/store/v1/products")).resolves.toEqual([
      { id: 12 },
    ]);
    const [call] = calls(fetcher);
    expect(call[0]).toBe("/wp-json/wc/store/v1/products");
    expect(call[1].method).toBe("GET");
    expect(call[1].credentials).toBe("same-origin");
    expect(header(call, "Nonce")).toBeNull();
  });

  it("fetches a nonce from the cart before the first write", async () => {
    const fetcher = stubFetch(json({}, { nonce: "n1" }), json({ items: [] }));

    await wooRequest("/wc/store/v1/cart/add-item", {
      method: "POST",
      body: { id: 12, quantity: 1 },
    });

    const [prime, write] = calls(fetcher);
    expect(prime[0]).toBe("/wp-json/wc/store/v1/cart");
    expect(write[0]).toBe("/wp-json/wc/store/v1/cart/add-item");
    expect(header(write, "Nonce")).toBe("n1");
    expect(header(write, "Content-Type")).toBe("application/json");
    expect(JSON.parse(String(write[1].body))).toEqual({ id: 12, quantity: 1 });
  });

  it("sends the nonce from the latest response", async () => {
    const fetcher = stubFetch(
      json({}, { nonce: "n1" }),
      json({}, { nonce: "n2" }),
      json({}),
    );

    await wooRequest("/wc/store/v1/cart");
    await wooRequest("/wc/store/v1/cart/add-item", { method: "POST" });
    await wooRequest("/wc/store/v1/cart/add-item", { method: "POST" });

    const [, first, second] = calls(fetcher);
    expect(header(first, "Nonce")).toBe("n1");
    expect(header(second, "Nonce")).toBe("n2");
  });

  it("renews an invalid nonce once and retries the write", async () => {
    const fetcher = stubFetch(
      json({}, { nonce: "stale" }),
      json({ code: "woocommerce_rest_invalid_nonce" }, { status: 403 }),
      json({}, { nonce: "fresh" }),
      json({ ok: true }),
    );
    await wooRequest("/wc/store/v1/cart");

    await expect(
      wooRequest("/wc/store/v1/cart/add-item", { method: "POST" }),
    ).resolves.toEqual({ ok: true });

    const [, rejected, renew, retried] = calls(fetcher);
    expect(header(rejected, "Nonce")).toBe("stale");
    expect(renew[0]).toBe("/wp-json/wc/store/v1/cart");
    expect(header(retried, "Nonce")).toBe("fresh");
  });

  it("gives up after one nonce renewal", async () => {
    stubFetch(
      json({}, { nonce: "n1" }),
      json({ code: "woocommerce_rest_invalid_nonce" }, { status: 403 }),
      json({}, { nonce: "n2" }),
      json(
        {
          code: "woocommerce_rest_invalid_nonce",
          message: "Nonce is invalid.",
        },
        { status: 403 },
      ),
    );

    const error = await wooRequest("/wc/store/v1/cart/add-item", {
      method: "POST",
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403 });
  });

  it("explains the service area when WooCommerce has no delivery option", async () => {
    stubFetch(
      json(
        {
          code: "woocommerce_rest_invalid_shipping_option",
          message: "Sorry, this order requires a shipping option.",
        },
        { status: 400 },
      ),
    );

    await expect(wooRequest("/wc/store/v1/cart")).rejects.toMatchObject({
      message: SERVICE_AREA_MESSAGE,
      status: 400,
      code: "woocommerce_rest_invalid_shipping_option",
    });
  });

  it("replaces the total-mismatch message, which embeds escaped HTML", async () => {
    stubFetch(
      json(
        {
          code: "woocommerce_rest_checkout_total_mismatch",
          message: "The order total changed from &lt;span&gt;…",
        },
        { status: 409 },
      ),
    );

    await expect(wooRequest("/wc/store/v1/cart")).rejects.toMatchObject({
      message:
        "Your total changed while you were checking out. Please review it and place your order again.",
      status: 409,
    });
  });

  it("decodes WooCommerce error messages to plain text", async () => {
    stubFetch(
      json(
        {
          code: "woocommerce_rest_cart_coupon_error",
          message: "Coupon &quot;nope&quot; does not exist!",
        },
        { status: 400 },
      ),
    );

    await expect(wooRequest("/wc/store/v1/cart")).rejects.toMatchObject({
      message: 'Coupon "nope" does not exist!',
    });
  });

  it("uses a generic message for server errors without JSON", async () => {
    stubFetch(new Response("<h1>Fatal error</h1>", { status: 500 }));

    await expect(wooRequest("/wc/store/v1/cart")).rejects.toMatchObject({
      message: "The store is temporarily unavailable. Please try again.",
      status: 500,
    });
  });

  it("never shows a server error's internal message to shoppers", async () => {
    stubFetch(
      json(
        {
          code: "woocommerce_rest_unknown_server_error",
          message: "SQLSTATE[HY000]: wp_wc_orders is marked as crashed",
        },
        { status: 500 },
      ),
    );

    await expect(wooRequest("/wc/store/v1/cart")).rejects.toMatchObject({
      message: "The store is temporarily unavailable. Please try again.",
    });
  });

  it("rejects a successful response that is not JSON", async () => {
    stubFetch(new Response("<html>maintenance</html>", { status: 200 }));

    await expect(wooRequest("/wc/store/v1/products")).rejects.toBeInstanceOf(
      ApiError,
    );
  });

  it("times out a request that takes too long", async () => {
    vi.stubGlobal(
      "fetch",
      (_url: string, init: RequestInit) =>
        new Promise((_, reject) =>
          init.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          ),
        ),
    );

    await expect(
      wooRequest("/wc/store/v1/products", { timeoutMs: 5 }),
    ).rejects.toMatchObject({
      message: "The request took too long. Please try again.",
      status: 0,
    });
  });

  it("lets the caller cancel without reporting an error", async () => {
    vi.stubGlobal(
      "fetch",
      (_url: string, init: RequestInit) =>
        new Promise((_, reject) =>
          init.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          ),
        ),
    );
    const controller = new AbortController();

    const pending = wooRequest("/wc/store/v1/products", {
      signal: controller.signal,
    });
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });

  it("reports a network failure as a connection problem", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("offline")));

    await expect(wooRequest("/wc/store/v1/products")).rejects.toMatchObject({
      message:
        "We couldn\u2019t connect to the store. Check your connection and try again.",
      status: 0,
    });
  });
});

describe("wooBatch", () => {
  const addItem = {
    path: "/wc/store/v1/cart/add-item",
    body: { id: 12, quantity: 1 },
  };

  it("sends every sub-request with the current nonce", async () => {
    const fetcher = stubFetch(
      json({}, { nonce: "n1" }),
      json({ responses: [{ status: 201, body: { items: [] } }] }),
    );

    await expect(wooBatch([addItem])).resolves.toEqual([
      { status: 201, body: { items: [] } },
    ]);

    const [, batch] = calls(fetcher);
    expect(batch[0]).toBe("/wp-json/wc/store/v1/batch");
    expect(batch[1].method).toBe("POST");
    expect(JSON.parse(String(batch[1].body))).toEqual({
      requests: [{ ...addItem, method: "POST", headers: { Nonce: "n1" } }],
    });
  });

  it("renews the nonce once when the sub-requests reject it", async () => {
    const rejected = {
      status: 403,
      body: { code: "woocommerce_rest_invalid_nonce" },
    };
    const fetcher = stubFetch(
      json({}, { nonce: "stale" }),
      json({ responses: [rejected] }),
      json({}, { nonce: "fresh" }),
      json({ responses: [{ status: 201, body: {} }] }),
    );

    await expect(wooBatch([addItem])).resolves.toEqual([
      { status: 201, body: {} },
    ]);
    const retried = calls(fetcher)[3];
    expect(JSON.parse(String(retried[1].body)).requests[0].headers).toEqual({
      Nonce: "fresh",
    });
  });

  it("makes no request when there is nothing to change", async () => {
    const fetcher = stubFetch();

    await expect(wooBatch([])).resolves.toEqual([]);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("splits more than 25 changes into several batches", async () => {
    const many = Array.from({ length: 26 }, () => addItem);
    const fetcher = stubFetch(
      json({}, { nonce: "n1" }),
      json({
        responses: Array.from({ length: 25 }, () => ({
          status: 201,
          body: {},
        })),
      }),
      json({ responses: [{ status: 201, body: {} }] }),
    );

    await expect(wooBatch(many)).resolves.toHaveLength(26);
    const batches = calls(fetcher).slice(1);
    expect(
      batches.map(([, init]) => JSON.parse(String(init.body)).requests.length),
    ).toEqual([25, 1]);
  });
});
