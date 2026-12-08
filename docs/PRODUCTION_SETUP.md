# Vee — Production site setup on Hostinger (Phase 3, step 4)

The real store at **https://veeglows.com**. Work through this in order and tick the
boxes. Stop at each **Checkpoint** and send Stark what it asks for.

The steps are the ones that built staging (`docs/STAGING_SETUP.md`, done
2026-12-06), with the production differences written out, so you never have to
translate "like staging, except…". Background: `docs/ARCHITECTURE.md` §12.5 and §12.6.

> **The one mistake that breaks everything: the Git "Deploy directory".**
> hPanel's Git page deploys to `public_html` (the whole website) **by default**.
> Deploying our branch there replaces WordPress itself. In step **B6** you must click
> **Change** and choose `public_html/wp-content/themes/vee`, and check it again before
> you click **Deploy**.

> **The store stays closed the whole time.** From step **B9** on, guests see only
> "Opening soon" (HTTP 503, not indexed); you, logged in, and anyone with the
> **preview link** see the store. It opens on launch day (step 7), not before.

**You need:** your hPanel login, a password manager (one new password, one preview
link), the `vee-frontend` folder on this PC, and about an hour and a half. Hostinger
labels change now and then: if a button is named slightly differently, pick the
closest one and mention it at the next checkpoint.

**Before you start:** the domain is verified (the email link was clicked), and
staging passed `test:wp` with the latest `main` (§12.6 step 0). Production deploys
the same `main` build, so it gets exactly what staging was tested with.

---

## Part A — Create the production website (hPanel and wp-admin)

- [ ] **A1. Create the site.** hPanel → **Websites** → **Create site** (next to your
  hosting plan) → **Build on WordPress**.
  If it offers an AI builder, templates, a theme or extra plugins, choose the empty
  or **Skip** option each time. Our theme replaces whatever it adds.

- [ ] **A2. Domain: `veeglows.com`**, the domain you registered. It may be offered as
  **Use an existing domain** or listed under your domains. **Not** a temporary
  domain, and **not** `www.veeglows.com`: the store lives on the bare domain
  (`https://veeglows.com`), and `www` is sent there (Part E).

- [ ] **A3. Datacenter:** the same one as staging (the one closest to Egypt it offers).

- [ ] **A4. Login details.**
  - **Admin email:** your own address for now. Order notifications go there; step 5
    moves the store's email to an address on `veeglows.com`.
  - **Admin password:** **Generate password**, save it in your password manager now.
    Not the staging password.
  - **Edit** on **Site and admin details** → **Admin username:** anything except
    `admin`. Language: English.

  Finish. **You should see** a progress screen, then the site's dashboard.
  **Undo:** Websites → this site → delete it. The domain stays yours.

- [ ] **A5. Keep it out of search until it is ours.** wp-admin (site dashboard →
  **WP Admin**) → **Settings → Reading** → tick **Discourage search engines** → Save.
  Until B9 the domain shows a default WordPress page; this keeps that out of Google.
  Part C turns indexing back on, once the holding page answers instead.

- [ ] **A6. No site password.** Leave **Advanced → Password Protect Directories**
  empty (same reason as staging: the CDN stops caching for a browser that has it).

- [ ] **A7. PHP version.** Site dashboard → **Advanced** → **PHP Configuration** →
  **PHP 8.3** → save. If 8.3 isn't offered, don't pick anything; send Stark the list.

- [ ] **A8. Note the plugins.** wp-admin → **Plugins → Installed Plugins**: write
  down every plugin listed. Leave them for now (Part D removes some).

- [ ] **A9. Install WooCommerce.** Plugins → **Add New Plugin** → `WooCommerce` →
  the one **by Automattic** → **Install Now** → **Activate**. Skip or close its setup
  wizard: the script in Part C does that work.

- [ ] **A10. Install Rank Math.** Plugins → Add New Plugin → `Rank Math` → **Rank
  Math SEO** → **Install Now** → **Activate**. On its welcome screen **don't
  connect an account**; go to **Dashboard**.

- [ ] **A11. Install Variation Swatches.** Plugins → Add New Plugin → `Variation
  Swatches` → **Variation Swatches for WooCommerce** **by CartFlows** → **Install
  Now** → **Activate**. Skip its onboarding. Then WooCommerce → **Variation
  Swatches** → *Label position* → **Stacked** → Save.

### Checkpoint A — send Stark

1. "A done" and the plugin list from A8, plus anything that appeared since.
2. **WooCommerce → Status**: **WP memory limit** and **PHP version**.

Never send passwords.

---

## Part B — Deploy the store, closed (GitHub and hPanel)

- [ ] **B1. Build the production branch.** GitHub → `vee-frontend` → **Actions** →
  **Deploy** → **Run workflow** → Branch **`main`**, *Where to deploy*
  **`production`** → **Run workflow**. Wait until it turns green (about 2 minutes).
  **You should see** a new branch **`deploy-production`** in the repository's branch
  list. It only changes when you run this workflow by hand again: pushes to `main`
  update staging, never production.

- [ ] **B2. Backup.** Site dashboard → **Files** → **Backups** → **Manual backups** →
  **Create backup** → **Continue** (skip if **Locked**).

- [ ] **B3. Connect GitHub.** Site dashboard → **Advanced** → **GIT** → **Connect with
  GitHub**. If GitHub asks, grant **Only select repositories** → `vee-frontend`
  (already granted for staging: nothing to change).

- [ ] **B4. Repository:** `vee-frontend` (**Refresh repositories** if it's missing).

- [ ] **B5. Branch:** **`deploy-production`**. Not `main`, not `deploy-staging`.

- [ ] **B6. Deploy directory:** **Change** → `public_html/wp-content/themes/vee`. If the
  picker only offers existing folders: File Manager → `public_html/wp-content/themes`
  → create an **empty** folder `vee`, then pick it.
  **Read both fields again now:** branch `deploy-production`, directory ends in
  `wp-content/themes/vee`.

- [ ] **B7. Deploy** and watch the log until **Completed**.
  **You should see** (File Manager → `public_html/wp-content/themes/vee`): `dist`,
  `inc`, `vee-core`, `functions.php`, `index.php`, `style.css`.
  **Undo:** GIT page → menu → **Disconnect from repository**, delete the `vee` folder.

- [ ] **B8. Upload the Vee Core loader.** File Manager → `public_html/wp-content/` →
  `mu-plugins` (create the folder if missing) → **Upload** →
  `C:\vee-frontend\wordpress\mu-plugins\vee-core-loader.php`. If File Manager shows a
  **Deploy** button with pending changes, click it.
  **You should see** in wp-admin → **Plugins → Must-Use**: **Vee Core loader**, and no
  red "Vee Core is missing" notice anywhere in wp-admin.

- [ ] **B9. Activate the theme and close the store, back to back.**
  1. wp-admin → **Appearance → Themes** → **Vee Shell** → **Activate**.
  2. Straight away: **Appearance → Customize** → **Vee opening soon** → tick **Show
     the holding page** → **Publish**.

  **You should see** in a private window: `https://veeglows.com` shows "Opening
  soon". (The headline and text are the defaults; you can edit them in the same
  Customize section any time.)

### Checkpoint B — send Stark

"B done", and anything that didn't match a **You should see**. Stark then checks the
site from outside (holding page, HTTP 503, noindex, no store data in the page).

---

## Part C — Apply the settings (Terminal, about 5 minutes)

The same script as staging, run with **`production`**. Compared with staging it:
leaves the site **indexable** (the holding page answers crawlers with 503 + noindex,
so nothing is indexed before launch), adds **no** test category or product, adds **no**
STAGING banner, leaves **customer emails on**, keeps the holding page **on** (it
switches it on itself if B9 was skipped; it never closes a store), and creates the
policy pages: **Delivery** and **Returns** published, **Terms** and **Privacy policy**
as drafts (owner's decision, 2026-12-08: the store links only published pages).

- [ ] **C1. Open a terminal on the server.** File Manager → `public_html` →
  **Terminal** (turn on SSH if asked).

- [ ] **C2. Go to the production site's folder:**
  ```sh
  ls -d ~/domains/*/public_html
  cd ~/domains/veeglows.com/public_html
  wp option get home
  ```
  **You should see** `https://veeglows.com` printed last. If it prints the staging
  address or anything else, stop: you are in the wrong folder.

- [ ] **C3. Download the script** (into your home folder, never `public_html`):
  ```sh
  curl -fsSL -o ~/vee-site-settings.php https://raw.githubusercontent.com/Daniyyelll/vee-frontend/main/wordpress/setup/site-settings.php
  head -12 ~/vee-site-settings.php
  ```
  **You should see** the header comment starting with `Applies the database settings
  the storefront depends on`.

- [ ] **C4. Run it:**
  ```sh
  wp eval-file ~/vee-site-settings.php production
  ```
  **You should see** lines starting with `set` or `ok`, including
  `Holding page ON`, `Policy page /delivery created from the draft (published)`,
  `Policy page /terms created from the draft (as a draft: …)`, and **no**
  `Staging banner` or `Customer emails off` line; then `Checks:` with
  `Vee Core loaded (EG postcode optional): yes`, `Active theme: vee`, a
  `Holding page: ON. Preview link: https://veeglows.com/?vee-preview=…` line, and
  `Success: Settings applied for production.`
  **If it prints nothing at all:** run it again (Rank Math's one-time redirect).
  **If you see `Warning:` lines, or `NO` in Checks:** send the output to Stark.

- [ ] **C5. Save the preview link** from that output in your password manager. It
  opens the closed store for 30 days on any browser that uses it, so treat it like a
  password: share it only with people who should see the store before launch.
  (Changing it later: Customize → Vee opening soon.)

- [ ] **C6. Run it a second time.** Every line now starts with `ok`.

- [ ] **C7. Look at it.** In a private window: `https://veeglows.com`,
  `/collection` and `/returns`: the first two show "Opening soon", `/returns` shows
  the Returns page alone (Vee wordmark at the top, Delivery and Returns links at the
  bottom). Then open the **preview link** in that window: the store appears (empty
  until step 6) with Delivery and Returns in the footer.

### Checkpoint C — send Stark

The output of C4 **with the preview-link line removed**, and whether C7 looked right.

---

## Part D — No page cache, fewer plugins (hPanel and wp-admin)

- [ ] **D1.** hPanel → site dashboard → **WordPress** overview → **LiteSpeed** toggle
  **off**. **Object Cache** off; **Advanced → Cache Manager → Automatic cache** off.
- [ ] **D2.** If that overview shows **Maintenance mode** on, turn it **off**: the
  holding page is the "closed" sign, and Hostinger's maintenance page would hide it
  (and the preview link).
- [ ] **D3.** wp-admin → **Plugins**: **Deactivate** then **Delete** **LiteSpeed
  Cache**, **Hostinger AI** and **Hostinger Reach** if listed. Keep **Hostinger
  Tools** and **Hostinger Hub** (docs/SITE_SETTINGS.md → Hostinger plugins).
- [ ] **D4.** hPanel → **WordPress** overview → **Flush Cache**.

### Checkpoint D — send Stark

"D done".

---

## Part E — Secure address: HTTPS, one host (hPanel)

- [ ] **E1. SSL.** hPanel → **Websites** → `veeglows.com` → **Security → SSL**: the
  certificate shows **Active**. If it shows *installing* or *pending*, wait (up to a
  few hours for a new domain) and look again. Turn on **Force HTTPS** if the page
  offers it.

- [ ] **E2. One address.** wp-admin → **Settings → General**: **WordPress Address**
  and **Site Address** both exactly `https://veeglows.com` (https, no `www`, no
  trailing slash). Change only if different, then Save (you may have to log in again).

### Checkpoint E — send Stark

"E done". Stark checks from outside: `http://veeglows.com`, `http://www.veeglows.com`
and `https://www.veeglows.com` each answer **one** 301 straight to
`https://veeglows.com/`; the certificate is valid for both names; pages answer
`x-hcdn-cache-status: DYNAMIC`; the REST API answers guests `503`.

Then you run the holding-page tests against production on this PC (the preview link's
key is the part after `vee-preview=`; it stays on your PC):
```sh
cd C:/vee-frontend
VEE_WP_URL=https://veeglows.com VEE_PREVIEW_KEY=<key> node --test wordpress/tests/holding.test.mjs
```
**You should see** `fail 0`. Send Stark the last lines (`ℹ tests … ℹ fail …`).
The full `npm run test:wp` needs a catalog and the placeholders filled in, so it
runs at step 6, not now.

---

## Afterwards

- **Updating production** later: GitHub → Actions → Deploy → Run workflow → `main`,
  `production`. Hostinger pulls `deploy-production` by itself within about a minute.
  Staging first, always: push to `main`, check staging, then run this.
- **Next steps** (§12.6): step 5 order email (a mailbox on `veeglows.com`, SMTP,
  SPF/DKIM/DMARC), step 6 the real catalog and the `[PLACEHOLDERS]` in Delivery and
  Returns, step 7 launch.
