// Variable products in the storefront (ARCHITECTURE.md §12.6 step 3b): how a
// bag line names a variation, how the shopper's choices find one, and which
// values can still be chosen. Pure functions, so components stay thin.

import type { Product, ProductOption } from "./store";

/** Option key → chosen value, e.g. { pa_shade: "rose" }. */
export type Choices = Record<string, string>;

const ID = /^[1-9][0-9]{0,19}$/;

/**
 * A bag line's key: the product or variation ID, plus the values chosen for a
 * variation's "Any …" options (WooCommerce makes one cart line per such choice),
 * e.g. "61?pa_size=10-ml". Keys are sorted, so one choice has one key.
 */
export function bagKey(id: string, any: Choices = {}): string {
  const entries = Object.entries(any)
    .filter(([, value]) => value !== "")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  if (!entries.length) return id;
  return `${id}?${new URLSearchParams(entries).toString()}`;
}

/** The ID and "Any" choices in a bag key, or null when it is not one. */
export function parseBagKey(key: string): { id: string; any: Choices } | null {
  const [id, query = "", ...rest] = key.split("?");
  if (!ID.test(id) || rest.length) return null;
  const any: Choices = {};
  for (const [name, value] of new URLSearchParams(query)) {
    if (!name || !value || name in any) return null;
    any[name] = value;
  }
  return bagKey(id, any) === key ? { id, any } : null;
}

/** The product a bag key names, from the products the storefront knows. */
export function bagProduct(
  key: string,
  products: Map<string, Product> | Product[],
): Product | undefined {
  // A key that is not a bag key is looked up as it is.
  const id = parseBagKey(key)?.id ?? key;
  return products instanceof Map
    ? products.get(id)
    : products.find((product) => product.id === id);
}

/** "Rose · 10 ml": what a variation is, with its "Any" choices filled in. */
export function variantLabel(product: Product, any: Choices = {}): string {
  return (product.choices ?? [])
    .map((choice) => {
      if (choice.value !== null) return choice.label ?? choice.value;
      const value = any[choice.key];
      if (!value) return "";
      return choice.values.find((item) => item.value === value)?.label ?? value;
    })
    .filter(Boolean)
    .join(" · ");
}

/** True for a variable product: it is bought through one of its variations. */
export function hasOptions(product: Product): boolean {
  return (product.options?.length ?? 0) > 0;
}

/** WooCommerce's rule: a variation value of null ("Any") matches every value. */
function matches(
  values: Record<string, string | null>,
  choices: Choices,
): boolean {
  return Object.entries(choices).every(([key, value]) => {
    const own = values[key];
    return own === null || own === undefined || own === value;
  });
}

/**
 * The variation the shopper's choices name, once every option has a value.
 * WooCommerce picks the first matching variation in menu order; so does this.
 */
export function findVariation(
  product: Product,
  choices: Choices,
): { id: string; any: Choices } | null {
  const options = product.options ?? [];
  if (!options.length || options.some((option) => !choices[option.key])) {
    return null;
  }
  const variation = (product.variations ?? []).find((item) =>
    matches(item.values, choices),
  );
  if (!variation) return null;
  const any: Choices = {};
  for (const option of options) {
    if (variation.values[option.key] == null) {
      any[option.key] = choices[option.key];
    }
  }
  return { id: variation.id, any };
}

export type ValueState = "available" | "out-of-stock" | "unavailable";

/**
 * Whether a value can be chosen, given the other options' current values:
 * "unavailable" when no variation has that combination, "out-of-stock" when
 * every variation that does is sold out (`inStock` knows; unknown counts as
 * in stock, since the server checks again when it is added).
 */
export function valueState(
  product: Product,
  option: ProductOption,
  value: string,
  choices: Choices,
  inStock: (variationId: string) => boolean | undefined,
): ValueState {
  const others: Choices = { ...choices, [option.key]: value };
  const candidates = (product.variations ?? []).filter((item) =>
    matches(item.values, others),
  );
  if (!candidates.length) return "unavailable";
  return candidates.some((item) => inStock(item.id) !== false)
    ? "available"
    : "out-of-stock";
}

/**
 * Starting choices: wp-admin's defaults, then values from the URL as
 * WooCommerce writes them (`?attribute_pa_shade=rose`, the variation
 * permalinks in sitemaps and feeds). Unknown keys and values are ignored.
 */
export function initialChoices(product: Product, search = ""): Choices {
  const choices: Choices = {};
  const params = new URLSearchParams(search);
  for (const option of product.options ?? []) {
    const known = (value: string | null | undefined) =>
      value && option.values.some((item) => item.value === value)
        ? value
        : null;
    const chosen =
      known(params.get(`attribute_${option.key}`)) ??
      known(product.defaults?.[option.key]);
    if (chosen) choices[option.key] = chosen;
  }
  return choices;
}
