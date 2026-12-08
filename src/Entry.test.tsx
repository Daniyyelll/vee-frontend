import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { storeApi } from "./api/store";
import { resetBoot } from "./boot";
import Entry from "./Entry";

function boot(data: object) {
  document.head.innerHTML = `<script type="application/json" id="vee-boot">${JSON.stringify(data)}</script>`;
  resetBoot();
}

const terms = {
  slug: "terms",
  title: "Terms of sale",
  html: "<p>Orders are confirmed by phone.</p>",
  modified: "2026-12-07",
};

beforeEach(() => {
  window.history.replaceState({}, "", "/terms");
});

afterEach(() => {
  document.head.innerHTML = "";
  resetBoot();
  window.history.replaceState({}, "", "/");
  vi.restoreAllMocks();
});

it("shows only the policy page while the store is closed to this visitor", () => {
  boot({ closed: true, page: terms });
  const products = vi.spyOn(storeApi, "products");
  render(<Entry />);

  expect(screen.getByRole("heading", { name: "Terms of sale" })).toBeTruthy();
  expect(screen.getByText("Orders are confirmed by phone.")).toBeTruthy();
  // No storefront around it: no collection link, no bag, no catalog request.
  expect(screen.queryByRole("link", { name: "The collection" })).toBeNull();
  expect(screen.queryByRole("button", { name: /bag/i })).toBeNull();
  expect(products).not.toHaveBeenCalled();
});

it("sends the home link to the server, which shows the holding page", () => {
  boot({ closed: true, page: terms });
  render(<Entry />);

  const home = screen.getByRole("link", { name: "Vee home" });
  expect(home.getAttribute("href")).toBe("/");
  // A plain link: React must not handle it and render the store itself.
  const click = new MouseEvent("click", { bubbles: true, cancelable: true });
  home.dispatchEvent(click);
  expect(click.defaultPrevented).toBe(false);
  expect(window.location.pathname).toBe("/terms");
});

it("shows the holding page when the server sends it", () => {
  boot({
    holding: {
      headline: "Almost.",
      text: "",
      consent: "Email me when Vee opens.",
      links: [],
    },
  });
  render(<Entry />);

  expect(screen.getByRole("heading", { name: "Almost." })).toBeTruthy();
});
