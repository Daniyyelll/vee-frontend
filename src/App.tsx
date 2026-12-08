import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronRight,
  Menu,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  UserRound,
  X,
} from "lucide-react";
import { useCatalog } from "./catalog/useCatalog";
import { useSession } from "./auth/Session";
import { accountsEnabled } from "./features";
import { formatPrice, storeApi } from "./api/store";
import {
  fallbackLandingImages,
  landingImagesFromBoot,
  landingImageUrl,
} from "./api/landing";
import type { LandingImage, LandingSlot } from "./api/landing";
import type { CheckoutOrder, Product } from "./api/store";
import {
  bagKey,
  bagProduct,
  hasOptions,
  parseBagKey,
  variantLabel,
} from "./api/variants";
import type { Choices } from "./api/variants";
import { CheckoutPage, OrderConfirmation } from "./checkout/CheckoutPage";
import { saveReceipt } from "./checkout/receipt";
import CollectionPage from "./collection/CollectionPage";
import AccountPanel from "./components/AccountPanel";
import MobileNavigation from "./components/MobileNavigation";
import ProductCard from "./components/ProductCard";
import ProductImage from "./components/ProductImage";
import QuantityInput from "./components/QuantityInput";
import { navigateTo } from "./navigation";
import ProfilePage from "./profile/ProfilePage";
import ProductPage from "./product/ProductPage";
import NotFoundPage from "./components/NotFoundPage";
import PolicyLinks from "./components/PolicyLinks";
import ContentPage from "./content/ContentPage";
import { bootPromo } from "./boot";
import {
  categorySlugFromPath,
  contentPageFromPath,
  isStorefrontPath,
  productSlugFromPath,
} from "./routes";

function App() {
  const [path, setPath] = useState(window.location.pathname);
  const [hasPromo] = useState(() => bootPromo() !== null);
  // Chosen in wp-admin and embedded in the page (boot JSON); fixed for the visit.
  const [landingImages] = useState<Record<LandingSlot, LandingImage>>(
    landingImagesFromBoot,
  );
  const [failedLandingImages, setFailedLandingImages] = useState<
    Record<LandingSlot, boolean>
  >({ hero: false, ritual: false });
  const heroImage = failedLandingImages.hero
    ? fallbackLandingImages.hero
    : landingImages.hero;
  const ritualImage = failedLandingImages.ritual
    ? fallbackLandingImages.ritual
    : landingImages.ritual;
  const [placedOrder, setPlacedOrder] = useState<CheckoutOrder | null>(null);
  const { products, categories, loading, error, retry } = useCatalog();
  const session = useSession();
  const [category, setCategory] = useState<string>("All");
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const [headerVisible, setHeaderVisible] = useState(true);
  const [panel, setPanel] = useState<"bag" | "account" | null>(
    window.location.pathname === "/reset-password" ? "account" : null,
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [bag, setBag] = useState<Record<string, number>>(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem("vee-bag") ??
          sessionStorage.getItem("vee-bag") ??
          "{}",
      );
      if (!saved || typeof saved !== "object" || Array.isArray(saved))
        return {};
      const valid: Record<string, number> = {};
      for (const [id, quantity] of Object.entries(saved)) {
        // Bag keys: WooCommerce product or variation IDs as strings (§6), with
        // a variation's "Any" choices (src/api/variants.ts). UUIDs saved by
        // the old backend no longer name a product, so drop them.
        if (
          parseBagKey(id) &&
          typeof quantity === "number" &&
          Number.isInteger(quantity) &&
          quantity > 0 &&
          quantity <= 100
        )
          valid[id] = quantity;
      }
      return valid;
    } catch {
      return {};
    }
  });
  const [notice, setNotice] = useState("");
  const [pageProduct, setPageProduct] = useState<Product | null>(null);
  // Variations the visitor has met (added, or restored with the bag): the
  // catalog lists only their products.
  const [variants, setVariants] = useState<Map<string, Product>>(
    () => new Map(),
  );
  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const productSlug = productSlugFromPath(path);
  const bagCount = Object.values(bag).reduce((sum, qty) => sum + qty, 0);
  const productsById = new Map(
    products.map((product) => [product.id, product]),
  );
  if (pageProduct) productsById.set(pageProduct.id, pageProduct);
  for (const [id, variant] of variants) productsById.set(id, variant);
  const bagLines = Object.keys(bag).flatMap((key) => {
    const product = bagProduct(key, productsById);
    if (!product) return [];
    const any = parseBagKey(key)?.any ?? {};
    return [{ key, product, options: variantLabel(product, any) }];
  });
  const subtotalCurrency = bagLines[0]?.product.currency;
  const bagSubtotal =
    subtotalCurrency &&
    bagLines.length === Object.keys(bag).length &&
    bagLines.every(
      ({ product }) =>
        product.currency === subtotalCurrency &&
        Number.isFinite(Number(product.price)) &&
        Number(product.price) >= 0,
    )
      ? formatPrice({
          price: (
            bagLines.reduce(
              (sum, { key, product }) =>
                sum + Math.round(Number(product.price) * 100) * bag[key],
              0,
            ) / 100
          ).toFixed(2),
          currency: subtotalCurrency,
        })
      : null;
  const filtered = products.filter(
    (product) => category === "All" || product.categoryId === category,
  );
  const results = products.filter((product) =>
    `${product.productName} ${categories.find((item) => item.id === product.categoryId)?.categoryName ?? ""}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );

  useEffect(() => {
    const updatePath = () => setPath(window.location.pathname);
    window.addEventListener("popstate", updatePath);
    return () => window.removeEventListener("popstate", updatePath);
  }, []);

  useEffect(() => {
    if (!productSlug) setPageProduct(null);
  }, [productSlug]);

  useEffect(() => {
    let previousY = window.scrollY;
    let direction = 0;
    let distance = 0;
    const onScroll = () => {
      const nextY = window.scrollY;
      const delta = nextY - previousY;
      previousY = nextY;
      if (nextY < 100 || menuOpen) {
        setHeaderVisible(true);
        distance = 0;
        return;
      }
      const nextDirection = Math.sign(delta);
      if (!nextDirection) return;
      if (nextDirection !== direction) distance = 0;
      direction = nextDirection;
      distance += Math.abs(delta);
      if (distance > 12) setHeaderVisible(direction < 0);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [menuOpen]);

  useEffect(() => {
    if (path !== "/" || !window.location.hash) return;
    const id = window.location.hash.slice(1);
    const frame = window.requestAnimationFrame(() =>
      document.getElementById(id)?.scrollIntoView(),
    );
    return () => window.cancelAnimationFrame(frame);
  }, [path]);

  // A bag restored from storage may hold variations the catalog does not list:
  // load them once the catalog is in.
  const unknownBagIds = loading
    ? ""
    : [
        ...new Set(
          Object.keys(bag)
            .map((key) => parseBagKey(key)?.id)
            .filter(
              (id): id is string =>
                !!id &&
                !products.some((product) => product.id === id) &&
                !variants.has(id),
            ),
        ),
      ].join(",");
  useEffect(() => {
    if (!unknownBagIds) return;
    const controller = new AbortController();
    storeApi
      .variationsById(unknownBagIds.split(","), controller.signal)
      .then((list) => {
        if (controller.signal.aborted || !list.length) return;
        setVariants((current) => {
          const next = new Map(current);
          for (const item of list) next.set(item.id, item);
          return next;
        });
      })
      .catch(() => {
        // The bag shows what it can; checkout asks the server again.
      });
    return () => controller.abort();
  }, [unknownBagIds]);

  useEffect(() => {
    try {
      localStorage.setItem("vee-bag", JSON.stringify(bag));
      sessionStorage.removeItem("vee-bag");
    } catch {
      // Keep the bag usable in memory if browser storage is unavailable.
    }
  }, [bag]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (panel) {
      if (!dialog?.open)
        triggerRef.current = document.activeElement as HTMLElement;
      const wantsModal = panel !== "bag";
      if (dialog?.open && dialog.matches(":modal") !== wantsModal)
        dialog.close();
      if (!dialog?.open) {
        if (wantsModal) dialog?.showModal();
        else dialog?.show();
      }
      dialog?.querySelector<HTMLElement>("[data-dialog-autofocus]")?.focus();
      document.body.style.overflow = wantsModal ? "hidden" : "";
    } else {
      dialog?.close();
      document.body.style.overflow = "";
      triggerRef.current?.focus();
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [panel]);

  useEffect(() => {
    if (panel !== "bag") return;
    const closeBag = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (
        dialogRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      )
        return;
      setPanel(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPanel(null);
    };
    document.addEventListener("pointerdown", closeBag);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeBag);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [panel]);

  function closeDialog() {
    setPanel(null);
  }
  function closeSearch() {
    setSearchOpen(false);
    setQuery("");
  }
  /** A simple product, or a variation with its "Any" choices. */
  function addToBag(product: Product, any: Choices = {}) {
    // A variable product is bought as one of its variations: choose first.
    if (hasOptions(product)) {
      const path = `/products/${encodeURIComponent(product.productSlug)}`;
      window.history.pushState({}, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
      window.scrollTo(0, 0);
      return;
    }
    if (product.stockQuantity === 0) return;
    const key = bagKey(product.id, any);
    if (product.parentId) {
      setVariants((current) => new Map(current).set(product.id, product));
    }
    setBag((current) => ({
      ...current,
      [key]: Math.min(product.stockQuantity, (current[key] ?? 0) + 1),
    }));
    const options = variantLabel(product, any);
    setNotice(
      `${product.productName}${options ? ` (${options})` : ""} added to your bag`,
    );
    setPanel("bag");
  }
  function changeQuantity(id: string, delta: number) {
    setBag((current) => {
      const next = {
        ...current,
        [id]: Math.max(
          0,
          Math.min(
            bagProduct(id, productsById)?.stockQuantity ?? 0,
            (current[id] ?? 0) + delta,
          ),
        ),
      };
      if (!next[id]) delete next[id];
      return next;
    });
  }
  function setQuantity(id: string, quantity: number) {
    setBag((current) => ({ ...current, [id]: quantity }));
  }
  function goToCollection() {
    window.history.pushState({}, "", "/collection");
    window.dispatchEvent(new PopStateEvent("popstate"));
    window.scrollTo(0, 0);
  }

  if (path === "/checkout") {
    return (
      <CheckoutPage
        bag={bag}
        setBag={setBag}
        products={[...products, ...variants.values()]}
        onPlaced={(order) => {
          saveReceipt(order);
          setPlacedOrder(order);
          setBag({});
          window.history.pushState({}, "", "/order-confirmation");
          window.dispatchEvent(new PopStateEvent("popstate"));
          window.scrollTo(0, 0);
        }}
      />
    );
  }
  if (path === "/profile" && accountsEnabled()) {
    return <ProfilePage />;
  }
  if (path === "/order-confirmation") {
    return <OrderConfirmation order={placedOrder} />;
  }

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      {/* One bar at a time: a promo from wp-admin (PromoBar) replaces the ribbon. */}
      {!hasPromo && <div className="preview-ribbon">The Vee collection.</div>}
      <header
        className={`site-header ${headerVisible ? "" : "header-hidden"} ${
          menuOpen ? "menu-open" : ""
        } ${searchOpen ? "search-open" : ""}`}
        onFocusCapture={() => setHeaderVisible(true)}
      >
        <nav aria-label="Main navigation" className="desktop-nav">
          <a
            href="/collection"
            aria-current={path === "/collection" ? "page" : undefined}
            onClick={(event) => navigateTo(event, "/collection")}
          >
            The collection
          </a>
          <a
            href={path === "/" ? "#philosophy" : "/#philosophy"}
            onClick={(event) => {
              if (path !== "/") navigateTo(event, "/#philosophy");
            }}
          >
            Our world
          </a>
          {session.user && (
            <a
              href="/profile"
              onClick={(event) => navigateTo(event, "/profile")}
            >
              Your profile
            </a>
          )}
        </nav>
        <button
          className="icon-button mobile-menu"
          aria-label="Open navigation"
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          {menuOpen ? <X /> : <Menu />}
        </button>
        <a
          href="/"
          className="wordmark"
          aria-label="Vee home"
          onClick={(event) => navigateTo(event, "/")}
        >
          Vee
        </a>
        <div className="header-tools">
          {session.user ? (
            <a
              className="icon-button"
              href="/profile"
              aria-label="Your profile"
              onClick={(event) => navigateTo(event, "/profile")}
            >
              <UserRound size={19} />
            </a>
          ) : (
            accountsEnabled() && (
              <button
                className="icon-button"
                aria-label="Sign in or create an account"
                onClick={() => setPanel("account")}
              >
                <UserRound size={19} />
              </button>
            )
          )}
          <button
            className="icon-button"
            aria-label="Search the collection"
            aria-expanded={searchOpen}
            aria-controls="header-search"
            onClick={() => {
              if (searchOpen) {
                searchInputRef.current?.focus();
                return;
              }
              setSearchOpen(true);
              setHeaderVisible(true);
            }}
          >
            <Search size={19} />
          </button>
          <button
            className="bag-button"
            aria-label={`${panel === "bag" ? "Close" : "Open"} bag, ${bagCount} items`}
            aria-expanded={panel === "bag"}
            aria-controls="store-dialog"
            onClick={() => setPanel(panel === "bag" ? null : "bag")}
          >
            <ShoppingBag size={19} />
            <span className="bag-label">Bag</span>
            <span className="bag-count">{bagCount}</span>
          </button>
        </div>
        {searchOpen && (
          <form
            id="header-search"
            className="header-search"
            role="search"
            onSubmit={(event) => event.preventDefault()}
          >
            <label className="visually-hidden" htmlFor="collection-search">
              Search the collection
            </label>
            <Search size={18} aria-hidden="true" />
            <input
              id="collection-search"
              ref={searchInputRef}
              placeholder="Search products or categories"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button
              className="icon-button"
              type="button"
              aria-label="Close collection search"
              onClick={closeSearch}
            >
              <X size={19} />
            </button>
            {query.trim() && (
              <div className="header-search-results" aria-live="polite">
                {loading ? (
                  <p>Loading the collection…</p>
                ) : error ? (
                  <p>{error}</p>
                ) : results.length ? (
                  results.map((product) => (
                    <a
                      href={`/products/${encodeURIComponent(product.productSlug)}`}
                      key={product.id}
                      onClick={(event) => {
                        closeSearch();
                        navigateTo(
                          event,
                          `/products/${encodeURIComponent(product.productSlug)}`,
                        );
                      }}
                    >
                      <span>
                        {product.productName}
                        <small>
                          {categories.find(
                            (item) => item.id === product.categoryId,
                          )?.categoryName ?? "Collection"}{" "}
                          · {formatPrice(product)}
                        </small>
                      </span>
                      <ChevronRight size={17} />
                    </a>
                  ))
                ) : (
                  <p>No products found for “{query}”.</p>
                )}
              </div>
            )}
          </form>
        )}
      </header>
      <MobileNavigation open={menuOpen} onClose={closeMenu}>
        <a
          href="/collection"
          onClick={(event) => navigateTo(event, "/collection")}
        >
          The collection <ArrowRight />
        </a>
        <a
          href={path === "/" ? "#philosophy" : "/#philosophy"}
          onClick={(event) => {
            if (path !== "/") navigateTo(event, "/#philosophy");
          }}
        >
          Our world <ArrowRight />
        </a>
        {session.user && (
          <a href="/profile" onClick={(event) => navigateTo(event, "/profile")}>
            Your profile <ArrowRight />
          </a>
        )}
      </MobileNavigation>

      {productSlug ? (
        <ProductPage
          slug={productSlug}
          categories={categories}
          onAdd={addToBag}
          onSignIn={() => setPanel("account")}
          onLoaded={setPageProduct}
        />
      ) : path === "/collection" || categorySlugFromPath(path) ? (
        <CollectionPage
          categories={categories}
          products={products}
          loading={loading}
          error={error}
          retry={retry}
          bag={bag}
          onAdd={addToBag}
        />
      ) : contentPageFromPath(path) ? (
        <ContentPage slug={contentPageFromPath(path)!} />
      ) : !isStorefrontPath(path) ? (
        <NotFoundPage />
      ) : (
        <main id="main">
          <section className="hero" aria-labelledby="hero-title">
            <div className="hero-copy">
              <div className="hero-copy-inner">
                <h1 id="hero-title">
                  A moment,
                  <br />
                  just <em>for you.</em>
                </h1>
                <p>
                  Explore Vee cosmetics, see the product details, and choose
                  what belongs in your bag.
                </p>
                <a
                  className="solid-link"
                  href="/collection"
                  onClick={(event) => navigateTo(event, "/collection")}
                >
                  Explore the collection <ArrowRight size={18} />
                </a>
              </div>
            </div>
            <figure className="hero-image">
              <img
                src={
                  landingImageUrl(heroImage.imageUrl) ??
                  fallbackLandingImages.hero.imageUrl
                }
                srcSet={
                  heroImage.srcSet ??
                  `${landingImageUrl(heroImage.smallImageUrl) ?? fallbackLandingImages.hero.smallImageUrl} 640w, ${landingImageUrl(heroImage.imageUrl) ?? fallbackLandingImages.hero.imageUrl} 1024w`
                }
                style={{
                  objectPosition: `${heroImage.focalX}% ${heroImage.focalY}%`,
                }}
                onError={() => {
                  if (!failedLandingImages.hero)
                    setFailedLandingImages((current) => ({
                      ...current,
                      hero: true,
                    }));
                }}
                sizes="(max-width: 700px) 100vw, 53vw"
                alt={heroImage.altText}
                fetchPriority="high"
                width="1024"
                height="1280"
              />
              {heroImage.caption && (
                <figcaption>{heroImage.caption}</figcaption>
              )}
            </figure>
          </section>

          <section
            className="collection section-wrap"
            id="collection"
            aria-labelledby="collection-title"
          >
            <div className="section-heading">
              <div>
                <h2 id="collection-title">
                  Your everyday, <em>elevated.</em>
                </h2>
                <p>Discover the Vee collection.</p>
              </div>
              <div
                className="category-filters"
                role="group"
                aria-label="Filter collection"
              >
                {[{ id: "All", categoryName: "All" }, ...categories].map(
                  (item) => (
                    <button
                      key={item.id}
                      aria-pressed={category === item.id}
                      className={category === item.id ? "active" : ""}
                      onClick={() => setCategory(item.id)}
                    >
                      {item.categoryName}
                    </button>
                  ),
                )}
              </div>
            </div>
            {loading ? (
              <div className="catalog-loading" role="status">
                Loading the collection…
              </div>
            ) : error ? (
              <div className="request-error" role="alert">
                <h3>A momentary pause.</h3>
                <p>{error}</p>
                <button className="text-link" onClick={retry}>
                  Try again <ArrowRight size={16} />
                </button>
              </div>
            ) : filtered.length === 0 ? (
              <div className="catalog-empty">
                <h3>
                  {products.length
                    ? "Nothing in this category yet."
                    : "The collection is taking shape."}
                </h3>
                <p>
                  {products.length
                    ? "Explore another category to find your moment."
                    : "Please return soon to discover new arrivals."}
                </p>
                <button
                  className="text-link"
                  onClick={() => {
                    setCategory("All");
                    retry();
                  }}
                >
                  Refresh the collection <ArrowRight size={16} />
                </button>
              </div>
            ) : null}
            <div
              className="product-grid"
              aria-live="polite"
              aria-busy={loading}
            >
              {!loading &&
                !error &&
                filtered.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    bagQuantity={bag[product.id] ?? 0}
                    onAdd={addToBag}
                  />
                ))}
            </div>
            <p className="collection-note">
              Products, prices, and availability come from the store. Final
              totals are confirmed at checkout.
            </p>
          </section>

          <section
            className="ritual"
            id="philosophy"
            aria-labelledby="ritual-title"
          >
            <figure className="ritual-image">
              <img
                src={
                  landingImageUrl(ritualImage.imageUrl) ??
                  fallbackLandingImages.ritual.imageUrl
                }
                srcSet={
                  ritualImage.srcSet ??
                  `${landingImageUrl(ritualImage.smallImageUrl) ?? fallbackLandingImages.ritual.smallImageUrl} 640w, ${landingImageUrl(ritualImage.imageUrl) ?? fallbackLandingImages.ritual.imageUrl} 1024w`
                }
                style={{
                  objectPosition: `${ritualImage.focalX}% ${ritualImage.focalY}%`,
                }}
                onError={() => {
                  if (!failedLandingImages.ritual)
                    setFailedLandingImages((current) => ({
                      ...current,
                      ritual: true,
                    }));
                }}
                sizes="(max-width: 700px) 100vw, 48vw"
                alt={ritualImage.altText}
                loading="lazy"
                width="1024"
                height="1280"
              />
              {ritualImage.caption && (
                <figcaption>{ritualImage.caption}</figcaption>
              )}
            </figure>
            <div className="ritual-copy">
              <h2 id="ritual-title">
                The luxury
                <br />
                of <em>being irresistible</em>
              </h2>
              <p>
                A touch of elegance. A hint of allure.
                <br />A beauty that's impossible to ignore.
              </p>
              <p>
                At Vee, every ritual is an invitation to embrace your
                femininity, awaken your confidence, <br /> and feel effortlessly
                beautiful, undeniably captivating, and unapologetically you.
              </p>
            </div>
          </section>

          <section
            className="newsletter section-wrap"
            aria-labelledby="newsletter-title"
          >
            <div>
              <h2 id="newsletter-title">
                A little Vee,
                <br />
                <em>in your inbox.</em>
              </h2>
              <p>Newsletter sign-up is coming soon.</p>
            </div>
            <div className="newsletter-preview">
              <strong>Coming soon</strong>
              <p>Newsletter is coming soon.</p>
            </div>
          </section>
        </main>
      )}

      <footer className="site-footer">
        <div className="footer-top">
          <a
            href="/"
            className="wordmark"
            aria-label="Vee home"
            onClick={(event) => navigateTo(event, "/")}
          >
            Vee
          </a>
          <p>A moment, just for you.</p>
          <nav aria-label="Footer navigation">
            <a
              href="/collection"
              onClick={(event) => navigateTo(event, "/collection")}
            >
              The collection
            </a>
            <a
              href={path === "/" ? "#philosophy" : "/#philosophy"}
              onClick={(event) => {
                if (path !== "/") navigateTo(event, "/#philosophy");
              }}
            >
              Our world
            </a>
            <a
              href={path === "/" ? "#newsletter-title" : "/#newsletter-title"}
              onClick={(event) => {
                if (path !== "/") navigateTo(event, "/#newsletter-title");
              }}
            >
              Stay in touch
            </a>
          </nav>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Vee</span>
          <PolicyLinks className="policy-links" />
          <a href="#main">
            Back to top <ArrowRight size={13} className="up-arrow" />
          </a>
        </div>
      </footer>

      <div
        className={`toast ${notice ? "visible" : ""}`}
        role="status"
        aria-live="polite"
      >
        {notice && (
          <>
            <Check size={17} />
            <span>{notice}</span>
          </>
        )}
      </div>
      <dialog
        id="store-dialog"
        ref={dialogRef}
        className={`store-dialog ${panel === "bag" ? "bag-dialog" : ""}`}
        onCancel={closeDialog}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeDialog();
        }}
        aria-labelledby="dialog-title"
      >
        <div className="dialog-shell">
          <button
            className="icon-button dialog-close"
            onClick={closeDialog}
            aria-label="Close panel"
            data-dialog-autofocus={panel === "bag" || undefined}
          >
            <X size={22} />
          </button>
          {panel === "bag" && (
            <div className="bag-drawer-content">
              <div className="bag-drawer-header">
                <h2 id="dialog-title">Your quiet collection.</h2>
                <p className="dialog-description">
                  Your bag · {bagCount} {bagCount === 1 ? "item" : "items"}
                </p>
              </div>
              {bagCount ? (
                <>
                  <div className="bag-items">
                    {bagLines.map(({ key, product, options }) => (
                      <div className="bag-item" key={key}>
                        <ProductImage
                          src={product.imageUrl}
                          alt={product.productName}
                        />
                        <div>
                          <h3>{product.productName}</h3>
                          {options && (
                            <p className="bag-item-options">{options}</p>
                          )}
                          <p>{formatPrice(product)}</p>
                          <div className="quantity">
                            <button
                              className="icon-button"
                              aria-label={`Decrease ${product.productName}${options ? ` (${options})` : ""} quantity`}
                              onClick={() => changeQuantity(key, -1)}
                            >
                              <Minus size={15} />
                            </button>
                            <QuantityInput
                              productName={
                                options
                                  ? `${product.productName} (${options})`
                                  : product.productName
                              }
                              quantity={bag[key]}
                              max={Math.min(100, product.stockQuantity)}
                              onCommit={(quantity) =>
                                setQuantity(key, quantity)
                              }
                            />
                            <button
                              className="icon-button"
                              aria-label={`Increase ${product.productName}${options ? ` (${options})` : ""} quantity`}
                              onClick={() => changeQuantity(key, 1)}
                            >
                              <Plus size={15} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="bag-drawer-footer">
                    <div className="bag-subtotal" aria-live="polite">
                      <span>Estimated items subtotal</span>
                      <strong>{bagSubtotal ?? "Unavailable"}</strong>
                    </div>
                    <p className="bag-disclaimer">
                      Your selection is saved in this tab. Delivery and
                      discounts are calculated at checkout.
                    </p>
                    <a
                      className="solid-link"
                      href="/checkout"
                      onClick={(event) => {
                        closeDialog();
                        navigateTo(event, "/checkout");
                      }}
                    >
                      Checkout <ArrowRight size={16} />
                    </a>
                  </div>
                </>
              ) : (
                <div className="empty-state">
                  <ShoppingBag size={35} strokeWidth={1} />
                  <h3>A little room for something lovely.</h3>
                  <p>Explore the collection and add a moment to your bag.</p>
                  <button
                    className="solid-link"
                    onClick={() => {
                      closeDialog();
                      goToCollection();
                    }}
                  >
                    Explore the collection <ArrowRight size={16} />
                  </button>
                </div>
              )}
            </div>
          )}
          {panel === "account" && (
            <AccountPanel
              onSignedIn={() => {
                setPanel(null);
                setNotice("Signed in.");
              }}
            />
          )}
        </div>
      </dialog>
    </>
  );
}

export default App;
