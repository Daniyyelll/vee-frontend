// Integration tests for the "Opening soon" holding page (ARCHITECTURE.md §12.5
// step 3). The site decides which half runs: with the holding page on, guests
// must see only the holding page and cannot check out; with it off, the checks
// that need it are skipped and shell.test.mjs covers the open store.
//
//   npm run test:wp                              # local stack
//   VEE_PREVIEW_KEY=… npm run test:wp            # holding page on
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

const site = (process.env.VEE_WP_URL || "http://localhost:8097").replace(
  /\/$/,
  "",
);
const previewKey = process.env.VEE_PREVIEW_KEY || "";

/** As a guest: no cookies at all. */
function guest(path, init = {}) {
  return fetch(site + path, { redirect: "manual", ...init });
}

function bootOf(html) {
  const match = html.match(
    /<script type="application\/json" id="vee-boot">([\s\S]*?)<\/script>/,
  );
  assert.ok(match, "page has no boot JSON");
  return JSON.parse(match[1]);
}

function postJson(path, body) {
  return guest(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

let closed = false;
before(async () => {
  closed = (await guest("/")).status === 503;
});

function whenClosed(t) {
  if (!closed) t.skip("the holding page is off on this site");
  return closed;
}

describe("holding page (store closed)", () => {
  it("shows guests only the holding page, with 503, on every storefront URL", async (t) => {
    if (!whenClosed(t)) return;
    for (const path of [
      "/",
      "/collection",
      "/collection/lip-care",
      "/products/lip-balm",
      "/checkout",
      "/order-confirmation",
      "/products/does-not-exist",
    ]) {
      const response = await guest(path);
      assert.equal(response.status, 503, path);
      assert.ok(Number(response.headers.get("retry-after")) > 0, path);
      assert.match(
        response.headers.get("cache-control") ?? "",
        /no-store/,
        path,
      );
      assert.match(response.headers.get("x-robots-tag") ?? "", /noindex/, path);
      const html = await response.text();
      assert.match(html, /<div id="root"><\/div>/, path);
      assert.match(
        html,
        /<title>Vee (—|&mdash;|&#8212;) Opening soon<\/title>/,
        path,
      );
      assert.match(
        html,
        /<meta name=['"]robots['"] content=['"][^'"]*noindex/,
        path,
      );
      // Nothing about the store leaks into the page before launch.
      assert.doesNotMatch(
        html,
        /og:title|application\/ld\+json|rel="canonical"/,
        path,
      );
      const boot = bootOf(html);
      // Holding data and the published policy pages' names, nothing else.
      assert.deepEqual(Object.keys(boot).sort(), ["holding", "policies"], path);
      assert.ok(boot.holding.headline, `${path}: no headline`);
      assert.ok(boot.holding.consent, `${path}: no consent wording`);
    }
  });

  it("keeps the published policy pages readable while closed", async (t) => {
    if (!whenClosed(t)) return;
    const { policies } = bootOf(await (await guest("/")).text());
    assert.ok(policies?.length, "the holding page lists no policy pages");
    for (const path of policies.map((policy) => `/${policy.slug}`)) {
      const response = await guest(path);
      assert.equal(response.status, 200, path);
      // Guests and preview visitors get different pages: no shared cache.
      assert.match(
        response.headers.get("cache-control") ?? "",
        /no-store/,
        path,
      );
      // The page text and nothing else, marked closed: React then shows only
      // the policy page, and its links go back to the server (holding page).
      const boot = bootOf(await response.text());
      assert.equal(boot.page?.slug, path.slice(1));
      assert.equal(boot.closed, true, path);
      assert.deepEqual(
        Object.keys(boot).sort(),
        ["closed", "page", "policies"],
        path,
      );
    }
  });

  it("refuses guest checkout through the Store API", async (t) => {
    if (!whenClosed(t)) return;
    const response = await postJson("/wp-json/wc/store/v1/checkout", {});
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, "vee_store_closed");

    const batch = await postJson("/wp-json/wc/store/v1/batch", {
      requests: [{ path: "/wc/store/v1/checkout", method: "POST", body: {} }],
    });
    assert.equal(batch.status, 503);
    assert.equal((await batch.json()).code, "vee_store_closed");
  });

  it("opens the store to whoever has the preview link", async (t) => {
    if (!whenClosed(t)) return;
    assert.ok(
      previewKey,
      "Set VEE_PREVIEW_KEY (Appearance → Customize → Vee opening soon) to test the preview link and the open store.",
    );
    const link = await guest(`/collection?vee-preview=${previewKey}`);
    assert.equal(link.status, 302);
    assert.equal(
      (link.headers.get("location") ?? "").replace(site, ""),
      "/collection",
    );
    const cookie = link.headers.get("set-cookie") ?? "";
    assert.match(cookie, new RegExp(`vee_preview=${previewKey}`));
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);

    const page = await guest("/collection", {
      headers: { Cookie: `vee_preview=${previewKey}` },
    });
    assert.equal(page.status, 200);
    assert.equal(bootOf(await page.text()).holding, undefined);

    // Policy pages too: the store around them is open for this visitor.
    const policy = await guest("/returns", {
      headers: { Cookie: `vee_preview=${previewKey}` },
    });
    assert.equal(bootOf(await policy.text()).closed, undefined);
  });

  it("ignores a wrong preview key", async (t) => {
    if (!whenClosed(t)) return;
    const link = await guest("/?vee-preview=not-the-key");
    assert.equal(link.status, 503);
    assert.equal(link.headers.get("set-cookie"), null);
    const page = await guest("/", { headers: { Cookie: "vee_preview=nope" } });
    assert.equal(page.status, 503);
  });

  it("answers guests no catalog data through any REST route", async (t) => {
    if (!whenClosed(t)) return;
    for (const path of [
      "/wp-json/wc/store/v1/products",
      "/wp-json/wc/store/v1/products/categories",
      "/wp-json/wc/store/v1/cart",
      // The unversioned alias and the query-string form reach the same code.
      "/wp-json/wc/store/products",
      "/?rest_route=/wc/store/v1/products",
      // WordPress's own REST API lists products, their categories and photos.
      "/wp-json/wp/v2/product",
      "/wp-json/wp/v2/product_cat",
      "/wp-json/wp/v2/media",
      "/wp-json/wp/v2/search?search=a",
      "/wp-json/",
    ]) {
      const response = await guest(path);
      assert.equal(response.status, 503, path);
      assert.equal((await response.json()).code, "vee_store_closed", path);
    }
  });

  it("still answers preview visitors through the Store API", async (t) => {
    if (!whenClosed(t) || !previewKey) return t.skip("needs VEE_PREVIEW_KEY");
    const response = await guest("/wp-json/wc/store/v1/products", {
      headers: { Cookie: `vee_preview=${previewKey}` },
    });
    assert.equal(response.status, 200);
  });
});

describe("launch list sign-up", () => {
  const route = "/wp-json/vee/v1/launch-signups";

  it("validates the email and the consent", async (t) => {
    if (!whenClosed(t)) return;
    for (const [body, code] of [
      [{ email: "not-an-email", consent: true }, "vee_invalid_email"],
      // Reserved domains never receive mail (RFC 2606), so they are refused.
      [{ email: "someone@example.com", consent: true }, "vee_invalid_email"],
      [{ email: "someone@vee.test", consent: true }, "vee_invalid_email"],
      [{ email: "someone@gmail.com", consent: false }, "vee_consent_required"],
    ]) {
      const response = await postJson(route, body);
      assert.equal(response.status, 400, JSON.stringify(body));
      assert.equal((await response.json()).code, code, JSON.stringify(body));
    }
  });

  it("answers a bot that fills the hidden field as if it had worked", async (t) => {
    if (!whenClosed(t)) return;
    const response = await postJson(route, {
      email: "bot@gmail.com",
      consent: true,
      website: "https://spam.example",
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
  });

  it("refuses sign-ups once the store is open", async (t) => {
    if (closed) {
      t.skip("the holding page is on");
      return;
    }
    const response = await postJson(route, {
      email: "someone@gmail.com",
      consent: true,
    });
    assert.equal(response.status, 410);
    assert.equal((await response.json()).code, "vee_signups_closed");
  });
});
