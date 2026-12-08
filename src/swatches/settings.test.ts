import { describe, expect, it } from "vitest";
import { defaultSwatchSettings, parseSwatchSettings } from "./settings";

describe("parseSwatchSettings", () => {
  it("uses the plugin's defaults when the page embeds nothing", () => {
    expect(parseSwatchSettings(undefined)).toEqual(defaultSwatchSettings);
    expect(parseSwatchSettings([])).toEqual(defaultSwatchSettings);
  });

  it("reads what Vee Core embeds", () => {
    const settings = parseSwatchSettings({
      plugin: true,
      product: {
        enabled: true,
        minWidth: 30,
        radius: 0,
        labelPosition: "inline",
        disabledStyle: "blurCross",
        disableOutOfStock: false,
      },
      shop: { limit: 4, position: "before_title", catalogMode: true },
      style: { borderColor: "#ab1d44", tooltipImage: true },
    });

    expect(settings.product).toMatchObject({
      minWidth: 30,
      radius: 0,
      labelPosition: "inline",
      disabledStyle: "blurCross",
      disableOutOfStock: false,
    });
    expect(settings.shop).toMatchObject({
      limit: 4,
      position: "before_title",
      catalogMode: true,
    });
    expect(settings.style).toMatchObject({
      borderColor: "#ab1d44",
      tooltipImage: true,
    });
  });

  it("replaces odd values with defaults instead of passing them on", () => {
    const settings = parseSwatchSettings({
      product: { minWidth: "9999", labelPosition: "above", tooltip: "yes" },
      shop: { limit: -3, alignment: "justify" },
      style: { borderColor: "red;}body{display:none", tooltipFontSize: 1e9 },
    });

    expect(settings.product.minWidth).toBe(24);
    expect(settings.product.labelPosition).toBe("none");
    expect(settings.product.tooltip).toBe(true);
    expect(settings.shop.limit).toBe(0);
    expect(settings.shop.alignment).toBe("left");
    expect(settings.style.borderColor).toBe("#000000");
    expect(settings.style.tooltipFontSize).toBe(400);
  });
});
