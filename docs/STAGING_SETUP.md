# Vee — Staging site setup on Hostinger (Phase 2, step 6)

Work through this in order and tick the boxes. Stop at each **Checkpoint** and send
Stark what it asks for. Nothing here touches any other website on your plan.

> **The one mistake that breaks everything: the Git "Deploy directory".**
> hPanel's Git page deploys to `public_html` (the whole website) **by default**.
> Deploying our branch there replaces WordPress itself. In step **B5** you must click
> **Change** and choose `public_html/wp-content/themes/vee`, and check it again before
> you click **Deploy**.

Facts behind these steps: Hostinger's docs as of 1 December 2026. If a button is
named slightly differently on your screen, pick the closest one and mention it at the
next checkpoint. Background and decisions: `docs/ARCHITECTURE.md` §12.4 step 6.

**You need:** your hPanel login, a password manager (one new password), and about an
hour. Part B needs the deploy branch `deploy-staging` on GitHub, which exists after
you push this change (Stark gives the commands).

---

## Part A — Create the staging website (hPanel and wp-admin)

- [ ] **A1. Create the site.** hPanel → **Websites** → **Create site** (next to your
  hosting plan) → **Build on WordPress**.
  If it offers an AI builder, templates, a theme or extra plugins, choose the empty
  or **Skip** option each time. Our theme replaces whatever it adds.

- [ ] **A2. Domain:** choose **Use temporary domain**. Write down the address it gives
  (`something.hostingersite.com`). It is the staging address from now on.

- [ ] **A3. Datacenter** (*Where should we host your website?*): the one closest to
  Egypt that it offers (a European one).

- [ ] **A4. Login details.**
  - **Admin email:** your own address. Order emails on staging go only to you.
  - **Admin password:** click **Generate password** and save it in your password
    manager now.
  - Click **Edit** on **Site and admin details**. **Admin username:** anything except
    `admin` (for example `vee-owner`). Language: English.

  Finish. **You should see** a progress screen, then the site's dashboard. Opening the
  temporary address shows a default WordPress page.
  **Undo:** Websites → this site → delete it. Nothing else is affected.

- [ ] **A5. No site password.** Leave **Advanced → Password Protect Directories**
  empty. If you added `public_html` or `/` there, remove it.
  **Why:** a browser that has the password sends it with every request, and
  Hostinger's CDN then stops caching (we measured `x-hcdn-cache-status: BYPASS`), so
  staging would not behave like the real store. Staging stays private enough without
  one: Part C turns on "discourage search engines", puts a **STAGING** banner on every
  page, switches off every email to shoppers, and the store holds only test data.
  WooCommerce's "Coming soon" mode is no good either: it replaces the storefront for
  every guest.

- [ ] **A6. PHP version.** Site dashboard → **Advanced** → **PHP Configuration** →
  **PHP 8.3** → save. That is what the local site runs, so it is what we tested.
  If 8.3 isn't offered, don't pick anything; send Stark the list instead.

- [ ] **A7. Open wp-admin:** site dashboard → **WP Admin** (logs you in without the
  WordPress password). Go to **Plugins → Installed Plugins** and note every plugin
  listed. Hostinger adds some of its own. Leave them for now.

- [ ] **A8. Install WooCommerce.** Plugins → **Add New Plugin** → search `WooCommerce`
  → the one **by Automattic** → **Install Now** → **Activate**.
  If WooCommerce opens a setup wizard, skip or close it. The settings script in
  Part C does that work.

- [ ] **A9. Install Rank Math.** Plugins → Add New Plugin → search `Rank Math` →
  **Rank Math SEO** → **Install Now** → **Activate**.
  It opens its own welcome screen asking you to connect an account. **Don't
  connect.** Just go to **Dashboard**. The script records "skipped". Until that
  happens Rank Math prints no SEO tags at all (we found this on a fresh test site).

- [ ] **A10. Install Variation Swatches.** Plugins → Add New Plugin → search
  `Variation Swatches` → **Variation Swatches for WooCommerce**, the one **by
  CartFlows** → **Install Now** → **Activate**. Skip any onboarding it offers. Then
  WooCommerce → **Variation Swatches** → *Label position* → **Stacked** → Save
  (docs/SITE_SETTINGS.md → Product options and swatches).

### Checkpoint A — send Stark

1. The temporary address. Never send the passwords.
2. The plugin list from A7, plus anything that appeared since.
3. **WooCommerce → Status**: the values of **WP memory limit** and **PHP version**.

---

## Part B — Connect the GitHub deploy (wait until Stark confirms `deploy-staging` exists)

- [ ] **B1. Backup** (2 minutes; a habit worth starting on a site with nothing to
  lose). Site dashboard → **Files** → **Backups** → **Manual backups** →
  **Create backup** → **Continue**. If the card says **Locked**, skip this step.

- [ ] **B2. Connect GitHub.** Site dashboard → **Advanced** → **GIT** → **Connect with
  GitHub**. In GitHub's popup choose **Only select repositories** →
  `vee-frontend` → install/authorize.
  **Why only one repository:** the Hostinger app can read whatever you grant it.

- [ ] **B3. Repository:** pick `vee-frontend`. If it's missing, click **Refresh
  repositories**.

- [ ] **B4. Branch:** **`deploy-staging`**. Not `main`: `main` holds the source code,
  not the built storefront.

- [ ] **B5. Deploy directory:** click **Change** → `public_html/wp-content/themes/vee`.
  If the picker only offers folders that already exist: open **Files → File
  Manager** in another tab, go to `public_html/wp-content/themes`, create an
  **empty** folder named `vee`, then pick it here.
  **Read both fields again now:** branch `deploy-staging`, directory ends in
  `wp-content/themes/vee`.

- [ ] **B6. Deploy.** Click **Deploy** and watch the log until it says **Completed**.
  **You should see** (File Manager → `public_html/wp-content/themes/vee`): `dist`,
  `inc`, `vee-core`, `functions.php`, `index.php`, `style.css`.
  From now on every push to `main` redeploys automatically, about a minute after
  GitHub Actions turns green.
  **Undo:** GIT page → menu → **Disconnect from repository**, then delete the `vee`
  folder.

- [ ] **B7. Upload the Vee Core loader** (once per site; Git never manages this
  folder, because Hostinger keeps its own must-use plugins there).
  File Manager → `public_html/wp-content/`. If there is no `mu-plugins` folder,
  create it (**New → Folder**, name `mu-plugins`). Open it → **Upload** → **Upload
  files** → choose `C:\vee-frontend\wordpress\mu-plugins\vee-core-loader.php`.
  If your File Manager has a **Deploy** button showing pending changes, click it.
  **You should see** in wp-admin → **Plugins → Must-Use**: **Vee Core loader** (next to
  Hostinger's own), and no red "Vee Core is missing" notice anywhere in wp-admin.
  **If you see that red notice:** B6 didn't finish, or the folder isn't exactly
  `themes/vee`.

- [ ] **B8. Activate the theme.** wp-admin → **Appearance → Themes** → **Vee Shell**
  → **Activate**. Visiting the site may show WooCommerce's "coming soon" page or an
  empty store. Both are fixed in Part C.

### Checkpoint B — send Stark

"B done", and anything that didn't match a **You should see**.

---

## Part C — Apply the settings (Terminal, about 5 minutes)

One script applies every database setting the storefront needs
(`docs/SITE_SETTINGS.md`): Egypt/EGP/COD, the Greater Cairo zone at 80.00, URLs, pages,
titles, sitemap, "discourage search engines", and a test category and product. It
reports each line as `set` (changed now) or `ok` (already right). It was tested on a
fresh WordPress, which then passed the full `test:wp` suite, and on the local site,
where it found nothing to change.

- [ ] **C1. Open a terminal on the server.** File Manager → open `public_html` →
  **Terminal** in the toolbar. If it asks **Turn on SSH to use the terminal?**, click
  **Turn on SSH**.

- [ ] **C2. Go to the staging site's folder.** The terminal opens in your home
  folder, and every website on the plan has its own folder there:
  ```sh
  ls -d ~/domains/*/public_html
  cd ~/domains/<staging address>/public_html
  wp option get home
  ```
  **You should see** a list of site folders, then the **staging** address printed by
  the last command. If it prints any other site, `cd` again before going on.

- [ ] **C2b. Check WP-CLI works:**
  ```sh
  wp core version
  ```
  **You should see** a version number such as `7.1.5`.
  (The script also refuses to run on any site whose theme isn't Vee Shell.)

- [ ] **C3. Download the script into your home folder** (outside `public_html`, so
  it is never reachable from the web), then read what you are about to run:
  ```sh
  curl -fsSL -o ~/vee-site-settings.php https://raw.githubusercontent.com/Daniyyelll/vee-frontend/main/wordpress/setup/site-settings.php
  head -12 ~/vee-site-settings.php
  ```
  **You should see** the script's header comment starting with `Applies the database
  settings the storefront depends on`.

- [ ] **C4. Run it:**
  ```sh
  wp eval-file ~/vee-site-settings.php staging
  ```
  **You should see** about 28 lines starting with `set`, including
  `Staging banner (promo bar)` and `Customer emails off (…)`, then:
  ```
  Checks:
    Vee Core loaded (EG postcode optional): yes
    Active theme: vee
    WP_MEMORY_LIMIT: …, PHP memory_limit: …
  Success: Settings applied for staging.
  ```
  **If it prints nothing at all:** run it again. Rank Math redirects once right after
  activation, and WP-CLI then stops silently (we reproduced this).
  **If you see `Warning:` lines, or `NO` in Checks:** send the whole output to Stark.

- [ ] **C5. Run it a second time.** Every line now starts with `ok`. That shows
  everything saved.

- [ ] **C6. Look at it** (private window): the home page; `/collection`;
  `/products/lip-balm` (with its photo); `/collection/lip-care`. All four should show
  the Vee storefront.

### Checkpoint C — send Stark

The output of C4 (it contains no secrets), and whether the four pages in C6 looked
right.

---

## Part D — No page cache (hPanel and wp-admin)

We run **no** page cache (docs/SITE_SETTINGS.md → Caching): it saved about 0.1 s on the
first page of a visit and adds a place for stale or private pages to be served.

- [ ] **D1.** hPanel → site dashboard → **WordPress** overview → **LiteSpeed** toggle
  **off**. Leave **Object Cache** off, and **Advanced → Cache Manager → Automatic
  cache** off.
- [ ] **D2.** wp-admin → **Plugins**: if **LiteSpeed Cache** is listed, **Deactivate**,
  then **Delete**. Also **Delete** the deactivated **Hostinger AI** and **Hostinger
  Reach** (deactivated code still sits on the server).
- [ ] **D3.** hPanel → **WordPress** overview → **Flush Cache** (it also clears the CDN's
  copies of pages).

**You should see** (Stark checks from outside): store pages answer
`x-hcdn-cache-status: DYNAMIC` with no `x-litespeed-cache` header, and `test:wp` passes.

### Checkpoint D — send Stark

"D done". Next is step 7, the Phase 2 gate, together: `test:wp` against staging, one
COD order (its Customer IP shows what WordPress sees behind the CDN), the two-browser
cart check, and the memory limit.
