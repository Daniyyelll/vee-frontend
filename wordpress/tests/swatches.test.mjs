// Integration tests for variable products and swatches (ARCHITECTURE.md §12.6
// step 3b): Vee Core's Store API data and boot JSON, against a live WordPress.
// Runs with the other theme tests: `npm run test:wp` (see shell.test.mjs for
// VEE_WP_URL and VEE_PREVIEW_KEY). Checks that need a variable product skip on a
// site that has none; locally, wordpress/fixtures/seed-variations.php adds two.
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

const site = (process.env.VEE_WP_URL || "http://localhost:8097").replace(
  /\/$/,
  "",
);
const previewKey = process.env.VEE_PREVIEW_KEY || "";
const STORE = "/wp-json/wc/store/v1";

function get(path) {
  return fetch(site + path, {
    redirect: "manual",
    headers: previewKey ? { Cookie: `vee_preview=${previewKey}` } : {},
  });
}

async function json(path) {
  const response = await get(path);
  assert.equal(response.status, 200, path);
  return response.json();
}

async function boot(path) {
  const response = await get(path);
  assert.equal(response.status, 200, path);
  const html = await response.text();
  const match = html.match(
    /<script type="application\/json" id="vee-boot">([\s\S]*?)<\/script>/,
  );
  assert.ok(match, `${path} has no boot JSON`);
  return { html, data: JSON.parse(match[1]) };
}

describe("variable products and swatches", () => {
  let products = [];
  let variable;

  before(async () => {
    products = await json(`${STORE}/products?per_page=100`);
    variable = products.find((product) => product.type === "variable");
  });

  it("adds Vee Core's data to every Store API product", () => {
    assert.ok(products.length > 0, "the catalog is empty");
    for (const product of products) {
      assert.ok(
        product.extensions && "vee" in product.extensions,
        `${product.slug} has no extensions.vee: is Vee Core's swatches.php loaded?`,
      );
    }
  });

  it("embeds the swatch settings in the page", async () => {
    const { data } = await boot("/");
    assert.equal(
      data.swatches?.plugin,
      true,
      "Variation Swatches for WooCommerce (CartFlows) is not active: " +
        "options show as plain text buttons (docs/SITE_SETTINGS.md → Plugins)",
    );
    for (const part of ["product", "shop", "style"]) {
      assert.equal(typeof data.swatches[part], "object", part);
    }
    assert.ok(
      ["none", "stacked", "inline"].includes(data.swatches.product.labelPosition),
    );
  });

  it("describes a variable product's options so its variations match them", (t) => {
    if (!variable) return t.skip("no variable product on this site");
    const { options } = variable.extensions.vee;
    assert.ok(options.length > 0, "no options");
    const names = new Set(options.map((option) => option.name));
    for (const option of options) {
      assert.ok(option.key && option.values.length, option.name);
      assert.ok(["color", "image", "label", "select"].includes(option.type));
      for (const value of option.values) {
        if (value.color !== null) {
          assert.match(value.color, /^(#[0-9a-f]{3,8}|(rgba?|hsla?)\(.+\))$/i);
        }
        if (value.image !== null) assert.match(value.image, /^https?:\/\//);
      }
    }
    // React matches Store API variations to options by attribute name.
    for (const variation of variable.variations) {
      for (const attribute of variation.attributes) {
        assert.ok(names.has(attribute.name), attribute.name);
      }
    }
  });

  it("describes a variation's choices and its product", async (t) => {
    if (!variable) return t.skip("no variable product on this site");
    const [first] = variable.variations;
    const variation = await json(`${STORE}/products/${first.id}`);
    assert.equal(variation.extensions.vee.parent.id, variable.id);
    assert.equal(variation.extensions.vee.parent.slug, variable.slug);
    assert.equal(
      variation.extensions.vee.choices.length,
      variable.extensions.vee.options.length,
    );
  });

  it("embeds a variable product's variations on its page", async (t) => {
    if (!variable) return t.skip("no variable product on this site");
    const { data, html } = await boot(`/products/${variable.slug}`);
    assert.equal(data.product.id, variable.id);
    assert.equal(data.variations.length, variable.variations.length);
    for (const variation of data.variations) {
      assert.equal(variation.parent, variable.id);
      assert.equal(variation.type, "variation");
    }
    // The plugin's own front end (jQuery swatches) stays out of the page.
    assert.ok(!/cfvsw/i.test(html), "the swatch plugin printed into the page");
  });
});
