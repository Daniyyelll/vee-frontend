import { afterEach, expect, it, vi } from "vitest";
import type { MouseEvent } from "react";
import { navigateTo } from "./navigation";

afterEach(() => {
  window.history.replaceState({}, "", "/");
  vi.restoreAllMocks();
});

function click(overrides: Partial<MouseEvent<HTMLAnchorElement>> = {}) {
  return {
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    preventDefault: vi.fn(),
    ...overrides,
  } as unknown as MouseEvent<HTMLAnchorElement>;
}

it("moves between storefront pages without reloading", () => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const event = click();
  navigateTo(event, "/collection");
  expect(event.preventDefault).toHaveBeenCalled();
  expect(window.location.pathname).toBe("/collection");
});

it("leaves modified clicks (new tab, new window) to the browser", () => {
  const event = click({ ctrlKey: true });
  navigateTo(event, "/collection");
  expect(event.preventDefault).not.toHaveBeenCalled();
  expect(window.location.pathname).toBe("/");
});

it("loads policy pages from the server, which embeds their content", () => {
  // The page text arrives in the page's boot JSON, so an in-app jump would
  // have nothing to show.
  for (const path of ["/privacy-policy", "/terms", "/delivery", "/returns"]) {
    const event = click();
    navigateTo(event, path);
    expect(event.preventDefault, path).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe("/");
  }
});
