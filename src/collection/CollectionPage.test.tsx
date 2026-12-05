import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { Category, Product } from "../api/store";
import CollectionPage from "./CollectionPage";

// WooCommerce category ids are integers; URLs use the slug (ARCHITECTURE.md §13).
const categories: Category[] = [
  { id: "16", categoryName: "Lip Care", description: null, slug: "lips" },
  { id: "17", categoryName: "Skin Care", description: null, slug: "skin" },
];
const products: Product[] = [
  {
    id: "lip",
    productSlug: "lip-balm",
    categoryId: "16",
    productName: "Lip Balm",
    description: null,
    price: "170.00",
    currency: "EGP",
    stockQuantity: 3,
    imageUrl: null,
  },
  {
    id: "cream",
    productSlug: "face-cream",
    categoryId: "17",
    productName: "Face Cream",
    description: null,
    price: "250.00",
    currency: "EGP",
    stockQuantity: 0,
    imageUrl: null,
  },
];

afterEach(() => {
  window.history.replaceState({}, "", "/");
});

it("filters the live catalog by category and restores selection from the URL", async () => {
  window.history.replaceState({}, "", "/collection");
  const add = vi.fn();
  const user = userEvent.setup();
  render(
    <CollectionPage
      categories={categories}
      products={products}
      loading={false}
      error=""
      retry={vi.fn()}
      bag={{}}
      onAdd={add}
    />,
  );

  expect(
    screen
      .getByRole("link", { name: "Discover Lip Balm" })
      .getAttribute("href"),
  ).toBe("/products/lip-balm");
  expect(
    screen.getByRole("link", { name: "Discover Face Cream" }),
  ).toBeTruthy();
  await user.click(screen.getByRole("button", { name: /Lip Care/ }));
  expect(window.location.pathname).toBe("/collection/lips");
  expect(window.location.search).toBe("");
  expect(
    screen.queryByRole("link", { name: "Discover Face Cream" }),
  ).toBeNull();
  await user.click(screen.getByRole("button", { name: "Add Lip Balm to bag" }));
  expect(add).toHaveBeenCalledWith(products[0]);

  window.history.replaceState({}, "", "/collection/skin");
  fireEvent.popState(window);
  expect(
    screen.getByRole("link", { name: "Discover Face Cream" }),
  ).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Add Face Cream to bag" }),
  ).toHaveProperty("disabled", true);

  await user.click(screen.getByRole("button", { name: /All pieces/ }));
  expect(window.location.pathname).toBe("/collection");
  expect(screen.getByRole("link", { name: "Discover Lip Balm" })).toBeTruthy();
});

function renderCollection(loading: boolean) {
  return render(
    <CollectionPage
      categories={loading ? [] : categories}
      products={loading ? [] : products}
      loading={loading}
      error=""
      retry={vi.fn()}
      bag={{}}
      onAdd={vi.fn()}
    />,
  );
}

it("opens a category from its URL", () => {
  window.history.replaceState({}, "", "/collection/lips");
  renderCollection(false);
  expect(screen.getByRole("heading", { name: "Lip Care" })).toBeTruthy();
  expect(
    screen
      .getByRole("button", { name: /Lip Care/ })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(
    screen.queryByRole("link", { name: "Discover Face Cream" }),
  ).toBeNull();
});

it("says a category does not exist only once categories have loaded", () => {
  window.history.replaceState({}, "", "/collection/no-such-category");
  const { rerender } = renderCollection(true);
  expect(screen.queryByRole("heading", { name: "Page not found." })).toBeNull();

  rerender(
    <CollectionPage
      categories={categories}
      products={products}
      loading={false}
      error=""
      retry={vi.fn()}
      bag={{}}
      onAdd={vi.fn()}
    />,
  );
  expect(screen.getByRole("heading", { name: "Page not found." })).toBeTruthy();
  expect(
    screen
      .getByRole("link", { name: /Explore the collection/ })
      .getAttribute("href"),
  ).toBe("/collection");
});
