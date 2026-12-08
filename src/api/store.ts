import { request } from "./client";
import * as woo from "./woo/storefront";
import type { GuestOrder } from "./woo/storefront";

export type User = {
  id: string;
  name: string;
  email: string;
  role: "customer" | "admin" | "delivery";
  active: boolean;
  address: string | null;
  phone: string | null;
};
export type TokenData = { token: string; token_type: string; user: User };
export type Category = {
  id: string;
  categoryName: string;
  description: string | null;
  slug?: string | null;
};
export type Product = {
  id: string;
  productSlug: string;
  categoryId: string;
  productName: string;
  description: string | null;
  price: string;
  currency: string;
  stockQuantity: number;
  imageUrl: string | null;
  imageUrls?: string[];
  /** Variable product: the highest variation price (`price` is the lowest). */
  maxPrice?: string;
  /** Variable product: what the shopper chooses, as set up in wp-admin. */
  options?: ProductOption[];
  /** Variable product: each variation's value per option key; null = "Any". */
  variations?: { id: string; values: Record<string, string | null> }[];
  /** Variable product: option key → value chosen in advance in wp-admin. */
  defaults?: Record<string, string>;
  /** Variable product: the one option collection cards show in catalog mode. */
  catalogOption?: string | null;
  /** Variation: the variable product it belongs to. */
  parentId?: string;
  /** Variation: its value per option; `value: null` is an "Any" option. */
  choices?: VariantChoice[];
};

/** How an option's values are drawn (Variation Swatches plugin, wp-admin). */
export type SwatchType = "color" | "image" | "label" | "select";
export type SwatchShape =
  "default" | "square" | "rounded" | "circle" | "custom";
export type OptionValue = {
  /** What WooCommerce stores: a term slug, or a product-only value as typed. */
  value: string;
  /** The term's name (tooltips). */
  name: string;
  /** Text shown for the value (a per-product label, else the name). */
  label: string;
  color: string | null;
  image: string | null;
};
export type ProductOption = {
  /** The attribute key in variation data, e.g. "pa_shade". */
  key: string;
  /** Its name, e.g. "Shade"; Store API variations use it too. */
  name: string;
  type: SwatchType;
  shape: SwatchShape;
  /** Pixel sizes set per attribute; 0 = use the store-wide setting. */
  size: number;
  width: number;
  height: number;
  values: OptionValue[];
};
export type VariantChoice = {
  key: string;
  name: string;
  value: string | null;
  label: string | null;
  /** For an "Any" option: the values the shopper may pick. */
  values: { value: string; label: string }[];
};
export type Review = {
  id: string;
  rating: number;
  comment: string | null;
  username: string;
  createdAt: string;
  productId: string;
  userId: string;
};
export type Cart = {
  items: { productId: string; quantity: number }[];
};
export type OrderQuote = {
  items: {
    /** The bag key (src/api/variants.ts): product or variation ID. */
    productId: string;
    productName: string;
    /** A variation's values, e.g. "Rose · 10 ml"; empty for other products. */
    options?: string;
    quantity: number;
    unitPrice: string;
    subtotal: string;
  }[];
  subtotalPrice: string;
  shippingFee: string;
  discountAmount: string;
  totalPrice: string;
  couponCode: string | null;
  currency: string;
};
export type OrderReceipt = {
  orderNumber: number;
  totalPrice: string;
  currency: string;
  recipientName: string;
  recipientPhone: string;
  shippingAddress: string;
  deliveryArea: DeliveryArea | null;
};
export type CheckoutOrder = OrderReceipt & {
  receiptToken: string;
  guestEmail: string | null;
  user: User | null;
};
export type AccountOrder = {
  id: string;
  orderNumber: number;
  totalPrice: string;
  currency: string;
  status: "pending" | "processing" | "shipped" | "delivered" | "cancelled";
  createdAt: string;
  shippingAddress: string;
  deliveryArea: DeliveryArea | null;
  items: {
    id: string;
    productName: string;
    quantity: number;
    subtotal: string;
  }[];
};
/** `productId` is a bag key (src/api/variants.ts): a product or variation ID. */
export type BagItem = { productId: string; quantity: number };
export type DeliveryArea = "Cairo" | "New Cairo" | "Giza";

export const storeApi = {
  refresh: (signal?: AbortSignal) =>
    request<TokenData>("/auth/refresh", {
      method: "POST",
      credentials: "include",
      signal,
    }),
  logout: () =>
    request<void>("/auth/logout", {
      method: "POST",
      credentials: "include",
    }),
  myOrders: (token: string, limit = 10, offset = 0, signal?: AbortSignal) =>
    request<AccountOrder[]>(`/orders/mine?limit=${limit}&offset=${offset}`, {
      token,
      signal,
    }),
  // Phase 1: these delegate to WooCommerce's Store API (ARCHITECTURE.md §5).
  orderReceipt: (orderNumber: number, receiptToken: string) =>
    woo.orderReceipt(orderNumber, receiptToken),
  guestQuote: (items: BagItem[], couponCode: string | null) =>
    woo.guestQuote(items, couponCode),
  cartQuote: (token: string, couponCode: string | null) =>
    request<OrderQuote>("/orders/cart-quote", {
      method: "POST",
      token,
      body: { couponCode },
    }),
  cart: (token: string) => request<Cart>("/cart", { token }),
  addCartItem: (token: string, productId: string, quantity: number) =>
    request<Cart>("/cart/items", {
      method: "POST",
      token,
      body: { product_id: productId, quantity },
    }),
  updateCartItem: (token: string, productId: string, quantity: number) =>
    request<Cart>(`/cart/items/${encodeURIComponent(productId)}`, {
      method: "PATCH",
      token,
      body: { quantity },
    }),
  removeCartItem: (token: string, productId: string) =>
    request<Cart>(`/cart/items/${encodeURIComponent(productId)}`, {
      method: "DELETE",
      token,
    }),
  // WooCommerce's draft-order flow, its expected_total check, and the
  // disabled "Place order" button replace the idempotency key (§6).
  guestCheckout: (order: GuestOrder, _idempotencyKey: string) =>
    woo.placeGuestOrder(order),
  checkout: (
    token: string,
    body: {
      name: string;
      phone: string;
      shippingAddress: string;
      deliveryArea: DeliveryArea;
      couponCode: string | null;
      expectedTotal: string;
    },
  ) =>
    request<CheckoutOrder>("/orders/checkout", { method: "POST", token, body }),
  products: (signal?: AbortSignal) => woo.listProducts(signal),
  product: (slug: string, signal?: AbortSignal) => woo.getProduct(slug, signal),
  /** A variable product's variations (price, stock and image each). */
  variations: (productId: string, signal?: AbortSignal) =>
    woo.listVariations(productId, signal),
  /** Variations by ID, e.g. those in a bag restored from storage. */
  variationsById: (ids: string[], signal?: AbortSignal) =>
    woo.listVariationsById(ids, signal),
  categories: (signal?: AbortSignal) => woo.listCategories(signal),
  login: (email: string, password: string) =>
    request<TokenData>("/auth/login", {
      method: "POST",
      body: { email, password },
      credentials: "include",
    }),
  register: (
    name: string,
    email: string,
    password: string,
    phone: string | null,
  ) =>
    request<User>("/auth/register", {
      method: "POST",
      body: { name, email, password, phone },
    }),
  me: (token: string, signal?: AbortSignal) =>
    request<User>("/users/me", { token, signal }),
  updateProfile: (
    token: string,
    name: string,
    address: string | null,
    phone: string | null,
  ) =>
    request<User>("/users/update-profile", {
      method: "PATCH",
      token,
      body: { name, address, phone },
    }),
  changePassword: (token: string, oldPassword: string, newPassword: string) =>
    request<void>("/users/change-password", {
      method: "PATCH",
      token,
      body: { oldPassword, newPassword },
    }),
  forgotPassword: (email: string) =>
    request<void>("/auth/forgot-password", { method: "POST", body: { email } }),
  resetPassword: (code: string, newPassword: string) =>
    request<void>("/auth/reset-password", {
      method: "POST",
      body: { code, newPassword },
    }),
  reviews: (productId: string, offset = 0, signal?: AbortSignal) =>
    woo.listReviews(productId, offset, signal),
  createReview: (
    token: string,
    productId: string,
    rating: number,
    comment: string,
  ) =>
    request<Review>("/reviews", {
      method: "POST",
      token,
      body: { productId, rating, comment },
    }),
  updateReview: (token: string, id: string, rating: number, comment: string) =>
    request<Review>(`/reviews/${encodeURIComponent(id)}`, {
      method: "PATCH",
      token,
      body: { rating, comment },
    }),
  deleteReview: (token: string, id: string) =>
    request<void>(`/reviews/${encodeURIComponent(id)}`, {
      method: "DELETE",
      token,
    }),
};

export function formatPrice(
  product: Pick<Product, "price" | "currency">,
): string {
  const price = Number(product.price);
  if (!Number.isFinite(price)) return "Price unavailable";
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency: product.currency,
      currencyDisplay: "code",
    }).format(price);
  } catch {
    return `${product.price} ${product.currency}`;
  }
}

/** A variable product's price: its range, or "From …" where space is short. */
export function formatPriceRange(
  product: Pick<Product, "price" | "currency" | "maxPrice">,
  style: "range" | "from" = "range",
): string {
  if (!product.maxPrice) return formatPrice(product);
  const low = formatPrice(product);
  if (style === "from") return `From ${low}`;
  return `${low} – ${formatPrice({ price: product.maxPrice, currency: product.currency })}`;
}
