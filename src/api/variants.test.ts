import { describe, expect, it } from "vitest";
import variableFixture from "../../wordpress/fixtures/store-product-variable.json";
import variationAnyFixture from "../../wordpress/fixtures/store-variation-any.json";
import type { Product } from "./store";
import {
  bagKey,
  bagProduct,
  findVariation,
  initialChoices,
  parseBagKey,
  valueState,
  variantLabel,
} from "./variants";
import { mapProduct } from "./woo/mappers";
import type { WooProduct } from "./woo/types";

// Velvet Lip Tint (wordpress/fixtures/seed-variations.php): Shade × Size, Rose
// 10 ml sold out, Berry in "any size" as one variation.
const tint = mapProduct(variableFixture as WooProduct);
const berryAnySize = mapProduct(variationAnyFixture as WooProduct);
const id = (shade: string, size: string | null) =>
  tint.variations!.find(
    (item) => item.values.pa_shade === shade && item.values.pa_size === size,
  )!.id;

describe("bag keys", () => {
  it("is the plain ID without Any choices, and sorted with them", () => {
    expect(bagKey("59")).toBe("59");
    expect(bagKey("61", { pa_size: "10-ml" })).toBe("61?pa_size=10-ml");
    expect(bagKey("9", { b: "2", a: "1" })).toBe(
      bagKey("9", { a: "1", b: "2" }),
    );
  });

  it("round-trips, including product-only values with spaces", () => {
    const key = bagKey("56", { scent: "Rose Petal" });
    expect(parseBagKey(key)).toEqual({
      id: "56",
      any: { scent: "Rose Petal" },
    });
    expect(parseBagKey("12")).toEqual({ id: "12", any: {} });
  });

  it("refuses what is not a key: old UUIDs, unsorted or empty values", () => {
    for (const key of [
      "",
      "0",
      "ab",
      "3fa85f64-5717-4562-b3fc-2c963f66afa6",
      "1?b=2&a=1",
      "1?a=",
      "1?a=1&a=2",
      "1?a=1?b=2",
    ]) {
      expect(parseBagKey(key), key).toBeNull();
    }
  });

  it("finds the product a key names", () => {
    const products = [berryAnySize];
    expect(
      bagProduct(bagKey(berryAnySize.id, { pa_size: "5-ml" }), products),
    ).toBe(berryAnySize);
    expect(bagProduct("999", products)).toBeUndefined();
  });
});

describe("variantLabel", () => {
  it("names the variation's values and its Any choices", () => {
    expect(variantLabel(berryAnySize, { pa_size: "10-ml" })).toBe(
      "Berry · 10 ml",
    );
    expect(variantLabel(berryAnySize)).toBe("Berry");
  });

  it("is empty for a simple product", () => {
    expect(variantLabel({ ...tint, choices: undefined })).toBe("");
  });
});

describe("findVariation", () => {
  it("waits until every option has a value", () => {
    expect(findVariation(tint, { pa_shade: "rose" })).toBeNull();
  });

  it("finds an exact variation with no Any choices", () => {
    expect(findVariation(tint, { pa_shade: "nude", pa_size: "5-ml" })).toEqual({
      id: id("nude", "5-ml"),
      any: {},
    });
  });

  it("finds an Any variation and keeps the value chosen for it", () => {
    expect(
      findVariation(tint, { pa_shade: "berry", pa_size: "10-ml" }),
    ).toEqual({ id: id("berry", null), any: { pa_size: "10-ml" } });
  });

  it("returns null for a combination no variation has", () => {
    const product: Product = {
      ...tint,
      variations: tint.variations!.filter(
        (item) => item.values.pa_shade !== "berry",
      ),
    };
    expect(findVariation(product, { pa_shade: "berry", pa_size: "5-ml" })).toBe(
      null,
    );
  });
});

describe("valueState", () => {
  const size = tint.options!.find((option) => option.key === "pa_size")!;
  const soldOut = new Set([id("rose", "10-ml")]);
  const inStock = (variationId: string) => !soldOut.has(variationId);

  it("marks a value whose only variation is sold out", () => {
    expect(valueState(tint, size, "10-ml", { pa_shade: "rose" }, inStock)).toBe(
      "out-of-stock",
    );
    expect(valueState(tint, size, "5-ml", { pa_shade: "rose" }, inStock)).toBe(
      "available",
    );
  });

  it("counts unknown stock as available", () => {
    expect(
      valueState(tint, size, "10-ml", { pa_shade: "rose" }, () => undefined),
    ).toBe("available");
  });

  it("marks a combination that does not exist", () => {
    const product: Product = {
      ...tint,
      variations: tint.variations!.filter(
        (item) => item.values.pa_size !== "10-ml",
      ),
    };
    expect(
      valueState(product, size, "10-ml", { pa_shade: "nude" }, inStock),
    ).toBe("unavailable");
  });
});

describe("initialChoices", () => {
  it("starts from wp-admin's defaults", () => {
    expect(initialChoices(tint)).toEqual({ pa_shade: "nude" });
  });

  it("prefers values in the URL, as WooCommerce's variation links write them", () => {
    expect(
      initialChoices(tint, "?attribute_pa_shade=rose&attribute_pa_size=10-ml"),
    ).toEqual({ pa_shade: "rose", pa_size: "10-ml" });
  });

  it("ignores values the product does not have", () => {
    expect(
      initialChoices(tint, "?attribute_pa_shade=blue&attribute_other=x"),
    ).toEqual({ pa_shade: "nude" });
  });
});
