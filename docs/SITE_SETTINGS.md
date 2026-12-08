# Vee — WordPress site settings the storefront depends on

The theme and `vee-core` are code and deploy through Git. The settings below live in
each site's **database**, so every site (local, staging, production) needs them set
once. Each one silently breaks the storefront if it differs.

**Apply them with one script:** `wordpress/setup/site-settings.php` sets every row
below except Theme, Theme build and Plugins, which come first. Re-running it is
safe: each line says `set` or `ok`.

```sh
wp eval-file site-settings.php staging      # or: production (indexable, no test product)
```

On Hostinger, run it from File Manager → Terminal (walkthrough: `docs/STAGING_SETUP.md`);
locally: `docker compose -f wordpress/docker-compose.yml run --rm -T cli wp eval-file - production < wordpress/setup/site-settings.php`.

Check a site against this list with `VEE_WP_URL=https://… npm run test:wp`; the
**Test** column names the check that catches a wrong value.

WP-CLI commands run locally as
`docker compose -f wordpress/docker-compose.yml run --rm cli <command>`; on Hostinger
use the wp-admin path (or hPanel's WP-CLI over SSH).

## Required on every site

| Setting | Value | wp-admin | WP-CLI | If wrong | Test |
|---|---|---|---|---|---|
| Theme | **Vee Shell** active | Appearance → Themes | `wp theme activate vee` | No storefront at all | serves the React shell |
| Theme build | `dist/` deployed with the theme | (deploy, §12.3 step 5) | `npm run build:theme` (local) | Every page answers 503 "being updated" | serves the React shell |
| Site visibility | **Live** (also pinned by Vee Core, so it cannot be switched back) | WooCommerce → Settings → Site visibility | `wp option update woocommerce_coming_soon no` | Guests get WooCommerce's "coming soon" page instead of the store | every shell check (message names this setting) |
| Permalinks | Custom structure **`/%postname%`** (no trailing slash) | Settings → Permalinks | `wp rewrite structure '/%postname%'` then `wp rewrite flush` | Every product link React renders answers 301 first | serves product pages at the URL React links to |
| Product base | **`/products`** | Settings → Permalinks → Product permalinks → Custom base | (wp-admin) | Product URLs don't match `/products/{slug}` | serves product pages at the URL React links to |
| Product category base | **`collection`** → `/collection/{slug}` | Settings → Permalinks → Product permalinks → Product category base | `wp option patch update woocommerce_permalinks category_base collection` then `wp rewrite flush` | Category links from React are 404s | serves categories at /collection/{slug} |
| Shop page slug | **`collection`** | Pages → Shop → Quick Edit → Slug | `wp post update $(wp option get woocommerce_shop_page_id) --post_name=collection` | `/collection` is a 404 | serves the collection and confirmation pages |
| Order confirmation page | Published page, slug **`order-confirmation`** (empty content) | Pages → Add New | `wp post create --post_type=page --post_status=publish --post_title='Order confirmation' --post_name=order-confirmation` | `/order-confirmation` is a 404 after every order | serves the collection and confirmation pages |
| Policy pages | Slugs **`delivery`**, **`returns`**, **`terms`**, **`privacy-policy`**. **Published = on the store** (footer, checkout and sign-up links follow what is published); **Draft = off** (404, nothing links to it). At launch: Delivery and Returns published, Terms and Privacy drafts (owner, 2026-12-08). The script creates missing ones from `themes/vee/setup/policy-drafts.php` (Delivery and Returns published, the other two as drafts) and never changes an existing page or its status (except WordPress's untouched "Suggested text:" privacy guide, whose text it replaces). Also: Settings → Privacy → privacy page = `privacy-policy`; WooCommerce → Settings → Advanced → Terms and conditions = `terms` | Pages → the page → **Publish** / switch to **Draft** | (script) | A published page missing its text, or a page you meant to hide still linked | serves each published policy page; answers a policy page that is not published with a 404 |
| Holding page switch | Option `vee_holding_page`: production **on from its first script run** (only when never set, so a re-run never closes an open store); staging and local off. Launch day: untick | Appearance → Customize → **Vee opening soon** → Show the holding page | `wp option update vee_holding_page 1` (or `''` to open) | Guests see the store before launch, or "Opening soon" after it | holding.test.mjs (both states) |
| Plugins | WooCommerce, Rank Math SEO, **Variation Swatches for WooCommerce by CartFlows** | Plugins | `wp plugin install woocommerce seo-by-rank-math variation-swatches-woo --activate` | No store / no SEO `<head>` / options show as plain text buttons | serves product pages (og:title); embeds the swatch settings in the page |
| PHP memory | `WP_MEMORY_LIMIT` ≥ 256M | WooCommerce → Status → WP memory limit | `wp eval 'echo WP_MEMORY_LIMIT;'` | Fatal errors under load or in cron (R10) | manual |
| Site title and tagline | **Vee** / **A moment, just for you.** | Settings → General | `wp option update blogname Vee` and `wp option update blogdescription 'A moment, just for you.'` | Titles say "WordPress" or end in a stray separator | titles pages the way React does |
| Shop page title | **The collection** | Pages → Shop → Title | `wp post update $(wp option get woocommerce_shop_page_id) --post_title='The collection'` | `/collection` is titled "Shop" | manual |
| Rank Math titles | Separator **—**; homepage title `%sitename% %sep% %sitedesc%`; product archive title `The collection %sep% %sitename%` | Rank Math → Titles & Meta (Global Meta; Homepage; Products) | see the `wp eval` in docs/ARCHITECTURE.md §12.4 step 4c | Server and React titles differ | titles pages the way React does |
| Rank Math descriptions | Homepage and product archive descriptions (copy is the owner's; defaults reuse existing site copy) | Rank Math → Titles & Meta → Homepage / Products | (wp-admin) | Search results show a generated snippet | manual |
| Rank Math sitemap | Posts **off**, Categories **off**, Pages **on**, Products **on**, Product categories **on** | Rank Math → Sitemap Settings | (wp-admin; saving clears the sitemap cache) | Blog URLs listed, categories missing | lists storefront URLs only in the sitemap |
| Rank Math account screen | **Skipped** (or an account connected): option `rank_math_registration_skip` = 1 | Rank Math's welcome screen after activation | `wp option update rank_math_registration_skip 1` | Rank Math prints **no** SEO head and serves no sitemap at all | serves product pages (og:title) |
| PHP version | **8.3** (what the local Apache runs) | hPanel → Advanced → PHP Configuration | (hPanel) | Untested runtime | manual |
| WordPress sample content | "Hello world!" post and "Sample Page" **deleted** | Posts / Pages → Trash, then empty Trash | `wp post delete 1 2 --force` (check the ids first) | Dead URLs in sitemaps and feeds | lists storefront URLs only in the sitemap |
| Selling and shipping | Egypt only; zone "Greater Cairo" (EGC + EGGZ), Flat rate 80.00; catch-all zone has no method | WooCommerce → Settings → General / Shipping | see `docs/PHASE0_SPIKE.md` | Wrong totals, or orders outside the service area | manual (COD order) |

Do not delete or rename the Shop, Checkout or Order confirmation pages, or change the
slug of a policy page, in wp-admin.

Rank Math caches sitemaps as files (`wp-content/uploads/rank-math/`). Saving its settings
in wp-admin clears them; after changing options another way, run
`wp eval '\RankMath\Sitemap\Cache::invalidate_storage();'`.

## Product options and swatches (variable products)

Staff set these up in **CartFlows' Variation Swatches** plugin; Vee Core passes them
to the storefront (ARCHITECTURE.md §12.6 step 3b). Nothing here needs code.

| What | Where in wp-admin |
|---|---|
| An option shared by products (Shade, Size, Finish) and how it looks: **Type** Color / Image / Label / Select, **Shape** and **Size** | Products → **Attributes** → add or Edit |
| Each value's colour or image (Rose → `#c45a6a`) | Products → Attributes → **Configure terms** → Edit the value |
| Order of the values | Products → Attributes → Configure terms → drag, or the attribute's *Default sort order* |
| A product's options and variations (price, stock, **photo** per variation) | Product → Product data **Variable product** → Attributes (tick *Used for variations*) → Variations → *Generate variations* |
| This product only: other colours, images or labels, or swatches for an option made just for it | Product → Product data → **Swatches** tab |
| Store-wide look: sizes, corners, border, tooltip, sold-out style, **Label position**, swatches on collection cards (position, alignment, limit, catalog mode) | WooCommerce → **Variation Swatches** |

- **Label position: set it to *Stacked*.** The plugin's default (*None*) hides the
  option names, and tooltips need a mouse, so a phone shows unnamed rows of colours.
- Give each variation its own photo: choosing it shows that photo first.
- Prefer *Generate variations* (one variation per combination). An "Any Size"
  variation works, but each size a shopper picks is a separate bag line.
- Two options of one product must not share a name.
- Not used by this storefront: the plugin's filter widgets and its own
  add-to-cart on shop pages (React draws both pages).

## Content, edited any time

**Appearance → Customize → Vee landing page:** promo message and link, hero and ritual
images (with image description and crop focus), image caption. Optional: empty values
fall back to the bundled images and hide the promo bar. These are site content, not
setup, so staging and production may differ; after **Publish**, clear the page cache
if the change does not show.

**Appearance → Customize → Vee opening soon:** the holding page's switch, headline,
text and optional Instagram/TikTok links (`https://` only), and the **preview link**
(`/?vee-preview=<key>`: shows the store on that browser for 30 days; `test:wp` needs
the key as `VEE_PREVIEW_KEY` while the holding page is on). To lock out every preview
link given so far, delete the option `vee_preview_key` (`wp option delete
vee_preview_key`); a new key is made on the next visit to Customize. Logged-in staff
always see the store; add `?vee-holding` to any URL to see what visitors see.

**WooCommerce → Launch sign-ups:** the emails collected by the holding page, with the
consent each person gave and when. Download CSV, or delete one address; Tools →
Export/Erase Personal Data covers them too. Keep the records for 3 years after the
last email to that list (Egypt's PDPL); see ARCHITECTURE.md §12.6 before emailing it.

**Pages → Delivery, Returns (and, when published, Terms of sale, Privacy policy):** the
policy texts. Edit them like any WordPress page; the storefront shows the change on the
next page load. **Publish** a page to put it on the store (footer, checkout, sign-up
links), switch it to **Draft** to take it off.
Headings, paragraphs, bold/italic, lists, links, quotes and simple tables come through;
anything else (images, colours, embeds, custom HTML) is removed by the theme on purpose.
**Before launch, replace every `[PLACEHOLDER]`**: `test:wp` against production fails
while one is left.

## Code deployment (once per site)

| What | How | If missing |
|---|---|---|
| Theme + Vee Core | **One** Hostinger Git deployment (hPanel → Advanced → GIT; Hostinger allows one per website): branch `deploy-<target>` → deploy directory `public_html/wp-content/themes/vee`. Never the default `public_html` (R9). Vee Core arrives inside it, in `vee-core/` | No storefront; loader logs an error and wp-admin shows "Vee Core is missing"; checkout fails |
| Vee Core loader | Upload `wordpress/mu-plugins/vee-core-loader.php` to `public_html/wp-content/mu-plugins/` with hPanel's File Manager. Never deployed by Git, so Git never owns that folder (R9) | Vee Core never loads; checkout requires a postcode and fails |

`<target>` is `staging` or `production`. Check after setup:
`wp eval 'var_dump(WC()->countries->get_country_locale()["EG"]["postcode"]["required"]);'`
prints `bool(false)`.

## Caching (ARCHITECTURE.md §7)

**No page-cache plugin** (decided 2026-12-06). On staging a cached page arrived about
0.1 s sooner than one WordPress built (0.27–0.29 s vs 0.35–0.45 s first byte from Egypt;
PHP itself took 0.07–0.17 s), and only the first page of a visit benefits: the catalog,
cart and checkout are API calls that always run PHP. Each cache layer is another place
for a stale page (R11) or someone else's cart (R2) to be served, so we run none.

| Setting | Value | Where | If wrong |
|---|---|---|---|
| LiteSpeed | **Off**, plugin **deleted** | hPanel → WordPress overview → **LiteSpeed** toggle; wp-admin → Plugins | A page cache whose copies Hostinger's CDN then holds too (measured `Age: 220` on a page while LiteSpeed was on) |
| hPanel server cache | **Automatic cache OFF** | hPanel → Advanced → Cache Manager | Same: a cache the theme cannot purge after a deploy |
| Coming soon | Pinned **off** by Vee Core (`pre_option_woocommerce_coming_soon`); wp-admin cannot switch it on | (code) | WooCommerce marks store pages `max-age=60`, so the CDN caches them; `test:wp` fails 6 checks |

**Hostinger CDN** (`Server: hcdn` in responses) sits in front of every Hostinger site.
Hostinger's docs say it never caches PHP pages. **Measured: it does**, whenever the
response allows it: pages LiteSpeed had marked cacheable, and WooCommerce's `max-age=60`
"coming soon" pages, came back `x-hcdn-cache-status: HIT` with an `Age`. Pages the theme
serves send no `Cache-Control` and come back `DYNAMIC`; order pages, checkout, the cart
and every Store API answer send `no-store`. So the theme's headers decide what the CDN
keeps; never add a cacheable header to a page without checking §7. Hashed bundle files
are cached long and never need a flush. After **replacing** an image under the same file
name, or after anything that made pages cacheable, flush: hPanel → WordPress overview →
**Flush Cache** (or Performance → CDN → Flush cache).

**If traffic ever needs a page cache** (slow pages under load, resource-limit warnings
in hPanel): LiteSpeed toggle on, then in LiteSpeed Cache → Cache: Enable Cache ON,
Cache Logged-in Users OFF, **Cache REST API OFF** (default ON: a cached cart answer can
reach another shopper), Excludes → Do Not Cache URIs `^/checkout` and
`^/order-confirmation`. The theme already purges LiteSpeed on the first request after a
new build. First measure how long the CDN keeps LiteSpeed-cached pages, since that bounds
how stale a page can be after a deploy (R11).

**Hostinger plugins** (installed with the site): keep **Hostinger Tools** (maintenance
mode, security switches) and **Hostinger Hub** (admin home screen only). Deactivate and
delete **Hostinger AI** (AI agent and MCP access to wp-admin: attack surface we don't
use) and **Hostinger Reach** (sends WooCommerce purchase and cart events to Hostinger's
email marketing). Fewer plugins, fewer surprises (ARCHITECTURE.md §9).

## Staging only

| Setting | Value | Why |
|---|---|---|
| Search engine visibility | Settings → Reading → **Discourage search engines** ✔ | A duplicate store must not be indexed |
| Access | **No** site password, **no** "coming soon" (the script's `staging` run handles the rest) | A password makes the CDN bypass its cache (and "coming soon" replaces the storefront), so staging would not behave like production |
| Staging banner | Promo bar: `STAGING: a test store. Orders are not real and nothing ships.` (script, only when the promo is empty) | Anyone who finds the site knows it is not a store |
| Customer emails | All WooCommerce customer emails **off** (script); staff emails (new order) stay on, to the admin address | Nobody who places a test order is ever emailed from staging. Turn one on briefly to test its template |
