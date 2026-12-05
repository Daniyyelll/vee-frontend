// Raw Store API response shapes: only the fields the mappers read.
// The mapper tests pass the captured responses in wordpress/fixtures/ through
// these types, so `tsc -b` fails if the real API stops matching them.

// Every Store API money object carries its own currency and minor unit.
export type WooMoney = {
  currency_code: string;
  currency_minor_unit: number;
};

export type WooPrices = WooMoney & { price: string };

export type WooAddress = {
  first_name: string;
  last_name: string;
  address_1: string;
  address_2: string;
  city: string;
  state: string;
  country: string;
  phone: string;
};

// GET /order/{id}. Its items are deliberately not typed: an order item's `id`
// is the order-item ID and its `key` is the order key, not the product ID or
// a cart key. Read them carefully when "My orders" needs items (Phase 4).
export type WooOrder = {
  id: number;
  totals: WooMoney & { total_price: string };
  shipping_address: WooAddress;
  billing_address: WooAddress;
};

export type WooCategory = {
  id: number;
  name: string;
  slug: string;
  description: string;
};

export type WooProduct = {
  id: number;
  name: string;
  slug: string;
  description: string;
  short_description: string;
  prices: WooPrices;
  images: { src: string }[];
  categories: { id: number }[];
  is_in_stock: boolean;
  is_purchasable: boolean;
  add_to_cart: { maximum: number };
};

// GET /cart. A cart item's `id` is the product ID; its `key` identifies the
// line for update-item / remove-item.
export type WooCartItem = {
  key: string;
  id: number;
  name: string;
  quantity: number;
  prices: WooPrices;
  totals: WooMoney & { line_subtotal: string };
};

export type WooCart = {
  items: WooCartItem[];
  coupons: { code: string }[];
  totals: WooMoney & {
    total_items: string;
    total_discount: string;
    // null until WooCommerce has an address to calculate shipping for.
    total_shipping: string | null;
    total_price: string;
  };
  needs_shipping: boolean;
  has_calculated_shipping: boolean;
  shipping_rates: { shipping_rates: { selected: boolean }[] }[];
};

// GET /products/reviews. The fixture is empty, so this follows
// ProductReviewSchema.php (WooCommerce 11.3.1); dates have no time zone.
export type WooReview = {
  id: number;
  date_created_gmt: string;
  product_id: number;
  reviewer: string;
  review: string;
  rating: number | null;
};
