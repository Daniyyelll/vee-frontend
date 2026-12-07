import { render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { resetBoot } from "../boot";
import ContentPage from "./ContentPage";

function serve(boot: unknown) {
  document.head.innerHTML = `<script type="application/json" id="vee-boot">${JSON.stringify(
    boot,
  )}</script>`;
  resetBoot();
}

afterEach(() => {
  document.head.innerHTML = "";
  document.title = "";
  resetBoot();
});

const terms = {
  page: {
    slug: "terms",
    title: "Terms of sale",
    html: "<h2>Orders</h2><p>Cash on delivery only.</p>",
    modified: "2026-12-07",
  },
};

it("shows the page the server embedded, in the store's layout", () => {
  serve(terms);
  render(<ContentPage slug="terms" />);

  expect(
    screen.getByRole("heading", { level: 1, name: "Terms of sale" }),
  ).toBeTruthy();
  expect(
    screen.getByRole("heading", { level: 2, name: "Orders" }),
  ).toBeTruthy();
  expect(screen.getByText("Cash on delivery only.")).toBeTruthy();
  expect(screen.getByText("Last updated 7 December 2026")).toBeTruthy();
  expect(screen.getByRole("main").id).toBe("main");
  expect(document.title).toBe("Terms of sale — Vee");
});

it("shows no date when WordPress sent none", () => {
  serve({ page: { ...terms.page, modified: null } });
  render(<ContentPage slug="terms" />);
  expect(screen.queryByText(/Last updated/)).toBeNull();
});

it("says page not found when the server embedded no page", () => {
  // The server answered 404 (page unpublished or slug changed in wp-admin).
  serve({});
  render(<ContentPage slug="terms" />);
  expect(screen.getByRole("heading", { name: "Page not found." })).toBeTruthy();
});

it("ignores a page embedded for another URL or in the wrong shape", () => {
  serve(terms);
  render(<ContentPage slug="returns" />);
  expect(screen.getByRole("heading", { name: "Page not found." })).toBeTruthy();

  serve({ page: { slug: "terms", title: 7, html: "<p>x</p>" } });
  render(<ContentPage slug="terms" />);
  expect(
    screen.getAllByRole("heading", { name: "Page not found." }),
  ).toHaveLength(2);
});
