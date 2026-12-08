// The storefront operations storeApi delegates to in Phase 1 (ARCHITECTURE.md
// §5): catalog and reviews, the cart bridge behind quotes, guest COD checkout,
// and order receipts. Accounts keep their old calls until Phase 4.

import type {
  BagItem,
  Category,
  CheckoutOrder,
  DeliveryArea,
  OrderQuote,
  OrderReceipt,
  Product,
  Review,
} from "../store";
import { takeBootProduct, takeBootVariations } from "../../boot";
import { bagKey, parseBagKey } from "../variants";
import { toWooError, WooApiError, wooBatch, wooRequest } from "./client";
import type { WooSubRequest } from "./client";
import { deliveryAreaAddress } from "./delivery";
import {
  cartItemAny,
  mapCategory,
  mapProduct,
  mapQuote,
  mapReceipt,
  mapReview,
} from "./mappers";
import { decimalToMinor, minorToDecimal } from "./money";
import type {
  WooCart,
  WooCategory,
  WooOrder,
  WooProduct,
  WooReview,
} from "./types";

const STORE = "/wc/store/v1";

export type GuestOrder = {
  name: string;
  email: string;
  phone: string;
  shippingAddress: string;
  deliveryArea: DeliveryArea;
  couponCode: string | null;
  expectedTotal: string;
  items: BagItem[];
};

type CheckoutResult = { order_id: number; order_key: string };
type Address = Record<string, string>;

export async function listProducts(signal?: AbortSignal): Promise<Product[]> {
  const raw = await wooRequest<WooProduct[]>(`${STORE}/products?per_page=100`, {
    signal,
  });
  return raw.map(mapProduct);
}

export async function getProduct(
  slug: string,
  signal?: AbortSignal,
): Promise<Product> {
  const booted = takeBootProduct(slug);
  if (booted) {
    try {
      return mapProduct(booted as WooProduct);
    } catch {
      // Not the Store API shape after all: fetch it.
    }
  }
  const path = `${STORE}/products/${encodeURIComponent(slug)}`;
  return mapProduct(await wooRequest<WooProduct>(path, { signal }));
}

/** A variable product's variations: price, stock and image each. */
export async function listVariations(
  productId: string,
  signal?: AbortSignal,
): Promise<Product[]> {
  const booted = takeBootVariations(productId);
  if (booted) {
    try {
      return (booted as WooProduct[]).map(mapProduct);
    } catch {
      // Not the Store API shape after all: fetch them.
    }
  }
  const query = new URLSearchParams({
    type: "variation",
    "parent[]": productId,
    per_page: "100",
  });
  const raw = await wooRequest<WooProduct[]>(`${STORE}/products?${query}`, {
    signal,
  });
  return raw.map(mapProduct);
}

/** Variations by ID (a bag restored from storage); unknown IDs are left out. */
export async function listVariationsById(
  ids: string[],
  signal?: AbortSignal,
): Promise<Product[]> {
  if (!ids.length) return [];
  const query = new URLSearchParams({ type: "variation", per_page: "100" });
  for (const id of ids.slice(0, 100)) query.append("include[]", id);
  const raw = await wooRequest<WooProduct[]>(`${STORE}/products?${query}`, {
    signal,
  });
  return raw.map(mapProduct);
}

export async function listCategories(
  signal?: AbortSignal,
): Promise<Category[]> {
  const raw = await wooRequest<WooCategory[]>(`${STORE}/products/categories`, {
    signal,
  });
  return raw.map(mapCategory);
}

export async function listReviews(
  productId: string,
  offset = 0,
  signal?: AbortSignal,
): Promise<Review[]> {
  const query = new URLSearchParams({
    product_id: productId,
    per_page: "20",
    offset: String(offset),
  });
  const raw = await wooRequest<WooReview[]>(
    `${STORE}/products/reviews?${query}`,
    { signal },
  );
  return raw.map(mapReview);
}

export async function guestQuote(
  items: BagItem[],
  couponCode: string | null,
): Promise<OrderQuote> {
  return mapQuote(await syncCart(items, couponCode, null));
}

/** Places a guest cash-on-delivery order for exactly the bag shown. */
export async function placeGuestOrder(
  order: GuestOrder,
): Promise<CheckoutOrder> {
  const [firstName = "", ...rest] = order.name.trim().split(/\s+/);
  const shipping: Address = {
    first_name: firstName,
    last_name: rest.join(" "),
    company: "",
    address_1: order.shippingAddress,
    address_2: "",
    ...deliveryAreaAddress(order.deliveryArea),
    postcode: "",
    phone: order.phone,
  };
  const billing = { ...shipping, email: order.email };
  const cart = await syncCart(order.items, order.couponCode, {
    shipping_address: shipping,
    billing_address: billing,
  });
  // Throws the service-area message before WooCommerce would refuse checkout.
  mapQuote(cart);
  const result = await wooRequest<CheckoutResult>(`${STORE}/checkout`, {
    method: "POST",
    body: {
      billing_address: billing,
      shipping_address: shipping,
      payment_method: "cod",
      // WooCommerce rejects the order (409) if its total rose above this.
      expected_total: decimalToMinor(
        order.expectedTotal,
        cart.totals.currency_minor_unit,
      ),
    },
  });
  const receiptToken = new URLSearchParams({
    key: result.order_key,
    billing_email: order.email,
  }).toString();
  const placed = { receiptToken, guestEmail: order.email, user: null };
  try {
    return {
      ...(await orderReceipt(result.order_id, receiptToken)),
      ...placed,
    };
  } catch {
    // The order exists; a failed receipt read must not invite a second order.
    return {
      orderNumber: result.order_id,
      totalPrice: minorToDecimal(
        cart.totals.total_price,
        cart.totals.currency_minor_unit,
      ),
      currency: cart.totals.currency_code,
      recipientName: order.name.trim(),
      recipientPhone: order.phone,
      shippingAddress: order.shippingAddress,
      deliveryArea: order.deliveryArea,
      ...placed,
    };
  }
}

/** Loads a guest receipt. A missing or unusable token reads as "not found". */
export async function orderReceipt(
  orderNumber: number,
  receiptToken: string,
): Promise<OrderReceipt> {
  const token = new URLSearchParams(receiptToken);
  const key = token.get("key");
  const email = token.get("billing_email");
  if (!key || !email) {
    throw new WooApiError("This order could not be found.", 404, "");
  }
  const query = new URLSearchParams({ key, billing_email: email });
  try {
    return mapReceipt(
      await wooRequest<WooOrder>(`${STORE}/order/${orderNumber}?${query}`),
    );
  } catch (error) {
    // A wrong key or email is a 401/403; to the shopper it is simply gone.
    if (error instanceof WooApiError && [401, 403].includes(error.status)) {
      throw new WooApiError(error.message, 404, error.code);
    }
    throw error;
  }
}

// Store API add-item adds to a line's quantity, so two overlapping syncs that
// both saw an item missing would double it. Syncs therefore run one at a time.
let cartQueue: Promise<unknown> = Promise.resolve();

function syncCart(
  items: BagItem[],
  couponCode: string | null,
  customer: { shipping_address: Address; billing_address: Address } | null,
): Promise<WooCart> {
  const run = cartQueue.then(() => applyBag(items, couponCode, customer));
  cartQueue = run.catch(() => undefined);
  return run;
}

// Makes the server cart match the bag in one batch (D5 restore-hint bridge).
async function applyBag(
  items: BagItem[],
  couponCode: string | null,
  customer: { shipping_address: Address; billing_address: Address } | null,
): Promise<WooCart> {
  const cart = await wooRequest<WooCart>(`${STORE}/cart`);
  const wanted = new Map(items.map((item) => [item.productId, item.quantity]));
  const requests: WooSubRequest[] = [];
  // A line's bag key: its product or variation ID plus any "Any" choices.
  const lineKey = (line: WooCart["items"][number]) =>
    bagKey(String(line.id), cartItemAny(line));

  for (const line of cart.items) {
    if (!wanted.has(lineKey(line))) {
      requests.push({
        path: `${STORE}/cart/remove-item`,
        body: { key: line.key },
      });
    }
  }
  for (const line of cart.items) {
    const quantity = wanted.get(lineKey(line));
    if (quantity !== undefined && quantity !== line.quantity) {
      requests.push({
        path: `${STORE}/cart/update-item`,
        body: { key: line.key, quantity },
      });
    }
  }
  const present = new Set(cart.items.map(lineKey));
  for (const item of items) {
    const parsed = parseBagKey(item.productId);
    if (!parsed || present.has(item.productId)) continue;
    const variation = Object.entries(parsed.any).map(([attribute, value]) => ({
      attribute,
      value,
    }));
    requests.push({
      path: `${STORE}/cart/add-item`,
      body: {
        id: Number(parsed.id),
        quantity: item.quantity,
        ...(variation.length ? { variation } : {}),
      },
    });
  }

  // WooCommerce stores coupon codes in lower case.
  const coupon = couponCode?.trim().toLowerCase() || null;
  for (const applied of cart.coupons) {
    if (applied.code !== coupon) {
      requests.push({
        path: `${STORE}/cart/remove-coupon`,
        body: { code: applied.code },
      });
    }
  }
  if (coupon && !cart.coupons.some((applied) => applied.code === coupon)) {
    requests.push({
      path: `${STORE}/cart/apply-coupon`,
      body: { code: coupon },
    });
  }

  if (customer) {
    requests.push({ path: `${STORE}/cart/update-customer`, body: customer });
  } else if (items.length > 0 && !cart.has_calculated_shipping) {
    // Quotes come before the shopper picks an area. Every area shares one
    // zone and rate (D7), so any in-zone address yields the right fee. Judge
    // by the bag, not cart.needs_shipping: a new cart is empty until this
    // batch runs, so it reports needs_shipping=false.
    requests.push({
      path: `${STORE}/cart/update-customer`,
      body: { shipping_address: deliveryAreaAddress("Cairo") },
    });
  }

  if (requests.length === 0) return cart;
  const responses = await wooBatch(requests);
  const failed = responses.find((response) => response.status >= 400);
  if (failed) throw toWooError(failed.body, failed.status);
  return responses[responses.length - 1].body as WooCart;
}
