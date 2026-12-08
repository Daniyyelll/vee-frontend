// Store-wide swatch display settings: CartFlows' Variation Swatches settings
// page (wp-admin → WooCommerce → Swatches), embedded by Vee Core as boot JSON
// `swatches` (vee-core/swatches.php). Missing or odd values fall back to the
// plugin's own defaults, so the storefront always has a complete set.

import { readBoot } from "../boot";

export type DisabledStyle = "blur" | "blurCross" | "hide";

/** Sizes and rules shared by the product page and collection cards. */
export type SwatchContext = {
  /** Swatches on at all; off means plain drop-downs (product page) or none. */
  enabled: boolean;
  minWidth: number;
  minHeight: number;
  radius: number;
  borderWidth: number;
  fontSize: number;
  /** How values that cannot be chosen look. */
  disabledStyle: DisabledStyle;
  tooltip: boolean;
};

export type SwatchSettings = {
  /** False when the plugin is not active: every option is text buttons. */
  plugin: boolean;
  product: SwatchContext & {
    /** "Select"-type options become text buttons ("auto convert"). */
    autoConvert: boolean;
    /** The option name: hidden, above the values with the choice, or beside. */
    labelPosition: "none" | "stacked" | "inline";
    /** Values whose variations are all sold out cannot be chosen. */
    disableOutOfStock: boolean;
  };
  shop: SwatchContext & {
    showLabel: boolean;
    position: "before_title" | "after_title" | "before_price" | "after_price";
    alignment: "left" | "center" | "right";
    /** Values shown per option before "+N more"; 0 = all. */
    limit: number;
    /** Only one option on cards (the product's catalog option, else first). */
    catalogMode: boolean;
  };
  style: {
    tooltipBackground: string;
    tooltipColor: string;
    tooltipFontSize: number;
    /** Image swatches show their image in the tooltip. */
    tooltipImage: boolean;
    borderColor: string;
    /** Option name size in px; 0 = the storefront's own. */
    labelFontSize: number;
  };
};

const base: SwatchContext = {
  enabled: true,
  minWidth: 24,
  minHeight: 24,
  radius: 3,
  borderWidth: 1,
  fontSize: 12,
  disabledStyle: "blur",
  tooltip: true,
};

/** The plugin's defaults (its inc/helper.php), plugin active. */
export const defaultSwatchSettings: SwatchSettings = {
  plugin: true,
  product: {
    ...base,
    autoConvert: true,
    labelPosition: "none",
    disableOutOfStock: true,
  },
  shop: {
    ...base,
    showLabel: false,
    position: "after_price",
    alignment: "left",
    limit: 0,
    catalogMode: false,
  },
  style: {
    tooltipBackground: "#000000",
    tooltipColor: "#ffffff",
    tooltipFontSize: 12,
    tooltipImage: false,
    borderColor: "#000000",
    labelFontSize: 0,
  },
};

type Raw = Record<string, unknown>;

function record(value: unknown): Raw {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Raw)
    : {};
}

const flag = (value: unknown, fallback: boolean) =>
  typeof value === "boolean" ? value : fallback;
const px = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(400, Math.round(value)))
    : fallback;
function oneOf<T extends string>(value: unknown, allowed: T[], fallback: T): T {
  return allowed.find((item) => item === value) ?? fallback;
}
const color = (value: unknown, fallback: string) =>
  typeof value === "string" &&
  /^(#[0-9a-f]{3,8}|(rgba?|hsla?)\([0-9.%,\s/-]+\))$/i.test(value)
    ? value
    : fallback;

function context(raw: Raw, fallback: SwatchContext): SwatchContext {
  return {
    enabled: flag(raw.enabled, fallback.enabled),
    minWidth: px(raw.minWidth, fallback.minWidth),
    minHeight: px(raw.minHeight, fallback.minHeight),
    radius: px(raw.radius, fallback.radius),
    borderWidth: px(raw.borderWidth, fallback.borderWidth),
    fontSize: px(raw.fontSize, fallback.fontSize),
    disabledStyle: oneOf<DisabledStyle>(
      raw.disabledStyle,
      ["blur", "blurCross", "hide"],
      fallback.disabledStyle,
    ),
    tooltip: flag(raw.tooltip, fallback.tooltip),
  };
}

/** Reads the settings from any value, filling gaps with the defaults. */
export function parseSwatchSettings(value: unknown): SwatchSettings {
  const raw = record(value);
  const product = record(raw.product);
  const shop = record(raw.shop);
  const style = record(raw.style);
  const d = defaultSwatchSettings;
  return {
    plugin: flag(raw.plugin, d.plugin),
    product: {
      ...context(product, d.product),
      autoConvert: flag(product.autoConvert, d.product.autoConvert),
      labelPosition: oneOf(
        product.labelPosition,
        ["none", "stacked", "inline"],
        d.product.labelPosition,
      ),
      disableOutOfStock: flag(
        product.disableOutOfStock,
        d.product.disableOutOfStock,
      ),
    },
    shop: {
      ...context(shop, d.shop),
      showLabel: flag(shop.showLabel, d.shop.showLabel),
      position: oneOf(
        shop.position,
        ["before_title", "after_title", "before_price", "after_price"],
        d.shop.position,
      ),
      alignment: oneOf(
        shop.alignment,
        ["left", "center", "right"],
        d.shop.alignment,
      ),
      limit: px(shop.limit, d.shop.limit),
      catalogMode: flag(shop.catalogMode, d.shop.catalogMode),
    },
    style: {
      tooltipBackground: color(
        style.tooltipBackground,
        d.style.tooltipBackground,
      ),
      tooltipColor: color(style.tooltipColor, d.style.tooltipColor),
      tooltipFontSize: px(style.tooltipFontSize, d.style.tooltipFontSize),
      tooltipImage: flag(style.tooltipImage, d.style.tooltipImage),
      borderColor: color(style.borderColor, d.style.borderColor),
      labelFontSize: px(style.labelFontSize, d.style.labelFontSize),
    },
  };
}

/** The settings embedded in this page; defaults when there are none. */
export function bootSwatchSettings(): SwatchSettings {
  return parseSwatchSettings(readBoot().swatches);
}
