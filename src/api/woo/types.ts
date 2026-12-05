// Raw Store API response shapes: only the fields the mappers read.
// The mapper tests pass the captured responses in wordpress/fixtures/ through
// these types, so `tsc -b` fails if the real API stops matching them.

export type WooPrices = {
  price: string;
  currency_code: string;
  currency_minor_unit: number;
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
