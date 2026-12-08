// Integration tests for the shell theme (ARCHITECTURE.md D1, §12.3 step 2).
// They run against a live WordPress: the local Compose stack by default, or any
// site via VEE_WP_URL (e.g. staging). Run `npm run build:theme` first locally.
//
//   npm run test:wp
//   VEE_WP_URL=https://staging.example npm run test:wp
//
// While the holding page is on, guests see only "Opening soon", so these checks
// need the preview key (Appearance → Customize → Vee opening soon):
//   VEE_PREVIEW_KEY=… npm run test:wp
// wordpress/tests/holding.test.mjs checks the holding page itself.
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

const site = (process.env.VEE_WP_URL || "http://localhost:8097").replace(
  /\/$/,
  "",
);
const themeBase = "/wp-content/themes/vee/dist/";

const previewKey = process.env.VEE_PREVIEW_KEY || "";

function get(path) {
  return fetch(site + path, {
    redirect: "manual",
    headers: previewKey ? { Cookie: `vee_preview=${previewKey}` } : {},
  });
}

async function page(path) {
  const response = await get(path);
  return { response, html: await response.text() };
}

function sameSitePath(url) {
  return url.startsWith(site) ? url.slice(site.length) : url;
}

/** src/href of every external script and stylesheet on the page. */
function externalAssets(html) {
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/g)];
  const styles = [...html.matchAll(/<link\b[^>]*>/g)]
    .map(([tag]) => tag)
    .filter((tag) => /\brel=["']stylesheet["']/.test(tag))
    .map((tag) => tag.match(/\bhref=["']([^"']+)["']/));
  return [...scripts, ...styles].map((match) => sameSitePath(match[1]));
}

/** True when the whole site asks search engines to stay away (staging). */
async function siteIsNoindex() {
  const { html } = await page("/");
  return /<meta name="robots" content="[^"]*noindex/.test(html);
}

/** The boot JSON the theme embeds for the page (ARCHITECTURE.md D2). */
function bootOf(html) {
  const match = html.match(
    /<script type="application\/json" id="vee-boot">([\s\S]*?)<\/script>/,
  );
  assert.ok(match, "page has no boot JSON");
  return JSON.parse(match[1]);
}

function assertShell(html, path) {
  assert.match(
    html,
    /<div id="root"><\/div>/,
    `${path} did not return the React shell. If it shows a "coming soon" page, ` +
      "set WooCommerce → Settings → Site visibility to Live (docs/SITE_SETTINGS.md).",
  );
}

describe("shell theme", () => {
  it("serves the React shell with the built bundle", async () => {
    const { response, html } = await page("/");
    assert.equal(response.status, 200);
    assertShell(html, "/");

    const module = [...html.matchAll(/<script\b[^>]*>/g)]
      .map(([tag]) => tag)
      .find((tag) => /\btype=["']module["']/.test(tag));
    assert.ok(module, "no module script on the page");
    const script = sameSitePath(module.match(/\bsrc=["']([^"']+)["']/)[1]);
    assert.ok(script.startsWith(`${themeBase}assets/`), script);

    const stylesheets = externalAssets(html).filter((url) =>
      url.endsWith(".css"),
    );
    assert.ok(stylesheets.length > 0, "no stylesheet on the page");

    for (const [url, type] of [
      [script, /javascript/],
      ...stylesheets.map((url) => [url, /css/]),
    ]) {
      const asset = await get(url);
      assert.equal(asset.status, 200, url);
      assert.match(asset.headers.get("content-type") ?? "", type, url);
    }
  });

  it("loads no WordPress or WooCommerce front-end scripts or styles", async () => {
    const { response, html } = await page("/products/lip-balm");
    assert.equal(response.status, 200);
    assertShell(html, "/products/lip-balm");
    const foreign = externalAssets(html).filter(
      (url) => !url.startsWith(themeBase),
    );
    assert.deepEqual(foreign, []);
    for (const id of [
      "wp-block-library",
      "global-styles",
      "classic-theme-styles",
      "wp-emoji",
      "woocommerce-inline",
      // Prefetching HTML on click is wasted: React handles navigation itself.
      "speculationrules",
    ]) {
      assert.ok(!html.includes(id), `page still prints ${id}`);
    }
  });

  it("links the icons and web manifest from the theme build", async () => {
    const { html } = await page("/");
    assert.match(
      html,
      new RegExp(
        `<link rel="manifest" href="[^"]*${themeBase}site\\.webmanifest"`,
      ),
    );
    assert.match(
      html,
      new RegExp(`<link rel="icon" href="[^"]*${themeBase}favicon\\.svg"`),
    );
  });

  it("serves product pages at the URL React links to", async () => {
    const { response, html } = await page("/products/lip-balm");
    assert.equal(response.status, 200);
    assertShell(html, "/products/lip-balm");
    assert.match(html, /<meta property="og:title"/, "SEO head is missing");

    const slashed = await get("/products/lip-balm/");
    assert.equal(slashed.status, 301);
    assert.equal(
      sameSitePath(slashed.headers.get("location") ?? ""),
      "/products/lip-balm",
    );
  });

  it("serves the collection and confirmation pages", async () => {
    for (const path of ["/collection", "/order-confirmation"]) {
      const { response, html } = await page(path);
      assert.equal(response.status, 200, path);
      assertShell(html, path);
    }
  });

  it("keeps the order confirmation out of search results", async () => {
    const { html } = await page("/order-confirmation");
    const robots = [...html.matchAll(/<meta name=["']robots["'][^>]*>/g)];
    assert.equal(robots.length, 1, "expected exactly one robots meta tag");
    assert.match(robots[0][0], /noindex/);
  });

  it("keeps order pages out of shared caches", async () => {
    // `private` forbids shared caches (LiteSpeed, a CDN) from storing the
    // response (RFC 9111), which is what stops one shopper's response from
    // reaching another (ARCHITECTURE.md R2).
    for (const path of ["/checkout", "/order-confirmation"]) {
      const cacheControl = (await get(path)).headers.get("cache-control") ?? "";
      assert.match(cacheControl, /\bprivate\b/, `${path}: ${cacheControl}`);
      assert.match(cacheControl, /\bno-(cache|store)\b/, path);
    }
  });

  it("opens checkout even when the server cart is empty", async () => {
    // The bag lives in React until the cart bridge syncs it, so WooCommerce's
    // empty-cart redirect to /cart must not fire.
    const { response, html } = await page("/checkout");
    assert.equal(response.status, 200);
    assertShell(html, "/checkout");
  });

  it("answers an unknown product with a real 404", async () => {
    const { response, html } = await page("/products/does-not-exist");
    assert.equal(response.status, 404);
    assertShell(html, "/products/does-not-exist");
  });

  it("serves categories at /collection/{slug}", async () => {
    const { response, html } = await page("/collection/lip-care");
    assert.equal(response.status, 200);
    assertShell(html, "/collection/lip-care");
    // A site that discourages search engines (staging) is noindex on every page,
    // and Rank Math then prints no canonical link. Production must have one.
    if (await siteIsNoindex()) {
      assert.match(html, /<meta name="robots" content="[^"]*noindex/);
    } else {
      assert.match(
        html,
        /<link rel="canonical" href="[^"]*\/collection\/lip-care"/,
      );
    }

    assert.equal((await get("/collection/no-such-category")).status, 404);
    assert.equal((await get("/product-category/lip-care")).status, 404);
  });

  it("redirects the old ?category= links to the category URL", async () => {
    for (const [from, to] of [
      ["/collection?category=lip-care", "/collection/lip-care"],
      ["/collection?category=no-such-category", "/collection"],
    ]) {
      const response = await get(from);
      assert.equal(response.status, 301, from);
      assert.equal(sameSitePath(response.headers.get("location") ?? ""), to);
    }
  });

  it("answers WordPress content outside the storefront with a 404", async () => {
    // React has no page for these, so a 200 would be a "soft 404".
    for (const path of [
      "/sample-page",
      "/hello-world",
      "/my-account",
      "/?s=lip",
      "/page/2",
      "/author/vee-admin",
    ]) {
      const { response, html } = await page(path);
      assert.equal(response.status, 404, path);
      assertShell(html, path);
      // The SEO head must describe a 404 too, not the dropped page.
      assert.match(html, /<meta name="robots" content="[^"]*noindex/, path);
    }
  });

  it("sends the cart page to checkout", async () => {
    const response = await get("/cart");
    assert.equal(response.status, 302);
    assert.equal(
      sameSitePath(response.headers.get("location") ?? ""),
      "/checkout",
    );
  });

  it("has no storefront admin: /admin goes to wp-admin, old links 404", async () => {
    // The React admin was removed in Phase 3 (ARCHITECTURE.md D8). WordPress
    // core sends /admin to wp-admin (wp_redirect_admin_locations), which is
    // where staff now work; the old workspace's deep links are plain 404s.
    const response = await get("/admin");
    assert.equal(response.status, 302);
    assert.equal(
      sameSitePath(response.headers.get("location") ?? ""),
      "/wp-admin/",
    );
    const { response: old, html } = await page("/admin/orders");
    assert.equal(old.status, 404);
    assertShell(html, "/admin/orders");
  });

  it("leaves robots.txt and the sitemap alone", async () => {
    const robots = await get("/robots.txt");
    assert.equal(robots.status, 200);
    assert.match(robots.headers.get("content-type") ?? "", /text\/plain/);
    const sitemap = await get("/sitemap_index.xml");
    assert.equal(sitemap.status, 200);
    assert.match(sitemap.headers.get("content-type") ?? "", /xml/);
  });
});

describe("boot JSON", () => {
  it("embeds the Store API product on its product page", async () => {
    const { html } = await page("/products/lip-balm");
    const { product } = bootOf(html);
    const api = await (
      await get("/wp-json/wc/store/v1/products/lip-balm")
    ).json();
    assert.equal(product.slug, "lip-balm");
    // Same shape as the Store API, so the storefront's mapper reads it as is.
    assert.deepEqual(product.prices, api.prices);
    assert.deepEqual(Object.keys(product).sort(), Object.keys(api).sort());
  });

  it("embeds no product anywhere else", async () => {
    for (const path of ["/", "/collection", "/products/does-not-exist"]) {
      const { html } = await page(path);
      assert.equal(bootOf(html).product, undefined, path);
    }
  });

  it("embeds the landing settings on the landing page only", async () => {
    const { landing } = bootOf((await page("/")).html);
    assert.equal(typeof landing?.caption, "string", "no landing settings on /");
    for (const slot of ["hero", "ritual"]) {
      if (landing[slot]) {
        assert.match(landing[slot].imageUrl, /^https?:\/\//, slot);
        assert.equal(typeof landing[slot].altText, "string", slot);
      }
    }
    for (const path of ["/collection", "/products/lip-balm"]) {
      assert.equal(bootOf((await page(path)).html).landing, undefined, path);
    }
  });

  it("embeds the promo message, when set, on every page", async () => {
    const promos = [];
    for (const path of [
      "/",
      "/collection",
      "/products/lip-balm",
      "/checkout",
    ]) {
      promos.push(
        JSON.stringify(bootOf((await page(path)).html).promo ?? null),
      );
    }
    assert.equal(new Set(promos).size, 1, `pages disagree: ${promos}`);
  });

  it("carries no nonce or session data, so the page stays cacheable", async () => {
    const response = await get("/products/lip-balm");
    assert.equal(
      response.headers.get("set-cookie"),
      null,
      "building the boot JSON started a session",
    );
    const json = JSON.stringify(bootOf(await response.text())).toLowerCase();
    for (const secret of ["nonce", "cart_token", "cart-token", "session"]) {
      assert.ok(!json.includes(secret), `boot JSON mentions ${secret}`);
    }
  });
});

const allPolicyPages = ["delivery", "returns", "terms", "privacy-policy"];
let policyPages = [];

describe("policy pages", () => {
  before(async () => {
    // The pages published in wp-admin, as every page lists them for its links.
    const { policies } = bootOf((await page("/")).html);
    assert.ok(Array.isArray(policies), "the boot JSON lists no policy pages");
    policyPages = policies.map((policy) => policy.slug);
  });

  it("lists only policy pages, in footer order, each with a title", async () => {
    const { policies } = bootOf((await page("/collection")).html);
    assert.deepEqual(
      policies.map((policy) => policy.slug),
      allPolicyPages.filter((slug) => policyPages.includes(slug)),
    );
    for (const policy of policies) assert.ok(policy.title.trim(), policy.slug);
  });

  it("answers a policy page that is not published with a 404", async () => {
    for (const slug of allPolicyPages.filter((s) => !policyPages.includes(s))) {
      const { response } = await page(`/${slug}`);
      assert.equal(response.status, 404, `/${slug} is a draft but answers`);
    }
  });

  it("serves each published policy page with its text in the boot JSON", async () => {
    for (const slug of policyPages) {
      const path = `/${slug}`;
      const { response, html } = await page(path);
      assert.equal(
        response.status,
        200,
        `${path} (create it: docs/SITE_SETTINGS.md)`,
      );
      assertShell(html, path);
      const { page: content } = bootOf(html);
      assert.equal(content?.slug, slug, path);
      assert.ok(content.title.length > 0, `${path}: no title`);
      assert.ok(content.html.length > 0, `${path}: no text`);
      assert.match(content.modified, /^\d{4}-\d{2}-\d{2}$/, path);
      const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "";
      assert.ok(title.startsWith(content.title), `${path}: <title> ${title}`);
    }
  });

  it("embeds only simple formatting, never scripts, styles or attributes", async () => {
    const allowed = new Set(
      "p h2 h3 h4 ul ol li strong em a br hr blockquote table thead tbody tfoot tr th td".split(
        " ",
      ),
    );
    for (const slug of policyPages) {
      const { html } = bootOf((await page(`/${slug}`)).html).page;
      for (const [, name] of html.matchAll(/<\/?([a-z0-9]+)/gi)) {
        assert.ok(allowed.has(name.toLowerCase()), `/${slug}: <${name}>`);
      }
      for (const [tag] of html.matchAll(/<[a-z][^>]*>/gi)) {
        assert.match(
          tag,
          /^<[a-z0-9]+( href="[^"]*")?\s*\/?>$/i,
          `/${slug}: ${tag}`,
        );
      }
    }
  });

  it("embeds no page on other URLs", async () => {
    for (const path of ["/", "/collection", "/products/lip-balm"]) {
      assert.equal(bootOf((await page(path)).html).page, undefined, path);
    }
  });

  it("leaves no [placeholder] on a site search engines can see", async (t) => {
    // Drafts start with [placeholders] for facts the owner fills in (step 2).
    // Production must have none; staging (noindex) and this PC may.
    if (
      /\/\/(localhost|127\.0\.0\.1)\b/.test(site) ||
      (await siteIsNoindex())
    ) {
      t.skip("drafts may keep placeholders here");
      return;
    }
    for (const slug of policyPages) {
      const { html } = bootOf((await page(`/${slug}`)).html).page;
      const left = html.match(/\[[^\]]{2,}\]/);
      assert.equal(left, null, `/${slug} still says ${left?.[0]}`);
    }
  });
});

describe("SEO", () => {
  async function sitemapUrls(path) {
    const response = await get(path);
    assert.equal(response.status, 200, path);
    return [...(await response.text()).matchAll(/<loc>([^<]+)<\/loc>/g)]
      .map(([, url]) => sameSitePath(url))
      .filter((url) => !url.includes("/wp-content/uploads/"));
  }

  it("lists storefront URLs only in the sitemap", async () => {
    const index = await sitemapUrls("/sitemap_index.xml");
    assert.ok(index.includes("/product_cat-sitemap.xml"), `index: ${index}`);
    assert.ok(!index.includes("/post-sitemap.xml"), "blog posts are listed");
    assert.ok(
      !index.includes("/category-sitemap.xml"),
      "blog categories are listed",
    );

    const pages = await sitemapUrls("/page-sitemap.xml");
    assert.ok(pages.includes("/collection"), `pages: ${pages}`);
    for (const slug of policyPages) {
      assert.ok(pages.includes(`/${slug}`), `/${slug} missing from: ${pages}`);
    }
    for (const path of [
      "/cart",
      "/checkout",
      "/my-account",
      "/order-confirmation",
    ]) {
      assert.ok(!pages.includes(path), `${path} is in the sitemap`);
    }
    assert.ok(
      (await sitemapUrls("/product-sitemap.xml")).includes(
        "/products/lip-balm",
      ),
    );
    assert.ok(
      (await sitemapUrls("/product_cat-sitemap.xml")).includes(
        "/collection/lip-care",
      ),
    );
  });

  it("titles pages the way React does", async () => {
    for (const [path, title] of [
      ["/collection", "The collection — Vee"],
      ["/collection/lip-care", "Lip Care — Vee"],
      ["/products/lip-balm", "Lip Balm — Vee"],
    ]) {
      const html = (await page(path)).html;
      const actual = html
        .match(/<title>([^<]*)<\/title>/)?.[1]
        .replace(/&mdash;/g, "—");
      assert.equal(actual, title, path);
    }
  });
});
