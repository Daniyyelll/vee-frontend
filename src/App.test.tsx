import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fallbackLandingImages } from "./api/landing";
import { storeApi } from "./api/store";
import App from "./App";
import { resetBoot } from "./boot";
import { mapProduct } from "./api/woo/mappers";
import type { WooProduct } from "./api/woo/types";
import variableFixture from "../wordpress/fixtures/store-product-variable.json";
import variationAnyFixture from "../wordpress/fixtures/store-variation-any.json";
import variationsFixture from "../wordpress/fixtures/store-variations.json";

// WooCommerce product IDs are integers, exposed as strings (ARCHITECTURE.md §6).
const productId = "12";

vi.mock("./catalog/useCatalog", () => ({
  useCatalog: () => ({
    products: [
      {
        id: productId,
        productSlug: "lip-balm",
        categoryId: "lips",
        productName: "Lip Balm",
        description: null,
        price: "170.00",
        currency: "EGP",
        stockQuantity: 5,
        imageUrl: null,
      },
    ],
    categories: [
      {
        id: "lips",
        categoryName: "Lip Care",
        description: null,
        slug: "lip-care",
      },
    ],
    loading: false,
    error: "",
    retry: vi.fn(),
  }),
}));

// Signed out unless a test says otherwise (afterEach resets it).
const session = vi.hoisted(() => ({
  current: { user: null as unknown, token: null as string | null },
}));

vi.mock("./auth/Session", () => ({
  useSession: () => session.current,
}));

beforeEach(() => {
  window.history.replaceState({}, "", "/collection");
  vi.stubGlobal("scrollY", 0);
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.show = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});

afterEach(() => {
  session.current = { user: null, token: null };
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState({}, "", "/");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("opens the bag as a right drawer and closes it without losing the bag", async () => {
  localStorage.setItem("vee-bag", JSON.stringify({ [productId]: 2 }));
  const user = userEvent.setup();
  render(<App />);

  const bagButton = screen.getByRole("button", { name: "Open bag, 2 items" });
  await user.click(bagButton);
  const dialog = screen.getByRole("dialog");
  expect(dialog.classList.contains("bag-dialog")).toBe(true);
  expect(bagButton.getAttribute("aria-expanded")).toBe("true");
  expect(
    screen.getByRole("textbox", { name: "Lip Balm quantity" }),
  ).toHaveProperty("value", "2");
  expect(screen.getByRole("link", { name: /Checkout/ })).toBeTruthy();
  expect(
    screen.getByText("Estimated items subtotal").parentElement?.textContent,
  ).toContain("340.00");

  await user.click(screen.getByRole("button", { name: "Close panel" }));
  await waitFor(() => expect(dialog.hasAttribute("open")).toBe(false));
  expect(bagButton.getAttribute("aria-expanded")).toBe("false");
  expect(localStorage.getItem("vee-bag")).toContain(productId);
});

it("restores added bag items after the tab session ends", async () => {
  const user = userEvent.setup();
  const { unmount } = render(<App />);

  await user.click(screen.getByRole("button", { name: "Add Lip Balm to bag" }));
  await user.click(
    screen.getByRole("button", { name: "Increase Lip Balm quantity" }),
  );
  expect(JSON.parse(localStorage.getItem("vee-bag")!)).toEqual({
    [productId]: 2,
  });

  unmount();
  sessionStorage.clear();
  render(<App />);

  await user.click(screen.getByRole("button", { name: "Open bag, 2 items" }));
  expect(
    screen.getByRole("textbox", { name: "Lip Balm quantity" }),
  ).toHaveProperty("value", "2");
});

it("moves an existing tab's bag into persistent storage", () => {
  sessionStorage.setItem("vee-bag", JSON.stringify({ [productId]: 2 }));
  render(<App />);

  expect(
    screen.getByRole("button", { name: "Open bag, 2 items" }),
  ).toBeTruthy();
  expect(JSON.parse(localStorage.getItem("vee-bag")!)).toEqual({
    [productId]: 2,
  });
  expect(sessionStorage.getItem("vee-bag")).toBeNull();
});

it("does not restore an old session bag over an empty persistent bag", () => {
  localStorage.setItem("vee-bag", "{}");
  sessionStorage.setItem("vee-bag", JSON.stringify({ [productId]: 2 }));
  render(<App />);

  expect(
    screen.getByRole("button", { name: "Open bag, 0 items" }),
  ).toBeTruthy();
  expect(localStorage.getItem("vee-bag")).toBe("{}");
  expect(sessionStorage.getItem("vee-bag")).toBeNull();
});

it("keeps one shopping CTA and presents newsletter signup as a preview", () => {
  window.history.replaceState({}, "", "/");
  render(<App />);
  const sections = Array.from(
    screen.getByRole("main").querySelectorAll("section"),
  );
  expect(sections[0].classList.contains("hero")).toBe(true);
  expect(sections[1].id).toBe("collection");
  expect(sections[2].id).toBe("philosophy");
  expect(screen.queryByText("Take a closer look.")).toBeNull();
  expect(screen.queryByRole("link", { name: "Find your ritual" })).toBeNull();
  expect(screen.getAllByText(/Products shown are illustrative/)).toHaveLength(
    2,
  );
  expect(screen.queryByLabelText("Your email address")).toBeNull();
  expect(screen.getByText(/Newsletter is coming soon/)).toBeTruthy();
});

it("hides the header on downward scroll and reveals it on upward scroll", () => {
  const { container } = render(<App />);
  const header = container.querySelector(".site-header")!;
  vi.stubGlobal("scrollY", 180);
  fireEvent.scroll(window);
  expect(header.classList.contains("header-hidden")).toBe(true);

  vi.stubGlobal("scrollY", 120);
  fireEvent.scroll(window);
  expect(header.classList.contains("header-hidden")).toBe(false);
});

it("marks the header as open while mobile navigation is expanded", async () => {
  const user = userEvent.setup();
  const { container } = render(<App />);
  const header = container.querySelector(".site-header")!;

  await user.click(screen.getByRole("button", { name: "Open navigation" }));

  expect(header.classList.contains("menu-open")).toBe(true);
  expect(
    screen.getByRole("navigation", { name: "Mobile navigation" }),
  ).toBeTruthy();

  await user.click(screen.getByRole("button", { name: "Close navigation" }));

  expect(header.classList.contains("menu-open")).toBe(false);
  expect(
    screen.queryByRole("navigation", { name: "Mobile navigation" }),
  ).toBeNull();
});

it("dismisses mobile navigation and restores scrolling", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("button", { name: "Open navigation" }));
  expect(document.body.style.overflow).toBe("hidden");
  const dialog = screen.getByRole<HTMLDialogElement>("dialog", {
    name: "Navigation menu",
  });
  fireEvent(dialog, new Event("cancel", { cancelable: true }));
  expect(dialog.open).toBe(false);
  expect(document.body.style.overflow).toBe("");

  await user.click(screen.getByRole("button", { name: "Open navigation" }));
  fireEvent.click(dialog);
  expect(dialog.open).toBe(false);

  await user.click(screen.getByRole("button", { name: "Open navigation" }));
  const nav = screen.getByRole("navigation", { name: "Mobile navigation" });
  await user.click(nav.querySelector('a[href="/collection"]')!);
  expect(dialog.open).toBe(false);
  expect(window.location.pathname).toBe("/collection");
  expect(document.body.style.overflow).toBe("");
});

it("opens search inline instead of as a dialog", async () => {
  const user = userEvent.setup();
  const { container } = render(<App />);
  const header = container.querySelector(".site-header")!;

  await user.click(
    screen.getByRole("button", { name: "Search the collection" }),
  );

  expect(header.classList.contains("search-open")).toBe(true);
  expect(screen.getByRole("search")).toBeTruthy();
  expect(
    screen.getByRole("textbox", { name: "Search the collection" }),
  ).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("focuses the account email field when the account dialog opens", async () => {
  const user = userEvent.setup();
  render(<App />);

  await user.click(
    screen.getByRole("button", { name: "Sign in or create an account" }),
  );

  expect(document.activeElement).toBe(
    screen.getByRole("textbox", { name: "Email address" }),
  );
});

it("shows a product page and opens the bag after adding the product", async () => {
  window.history.replaceState({}, "", "/products/lip-balm");
  vi.spyOn(storeApi, "product").mockResolvedValue({
    id: productId,
    productSlug: "lip-balm",
    categoryId: "lips",
    productName: "Lip Balm",
    description: "A simple balm.",
    price: "170.00",
    currency: "EGP",
    stockQuantity: 5,
    imageUrl: null,
  });
  vi.spyOn(storeApi, "reviews").mockResolvedValue([]);
  const user = userEvent.setup();
  render(<App />);

  expect(await screen.findByRole("heading", { name: "Lip Balm" })).toBeTruthy();
  // Same form as the server's <head> title (Rank Math, separator "—").
  expect(document.title).toBe("Lip Balm — Vee");
  expect(
    screen.getByRole("link", { name: "Lip Care" }).getAttribute("href"),
  ).toBe("/collection/lip-care");
  await user.click(screen.getByRole("button", { name: "Add to bag" }));

  expect(screen.getByRole("dialog").classList.contains("bag-dialog")).toBe(
    true,
  );
  expect(screen.getAllByText("Lip Balm")).toHaveLength(2);
});

it("shows a not-found page for a URL the storefront does not have", async () => {
  window.history.replaceState({}, "", "/no-such-page");
  const user = userEvent.setup();
  render(<App />);

  expect(screen.getByRole("heading", { name: "Page not found." })).toBeTruthy();
  expect(document.title).toBe("Page not found — Vee");
  expect(screen.queryByRole("heading", { name: /A moment/ })).toBeNull();

  await user.click(
    screen.getByRole("link", { name: /Explore the collection/ }),
  );
  expect(window.location.pathname).toBe("/collection");
  expect(screen.queryByRole("heading", { name: "Page not found." })).toBeNull();
});

it("shows the landing images chosen in wp-admin, without asking an API", () => {
  window.history.replaceState({}, "", "/");
  const fetch = vi.spyOn(globalThis, "fetch");
  document.head.innerHTML = `<script type="application/json" id="vee-boot">${JSON.stringify(
    {
      landing: {
        hero: {
          imageUrl:
            "https://vee.example/wp-content/uploads/2026/12/hero-1024x683.jpg",
          srcSet:
            "https://vee.example/wp-content/uploads/2026/12/hero-768x512.jpg 768w, https://vee.example/wp-content/uploads/2026/12/hero-1024x683.jpg 1024w",
          altText: "Hero chosen in wp-admin",
          focalX: 50,
          focalY: 20,
        },
        caption: "",
      },
    },
  )}</script>`;
  resetBoot();
  render(<App />);

  const hero = screen.getByRole("img", { name: "Hero chosen in wp-admin" });
  expect(hero.getAttribute("src")).toBe(
    "https://vee.example/wp-content/uploads/2026/12/hero-1024x683.jpg",
  );
  expect(hero.getAttribute("srcset")).toContain("hero-768x512.jpg 768w");
  expect(hero.style.objectPosition).toBe("50% 20%");
  // No ritual image chosen: the bundled one stays.
  expect(
    screen.getByRole("img", { name: fallbackLandingImages.ritual.altText }),
  ).toBeTruthy();
  // An empty caption hides it.
  expect(screen.queryByText(/Products shown are illustrative/)).toBeNull();
  expect(fetch).not.toHaveBeenCalled();

  document.head.innerHTML = "";
  resetBoot();
});

it("lets a promo message take the ribbon's place, one bar at a time", () => {
  window.history.replaceState({}, "", "/");
  const { unmount } = render(<App />);
  expect(screen.getByText("The Vee collection.")).toBeTruthy();
  unmount();

  document.head.innerHTML = `<script type="application/json" id="vee-boot">${JSON.stringify(
    { promo: { text: "Free delivery this week" } },
  )}</script>`;
  resetBoot();
  render(<App />);
  expect(screen.queryByText("The Vee collection.")).toBeNull();

  document.head.innerHTML = "";
  resetBoot();
});

it("hides the account button while accounts are off", () => {
  vi.stubEnv("VITE_FEATURE_ACCOUNTS", "false");
  render(<App />);

  expect(screen.queryByLabelText("Sign in or create an account")).toBeNull();
  vi.unstubAllEnvs();
});

it("drops bag entries saved with the old backend's UUID product ids", () => {
  localStorage.setItem(
    "vee-bag",
    JSON.stringify({
      "11111111-1111-4111-8111-111111111111": 1,
      [productId]: 2,
    }),
  );
  render(<App />);

  expect(
    screen.getByRole("button", { name: "Open bag, 2 items" }),
  ).toBeTruthy();
});

it("links to no admin workspace, even for a signed-in admin", () => {
  // Staff work in wp-admin (ARCHITECTURE.md D8); the storefront has no /admin.
  session.current = {
    user: {
      id: "1",
      name: "Vee Owner",
      email: "owner@vee.example",
      role: "admin",
      active: true,
      address: null,
      phone: null,
    },
    token: "token",
  };
  render(<App />);

  expect(screen.queryByRole("link", { name: /Admin/ })).toBeNull();
  expect(document.querySelector('a[href="/admin"]')).toBeNull();
});

it("shows a policy page inside the store's header and footer", () => {
  window.history.replaceState({}, "", "/returns");
  document.head.innerHTML = `<script type="application/json" id="vee-boot">${JSON.stringify(
    {
      page: {
        slug: "returns",
        title: "Returns",
        html: "<p>Unopened items only.</p>",
        modified: "2026-12-07",
      },
    },
  )}</script>`;
  resetBoot();
  render(<App />);

  expect(
    screen.getByRole("heading", { level: 1, name: "Returns" }),
  ).toBeTruthy();
  expect(screen.getByText("Unopened items only.")).toBeTruthy();
  expect(document.querySelector(".site-header")).toBeTruthy();
  expect(document.querySelector(".site-footer")).toBeTruthy();

  document.head.innerHTML = "";
  resetBoot();
});

it("links the policy pages published in wp-admin from the footer", () => {
  document.head.innerHTML = `<script type="application/json" id="vee-boot">${JSON.stringify(
    {
      policies: [
        { slug: "delivery", title: "Delivery" },
        { slug: "returns", title: "Returns & exchanges" },
      ],
    },
  )}</script>`;
  resetBoot();
  render(<App />);
  const footer = screen.getByRole("navigation", { name: "Store policies" });
  const links = [...footer.querySelectorAll("a")].map((link) => [
    link.textContent,
    link.getAttribute("href"),
  ]);
  expect(links).toEqual([
    ["Delivery", "/delivery"],
    ["Returns & exchanges", "/returns"],
  ]);

  document.head.innerHTML = "";
  resetBoot();
});

it("links no policy page the server did not list", () => {
  render(<App />);
  expect(
    screen.queryByRole("navigation", { name: "Store policies" }),
  ).toBeNull();
});

it("restores a variation's bag line and names its options", async () => {
  const berry = mapProduct(variationAnyFixture as WooProduct);
  const key = `${berry.id}?pa_size=10-ml`;
  localStorage.setItem("vee-bag", JSON.stringify({ [key]: 2 }));
  const byId = vi.spyOn(storeApi, "variationsById").mockResolvedValue([berry]);
  const user = userEvent.setup();
  render(<App />);

  await user.click(screen.getByRole("button", { name: "Open bag, 2 items" }));

  expect(await screen.findByText("Berry · 10 ml")).toBeTruthy();
  expect(byId).toHaveBeenCalledWith([berry.id], expect.any(AbortSignal));
  expect(
    screen.getByRole("textbox", {
      name: "Velvet Lip Tint (Berry · 10 ml) quantity",
    }),
  ).toHaveProperty("value", "2");
  expect(
    screen.getByText("Estimated items subtotal").parentElement?.textContent,
  ).toContain("320.00");
  await user.click(
    screen.getByRole("button", {
      name: "Increase Velvet Lip Tint (Berry · 10 ml) quantity",
    }),
  );
  expect(JSON.parse(localStorage.getItem("vee-bag")!)).toEqual({ [key]: 3 });
});

it("adds the chosen variation from its product page", async () => {
  window.history.replaceState({}, "", "/products/velvet-lip-tint");
  const tint = mapProduct(variableFixture as WooProduct);
  const variations = (variationsFixture as WooProduct[]).map(mapProduct);
  vi.spyOn(storeApi, "product").mockResolvedValue(tint);
  vi.spyOn(storeApi, "variations").mockResolvedValue(variations);
  vi.spyOn(storeApi, "reviews").mockResolvedValue([]);
  const user = userEvent.setup();
  render(<App />);

  await user.click(await screen.findByRole("radio", { name: "Berry" }));
  await user.click(screen.getByRole("radio", { name: "10 ml" }));
  await user.click(screen.getByRole("button", { name: "Add to bag" }));

  expect(screen.getByRole("dialog").classList.contains("bag-dialog")).toBe(
    true,
  );
  expect(screen.getByText("Berry · 10 ml")).toBeTruthy();
  const berry = variations.find((item) => item.price === "160.00")!;
  expect(JSON.parse(localStorage.getItem("vee-bag")!)).toEqual({
    [`${berry.id}?pa_size=10-ml`]: 1,
  });
});
