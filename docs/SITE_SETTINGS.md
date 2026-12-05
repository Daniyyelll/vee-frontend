# Vee — WordPress site settings the storefront depends on

The theme and `vee-core` are code and deploy through Git. The settings below live in
each site's **database**, so every site (local, staging, production) needs them set
once. Each one silently breaks the storefront if it differs.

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
| Site visibility | **Live** | WooCommerce → Settings → Site visibility | `wp option update woocommerce_coming_soon no` | Guests get WooCommerce's "coming soon" page instead of the store | every shell check (message names this setting) |
| Permalinks | Custom structure **`/%postname%`** (no trailing slash) | Settings → Permalinks | `wp rewrite structure '/%postname%'` then `wp rewrite flush` | Every product link React renders answers 301 first | serves product pages at the URL React links to |
| Product base | **`/products`** | Settings → Permalinks → Product permalinks → Custom base | (wp-admin) | Product URLs don't match `/products/{slug}` | serves product pages at the URL React links to |
| Product category base | **`collection`** → `/collection/{slug}` | Settings → Permalinks → Product permalinks → Product category base | `wp option patch update woocommerce_permalinks category_base collection` then `wp rewrite flush` | Category links from React are 404s | serves categories at /collection/{slug} |
| Shop page slug | **`collection`** | Pages → Shop → Quick Edit → Slug | `wp post update $(wp option get woocommerce_shop_page_id) --post_name=collection` | `/collection` is a 404 | serves the collection and confirmation pages |
| Order confirmation page | Published page, slug **`order-confirmation`** (empty content) | Pages → Add New | `wp post create --post_type=page --post_status=publish --post_title='Order confirmation' --post_name=order-confirmation` | `/order-confirmation` is a 404 after every order | serves the collection and confirmation pages |
| Plugins | WooCommerce, Rank Math SEO | Plugins | `wp plugin install woocommerce seo-by-rank-math --activate` | No store / no SEO `<head>` | serves product pages (og:title) |
| PHP memory | `WP_MEMORY_LIMIT` ≥ 256M | WooCommerce → Status → WP memory limit | `wp eval 'echo WP_MEMORY_LIMIT;'` | Fatal errors under load or in cron (R10) | manual |
| Selling and shipping | Egypt only; zone "Greater Cairo" (EGC + EGGZ), Flat rate 80.00; catch-all zone has no method | WooCommerce → Settings → General / Shipping | see `docs/PHASE0_SPIKE.md` | Wrong totals, or orders outside the service area | manual (COD order) |

Do not delete or rename the Shop, Checkout or Order confirmation pages in wp-admin.

## Content, edited any time

**Appearance → Customize → Vee landing page:** promo message and link, hero and ritual
images (with image description and crop focus), image caption. Optional: empty values
fall back to the bundled images and hide the promo bar. These are site content, not
setup, so staging and production may differ; after **Publish**, clear the page cache
if the change does not show.

## Staging only

| Setting | Value | Why |
|---|---|---|
| Search engine visibility | Settings → Reading → **Discourage search engines** ✔ | A duplicate store must not be indexed |
| Access | Password protection in hPanel (not "coming soon", which replaces the storefront for guests) | Keeps the public out while guest checkout still works for testing |
| Order emails | To the owner's address only | No real customer is ever emailed from staging |

## Set in later steps

- Rank Math sitemap: posts and pages other than the storefront are 404s, so they leave
  the sitemap and product categories join it; delete WordPress's sample post and page
  (Phase 2 step 4).
- LiteSpeed Cache rules (ARCHITECTURE.md §7): Phase 2 step 6.
