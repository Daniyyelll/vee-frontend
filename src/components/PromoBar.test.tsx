import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it } from "vitest";
import { resetBoot } from "../boot";
import PromoBar from "./PromoBar";

function embed(boot: unknown) {
  document.head.innerHTML = `<script type="application/json" id="vee-boot">${JSON.stringify(boot)}</script>`;
  resetBoot();
}

afterEach(() => {
  document.head.innerHTML = "";
  resetBoot();
  window.history.replaceState({}, "", "/");
});

it("shows nothing without a promo message", () => {
  embed({});
  const { container } = render(<PromoBar />);
  expect(container.innerHTML).toBe("");
});

it("shows the message set in wp-admin", () => {
  embed({ promo: { text: "  Free delivery in Cairo this week  " } });
  render(<PromoBar />);
  const bar = screen.getByRole("complementary", { name: "Announcement" });
  expect(bar.textContent).toBe("Free delivery in Cairo this week");
  expect(screen.queryByRole("link")).toBeNull();
});

it("follows an internal link without reloading the page", async () => {
  embed({
    promo: { text: "New lip care", link: "/collection/lip-care" },
  });
  const user = userEvent.setup();
  render(<PromoBar />);

  await user.click(screen.getByRole("link", { name: /New lip care/ }));
  expect(window.location.pathname).toBe("/collection/lip-care");
});

it("opens an external link as a normal link", () => {
  embed({
    promo: { text: "Follow us", link: "https://www.instagram.com/vee" },
  });
  render(<PromoBar />);
  const link = screen.getByRole("link", { name: /Follow us/ });
  expect(link.getAttribute("href")).toBe("https://www.instagram.com/vee");
  expect(link.getAttribute("rel")).toBe("noopener noreferrer");
});

it.each(["javascript:alert(1)", "//evil.example/x", "data:text/html,x"])(
  "shows the message without a link for %s",
  (link) => {
    embed({ promo: { text: "Offer", link } });
    render(<PromoBar />);
    expect(screen.getByText("Offer")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  },
);
