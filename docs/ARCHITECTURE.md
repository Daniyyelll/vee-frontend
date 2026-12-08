# Vee — Architecture: headless WooCommerce on Hostinger

Status: **approved** (decisions D1–D11 accepted 2026-12-04). **Phase 0 passed
2026-12-04** (see `docs/PHASE0_SPIKE.md` results). **Phase 1 passed 2026-12-05**
(§12.2). Last updated: 2026-12-08.
Companion docs: `PRODUCT.md` (brand and product), `DESIGN.md` (visual system),
`docs/PHASE0_SPIKE.md` (the first validation step).

Production domain: **`veeglows.com`** (registered on Hostinger 2026-12-08; canonical
host `https://veeglows.com`, `www` → apex). Code and theme stay domain-agnostic
(`home_url()`, relative paths); only docs name it.

---

## 0. Context and the decision in one paragraph

Vee was built as a Vite/React storefront (`vee-frontend`) on a FastAPI + PostgreSQL
backend (`vee`). A VPS is too expensive at the current stage, so production moves to
**Hostinger's Unlimited web hosting plan**, which runs PHP/WordPress and Node.js "Web
Apps" but **not Python or Docker**. Instead of rewriting the backend, Vee adopts
**WooCommerce as the commerce engine** and keeps the React storefront. WordPress serves
the React bundle from a thin theme on the **same origin**, the browser talks to
WooCommerce's public **Store API**, and a small must-use plugin (`vee-core`) adds the
few endpoints WooCommerce lacks. The FastAPI backend is retired from production; its
Postgres data is synthetic, so nothing is migrated.

Verified platform facts this design rests on (re-check before relying on them):

| Fact | Source |
|---|---|
| Every Hostinger Web/Cloud plan hosts WordPress and Node.js Web Apps; Python is not offered | <https://docs.hostinger.com/node.js/overview> |
| Hostinger Node.js apps are stopped when idle and cold-start on the next request | same page, "Process handling" |
| Hostinger Git deploy copies repo files into a directory and runs **no build step** | <https://docs.hostinger.com/websites/git> |
| WordPress staging exists in hPanel and is plan-gated; it lives on `<prefix>.<domain>` | <https://docs.hostinger.com/wordpress/staging> |
| Store API is unauthenticated, cookie-session based, and needs a `Nonce` (or `Cart-Token`) for writes | <https://developer.woocommerce.com/docs/apis/store-api> |
| Store API rate limiting exists, is **off by default**, and is enabled by filter | <https://developer.woocommerce.com/docs/apis/store-api/rate-limiting/> |
| Paymob for WooCommerce declares Cart/Checkout Blocks compatibility and offers a hosted-redirect checkout | <https://wordpress.org/plugins/paymob-for-woocommerce> · <https://developers.paymob.com/paymob-docs/integration-paths/plugins/wordpress> |
| Egypt (`EG`) is **absent** from WooCommerce core's country-locale table, so it inherits *postcode required* | `plugins/woocommerce/includes/class-wc-countries.php` (checked 2026-12-04) |
| Egypt state codes: Cairo `EGC`, Giza `EGGZ`, Alexandria `EGALX`, … | `plugins/woocommerce/i18n/states.php` |

Versions at time of writing: WordPress 7.1.5, WooCommerce 11.3.1, Paymob for
WooCommerce 4.1.17.

---

## 1. Guiding principles

1. **WooCommerce owns commerce truth.** Prices, stock, coupons, shipping, totals and
   orders are computed server-side. React displays them and never computes a total it
   then trusts.
2. **One origin.** Storefront, Store API, custom endpoints and wp-admin all live on
   `veeglows.com`, so sessions are plain HttpOnly cookies with no CORS and no tokens
   in JavaScript.
3. **One seam in the frontend.** Only `src/api/` knows WooCommerce exists. Components
   keep consuming Vee's own types (`Product`, `Cart`, `OrderQuote`, …).
4. **Core before custom.** A WooCommerce setting beats a hook; a hook beats a plugin;
   a free, maintained plugin beats our own PHP. Our PHP stays thin glue.
5. **No admin credentials in the browser, ever.** The `wc/v3` REST API and its
   consumer keys are never called from React.
6. **Build the silently-wrong parts first.** Money conversion and cache safety are
   tested before anything visible depends on them.

---

## 2. System overview

```
                     https://veeglows.com  (one WordPress site, Hostinger Unlimited)
 ┌──────────────────────────────────────────────────────────────────────────────────┐
 │ Browser                                                                          │
 │  React storefront (vee-frontend)                                                 │
 │   src/api/woo/*  ── fetch(credentials: "same-origin") ──┐                        │
 │        ▲                                                │                        │
 │        │ first paint: shell HTML + boot JSON            ▼                        │
 │  ┌─────┴───────────────────────────┐    ┌──────────────────────────────────────┐ │
 │  │ Theme "vee" (thin shell)        │    │ WordPress + WooCommerce              │ │
 │  │ • resolves the URL (product,    │    │  /wp-json/wc/store/v1/*  (public)    │ │
 │  │   category, 404) → real status  │◄───│  /wp-json/vee/v1/*       (vee-core)  │ │
 │  │ • wp_head(): SEO title, meta,   │    │  /wp-admin               (staff)     │ │
 │  │   Open Graph, Product schema    │    │  COD now · Paymob later              │ │
 │  │ • Vite manifest → hashed assets │    │  shipping zones · order emails       │ │
 │  │ • boot JSON for the current URL │    │  mu-plugin "vee-core"                │ │
 │  └─────────────────────────────────┘    └──────────────────┬───────────────────┘ │
 │  LiteSpeed page cache: guest HTML only                     │ MySQL (Hostinger)   │
 └────────────────────────────────────────────────────────────┼─────────────────────┘
                                                              ▼
                                   Paymob hosted checkout ⇄ server callback (Phase 5)
```

---

## 3. Decisions

### D1 — Single origin; WordPress serves React through a thin theme
- The `vee` theme renders one shell for every storefront route: `<head>` via
  `wp_head()`, `<div id="root">`, and the Vite assets looked up from
  `.vite/manifest.json` (Vite "Backend Integration" pattern, `build.manifest: true`,
  `base: "/wp-content/themes/vee/dist/"`).
- WordPress's own query resolution decides what the URL is, so unknown products return
  a **real HTTP 404**, which a static SPA host cannot do.
- **Why:** same-origin cookies remove JWT, CORS and Cart-Token plumbing, and the server
  can render SEO tags per URL.
- **Consequence:** the shell and the bundle ship together (one repo, one build; see D9).

### D2 — SEO is server-rendered `<head>`; React renders the body
- WooCommerce product permalink base = **`/products/`**, matching the existing React
  route `/products/:slug`. Sitemaps, emails and Google all point at React-rendered URLs.
- An SEO plugin (Rank Math or Yoast; chosen in Phase 0 by evidence) emits title,
  description, canonical, Open Graph and Product JSON-LD through `wp_head()`.
- The theme embeds **boot JSON** for the current URL (e.g. the product payload) so the
  first render needs no API round-trip. Boot JSON contains **public catalog data only,
  never nonces or session data** (it is cached HTML).
- React updates `document.title` on client-side navigation; crawlers and social
  scrapers always fetch the URL fresh and get the server `<head>`.

### D3 — Three API zones

| Zone | Purpose | Browser may call? |
|---|---|---|
| `/wp-json/wc/store/v1/*` (Store API) | Catalog, cart, coupons, shipping rates, checkout, order receipt | ✅ public by design (while the holding page is on: staff and preview visitors only, §12.6) |
| `/wp-json/vee/v1/*` (`vee-core`) | Launch list sign-up while the holding page is on (Phase 3, guest, no nonce: §12.6 step 3); accounts, my orders, review writes (Phase 4). Landing images, the promo, policy pages and the holding page need no route: boot JSON (§12.4, §12.6) | ✅ cookie + nonce (Phase 4) |
| `/wp-json/wc/v3/*` (admin REST) | — | ❌ never; no consumer keys anywhere in the bundle |

### D4 — Authentication: WordPress HttpOnly cookies (Phase 4)
- `vee-core` provides `POST/GET/DELETE /vee/v1/session` (`wp_signon`, rate-limited).
  `GET` returns the current user plus a fresh `wp_rest` nonce.
- The client sends **two headers**: `X-WP-Nonce` (`wp_rest`; without it WordPress runs
  REST requests as a guest even with a login cookie) and `Nonce` (`wc_store_api`;
  rotated on every Store API response, keep the latest).
- `Session.tsx` loses its in-memory access token, refresh flow and JWT expiry timer.
- **Launch is guest-only** (see §4), so D4 is built in Phase 4.

### D5 — The server cart is the cart
- WooCommerce's session cart is authoritative. The `localStorage` bag becomes a
  restore hint: if the server cart is empty after a session expiry, replay the hint
  once through `POST /cart/add-item` (or `/batch`), then clear it.
- Multi-item changes go through Store API `/batch` (one PHP boot instead of N).

### D6 — Checkout stays in React via Store API
- **COD (launch):** `POST /checkout` with `payment_method: "cod"`. WooCommerce sets the
  order to `processing` and React shows the confirmation.
- **Paymob (Phase 5):** hosted redirect ("Unified Checkout"), not the embedded Pixel.
  Checkout returns `payment_result.redirect_url`; Paymob returns the shopper to
  WooCommerce's order-received URL `/checkout/order-received/{id}/?key=…`, which the
  shell serves to React.
- **Receipt:** `GET /wc/store/v1/order/{id}?key={order_key}&billing_email={email}`
  replaces Vee's receipt token. The confirmation page keeps `{id, key, email}` in tab
  storage, as today.
- **Fallback if Paymob fails headless:** the theme renders WooCommerce's real block
  checkout for `/checkout` only, styled to the brand. Nothing else changes.

### D7 — Delivery areas map onto one shipping zone

| Vee `DeliveryArea` | WooCommerce address |
|---|---|
| Cairo | `country: EG`, `state: EGC`, `city: Cairo` |
| New Cairo | `country: EG`, `state: EGC`, `city: New Cairo` |
| Giza | `country: EG`, `state: EGGZ`, `city: Giza` |

- Sell and ship to Egypt only. One zone **"Greater Cairo"** = Cairo + Giza governorates
  with one **Flat rate** of **80.00 EGP** (set in Phase 0; replaces the old FastAPI
  default of 50.00).
- The catch-all zone ("Locations not covered…") has **no method**, so addresses outside
  the service area cannot check out. This matches today's behaviour.
- A future New-Cairo-only price uses two flat rates in the same zone, not a city zone
  (zones never read the city).
- `vee-core` adds the missing `EG` locale entry (postcode not required, hidden), shaped
  like core's own `AE` entry.

### D8 — wp-admin replaces `src/admin`
Orders, COD status, products, categories, coupons, reports and customers move to
wp-admin. `src/admin` (~2,400 lines) is deleted after launch, not ported. A custom
"Delivery" role is a later option.

### D9 — One repo, build in CI, Hostinger Git deploys the artifact
- `vee-frontend` holds `wordpress/` (theme PHP, `vee-core`, local Compose).
- GitHub Actions (`.github/workflows/deploy.yml`): `npm ci`, format check, `npm test`,
  `npm run build:theme` → publish the built theme to a deploy branch with
  `scripts/publish-branch.sh` (one new commit per deploy, skipped when unchanged).
- **One branch per target:** `deploy-<target>` → `public_html/wp-content/themes/vee`,
  one Hostinger Git deployment (hPanel → Advanced → GIT). Hostinger allows **one Git
  deployment per website** (checked 2026-12-06: hPanel's automatic deployments and its
  API hold a single repository, branch and directory per site), so `vee-core` ships
  inside the theme folder (`themes/vee/vee-core/`) and a loader in `mu-plugins` runs it
  (D11). The deploy owns only the theme folder (R9).
- Each deploy also carries the previous build's hashed files
  (`scripts/keep-previous-assets.sh`), and the theme purges LiteSpeed's page cache on
  the first request after a new build (`inc/cache.php`), so a page cached before a
  deploy never points at deleted files (R11).
- **Staging deploys on every push to `main`; production only by running the workflow
  by hand** (Actions → Deploy → Run workflow → production), and only from `main`.
- Rollback: revert the deploy branch to an earlier commit, or re-run the workflow on an
  earlier `main` commit.

### D10 — Local development with Docker Compose
`wordpress/docker-compose.yml`: `mariadb`, `wordpress` (Apache, PHP 8.4), `wp-cli`.
Theme and mu-plugins are bind-mounted; the **database and WordPress core live in named
volumes** (bind-mounting DB data under `/mnt/c` breaks on WSL). Vite's dev proxy sends
`/wp-json` and `/wp-content` to `localhost:8097`; cookies ignore ports, so
`localhost:3000` and `localhost:8097` share the session exactly as production does.

### D11 — `vee-core` is a must-use plugin
It carries rules the storefront cannot work without (EG locale, rate limiting, later
the `vee/v1` routes). As an mu-plugin it cannot be deactivated from wp-admin, which
would otherwise silently re-require postcodes and break every checkout. Its file lives
in the theme folder only so that the one Git deployment delivers it (D9); the loader
`mu-plugins/vee-core-loader.php` requires it by path, whichever theme is active, and
logs an error plus an admin notice if it is missing.

---

## 4. Scope

| Launch (Phases 0–3) | Later |
|---|---|
| Home, collection, product pages with server-rendered SEO | Accounts: login, register, reset, profile, my orders (Phase 4) |
| Server cart, coupons, Greater Cairo shipping | Writing reviews (needs accounts, Phase 4) |
| **Guest** COD checkout + order receipt | Paymob (Phase 5) |
| Reading reviews (Store API) | Custom "Delivery" role |
| Variable products with swatches set in wp-admin (CartFlows' Variation Swatches; §12.6 step 3b) | |
| Landing images and a promo bar from wp-admin (Appearance → Customize, via boot JSON) or bundled fallbacks | Checkout moved further into React if a fallback was used |
| Order emails over authenticated SMTP | |

At launch the account UI is hidden behind a build flag (`VITE_FEATURE_ACCOUNTS`),
not deleted. Data in the old Postgres is synthetic, so the catalog is entered fresh in
wp-admin (or with WooCommerce's CSV importer) and no customers or passwords migrate.

---

## 5. API mapping (frontend seam)

| `storeApi` today | Replacement |
|---|---|
| `products` | `GET /wc/store/v1/products?per_page=100` |
| `product(slug)` | boot JSON, else `GET /wc/store/v1/products/{slug}` |
| `categories` | `GET /wc/store/v1/products/categories` |
| `cart` | `GET /wc/store/v1/cart` (also yields the first `Nonce`) |
| `addCartItem` / `updateCartItem` / `removeCartItem` | `POST /cart/add-item` · `/cart/update-item` · `/cart/remove-item` (by cart item **key**; the adapter maps product → key) |
| `guestQuote` / `cartQuote` | `/cart` totals + `POST /cart/apply-coupon` + `POST /cart/update-customer` |
| `guestCheckout` / `checkout` | `POST /wc/store/v1/checkout` |
| `orderReceipt` | `GET /wc/store/v1/order/{id}?key=&billing_email=` |
| `variations(productId)` | boot JSON `variations`, else `GET /wc/store/v1/products?type=variation&parent[]=` (step 3b) |
| `variationsById(ids)` | `GET /wc/store/v1/products?type=variation&include[]=` (a bag restored from storage) |
| `reviews` | `GET /wc/store/v1/products/reviews?product_id=` |
| `createReview` / `updateReview` / `deleteReview` | `vee/v1/reviews` (Phase 4, verified owner) |
| `login` / `logout` / `refresh` / `me` | `vee/v1/session` (Phase 4; `refresh` disappears) |
| `register`, `forgotPassword`, `resetPassword`, `changePassword`, `updateProfile`, `myOrders` | `vee/v1/*` (Phase 4) |
| `landingApi.list` | Boot JSON `landing` (Customize settings); no request |
| `admin.*`, `landingApi.publish` | removed; wp-admin |

Planned `vee/v1` routes (Phase 4): `session` (GET/POST/DELETE),
`account` (GET/PATCH), `account/password` (PATCH), `account/orders` (GET),
`password/forgot` (POST), `password/reset` (POST), `reviews` (POST/PATCH/DELETE) in
Phase 4. Each route has an explicit `permission_callback`; none uses `__return_true`
for a write. Phase 3 added `launch-signups` (POST, guest by nature): its permission
callback opens it only while the holding page is on (410 after launch), and the
callback adds a honeypot, validation and 5 sign-ups per client per 10 minutes.

---

## 6. Domain rules that are easy to get subtly wrong

| Rule | Decision |
|---|---|
| Money | Store API sends integer strings in **minor units** with `currency_minor_unit` (`"17000"`, 2 → `170.00`). Convert with integer/string arithmetic in one function, table-tested; never `parseFloat` then divide. |
| IDs | WooCommerce IDs are integers; the adapter exposes them as strings to keep Vee's types. |
| Stock | Store API exposes `is_in_stock` and `low_stock_remaining`, not exact counts. The UI shows availability, not a number. |
| Email | Required by WooCommerce checkout (hardcoded in core). Vee's form already requires it. |
| Text from the API | Names (products, categories, shipping rates) arrive **HTML-entity-encoded** (`"Delivery &#8211; Greater Cairo"`). The adapter decodes entities into plain text; React then escapes it as usual. Never render API text with `dangerouslySetInnerHTML` to "fix" this. |
| Outside the service area | Store API returns no rates, and checkout fails with `400 woocommerce_rest_invalid_shipping_option` (Phase 0). The UI checks for empty `shipping_rates` **before** submitting, says "We deliver to Cairo and Giza", and maps that code to the same message as a backstop. |
| Postcode | Not required for `EG` (D7 locale filter). Never hide a required field with CSS. |
| COD order status | `processing` on placement → staff mark `completed` on delivery and cash collection. |
| Duplicate submits | Replaces Vee's `Idempotency-Key`. Phase 0: two concurrent `POST /checkout` from one session created **one** order (the draft-order flow absorbed it). That was measured locally with near-zero latency, so the client still disables "Place order" while a request is in flight. It costs nothing and covers slow networks. |
| Reviews eligibility | WooCommerce "verified owner" counts paid/processing orders; Vee required *delivered*. `vee-core` enforces `completed` if that rule is kept. |

---

## 7. Caching rules (Hostinger)

**No page cache since 2026-12-06** (step 6): LiteSpeed is off, and what Hostinger's CDN
keeps is decided by the theme's response headers. Reasons and numbers:
`docs/SITE_SETTINGS.md` → Caching.

| Path | Cache? |
|---|---|
| Guest HTML for `/`, `/collection`, `/products/*` | ❌ built per request (no `Cache-Control`, CDN `DYNAMIC`). Was ✅ page cache in the original plan |
| `/wp-content/themes/vee/dist/*` (hashed assets) | ✅ long-lived, immutable |
| `/wp-json/wc/store/v1/products*`, `/products/categories` | ❌ not cached: LiteSpeed's "Cache REST API" is off for all of `/wp-json` (decided 2026-12-06) |
| `/wp-json/wc/store/v1/cart*`, `/checkout*`, `/order/*`, `/batch` | ❌ never |
| `/wp-json/vee/v1/*` | ❌ never |
| Logged-in users, `/wp-admin`, `/checkout/order-received/*` | ❌ never |
| Paymob callback URL (Phase 5) | ❌ never; also allow-listed in any security plugin |

Verified on staging in Phase 2 with two browsers (one cart must never appear in the
other).

**Hostinger's CDN caches pages whenever the headers allow it**, despite its docs
(measured on staging: `HIT` with an `Age` for LiteSpeed-cached pages and for WooCommerce
"coming soon" pages sent with `max-age=60`). Any header that makes a page cacheable is
therefore a CDN cache rule. If a page cache is ever turned on: LiteSpeed's **Cache REST
API off** (default on; a cached Store API answer could hand one shopper's cart to
another, R2), **Do Not Cache URIs** `^/checkout`, `^/order-confirmation`, and measure the
CDN's hold time first (R11). Deploys and cached pages: D9.

---

## 8. Repository layout (target)

```
vee-frontend/
├── src/
│   ├── api/
│   │   ├── woo/            # Store API + vee/v1 adapters, money conversion, mappers
│   │   └── store.ts        # same exported shape; delegates to woo/*
│   └── …                   # components unchanged except auth/admin removal
├── wordpress/
│   ├── docker-compose.yml  # local MariaDB + WordPress + wp-cli
│   ├── themes/vee/         # shell theme (PHP); CI copies Vite dist/ into it
│   │   └── vee-core/       # must-use plugin; deploys with the theme (D9, D11)
│   ├── mu-plugins/vee-core-loader.php  # copied once per site
│   └── fixtures/           # real Store API responses captured in Phase 0
├── docs/
│   ├── ARCHITECTURE.md     # this file
│   └── PHASE0_SPIKE.md
├── scripts/publish-branch.sh      # CI: build output → deploy branch
├── scripts/keep-previous-assets.sh  # CI: previous build's files ride along (R11)
└── .github/workflows/deploy.yml   # test, build, publish
```

---

## 9. Security

- No `wc/v3` keys in the bundle or the repo; secrets live only in hPanel/WordPress config.
- Store API rate limiting **on** (D11: 25 POSTs / 10 s by filter). Checkout additionally
  limited by WooCommerce → Settings → Advanced → Features → "Rate limiting Checkout
  block and Store API" (3 checkout POSTs / 60 s). `proxy_support` stays **off**:
  Hostinger's CDN already hands PHP the real client address in `REMOTE_ADDR` (Phase 2
  gate: a staging order recorded the owner's public IP). Trusting a forwarded header
  instead would let one bot rotate fake IPs.
- Fake COD orders: Egyptian mobile validation in the form, rate limits, and a phone
  confirmation before dispatch.
- Before launch (holding page on), Vee Core refuses Store API checkout, checkout inside
  `/batch` and WooCommerce's classic checkout to everyone but staff and preview-link
  holders. The preview cookie is HttpOnly, `SameSite=Lax`, compared with
  `hash_equals`, and set only after a redirect that strips the key from the URL.
- wp-admin: unique admin username, strong password, 2FA plugin, minimal plugin count,
  automatic minor updates, staging before major updates.
- Every `vee/v1` write route checks a capability or ownership in `permission_callback`
  and validates input in `args`.
- Order emails sent through authenticated SMTP (Hostinger mailbox), with SPF/DKIM on
  `veeglows.com`.

---

## 10. Risk register

| # | Risk | Severity | Mitigation |
|---|---|---|---|
| R1 | Minor-unit money conversion wrong | **High, silent** | One converter, table-driven tests from captured fixtures (Phase 1 first task) |
| R2 | Page cache serves a cart/nonce to another user | **High** | §7 rules; two-browser check on staging |
| R3 | Fake/prank COD orders | High | Rate limits, phone validation, confirmation call |
| R4 | Paymob callback blocked by cache/security plugin | Medium | Sandbox test; cache and firewall exclusions |
| R5 | Shared-hosting PHP latency | Medium | Boot JSON, `/batch`, guest page cache |
| R6 | Plugin update breaks the store | Medium | Few plugins, staging first, daily backups |
| R7 | Brute force on login | Medium (Phase 4) | Rate-limited `vee/v1/session`, 2FA for staff |
| R8 | `vee-core` disabled → postcode required again | Medium | It is an mu-plugin (D11) |
| R9 | Hostinger Git deploy replaces the target directory, and hPanel's default target is `public_html` itself | **High if misconfigured** | One deployment into `public_html/wp-content/themes/vee` only; never the default root; backup before the first deploy |
| R10 | PHP memory below WooCommerce's 256 MB recommendation: fatal errors under load or in cron | Medium | Found in Phase 0 (PHP's default 128M exhausted on WP-CLI). `WP_MEMORY_LIMIT` = 256M; verify the effective value on staging |
| R11 | A deploy deletes the hashed files that cached pages still name → blank pages until the cache is purged | High after every deploy | Previous build's files kept for one deploy; theme purges the page cache on the first request after a new build (D9) |
| R12 | A Variation Swatches update changes where it stores swatches → options fall back to text buttons (never a broken checkout) | Low–medium | Vee Core reads the plugin read-only and documents each storage key it uses (`vee-core/swatches.php`); update the plugin on staging first, `test:wp` there (`swatches.test.mjs`) |

---

## 11. Deliberately rejected

| Rejected | Why |
|---|---|
| Rewriting the backend in Node (Express/Nest) on Hostinger Web Apps | Rebuilds what WooCommerce already does; Node apps cold-start after idle |
| Next.js SSR for SEO | Same cold-start problem; the shell theme's server `<head>` covers SEO |
| Split origins (`veeglows.com` + `shop.veeglows.com`) | JWT + CORS + Cart-Token plumbing, hard checkout fallback, no server SEO |
| JWT authentication plugin | Unnecessary on one origin; tokens in JS are weaker than HttpOnly cookies |
| WPGraphQL + WooGraphQL | Extra plugin layer; Store API is first-party |
| Storefront built with a WordPress theme/page builder | The customization ceiling that started this decision |
| `wc/v3` keys in the frontend | Equivalent to an admin login |
| Keeping FastAPI on a cheap/free host alongside | Two backends, cross-origin again, free-tier sleep |

---

## 12. Build order and gates

| Phase | Work | Gate to proceed |
|---|---|---|
| **0 Spike** (local) | Compose stack, stub theme, `vee-core` stub, WooCommerce configured | All gates in `PHASE0_SPIKE.md` recorded; fixtures captured |
| **1 Adapter** | `src/api/woo/*`, money converter first, mappers, nonce handling | Existing component tests pass on the new adapter; money table tests green |
| **2 Theme + pipeline** | Manifest loading, SEO `<head>`, boot JSON, 404s, CI → Hostinger Git, staging | Staging works end to end; cache rules verified with two browsers; WooCommerce → Status shows WP memory limit ≥ 256 MB |
| **3 Launch (guest COD)** | Zone, SMTP, catalog entry, account UI flagged off, `src/admin` removed | One real order placed, delivered and marked completed |
| **4 Accounts** | `vee/v1` session/account/orders/reviews; `Session.tsx` simplified | Brute-force limits tested; another user's orders unreachable |
| **5 Paymob** | Sandbox → live, hosted redirect | Paid, failed and cancelled payments each end in the correct order status |

### 12.1 Phase 1 plan (agreed 2026-12-04)

Branch: `phase-1-woo-adapter`. Working mode: Stark writes each step **test-first**
and explains the design; the user runs `npm test` and reviews the diff before the next
step. Steps 1–5 need only `wordpress/fixtures/`; the Docker stack is needed for step 6.

| Step | Deliverable | Verify |
|---|---|---|
| 0 | Baseline: no code change | `npm test` green as today; record the count |
| 1 | `src/api/woo/money.ts`: minor units ↔ Vee decimal strings, integer/string arithmetic only | Table tests: `"17000"`/2 → `"170.00"`, `"0"`, `"5"`/2 → `"0.05"`, minor unit 0, large totals, and the reverse direction |
| 2 | `src/api/woo/text.ts`: decode HTML entities to plain text | Real fixture string `Delivery &#8211; Greater Cairo` → `Delivery – Greater Cairo`; markup in input never becomes elements |
| 3 | Mappers to Vee types (`Product`, `Category`, `OrderQuote`, `OrderReceipt`) + `DeliveryArea` ↔ `EG`/`EGC`/`EGGZ` + city | Driven by the 6 fixtures; receipt total `42000` → `"420.00"`, Giza cart `25000` → `"250.00"` |
| 4 | Woo request client: `credentials: "same-origin"`, `Nonce` rotation (first from `GET /cart`), one retry after an invalid-nonce error, timeout, error-code → message map (`woocommerce_rest_invalid_shipping_option` → service-area message) | Unit tests with a stubbed `fetch` |
| 5 | `store.ts` keeps its exported shape and delegates to `woo/*`. **Cart bridge:** the local bag is synced into the server cart with one `POST /batch` before quoting/checkout, so components stay unchanged in Phase 1 (the full D5 switch to server-cart-as-truth comes later). `VITE_FEATURE_ACCOUNTS=false` hides account UI. Vite dev proxy → `http://localhost:8097` for `/wp-json` and `/wp-content` | `npm test` and `npm run build` green |
| 6 | No new code: place a COD order through the React UI on `localhost:3000` | Order appears in wp-admin with the correct total |

### 12.2 Phase 1 results (2026-12-05)

Gate met: existing component tests pass unchanged on the new adapter (they spy on
`storeApi`, whose exported shape is kept), money table tests are green, and two COD
orders were placed through the React UI on `localhost:3000` against WooCommerce 11.3.1.
Order #24 (one-word name, New Cairo) stored total 180.00 = quote 180.00, status
`processing`, and its confirmation restores from WooCommerce after a reload.
`npm test`: 233 tests, 231 pass; the 2 failures predate Phase 1 (see open items).

| Step | Result |
|---|---|
| 1 | `woo/money.ts`: string-only minor-unit conversion both ways; never rounds |
| 2 | `woo/text.ts`: `DOMParser` (inert document) HTML → text |
| 3 | `woo/mappers.ts`, `woo/delivery.ts`: Product, Category, OrderQuote, OrderReceipt, Review; D7 areas both ways |
| 4 | `woo/client.ts`: same-origin fetch, nonce rotation + one retry, `/batch` (nonce per sub-request, chunks of 25), error-code messages, 5xx text never shown |
| 5 | `woo/storefront.ts` + `store.ts` delegation; cart bridge; `VITE_FEATURE_ACCOUNTS`; Vite proxy |
| 6 | E2E passed after the three fixes below |

Decisions made during Phase 1:
- **Checkout sends `expected_total`** (minor units; WooCommerce 11.3.1 rejects with 409
  `woocommerce_rest_checkout_total_mismatch` if the total *rose*). It replaces Vee's
  `Idempotency-Key`/`expectedTotal` pair. A total that *fell* is accepted, and the
  confirmation shows WooCommerce's total, not the stale quote (observed live when a
  product was repriced in wp-admin between quote and order: 250 quoted, 180 charged).
- **One name field.** The first word is `first_name`, the rest `last_name`; `vee-core`
  makes `last_name` optional for `EG` (checkout reads required fields from the locale).
- **Receipt reference** = `key` + `billing_email` as a query string, kept opaque by
  `checkout/receipt.ts`; `woo/storefront` answers 404 for any token it cannot use.
- **Quotes before an area is chosen** use a provisional in-zone address (Cairo), valid
  while all areas share one rate (D7). A per-area price needs the quote to take the area.
- **Cart syncs run one at a time**: Store API `add-item` adds to a line, so overlapping
  syncs would double quantities.
- **Accounts flag is off unless `"true"`**: `.env.*` is git-ignored, so production builds
  are guest-only with no configuration; Phase 4 sets the variable in CI.
- `stockQuantity` = `add_to_cart.maximum` (purchase limit) or 0; never displayed.

Found by the end-to-end run (each fixed test-first):
1. The bag accepted only UUID product IDs, so WooCommerce IDs were dropped on reload.
2. The receipt reference accepted only the old 64-hex token, so reloads lost the receipt.
3. A brand-new cart reports `needs_shipping=false`, so the first sync set no address and
   production (one effect run, unlike dev StrictMode) would have failed every first quote.

Verified facts: a published product with no price arrives as `price: "0"`,
`is_purchasable: false` (shown unavailable; no crash). Review `date_created_gmt` has no
time zone. Fixtures added: `store-cart-empty.json`, `store-reviews-lip-balm.json`.

**Phase 1 handover (historical).** Branch `phase-1-woo-adapter` is committed, not pushed;
the owner asked to hold the merge and push for now.
1. Done: copy from `fb742b8` kept ("Discover" label, "Newsletter is coming soon.");
   both tests updated. "Sign-up" means accounts, which stay in Phase 4.
2. Decided: Lip Balm stays at 100.00 locally (test data; does not matter).
3. Done in Compose: the `wordpress` service now uses the shared env unchanged, so
   Apache gets `WP_MEMORY_LIMIT` 256M. Confirm the effective value when the stack
   next runs (WooCommerce → Status).
4. Phase 2 started (§12.3).

### 12.3 Phase 2 plan (agreed 2026-12-05)

Same branch and working mode as Phase 1: test-first, one local commit per step,
nothing pushed until step 5 (the owner approves the push).

Hosting facts for this phase: the Hostinger plan **includes the WordPress staging
tool** (confirmed by the owner). No domain is bought, so Phase 2 runs on a free
temporary `*.hostingersite.com` site, which Hostinger supports for WordPress
(<https://docs.hostinger.com/getting-started/creating-your-first-website>). That site
is the staging site: search engines discouraged, a STAGING banner, customer emails off
(no site password since step 6). The real domain, and the gate's two-browser check repeated on it,
belong to Phase 3. The built-in staging tool (a copy of live) becomes useful after
launch, for testing plugin updates against real data (R6).

| Step | Deliverable | Verify |
|---|---|---|
| 1 | `npm run build:theme` (`--mode theme`): base `/wp-content/themes/vee/dist/`, `build.manifest`, output into `wordpress/themes/vee/dist` (git-ignored, bind-mounted locally). `public/` URLs go through `publicAsset()`; manifest icons are relative. `npm run build` unchanged for Vercel | Unit tests for `publicAsset` and landing fallbacks; manifest has one entry; built CSS/JS URLs carry the base |
| 2 | Shell theme: reads the manifest, prints the hashed CSS/JS and icon links, one shell for every storefront route, no core block/global styles | Local stack serves the React app on `localhost:8097` |
| 3 | React renders a not-found page for the server's 404s; category base `collection` → `/collection/{slug}`, SPA routes categories by path, old `?category=` redirected; `/cart` and `/my-account` stop rendering the home page | Unknown product → HTTP 404 with the React 404 page |
| 4 | Rank Math `<head>` per URL + boot JSON (public catalog data only, never nonces) | `curl` shows title/OG/JSON-LD per URL; first render makes no catalog request |
| 5 | GitHub Actions: test, `build:theme`, push `deploy-theme` and `deploy-vee-core` | **Owner approves the first push**; workflow green |
| 6 | Staging site, Hostinger Git hookup, LiteSpeed rules (§7) | Owner in hPanel with click-by-click steps |
| 7 | Gate (§12 table) | COD order on staging; two-browser cart check; memory ≥ 256 MB |

Deploy note: Hostinger adds its own must-use plugins (for example "Preview Domain" on
temporary domains, <https://docs.hostinger.com/wordpress/hostinger-plugins>), so a Git
deploy must never own `wp-content/mu-plugins` itself (R9). `vee-core` deploys inside the
theme folder (`themes/vee/vee-core/`, since step 6), and a one-line loader file in
`mu-plugins/` requires it (WordPress loads only top-level files in `mu-plugins`).

### 12.4 Phase 2 progress

**Step 1 (2026-12-05):** done as planned (`20f107a`).

**Step 2 (2026-12-05):** done. `npm run test:wp` (new, `wordpress/tests/shell.test.mjs`):
9 integration tests against the running site; `npm test` excludes them, so it never
needs Docker. Verified in a browser on `localhost:8097` with no dev server: home,
collection, product, bag, full-page load of `/checkout` (quote 100 + 80 = 180.00), COD
order #28 stored as `processing`, 180.00, `EGGZ`/Giza, and the confirmation restored
after a reload. The PHP debug log stays empty on every route. `WP_MEMORY_LIMIT` and PHP
`memory_limit` are 256M under Apache (R10 closed locally).

Theme layout: `functions.php` loads `inc/vite.php` (manifest → hashed CSS/JS, module
script, modulepreload), `inc/head.php` (asset allow-list, icons, head cleanup) and
`inc/routes.php` (confirmation caching/robots, checkout redirect).

Decisions made in step 2:
- **No trailing slash.** Permalink structure `/%postname%`, so WordPress's canonical URLs
  are the URLs React already links to (`/products/lip-balm`, `/checkout`). With the
  slash, every product link answered 301 first. Category URLs become `/collection/{slug}`.
- **Every storefront URL is a real WordPress object.** `/collection` is WooCommerce's
  Shop page renamed `collection`; `/order-confirmation` is a page with that slug. A
  first version kept a list of "React-only" routes and suppressed their 404s; WordPress
  then treated `/collection` as a missing post and Rank Math logged ~20 warnings per
  request and printed wrong SEO tags. Pages fixed both and removed the code. Cost: the
  pages must exist on each site (`docs/SITE_SETTINGS.md`, checked by `test:wp`).
- **Asset allow-list.** The shell dequeues every script and style whose handle does not
  start with `vee-` (WordPress block styles, jQuery, WooCommerce scripts, emoji), so a
  new plugin cannot add front-end weight unnoticed. Admin bar and speculative loading
  (WordPress 6.8+ HTML prefetch, wasted on React-handled clicks) are off.
- **Missing build → 503**, `Retry-After: 300`, uncacheable, logged. Store API and
  wp-admin are unaffected (verified by removing the manifest).
- **Order confirmation** is `noindex, nofollow` and `private, no-store` (`DONOTCACHEPAGE`
  for LiteSpeed). `/checkout` relies on WooCommerce's own `private, no-cache`.
- **Checkout does not bounce to `/cart`** when the server cart is empty
  (`woocommerce_checkout_redirect_empty_cart`): the bag reaches the server cart only
  when the bridge syncs it.
- **Coming soon off.** WooCommerce "Site visibility" was "coming soon", which served
  guests WooCommerce's placeholder instead of the theme. Staging uses a banner and
  noindex instead (step 6).
- Local test data: Lip Balm stock restored to 20 after order #28 used the last unit.

**Step 3 (2026-12-05):** done. `npm test` 246, `npm run test:wp` 14, all green; checked
in a browser on `localhost:8097` (category clicks and Back, direct category URLs,
`?category=16` → `/collection/lip-care`, not-found pages and titles, product
breadcrumb, `/cart` → checkout). PHP debug log empty.

- **One list of storefront URLs, on both sides.** `src/routes.ts` (`isStorefrontPath`)
  and the theme's `vee_is_storefront_request()` name the same pages: home,
  `/collection`, `/collection/{slug}`, `/products/{slug}`, `/checkout`,
  `/order-confirmation` (plus `/profile`, `/reset-password` when accounts are on).
  Anything else WordPress could render (posts, other pages, search, author/date
  archives, `/page/2`, `/my-account`) answers **404**, and React shows "Page not
  found." A 200 there would be a soft 404.
- **The 404 is decided in `pre_handle_404`**, before the `wp` action, so Rank Math
  prints 404 tags (`noindex`). Deciding in `template_redirect` left it printing the
  dropped page's title and `index, follow`. At that point WooCommerce's `is_checkout()`
  and `is_cart()` return false by design, so the gate uses `is_page()` with
  WooCommerce's page ids.
- **Categories by slug:** `/collection/{slug}`, the last path segment for nested
  categories. React waits for the categories before calling a slug unknown. Old
  `/collection?category={slug|id}` → 301 to the category, or to `/collection`.
  `/product-category/…` is gone (404).
- **`/cart` → 302 `/checkout`:** React has no cart page.
- **Titles:** `pageTitle()` in `src/routes.ts` replaces the chain in `main.tsx`, which
  had overwritten the not-found title on first load (a parent's effect runs after
  its child's).

**Step 4a (2026-12-05): boot JSON.** `inc/boot.php` prints
`<script type="application/json" id="vee-boot">` in `<head>`. On a product page it holds
the Store API product, produced in-process with `rest_do_request()`, so it is the exact
JSON the browser would fetch and `mapProduct` reads it unchanged. `src/boot.ts` reads it
once; `getProduct()` uses it for the first request for that slug only, then fetches
(fresh stock and prices on later visits). Malformed data falls back to the API.
Verified: the product page's first load makes no product request; the page sends no
`Set-Cookie` (no session started, so it stays cacheable); the JSON contains no nonce.
`JSON_HEX_TAG` keeps any `</script>` inside a value from closing the element.

**Step 4b (2026-12-05): landing images and promo bar from wp-admin.** Decided with the
owner: images and a promo message are editable without code; layout and copy stay in
code. **Appearance → Customize → "Vee landing page"** (`inc/customizer.php`): promo
message (≤140 characters; empty hides the bar), promo link (same-site path or http(s);
anything else is dropped), hero and ritual images from the Media Library with an image
description and a "keep in view when cropped" choice, and the caption (empty hides it).
They travel in the boot JSON (`promo` on every page, `landing` on `/`), which replaces
the planned `vee/v1/landing` route and removes the old `/api/landing-images` call (a
PHP 404 on every view). WordPress's generated sizes become the image `srcset` (the
browser picked the 600px copy on a 764px-wide window). The promo bar (option 1, chosen
by the owner) sits above the header on every page, checkout included, and replaces the
"The Vee collection." ribbon while set, so only one bar shows at a time. The asset
allow-list skips Customize's preview, which loads its own scripts. Verified end to end
with real settings (then removed); the promo link navigates without a reload; mobile
layout checked at 390px. Not verified here: the Customize screen itself (needs a
wp-admin login; owner to try).

**Step 4c (2026-12-05): SEO cleanup.** Server titles now match React's ("Vee — A moment,
just for you.", "The collection — Vee", "Lip Balm — Vee"; React's product title changed
from "| Vee" to "— Vee"). Settings applied locally and listed in `docs/SITE_SETTINGS.md`:
site title "Vee" and tagline, Shop page titled "The collection", Rank Math separator "—",
homepage and product-archive title/description (reusing existing site copy; the owner
may rewrite it in Rank Math), sitemap posts/categories off and product categories on,
WordPress's sample post and page deleted. In code (`inc/seo.php`): the only WordPress page
in the sitemap is `/collection`, because Rank Math cannot see the noindex/404 rules that
live in code and listed `/cart`, `/checkout`, `/my-account` and `/order-confirmation`.
Found on the way: Rank Math passes sitemap rows as plain database objects, not `WP_Post`;
and it caches sitemaps as files, which only a save in wp-admin (or
`RankMath\Sitemap\Cache::invalidate_storage()`) clears.

Local commands used for the settings (run with `docker compose run --rm cli`):

```sh
wp eval '
update_option("blogname", "Vee");
update_option("blogdescription", "A moment, just for you.");
$t = get_option("rank-math-options-titles");
$t["title_separator"] = "—";
$t["homepage_title"] = "%sitename% %sep% %sitedesc%";
$t["homepage_description"] = "Explore Vee, a luxury cosmetics storefront inspired by the quiet beauty of nature.";
$t["pt_product_archive_title"] = "The collection %sep% %sitename%";
$t["pt_product_archive_description"] = "Discover the Vee collection.";
update_option("rank-math-options-titles", $t);
$s = get_option("rank-math-options-sitemap");
$s["pt_post_sitemap"] = "off"; $s["tax_category_sitemap"] = "off"; $s["tax_product_cat_sitemap"] = "on";
update_option("rank-math-options-sitemap", $s);
wp_update_post(["ID" => wc_get_page_id("shop"), "post_title" => "The collection"]);
\RankMath\Sitemap\Cache::invalidate_storage();'
```

**Merged into `main` (2026-12-05, local, `d84abf2`)** with the owner's agreement: Phase 1
and Phase 2 steps 1–4 as one merge commit. Vercel, which built `main`, no longer
matters to the owner and is paused, so the old demo site cannot be rebuilt with code it
cannot run. From here on: short branches merged into `main`.

**Step 5 (2026-12-05): CI and deploy branches.** `.github/workflows/deploy.yml` and
`scripts/publish-branch.sh` as described in D9. `vee-core` moved to
`wordpress/mu-plugins/vee-core/vee-core.php` (into the theme folder in step 6) with a loader
(`mu-plugins/vee-core-loader.php`), so the local layout is the production layout.
Verified locally: the loader applies the EG locale and rate limit as before; with
`vee-core` missing, WooCommerce requires a postcode again (every Egyptian checkout would
fail), and the loader now logs that and shows an admin notice. The publish script was
run against a local bare remote: first publish, unchanged build → no commit, edits and
additions published, **deleted files removed from the branch**, history kept, working
tree and index untouched. Not yet verified: a run on GitHub itself (needs the first
push).
First CI run on GitHub (2026-12-06): green in 41 s; it published `deploy-staging-theme`
and `deploy-staging-vee-core`, both superseded by `deploy-staging` in step 6.

**Step 6 (2026-12-06): done.** (Code part, then the hPanel part by the owner, with
`docs/STAGING_SETUP.md`.** Found before wiring hPanel: Hostinger allows **one Git
deployment per website** (new sites get only the GitHub-app "automatic deployments";
hPanel and the API keep one repository, branch and directory per site). Decided with
the owner: **one deploy branch per target**, `deploy-<target>` →
`wp-content/themes/vee`, with `vee-core` inside the theme folder and the loader pointing
there (D9, D11). Also in this step:
- **R11, stale cached pages after a deploy.** A deploy replaces `dist/`, so the hashed
  files that LiteSpeed-cached pages name disappear. CI now copies the previous build's
  files into each deploy (`scripts/keep-previous-assets.sh`: only the files the previous
  manifest names, so old builds never pile up; an unchanged build keeps the previous
  tree exactly, so it does not redeploy), and `inc/cache.php` fires LiteSpeed's
  `litespeed_purge_all` on the first request that runs PHP after a new build.
- **No page cache** (decided with the owner after Part C; §7, SITE_SETTINGS.md →
  Caching). LiteSpeed off and its plugin deleted; the R11 machinery stays (it costs
  nothing, and covers open tabs and any cache turned on later).
- **Site settings as a script:** `wordpress/setup/site-settings.php`
  (`wp eval-file … staging|production`) applies every database setting in
  `docs/SITE_SETTINGS.md`, idempotently (`set`/`ok` per line); `staging` also turns
  indexing off and adds the test category and product (photo from the deployed theme).
  Tested on a **fresh** WordPress (probe stack: install, WooCommerce + Rank Math, theme,
  script) → `test:wp` 21/21; on the local site it changed nothing. The fresh site found
  two things the local site had hidden:
  - **Rank Math is inert until its account screen is answered** (connect or skip):
    no SEO head, no sitemap. The local site had been skipped in Phase 0. The script
    sets `rank_math_registration_skip` (Rank Math's own flag, checked in
    `Conditional::is_invalid_registration()`).
  - **"Discourage search engines" makes Rank Math drop the canonical link**, so
    `test:wp` now expects a canonical only on an indexable site.
  - Also seen: the first admin-context WP-CLI command after activating Rank Math stops
    silently with exit 0 (its welcome redirect). Harmless; rerun.
- **No password on staging (decided with the owner, 2026-12-06).** hPanel's directory
  protection offered only `/` and re-prompted on every navigation. More to the point,
  a request carrying Basic auth makes Hostinger's CDN answer `x-hcdn-cache-status:
  BYPASS` (measured), and LiteSpeed likely skips such requests too, so a protected
  staging cannot test the caching that R2 and R11 are about. Instead the script's
  `staging` run sets a promo-bar banner ("STAGING: a test store…", only if the promo
  is empty) and turns off every non-manual WooCommerce customer email; noindex and
  test-only data stay. Fresh-site probe: 21/21 with the banner in the boot JSON. A
  `VEE_WP_AUTH` option for `test:wp`, added earlier in this step, was removed again.

Verified locally: Apache and WP-CLI both apply the EG locale from the new path; with the
folder hidden, postcode is required again and the loader logs the new path; a direct
HTTP request for `vee-core.php` returns an empty 200 (`ABSPATH` guard); the purge fires
once per new build and not again; `npm test` 259 and `npm run test:wp` 21 green. The publish flow was rehearsed against a local bare remote
for builds A → B → C → C again → D: each deploy holds its own files plus exactly the
previous build's, the unchanged rebuild published nothing, and kept binaries are
byte-identical. Not verified: LiteSpeed's purge on Hostinger itself (part of the step 7
gate).

**Staging setup log (step 6, owner with `docs/STAGING_SETUP.md`).** The staging URL
stays out of this public repo.
- Part A (2026-12-06). Measured from outside: PHP 8.3.37; WooCommerce reports a 2 GB WP
  memory limit (R10 met); Hostinger's CDN is in front (`Server: hcdn`); **no LiteSpeed
  Cache plugin on a new site**; the Preview Domain robots.txt blocks only Googlebot.
  Pre-installed plugins: Hostinger AI, Hub, Reach, Tools; AI and Reach deleted
  (SITE_SETTINGS.md). No site password (decision above).
- Part B: merge pushed (`b0a66b2`), CI green, `deploy-staging` deployed by Hostinger into
  `themes/vee`, old deploy branches deleted, Vee Shell active. A missing file answers
  404, so 200s for `vee-core/vee-core.php` and the loader prove both are in place.
- Part C: script run twice (second run all `ok`); **`test:wp` against staging 21/21**;
  `noindex, nofollow`; STAGING promo in the boot JSON. The CLI's
  `WP_MEMORY_LIMIT: 40M` is core's default (WordPress only raises PHP's limit); web
  requests get 2 GB. The check line now says where to read the real value.
- Part D: the hPanel LiteSpeed toggle was found already **on** and Hostinger's CDN was
  holding those pages (`HIT`, `Age: 220`): **the CDN caches pages**, despite its docs.
  Measured benefit 0.1 s on the first page of a visit → LiteSpeed off, plugin deleted
  (§7). Then store pages still came back `Cache-Control: max-age=60` and CDN `HIT`:
  WooCommerce's **"Coming soon" had turned itself back on** (only
  `ComingSoonRequestHandler` sends that header, on store pages in "store pages only"
  mode); `test:wp` fell to 15/21, the same six failures as a local reproduction. Cause
  not found (it was `no` after Part C; the LiteSpeed toggle and Hostinger Hub touched
  the site in between). Fix: **Vee Core pins `woocommerce_coming_soon` to `no`**
  (`pre_option_` filter); locally with the database at `yes`, WordPress reads `no`, no
  header, 21/21. Side effect: `wp option update woocommerce_coming_soon` does nothing
  while Vee Core loads. After the push (`a5b6865`): every store page `DYNAMIC` with no
  `Cache-Control`, `/order-confirmation` `no-store`, the three plugin folders 404,
  **`test:wp` against staging 21/21. Step 6 closed.**

**Step 7, the gate (2026-12-06).**
- Staging end to end: ✅ `test:wp` 21/21 (above); the owner placed a guest COD order in
  a browser (Cairo address, order confirmation page, `processing` in wp-admin).
- Cache rules, two browsers: ✅ the owner's two-browser bag check passed; server side,
  two cookie jars against staging's Store API: A added 2 × Lip Balm (HTTP 201, total
  `34000`), B and a cookie-less visitor read `items_count=0` on two rounds; cart answers
  `Cache-Control: no-store`, CDN `BYPASS`.
- Memory: ✅ 2 GB (WooCommerce → Status).
- **Client IP behind the CDN: ✅** the order's Customer IP equals the owner's public IP.
  Hostinger's CDN hands PHP the real client address in `REMOTE_ADDR`, so Store API rate
  limits are per shopper with `proxy_support` off (§9).
- Order emails did not arrive (no SMTP yet): expected, Phase 3 step 5.

**Phase 2 PASSED (2026-12-06).**

### 12.5 Phase 3 plan (drafted 2026-12-06)

Goal and gate (§12 table): **one real order placed, delivered and marked completed** on
the production site. Scope is §4's launch column: guest COD only; accounts stay behind
`VITE_FEATURE_ACCOUNTS` (off unless `"true"`) until Phase 4, Paymob until Phase 5.

Way of working, as in Phase 2: Stark builds and tests code locally and commits; the
owner pushes, clicks in hPanel and wp-admin, and reports back at checkpoints. Agree
each step's detail (and any decision below) at the start of the step, then record
results in §12.6 Phase 3 progress. Code steps 1–3 need no domain and can run while the
owner decides on it; step 4 blocks 5–7.

| Step | Who | Deliverable | Verify |
|---|---|---|---|
| 1 | Stark | **Remove `src/admin`** and what only it uses: `AdminApp` and `/admin` handling in `src/main.tsx`, `src/api/admin.ts`, `landingApi.publish` (§5: "removed; wp-admin"). Confirm the theme build ships with accounts off | Unit tests green; built bundle contains no `AdminApp`/admin strings; `/admin` answers 404 from the theme; no sign-in UI with `VITE_FEATURE_ACCOUNTS` unset |
| 2 | Stark builds, owner writes or approves text | **Policy pages**: privacy policy, terms, returns and delivery. Staff edit them as ordinary WordPress pages; the theme serves their slugs (routes allow-list and React route list), embeds the content in the boot JSON, React renders it in the store's layout; footer links; checkout links the terms. Rank Math lists them (pages are on in the sitemap) | `test:wp`: each page 200 with its title and content, unknown pages still 404; unit tests for the page component; content edited in wp-admin shows after reload |
| 3 | Stark | **"Opening soon" holding page** in the store's design with **its own switch** (Appearance → Customize, not WooCommerce's "Coming soon", which Vee Core pins off). While closed: guests get the holding page on every storefront URL with `503` + `Retry-After` and `noindex`; staff (`manage_woocommerce`) see the real store; a private preview link (cookie, like WooCommerce's `woo-share`) lets the owner show it and lets `test:wp` run; **Vee Core refuses Store API checkout for guests** while closed, so bots cannot order through the API | `test:wp` in both states (closed: 503 holding page everywhere, checkout refused; preview link and open: 21/21); staff bypass checked by hand |
| 4 | Owner, steps from Stark | **Domain and production site.** Buy the domain (on Hostinger, so DNS, SSL and email sit in one place). New WordPress site on it, then `docs/STAGING_SETUP.md` Parts A–D with the production differences: no STAGING banner, customer emails on, search engines allowed, `wp eval-file … production`. CI: Actions → Deploy → Run workflow → production publishes `deploy-production`; Hostinger Git → `themes/vee`; loader upload. **Holding page on from the first minute.** Canonical host: apex, `www` → 301 to apex. Replace the `veeglows.com` placeholder in the docs | `test:wp` with the preview link 21/21; `curl -I` shows the 503 holding page to guests; `http://` and `www` redirect to `https://` apex; SSL valid |
| 5 | Owner, steps from Stark | **Order email**: a mailbox on the domain (sender, e.g. `orders@`), authenticated SMTP from WordPress (free SMTP plugin, settings in wp-admin), SPF, DKIM and DMARC records. Production keeps every customer email on; staging keeps them off | A test order emails the customer and the admin; a mail-tester score of 9/10 or better; mail lands in a Gmail inbox, not spam |
| 6 | Owner | **Real catalog** on production, behind the holding page: categories, products (photos, prices, stock, descriptions, Rank Math descriptions), the real delivery fee in the Greater Cairo zone, landing images and promo in Customize, policy texts from step 2 | Preview link: every product page renders, prices match wp-admin, the sitemap lists products and categories; `test:wp` 21/21 |
| 7 | Owner, with Stark | **Launch and gate.** Before: backup in hPanel; delete test orders; confirm search engines allowed and the sitemap submitted to Google Search Console; staff process for the phone confirmation of COD orders (§9, R3). Switch the holding page off. Repeat the two-browser bag check and the Customer IP check on the real domain. Then **one real order: placed, delivered, cash collected, marked completed** | `test:wp` against production 21/21 without a preview link; the order's status history shows `processing` → `completed`; the customer received both emails |

Decisions to settle before the step that needs them:
- **Domain name** (aim `.com`) and when to buy it (blocks steps 4–7).
- **Holding page**: holding only, or with email sign-up (sign-up needs a mailing tool and
  consent wording); its copy and social links (step 3).
- **Policy texts**: written by the owner, or drafted by Stark from WooCommerce's privacy
  template for the owner to approve. Legal text is the owner's call either way (step 2).
- **Delivery fee** for Greater Cairo (staging uses 80.00 EGP) and whether delivery has a
  free-shipping threshold (step 6).
- **Sender address and name** for order emails (step 5).

Carried into Phase 3: R11 machinery (previous build kept, LiteSpeed purge hook) stays
although no page cache runs; staging keeps tracking `main` and is where every change is
checked before production's manual deploy.

### 12.6 Phase 3 progress

Branch `phase-3-launch-code` (local; steps 1–3, merged into `main` when the owner
approves the push).

Decided with the owner (2026-12-07), for steps 2 and 3:
- **Policy texts:** Stark drafts them; the owner edits and approves them in wp-admin
  (ordinary pages). Facts given: returns **only for unopened items** (hygiene),
  **the customer pays return delivery**, delivery in **2 business days**, business
  name **Vee**. Not yet known, left as `[placeholders]`: the return window and the
  customer contact email.
- **Four pages:** `/privacy-policy`, `/terms`, `/delivery`, `/returns`.
- **Holding page:** a teaser with a hook **and an email sign-up** to be told when Vee
  opens. Copy and social links stay placeholders, editable later.

**Step 1 (2026-12-07): `src/admin` removed.** Deleted `src/admin/` (7 files),
`src/api/admin.ts` and its test, the `/admin` branch and admin title in
`src/main.tsx`, the two “Admin” links in `App.tsx` (shown to a signed-in admin), and
`landingApi` (`list` was already replaced by boot JSON, `publish` by Customize).
New test: a signed-in admin sees no `/admin` link; the landing test now asserts that
no `fetch` happens at all. `npm test` 249 (259 − 11 admin tests + 1), `tsc` clean;
`npm run test:wp` 22/22 (one new test, below). Built bundle: no `AdminApp`,
`/admin`, “Store workspace” or `landing-images` string.
- **`/admin` redirects to wp-admin instead of the planned 404.** WordPress core
  (`wp_redirect_admin_locations`) sends `/admin`, `/dashboard` and `/login` to
  wp-admin/wp-login on every WordPress site. Kept: it sends a bookmarked `/admin` to
  where staff now work, reveals nothing (`/wp-admin` is the same on every WordPress
  site), and is a redirect to a noindex login, not a soft 404. Deep links such as
  `/admin/orders` are 404s. `test:wp` pins both.
- **Accounts off:** with `VITE_FEATURE_ACCOUNTS` unset, `accountsEnabled()` builds to
  `return false`, so no sign-in UI renders. The account code still ships (the
  minifier does not drop branches behind a function call); the comment in
  `src/features.ts` that claimed otherwise is corrected. Dead weight, not reachable
  UI, and Phase 4 turns it on.

**Step 2 (2026-12-07): policy pages.** `/privacy-policy`, `/terms`, `/delivery`,
`/returns` are ordinary WordPress pages that staff edit in wp-admin.
- **Served like every storefront URL:** the slugs are listed in `inc/pages.php`
  (`VEE_CONTENT_PAGES`) and `src/routes.ts`; `vee_is_storefront_request()` lets them
  through, anything else stays a 404. Rank Math titles them (“Returns — Vee”) and the
  sitemap lists them.
- **Content in the boot JSON** (`page: {slug, title, html, modified}`), so no new API
  zone (D3) and no request. Links to these pages **load the page from the server**
  (`navigateTo` leaves them to the browser): the text only arrives with the page.
- **No `dangerouslySetInnerHTML`; two filters.** The theme keeps only headings,
  paragraphs, bold/italic, lists, links (`http`, `https`, `mailto`, `tel`), quotes,
  rules and simple tables, with no attribute but `href` (`wp_kses`). Script, style,
  iframe, SVG and the like are removed with their content first, because `wp_kses`
  keeps a removed tag's text and would print a script as words. React then builds
  elements from the same allow-list (`src/content/richText.tsx`, DOMParser, as in
  `text.ts`). Administrators may type raw HTML (`unfiltered_html`), so one filter
  alone would be one mistake away from a script on the storefront. Probed with a hostile
  page: script, style, image, iframe, SVG, `onclick`, `style` and `class` all gone.
- **Drafts ship with the theme** (`themes/vee/setup/policy-drafts.php`, block-editor
  markup) because the setup script is downloaded alone (STAGING_SETUP.md). The
  script creates a missing page from its draft and **never changes an existing page**,
  except WordPress's untouched “Suggested text:” privacy guide, which it replaces. It
  also points WordPress's privacy page and WooCommerce's terms page at them and moves
  WooCommerce's draft “Refund and Returns Policy” to the bin. Two runs: second all `ok`.
- **Placeholders guard:** unknown facts are `[IN BRACKETS]`; `test:wp` fails on an
  indexable remote site (production) while one is left (skipped on staging and locally).
- Footer and checkout footer link the four pages; the place-order note reads “… and
  agree to our Terms of sale” (link). No checkbox: the Store API does not enforce
  WooCommerce's terms setting, and the note sits at the point of ordering.
- `npm test` 269 (+20), `test:wp` 25 + 1 skipped; checked in a browser at desktop
  and 390 px.

Legal points found while drafting (not legal advice; for the owner and a lawyer):
- Egypt's Consumer Protection Law 181/2018 and its regulations are reported to give 14
  days to return or exchange and 30 days for defective products. The draft's return
  window placeholder says “at least 14 days”; “the customer pays return delivery” is
  written for change-of-mind returns only, with damaged, faulty or wrong items at
  Vee's cost. The same law is reported to require clear Arabic in advertising; whether
  the policy pages need Arabic versions is open.
- The Personal Data Protection Law 151/2020 (Art. 17–18) requires prior explicit
  consent, a named sender, an easy opt-out and 3 years of consent records for
  direct-marketing email; its 2025 executive regulations are reported to require a
  PDPC licence for it. This shapes step 3's sign-up.

**Step 3 (2026-12-07): "Opening soon" holding page with a launch list.** Owner's
brief: a teaser with a hook and an email sign-up; copy and social links placeholders.
- **Switch:** option `vee_holding_page`, set in Customize → **Vee opening soon** (with
  headline, text, Instagram/TikTok). An option, not a theme mod, because Vee Core
  reads it whichever theme is active. Production's first script run turns it on;
  re-runs never do (tested: fresh → on, re-run → unchanged, opened → stays open).
- **Guests, every storefront URL:** `503`, `Retry-After: 3600`, `X-Robots-Tag:
  noindex`, `no-store`, title “Vee — Opening soon”, one robots `noindex` tag, no
  Rank Math head (no Open Graph, schema or canonical), and boot JSON with **only**
  `holding`, so nothing about the store is in the page source. React renders only
  `HoldingPage` (no session restore, no catalog request). Policy pages stay readable
  (the consent links the privacy policy). Found on the way: Rank Math takes over
  WordPress's `<title>` and robots tags, so removing its head removed both; the theme
  puts WordPress's title tag back and prints its own robots tag.
- **Who sees the store:** staff (`manage_woocommerce`; `?vee-holding` shows them the
  guest view) and the **preview link** `/?vee-preview=<key>` (32-character key, HttpOnly
  30-day cookie, redirect strips the key from the URL; a wrong key does nothing).
- **No orders while closed:** Vee Core refuses Store API `/checkout`, checkout inside
  `/batch` (`503 vee_store_closed`) and the classic `wc-ajax` checkout, except for staff
  and preview holders. Verified: guest → 503; preview cookie → WooCommerce's own
  validation (so test orders work, which step 5 needs).
- **Launch list** (`vee-core/launch-list.php`): table `wp_vee_launch_signups` (unique
  email, exact consent wording, UTC time; **no IP**), created with `CREATE TABLE IF NOT
  EXISTS` (the first version used `dbDelta`; 8 simultaneous first requests made it log
  “already exists”; now none). Route `POST vee/v1/launch-signups`: 410 once open;
  hidden honeypot field answered with a fake success; reserved domains (`example.com`,
  `.test`…) refused; consent must be `true`; 5 valid sign-ups per client per 10 min
  (6th → 429, checked); same answer for new and known addresses; mixed case stored once.
  The consent wording comes from the server via the boot JSON, behind an **unticked
  required checkbox**, so what was shown is what is recorded. wp-admin: **WooCommerce
  → Launch sign-ups** (count, latest 500, CSV with formula-injection guard, delete one)
  and Tools → Export/Erase Personal Data (both checked).
- **Decided by Stark, open to the owner:** sign-ups live in WordPress (no mailing
  tool or plugin; export when sending) and consent is an explicit checkbox (the
  cautious reading of PDPL Art. 17).
- **Tests:** `src/holding` 8 unit tests (`npm test` 277); `wordpress/tests/holding.test.mjs`
  picks the half that applies: closed, **32/32 + 2 skipped** (with `VEE_PREVIEW_KEY`,
  which `shell.test.mjs` now sends as the preview cookie); open, **26/26 + 8 skipped**.
  Checked in a browser at 1280 and 390 px, including a real sign-up and the
  missing-consent message; PHP debug log empty. The local site is left open.
- Slip during testing, repaired: the setup script's `staging` mode was run once on the
  local site (indexing off, STAGING banner, customer emails off); re-ran `production`,
  removed the banner, returned the emails to WooCommerce's defaults.

- **No image (owner, 2026-12-07):** the holding page is words and the form only, one
  centred column on a soft blush gradient; a test pins “no image”. Checked at 1280 and
  390 px; `npm test` 278.
- Correction: the first report said the local site was left open; it had been left
  closed (the check read the option, and an empty answer looked like “off”). Now
  opened and checked from outside: a guest gets `200` on `/` and `/collection`.

**Step 3b (2026-12-08): variable products with swatches.** Owner, before step 4: the
store needs product variations with swatches, **set up freely in CartFlows'
"Variation Swatches for WooCommerce"** (free, 200k+ sites). Built while the owner
does step 4; must be on staging before step 6 (catalog entry).
- **Why a bridge, not just the plugin:** the plugin draws swatches into
  WooCommerce's own product templates (jQuery), which this storefront never renders
  (the theme strips its assets anyway, `inc/head.php`). Vee Core
  (`vee-core/swatches.php`) reads what staff set and hands it to React; the plugin
  stays the only place staff edit. Read-only: Vee Core never writes plugin data.
  Plugin storage read (v1.0.15, documented in the file header): attribute type
  column, term meta `cfvsw_color`/`cfvsw_image`, per-attribute shape/size options,
  per-product `cfvsw_product_attr_*` meta, settings `cfvsw_global/shop/style`.
- **Data paths (no new API zone, D3):** Store API **extension data**
  (`woocommerce_store_api_register_endpoint_data`), so product JSON, boot JSON and
  tests share one shape: variable product → `extensions.vee.options` (in shop
  order: key, name, type, shape, size, values with colour/image/label),
  `defaults`, `catalogOption`; variation → `parent`, `choices`; cart item →
  `any`. Store-wide settings → boot JSON `swatches`. A product page also embeds
  its variations (boot JSON `variations`), so options work on first paint.
- **Verified on the real Store API first:** adding a variable product itself
  fails (`400 woocommerce_rest_missing_attributes`); adding a **variation by its
  ID** works, so the bag keeps its shape. An "Any Size" variation needs the size
  sent with it, and each size becomes **its own cart line**, so a bag key is the
  variation ID plus its "Any" choices (`61?pa_size=10-ml`, `src/api/variants.ts`);
  `extensions.vee.any` lets the cart sync tell such lines apart.
- **What the storefront honours:** type (colour, image, label, select → buttons
  with *auto convert*, else a drop-down), per-attribute shape and size, per-product
  overrides (including options made just for one product), tooltips (colours,
  font size, image preview), border width and colour, label position (none /
  stacked / inline), sold-out values (blur / blur + cross / hide, or selectable
  when *disable out of stock* is off), swatches on or off; on collection cards:
  on/off, position, alignment, limit with "+N more", option names, **catalog mode**
  (one option; the product's own pick or the store-wide one). Combinations that do
  not exist are never selectable. Choosing a value toggles it off on a second click
  (as the plugin does); "Clear selection" resets. A variation's photo leads the
  gallery. `?attribute_pa_shade=rose` links (WooCommerce's variation permalinks in
  sitemaps/feeds) open with those values chosen.
- **Cards:** a variable product's button opens its page (with the values chosen so
  far in the link) until every option is chosen on the card; then it adds that
  variation. Variations are fetched on the first swatch click only.
- **Bag, checkout, order:** lines name the values under the product ("Rose · 10 ml"); a bag
  restored from storage loads its variations by ID. Checked end to end locally: a
  COD order with an exact and an "Any" variation recorded *Velvet Lip Tint - Rose,
  5 ml* and *- Berry, 10 ml* with variation IDs (deleted afterwards, stock put back).
- **Settings defaults to know:** the plugin's *Label position* default is *None*
  (no option names) and tooltips need a mouse, so phones would show unnamed rows of
  colours. SITE_SETTINGS.md tells staff to set **Stacked**.
- **Not built:** the plugin's filter widgets and shop-page AJAX add-to-cart (React
  draws both pages). Without the plugin, options still work as text buttons.
- **Local data:** `wordpress/fixtures/seed-variations.php` (re-runnable) creates
  Velvet Lip Tint (colour × label, a sold-out combination, an "Any Size"
  variation) and Glow Balm (image option, a product-only colour option and a
  per-product override). New fixtures captured from them.
- **Tests:** `npm test` **330** (+52: bag keys, matching, availability, mappers from
  fixtures, cart sync of "Any" lines, product page, cards, bag restore, checkout,
  settings parsing); `test:wp` with the preview key **37/37 + 2 skipped**
  (new `swatches.test.mjs`: extension on every product, settings embedded and the
  plugin active, options match Store API variations, variation choices, embedded
  variations, no plugin assets in the page). Browser: 1280 px and 390 px, product
  page, cards, bag and checkout; PHP debug log empty.

**Fix (2026-12-08): the closed store opened from a policy page.** Owner found it:
with the holding page on, a guest who opened `/privacy-policy` or `/terms` (left
readable for the sign-up's privacy link) and then clicked the wordmark got the whole
store. Cause: the policy page carried no holding data, so React booted the full
storefront; in-app navigation never asks the server again, so `/` rendered the store
and fetched the catalog from the (public) Store API. Fix: while the store is closed to
the visitor, a policy page embeds only its text plus `closed: true` and is sent
`no-store` (guests and preview visitors now get different pages); React renders it
alone in the holding frame (`src/Entry.tsx`, `ClosedPolicyPage`) and `navigateTo`
never navigates in-app while closed, so every link goes back to the server and gets
the holding page. Tests: `holding.test.mjs` (boot keys, `no-store`, preview still open),
`src/Entry.test.tsx`; repro re-run as a guest in the browser: holding page, no Store
API request.

**Then (owner: yes): no REST answers for guests while closed.** Probed as a guest with
the store closed: the catalog, prices and photos were readable at
`/wc/store/v1/products` (also `/wc/store/products` and `?rest_route=`),
`/wp/v2/product`, `/wp/v2/product_cat`, `/wp/v2/media` and `/wp/v2/search`. Now
`vee-core/holding.php` answers every REST route `503 vee_store_closed` to anonymous
visitors while closed, except an allow-list (`/vee/v1/launch-signups`). Staff and
preview visitors are unaffected; logged-in users keep the REST API (wp-admin's block
editor needs it; checked with an editor account through WP-CLI), only ordering stays
staff-only. `holding.test.mjs`: 10 routes 503 for a guest, the Store API still 200
with the preview key; `test:wp` 39/39 + 2 skipped. Still public while closed: the
Rank Math sitemap (`/product-sitemap.xml` lists product URLs, which answer 503); left
as is, since crawlers then come back after launch.

**Resume here (next session).** Steps 1–3 and 3b are committed on the local branch
`phase-3-launch-code` (`d820d33`, `fb8048e`, `9639bbb`, `85924a5`; step 3b `186f0da`), not pushed.
Remaining, in order (agreed with the owner 2026-12-07):

0. **Steps 1–3 and 3b onto staging.** Owner reviews the commits, merges into `main`
   and pushes (CI deploys staging). Owner re-runs the setup script with `staging`
   (STAGING_SETUP.md): it creates the policy pages staging lacks. On staging,
   install **Variation Swatches for WooCommerce by CartFlows** and set *Label
   position* to Stacked (STAGING_SETUP.md A10), then make one test variable product
   with swatches (SITE_SETTINGS.md → Product options and swatches). Then
   `VEE_WP_URL=<staging> npm run test:wp`; Stark reads the result.
   Optional, offered and not yet answered: move WooCommerce → Launch sign-ups higher
   (or a top-level “Vee” menu) and show Cairo time on it instead of UTC (stored
   value stays UTC). Do before the push if the owner says yes.
1. **Step 4, domain and production** (blocks 5–7). Owner picks and buys the `.com`
   on Hostinger; new WordPress site (A10 included: the swatch plugin); STAGING_SETUP.md Parts A–D with the production
   differences (no banner, customer emails on, indexable, `production` script run,
   which turns the holding page on); one Git deploy into `themes/vee` + loader;
   `www` and `http://` → `https://` apex. Domain `veeglows.com` bought 2026-12-08;
   click-by-click steps: **`docs/PRODUCTION_SETUP.md`**.
2. **Step 5, order email.** Mailbox on the domain (e.g. `orders@`), free SMTP plugin
   set in wp-admin, SPF/DKIM/DMARC. Gate: test order emails customer and admin,
   mail-tester ≥ 9/10, Gmail inbox not spam.
3. **Step 6, real catalog** (owner, behind the holding page): products (variable
   ones with their swatches and a photo per variation), categories,
   real delivery fee and any free-delivery threshold, landing images and promo, and
   **every `[PLACEHOLDER]` in the policy pages replaced** (lawyer: return window,
   Arabic versions, PDPC licence for the launch email).
4. **Step 7, launch and gate.** Backup, delete test orders, sitemap to Search Console,
   staff process for COD phone confirmation; untick the holding page, send the launch
   email (CSV from Launch sign-ups, mailing tool with unsubscribe link, from the step 5
   mailbox); repeat the two-browser cart and Customer IP checks on the real domain.
   Gate: one real order placed, delivered, cash collected, marked Completed;
   `test:wp` against production with no preview key.

**Update 2026-12-08.** Step 0 pushed (through `18625fb`); the holding-page fixes
(`d9326e0`, `9aeeb29`) and the policy-page change below are on `main`, local. Domain
**`veeglows.com`** registered and verified. Step 4 is now written out click by click
in **`docs/PRODUCTION_SETUP.md`** (Parts A–E with checkpoints; Stark verifies redirects,
TLS, headers and the closed REST API from outside; the owner runs `holding.test.mjs`
against production with the preview key; the full `test:wp` waits for step 6, since
it needs a catalog and filled placeholders).

**Decision (owner, 2026-12-08): launch with Delivery and Returns only.** Terms of sale
and Privacy policy stay unpublished for now. Stark flagged that checkout and the launch
sign-up collect personal data and that Egypt's PDPL (151/2020) and ad platforms
generally expect a privacy policy; the owner's call, to confirm with the lawyer
(§12.6 step 6). Built so the decision is a wp-admin switch, not code:
- Every page's boot JSON lists the **published** policy pages (`policies`, in footer
  order; `inc/pages.php`), the holding page and closed policy pages included. The
  footer, the checkout note ("…agree to our Terms of sale" only while Terms is
  published) and the sign-up's privacy link follow that list. A draft page answers
  404 (open store) or the holding page (closed), and nothing links to it.
- The setup script no longer forces policy pages to Published: it creates missing ones
  (Delivery and Returns published, Terms and Privacy as drafts, per
  `setup/policy-drafts.php`) and never changes an existing page's status. Publishing
  Terms or Privacy in wp-admin later puts every link back. Staging: set those two to
  Draft to match production.
- Tests: `npm test` 336; `test:wp` 41 + 2 skipped (published pages served, drafts 404,
  footer order, holding boot keys).

Waiting on the owner: (a) push `main`; (b) `docs/PRODUCTION_SETUP.md` Parts A–E with
checkpoints; (c) yes/no on the two optional sign-up page fixes. Then step 5 (order
email), Phase 4 (accounts) and Phase 5 (Paymob).

---

## 13. Open items

- **Policy texts before launch (owner):** replace every `[PLACEHOLDER]` (return window,
  contact email, legal name, refund method…); `test:wp` against production fails
  until then. Ask a lawyer whether Arabic versions are required and whether the
  launch email needs a PDPC direct-marketing licence (§12.6 step 2).
- **Launch email:** export the list (WooCommerce → Launch sign-ups), send it from a
  tool with an unsubscribe link, from the step 5 mailbox. A confirmation email at
  sign-up (double opt-in) would prove each address is its owner's; possible once SMTP
  works (step 5), not built.
- **Checkout endpoints (Phase 5).** `/checkout/order-received/{id}` and
  `/checkout/order-pay/{id}` are 404 for now; Paymob's return URL needs them served to
  React.
- The catalog requests `per_page=100` with no paging; page it before the 101st product.
  Same for variations: up to 100 per product (`listVariations`).
- Variable products (§12.6 step 3b): two options of one product must not share a name
  (Store API names variation attributes by name). "Any …" variations make one bag
  line per value chosen, as WooCommerce's cart does.
- SEO plugin: **Rank Math** (decided). It produced title, Open Graph and Product
  JSON-LD in Phase 0 gate ⑥ without needing Yoast.
- Category URLs (**decided 2026-12-05**): `/collection/{slug}` (no trailing slash; §12.4). WooCommerce's category
  base becomes `collection` and the SPA moves from `/collection?category={slug}` to the
  path, with the old query form redirected. Done in Phase 2 before any category URL is
  indexed or shared, since a base change later breaks links.
- Shell theme is a classic theme, so WP 6.9.1+ logs a `block-style-variation-styles`
  notice (Trac #61965). Phase 2's shell stops loading core block/global styles (React
  owns all styling), which removes the code path; `should_load_separate_core_block_assets`
  → `false` is the fallback.
- Canonical host: `veeglows.com` (apex) with `www` → 301 to apex. Confirm when DNS
  is set up.
