# Phase 0 spike: prove headless WooCommerce works for Vee

Goal: before writing any production code, prove locally that the design in
`docs/ARCHITECTURE.md` works. Everything here is **local and disposable**: one
`docker compose down -v` removes it.

> ### The two mistakes most likely to waste your afternoon
> 1. **Git Bash rewrites paths that start with `/`.** `'/%postname%/'` silently becomes
>    `C:/Program Files/Git/%postname%/`. Run `export MSYS_NO_PATHCONV=1` in every new
>    terminal before any command below (step 2).
> 2. **A shipping-zone region you typed but did not click is saved as empty.** You
>    must click the suggestion so it becomes a **chip** inside the field (step 14). If
>    you skip this, every address falls through to "no shipping" and gate ① fails for a
>    reason unrelated to the design.

## Results (run 2026-12-04, shipping flat rate set to 80 EGP)

| Gate | What it proves | Expected | Actual | Pass? |
|---|---|---|---|---|
| P | Egypt needs the postcode fix (D7) | Without `vee-core`: an error mentioning postcode. With it: no error | Postcode error without `vee-core`; passed with it | ✅ |
| ① | Guest COD order for Greater Cairo with correct money | `status: "processing"`, receipt total = 2 × 17000 + shipping | Order 21, `processing`, total `"42000"` (2 × 170 + 80 = 420.00 EGP) | ✅ |
| ② | Out-of-area address cannot check out | No shipping rates for Alexandria; checkout returns an error | `400 woocommerce_rest_invalid_shipping_option`, "Sorry, this order requires a shipping option." | ✅ |
| ③ | Server cart survives reload; a bad nonce is rejected | Items still there after reload; bad nonce gives a 4xx error with a code mentioning `nonce` | As expected | ✅ |
| ④ | Receipt works with the key, and only with the key | 200 with the right key; 401 with a wrong one | As expected | ✅ |
| ⑤ | What a double-clicked "Place order" does | **Record it.** 1 order = pass; 2 orders = design adds a guard | One order (two concurrent POSTs, one browser session, local) | ✅ |
| ⑥ | Server-rendered SEO `<head>` + real 404s (D1/D2) | `<title>`, `og:title`, `og:image`, Product JSON-LD present; unknown slug → `404` | All present; `200` / `404` | ✅ |
| ⑦ | Real API responses captured for Phase 1 tests | 6 JSON files in `wordpress/fixtures/` | 6 files, all valid JSON; totals cross-check | ✅ |
| log | No fatal errors or `vee-core` warnings (step 29) | Clean, or third-party notices only | One core notice: `block-style-variation-styles` registered before `global-styles` (WP 6.9.1+ classic-theme issue, Trac #61965). Harmless, handled in Phase 2 | ✅ (notice) |

**Found by inspecting the fixtures (not by a gate):**
- Names come back **HTML-entity-encoded**: shipping rate `"Delivery &#8211; Greater Cairo"`. WordPress typography turned your hyphen into an en dash (`–`), then encoded it. React prints text literally, so the adapter must decode entities.
- Category permalinks use `/product-category/lip-care/`, which doesn't match the SPA's `/collection` route. Decided in Phase 2.

---

## Part A: Prerequisites and shell

- [ ] **1.** Docker Desktop is running.
  ```sh
  docker version --format '{{.Server.Version}}'
  ```
  **Expect:** a version number (yours was `29.6.1`). An error means Docker Desktop isn't
  started.

- [ ] **2.** Open **Git Bash** in the repo and prepare the session (repeat in every new
  terminal):
  ```sh
  cd /c/vee-frontend/wordpress 2>/dev/null || { mkdir -p /c/vee-frontend/wordpress && cd /c/vee-frontend/wordpress; }
  export MSYS_NO_PATHCONV=1
  wp() { docker compose run --rm -T cli wp "$@"; }
  ```
  **Why:** `MSYS_NO_PATHCONV` stops Git Bash rewriting container paths. The `wp`
  function runs WP-CLI inside a throwaway container (`-T` = no TTY, which Git Bash's
  terminal doesn't handle well).
  **Verify:** `type wp` prints `wp is a function`.

---

## Part B: Create the spike files

Create these files in `C:\vee-frontend\wordpress\` with your editor. Read each one
before saving; the comments explain every line that matters.

- [ ] **3.** `wordpress/docker-compose.yml`
  ```yaml
  # Phase 0 spike: local WordPress + WooCommerce for veebeauty.store.
  # Dev-only credentials. Nothing in this file is used in production.
  name: vee-wp

  x-wp-env: &wp-env
    WORDPRESS_DB_HOST: db
    WORDPRESS_DB_USER: wordpress
    WORDPRESS_DB_PASSWORD: wordpress
    WORDPRESS_DB_NAME: wordpress
    # wp-config.php reads these at runtime in WHICHEVER container loads WordPress,
    # so Apache and WP-CLI must both receive them.
    WORDPRESS_DEBUG: "1"
    WORDPRESS_CONFIG_EXTRA: |
      define( 'WP_MEMORY_LIMIT', '256M' ); // WooCommerce recommends 256 MB+; PHP default is 128M
      define( 'WP_DEBUG_LOG', true );
      define( 'WP_DEBUG_DISPLAY', false ); // notices must not corrupt JSON
      define( 'WP_ENVIRONMENT_TYPE', 'local' );

  services:
    db:
      image: mariadb:11.8
      environment:
        MARIADB_DATABASE: wordpress
        MARIADB_USER: wordpress
        MARIADB_PASSWORD: wordpress
        MARIADB_RANDOM_ROOT_PASSWORD: "1"
      volumes:
        - db_data:/var/lib/mysql # named volume: never bind-mount DB data from C:\
      healthcheck:
        test: ["CMD", "healthcheck.sh", "--connect", "--innodb_initialized"]
        interval: 5s
        timeout: 5s
        retries: 30

    wordpress:
      image: wordpress:7.1-php8.4-apache
      depends_on:
        db:
          condition: service_healthy
      ports:
        - "127.0.0.1:8097:80" # reachable from this PC only
      environment:
        <<: *wp-env
      volumes:
        - wp_core:/var/www/html
        - ./themes/vee:/var/www/html/wp-content/themes/vee
        - ./mu-plugins:/var/www/html/wp-content/mu-plugins

    cli:
      image: wordpress:cli-php8.4
      profiles: ["tools"] # only runs when called via `docker compose run`
      user: "33:33" # same uid as Apache's www-data, so files stay writable
      depends_on:
        - wordpress
      environment:
        <<: *wp-env
        HOME: /tmp
        WP_CLI_CACHE_DIR: /tmp/wp-cli-cache
      volumes:
        - wp_core:/var/www/html
        - ./themes/vee:/var/www/html/wp-content/themes/vee
        - ./mu-plugins:/var/www/html/wp-content/mu-plugins
        - ../public/images:/seed:ro # product photos for the catalog seed

  volumes:
    db_data:
    wp_core:
  ```

- [ ] **4.** `wordpress/themes/vee/style.css` (WordPress identifies a theme by this header)
  ```css
  /*
  Theme Name: Vee Shell
  Description: Thin shell that serves the Vee React storefront. Phase 0 stub.
  Version: 0.0.1
  Requires PHP: 8.2
  */
  ```

- [ ] **5.** `wordpress/themes/vee/functions.php`
  ```php
  <?php
  /**
   * Vee Shell theme setup. Phase 0 stub.
   */

  defined( 'ABSPATH' ) || exit;

  add_action(
  	'after_setup_theme',
  	function () {
  		// Let WordPress (and the SEO plugin) own the <title> tag.
  		add_theme_support( 'title-tag' );
  	}
  );
  ```

- [ ] **6.** `wordpress/themes/vee/index.php`. Every URL renders this shell. WordPress has
  already resolved the URL, so a missing product arrives here with a 404 status.
  ```php
  <?php
  /**
   * Phase 0 stub shell. Phase 2 replaces the placeholder with the Vite bundle.
   */

  defined( 'ABSPATH' ) || exit;
  ?><!doctype html>
  <html <?php language_attributes(); ?>>
  <head>
  	<meta charset="<?php bloginfo( 'charset' ); ?>">
  	<meta name="viewport" content="width=device-width, initial-scale=1">
  	<?php wp_head(); ?>
  </head>
  <body>
  	<?php wp_body_open(); ?>
  	<div id="root"><p>Vee shell (Phase 0). React mounts here in Phase 2.</p></div>
  	<?php wp_footer(); ?>
  </body>
  </html>
  ```

- [ ] **7.** Create the empty folders the Compose file mounts:
  ```sh
  mkdir -p mu-plugins fixtures
  ```
  **Do not create `vee-core.php` yet.** Gate P first needs to see the problem it fixes.

**Verify Part B:**
```sh
docker compose config --quiet && echo "compose OK"
```
**Expect:** `compose OK`. A YAML error points at the line to fix (usually indentation).

---

## Part C: Start the stack and install WordPress

- [ ] **8.** Start it:
  ```sh
  docker compose up -d
  docker compose ps
  ```
  **Expect:** `vee-wp-db-1` shows `healthy` and `vee-wp-wordpress-1` shows `Up`.
  The first run downloads images, which takes a few minutes.

- [ ] **9.** Wait until WordPress has copied its files into the volume:
  ```sh
  docker compose logs wordpress | grep -i "successfully copied"
  ```
  **Expect:** `Complete! WordPress has been successfully copied to /var/www/html`.

- [ ] **10.** Install WordPress (no password on the command line; WP-CLI generates one):
  ```sh
  wp core install --url=http://localhost:8097 --title="Vee (spike)" \
     --admin_user=vee-admin --admin_email=admin@example.test --skip-email
  ```
  **Expect:** `Admin password: …` followed by `Success: WordPress installed successfully.`
  Copy that password into your password manager; you'll need it for wp-admin.

- [ ] **11.** Pretty URLs, theme, WooCommerce, SEO plugin:
  ```sh
  wp rewrite structure '/%postname%/'
  wp theme activate vee
  wp plugin install woocommerce seo-by-rank-math --activate
  ```
  **Expect:** `Success: Rewrite structure set.`, `Success: Switched to 'Vee Shell' theme.`,
  then `Success: Installed 2 of 2 plugins.` with two `activated` lines.

- [ ] **11b.** Confirm PHP has enough memory for WooCommerce, and that WooCommerce
  finished installing (it creates its pages on first load):
  ```sh
  wp eval 'echo WP_MEMORY_LIMIT, " / ", ini_get("memory_limit"), PHP_EOL;'
  wp option get woocommerce_version
  wp post list --post_type=page --fields=ID,post_name
  ```
  **Expect:** `256M / 256M`; a version such as `11.3.1`; and pages including `shop`,
  `cart`, `checkout` and `my-account`.
  **If you see `Allowed memory size of 134217728 bytes exhausted`:** the
  `WORDPRESS_CONFIG_EXTRA` block isn't reaching the `cli` container. It must be in the
  shared `x-wp-env` anchor (step 3), not only under `wordpress:`.
  **If the WooCommerce pages are missing:** `wp wc tool run install_pages --user=vee-admin`.

**Undo Part C:** `docker compose down -v` deletes the database and WordPress volumes.
Your files in `wordpress/` stay.

---

## Part D: Configure WooCommerce (Egypt, EGP, COD, Greater Cairo zone)

- [ ] **12.** Store settings via CLI:
  ```sh
  wp option update woocommerce_default_country "EG:EGC"
  wp option update woocommerce_currency EGP
  wp option update woocommerce_allowed_countries specific
  wp option update woocommerce_specific_allowed_countries '["EG"]' --format=json
  wp option update woocommerce_ship_to_countries ''
  wp option update woocommerce_default_customer_address ''
  wp option update woocommerce_shipping_cost_requires_address yes
  wp wc payment_gateway update cod --enabled=true --user=vee-admin
  ```
  **Expect:** `Success: Updated '…' option.` for each (or `…is unchanged`, which is
  fine), and a success line for the COD gateway.
  **If the COD line errors:** wp-admin → WooCommerce → Settings → Payments → enable
  **Cash on delivery**.
  **Why each line:** shop based in Cairo; currency EGP; sell **and** ship only to Egypt;
  no assumed location for new visitors; no shipping price shown until an address exists.

- [ ] **13.** Log in at <http://localhost:8097/wp-admin> as `vee-admin`. If WooCommerce
  shows a setup wizard, click **Skip** or close it.

- [ ] **14.** **WooCommerce → Settings → Shipping → Add zone**
  - Zone name: `Greater Cairo`
  - Zone regions: type `Cairo`, then **click `Cairo, Egypt`** → a chip appears. Type
    `Giza`, then **click `Giza, Egypt`** → a second chip. **Count: 2 chips.**
  - **Add shipping method → Flat rate**. Name: `Delivery — Greater Cairo`, Cost: `50`.
    Save.
  - **Save changes.**

  **Verify:** the zones list shows **Region(s): Cairo, Giza** for Greater Cairo. A blank
  Region(s) column means the chips didn't save; redo the regions.
  Leave **"Locations not covered by your other zones"** with **no** methods.

- [ ] **15.** **Settings → Permalinks → Product permalinks → Custom base:** `/products/`
  → **Save Changes**.

---

## Part E: Seed a catalog

- [ ] **16.** One category and one product with a photo:
  ```sh
  CAT=$(wp wc product_cat create --name="Lip Care" --slug=lip-care --user=vee-admin --porcelain | tr -d '\r')
  PID=$(wp wc product create --name="Lip Balm" --slug=lip-balm --regular_price=170 \
        --status=publish --manage_stock=true --stock_quantity=20 \
        --categories="[{\"id\":$CAT}]" --user=vee-admin --porcelain | tr -d '\r')
  wp media import /seed/lip-balm.png --post_id="$PID" --featured_image --title="Lip Balm"
  echo "category=$CAT product=$PID"
  wp post list --post_type=product --fields=ID,post_name,url
  ```
  **Expect:** two numeric IDs, `Success: Imported file …`, and the product URL
  **`http://localhost:8097/products/lip-balm/`**.
  **If the URL shows `/product/lip-balm/`:** step 15 didn't save; redo it.

---

## Part F: Gate P (the Egypt postcode problem)

The browser tests run in Chrome DevTools **on `http://localhost:8097/`** (same origin,
exactly like production).

- [ ] **17.** Open <http://localhost:8097/> in a **private/incognito** window
  (a guest with no admin cookie) → F12 → **Console**. Chrome may ask you to type
  `allow pasting` first. Paste the helper:
  ```js
  // Vee Phase 0 helper. Paste once per page load.
  var nonce;
  async function store(path, { method = "GET", body } = {}) {
    const res = await fetch(`/wp-json/wc/store/v1${path}`, {
      method,
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(nonce ? { Nonce: nonce } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    nonce = res.headers.get("Nonce") ?? nonce; // the Store API rotates it
    const json = await res.json();
    console.log(res.status, method, path, json);
    return json;
  }
  function addr(city, state) {
    return {
      first_name: "Test", last_name: "Customer", company: "",
      address_1: "12 Street 90", address_2: "", city, state,
      postcode: "", country: "EG", phone: "01000000000",
    };
  }
  function billing(a) {
    return { ...a, email: "test@example.test" };
  }
  ```

- [ ] **18.** Try a New Cairo checkout **without** `vee-core`:
  ```js
  await store("/cart");
  var lip = await store("/products/lip-balm");
  await store("/cart/add-item", { method: "POST", body: { id: lip.id, quantity: 2 } });
  await store("/checkout", { method: "POST", body: {
    billing_address: billing(addr("New Cairo", "EGC")),
    shipping_address: addr("New Cairo", "EGC"),
    payment_method: "cod",
  }});
  ```
  **Expect:** a `400` whose message mentions **postcode**. Record the exact message in
  row P. If it succeeds instead, record that too: it would mean the fix isn't needed.

- [ ] **19.** Now create `wordpress/mu-plugins/vee-core.php`:
  ```php
  <?php
  /**
   * Plugin Name: Vee Core
   * Description: Store rules the Vee storefront depends on. Must-use, so it cannot be
   *              deactivated from wp-admin by accident (ARCHITECTURE.md D11).
   * Version: 0.0.1
   */

  defined( 'ABSPATH' ) || exit;

  /*
   * Egypt is absent from WooCommerce core's country-locale table, so it inherits the
   * global default where the postcode is required. Egyptian addresses do not use
   * postcodes. Shape mirrors core's own 'AE' entry.
   */
  add_filter(
  	'woocommerce_get_country_locale',
  	function ( $locale ) {
  		$locale['EG']['postcode'] = array(
  			'required' => false,
  			'hidden'   => true,
  		);
  		return $locale;
  	}
  );

  /*
   * Store API rate limiting is off by default. Limit POSTs (cart and checkout) per
   * client. proxy_support stays off until we know which IP header Hostinger's CDN sets.
   */
  add_filter(
  	'woocommerce_store_api_rate_limit_options',
  	function () {
  		return array(
  			'enabled'       => true,
  			'proxy_support' => false,
  			'limit'         => 25,
  			'seconds'       => 10,
  		);
  	}
  );
  ```
  **Verify it loaded:** `wp plugin list --status=must-use` lists `vee-core`.

- [ ] **20.** Re-run the `/checkout` call from step 18 (the cart still has the items).
  **Expect:** `200`. Gate P passes. This order also serves as **gate ①**, so keep the
  console open and continue.

---

## Part G: Gates ① to ⑤ (same console)

- [ ] **21. Gate ①: money and status.** Re-run the checkout as a variable:
  > The step-20 order already emptied the cart, so add the item again first.
  ```js
  await store("/cart/add-item", { method: "POST", body: { id: lip.id, quantity: 2 } });
  var order = await store("/checkout", { method: "POST", body: {
    billing_address: billing(addr("New Cairo", "EGC")),
    shipping_address: addr("New Cairo", "EGC"),
    payment_method: "cod",
  }});
  [order.order_id, order.status, order.payment_result.payment_status, order.payment_result.redirect_url]
  ```
  **Expect:** `[<id>, "processing", "success", "http://localhost:8097/checkout/order-received/<id>/?key=wc_order_…"]`.
  Also note `lip.prices.price` (expect `"17000"`) and `lip.prices.currency_minor_unit`
  (expect `2`). Those two values are why money conversion is risk R1.

- [ ] **22. Gate ④: receipt.**
  ```js
  var receipt = await store(`/order/${order.order_id}?key=${order.order_key}&billing_email=test@example.test`);
  receipt.totals.total_price;
  await store(`/order/${order.order_id}?key=wc_order_wrong&billing_email=test@example.test`);
  ```
  **Expect:** total `"39000"` (2 × 170 + 50 = 390.00 EGP), then a `401` with
  `Invalid order ID or key provided.`

- [ ] **23. Gate ②: outside the service area.**
  ```js
  await store("/cart/add-item", { method: "POST", body: { id: lip.id, quantity: 1 } });
  var giza = await store("/cart/update-customer", { method: "POST", body: {
    billing_address: billing(addr("Giza", "EGGZ")), shipping_address: addr("Giza", "EGGZ") } });
  giza.shipping_rates[0].shipping_rates.map(r => [r.rate_id, r.name, r.price]);
  var alex = await store("/cart/update-customer", { method: "POST", body: {
    billing_address: billing(addr("Alexandria", "EGALX")), shipping_address: addr("Alexandria", "EGALX") } });
  alex.shipping_rates[0]?.shipping_rates ?? [];
  await store("/checkout", { method: "POST", body: {
    billing_address: billing(addr("Alexandria", "EGALX")),
    shipping_address: addr("Alexandria", "EGALX"), payment_method: "cod" } });
  ```
  **Expect:** Giza → one rate, `"Delivery — Greater Cairo"`, price `"5000"`.
  Alexandria → an **empty** list, and the checkout returns an error. Record its `code`.

  **Capture fixtures now, before step 24's reload wipes these variables.** Each
  `copy(...)` puts JSON on your clipboard; paste it into the named file under
  `wordpress/fixtures/`:
  ```js
  copy(JSON.stringify(giza, null, 2));     // → store-cart-giza.json
  copy(JSON.stringify(order, null, 2));    // → store-checkout-cod.json
  copy(JSON.stringify(receipt, null, 2));  // → store-order-receipt.json
  ```

- [ ] **24. Gate ③: session and nonce.** Reload the page (the cart still holds the item
  from step 23), paste the **helper from step 17 again**, then:
  ```js
  (await store("/cart")).items_count;
  nonce = "not-a-real-nonce";
  await store("/cart/add-item", { method: "POST", body: { id: lip.id, quantity: 1 } });
  await store("/cart"); // a GET hands back a fresh nonce
  ```
  **Expect:** `items_count` is `1` or more after the reload (the cookie session survived).
  The forged nonce gets a `4xx` with a `code` mentioning `nonce`. The final GET works.

- [ ] **25. Gate ⑤: double "Place order".**
  ```js
  var body = { billing_address: billing(addr("Giza", "EGGZ")),
               shipping_address: addr("Giza", "EGGZ"), payment_method: "cod" };
  var both = await Promise.all([
    store("/checkout", { method: "POST", body }),
    store("/checkout", { method: "POST", body }),
  ]);
  both.map(r => [r.order_id, r.status, r.code]);
  ```
  Then in Git Bash:
  ```sh
  wp wc shop_order list --user=vee-admin --fields=id,status,total
  ```
  **Record** how many new orders appeared. One = pass. Two = Phase 1 adds a client
  in-flight lock and Phase 4's `vee-core` adds a server guard. Either result is useful.

---

## Part H: Gate ⑥ (SEO and real 404s)

- [ ] **26.** In Git Bash:
  ```sh
  curl -s http://localhost:8097/products/lip-balm/ \
    | grep -oE '<title>[^<]*</title>|property="og:(title|image)" content="[^"]*"|"@type": ?"Product"'
  curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8097/products/lip-balm/
  curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8097/products/does-not-exist/
  ```
  **Expect:** a `<title>` containing "Lip Balm", `og:title`, an `og:image` URL, and
  `"@type":"Product"`; then `200`; then `404`.
  **If Product JSON-LD is missing with Rank Math:** run
  `wp plugin deactivate seo-by-rank-math && wp plugin install wordpress-seo --activate`,
  re-run, and record which plugin produced which tags. That evidence settles the open
  item in ARCHITECTURE.md §13.

---

## Part I: Gate ⑦ (capture real responses for Phase 1 tests)

- [ ] **27.** Public endpoints via curl:
  ```sh
  curl -s http://localhost:8097/wp-json/wc/store/v1/products/lip-balm > fixtures/store-product.json
  curl -s http://localhost:8097/wp-json/wc/store/v1/products/categories > fixtures/store-categories.json
  curl -s "http://localhost:8097/wp-json/wc/store/v1/products/reviews?product_id=$PID" > fixtures/store-reviews.json
  ```
  (If `$PID` is empty because this is a new terminal, use the product ID from step 16.)

- [ ] **28.** Confirm the three session fixtures from step 23 are saved, then:
  ```sh
  ls fixtures && for f in fixtures/*.json; do node -e "JSON.parse(require('fs').readFileSync('$f','utf8'))" && echo "ok $f"; done
  ```
  **Expect:** 6 files, each printed with `ok` (valid JSON). They hold only synthetic test
  data, so they're safe to commit. If one is missing, re-run steps 21–23 and capture
  again.

---

## Part J: Wrap up

- [ ] **29.** Check the PHP log is clean:
  ```sh
  docker compose exec wordpress sh -c 'tail -n 30 wp-content/debug.log 2>/dev/null || echo "no debug.log: clean"'
  ```
  **Expect:** `no debug.log: clean`, or only notices from third-party plugins. Any
  `Fatal` or a warning from `vee-core.php` needs fixing before Phase 1.

- [ ] **30.** Fill in the results table at the top and send it to Stark together with any
  unexpected output. **Phase 1 starts only when ①–④ and ⑥ pass and ⑦ is captured.**

**Pause without losing anything:** `docker compose stop` (resume with
`docker compose start`).
**Remove everything:** `docker compose down -v`. This deletes the database and
WordPress core volumes; the files in `wordpress/` remain. Delete the `wordpress/`
folder too if you want the repo back to its pre-spike state.
