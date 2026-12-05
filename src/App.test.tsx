import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fallbackLandingImages, landingApi } from "./api/landing";
import { storeApi } from "./api/store";
import App from "./App";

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

vi.mock("./auth/Session", () => ({
  useSession: () => ({ user: null, token: null }),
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

it("renders API landing images on the correct host", async () => {
  window.history.replaceState({}, "", "/");
  vi.spyOn(landingApi, "list").mockResolvedValue([
    {
      ...fallbackLandingImages.hero,
      altText: "API hero image",
    },
    {
      ...fallbackLandingImages.ritual,
      imageUrl:
        "https://example.supabase.co/storage/v1/object/public/ritual.webp",
      smallImageUrl:
        "https://example.supabase.co/storage/v1/object/public/ritual-640.webp",
      altText: "API ritual image",
    },
  ]);
  render(<App />);

  const hero = await screen.findByRole("img", { name: "API hero image" });
  expect(hero.getAttribute("src")).toBe("/images/vee-atelier.webp");
  expect(hero.getAttribute("srcset")).toContain(
    "/images/vee-atelier-640.webp 640w",
  );

  const ritual = screen.getByRole("img", { name: "API ritual image" });
  expect(ritual.getAttribute("src")).toBe(
    "https://example.supabase.co/storage/v1/object/public/ritual.webp",
  );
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
