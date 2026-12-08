import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { bootHolding, resetBoot } from "../boot";
import HoldingPage from "./HoldingPage";

const holding = {
  headline: "A moment, just for you. Almost.",
  text: "Leave your email and be the first to know when Vee opens.",
  consent: "Email me once when Vee opens. I can unsubscribe at any time.",
  links: [
    { label: "Instagram", url: "https://instagram.com/vee" },
    { label: "TikTok", url: "javascript:alert(1)" },
  ],
};

function serve(boot: unknown) {
  document.head.innerHTML = `<script type="application/json" id="vee-boot">${JSON.stringify(
    boot,
  )}</script>`;
  resetBoot();
}

function renderPage(
  policies = [{ slug: "privacy-policy", title: "Privacy policy" }],
) {
  serve({ holding, policies });
  const data = bootHolding();
  if (!data) throw new Error("no holding data");
  return render(<HoldingPage holding={data} />);
}

function respond(status: number, body: unknown) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

afterEach(() => {
  document.head.innerHTML = "";
  document.title = "";
  resetBoot();
  vi.restoreAllMocks();
});

it("shows the teaser set in wp-admin and the privacy policy", () => {
  renderPage();
  expect(
    screen.getByRole("heading", { level: 1, name: holding.headline }),
  ).toBeTruthy();
  expect(screen.getByText(holding.text)).toBeTruthy();
  expect(screen.getByText("Opening soon")).toBeTruthy();
  expect(document.title).toBe("Vee — Opening soon");
  const consent = screen.getByRole("checkbox", { name: /Email me once/ });
  expect((consent as HTMLInputElement).checked).toBe(false);
  expect(
    screen
      .getAllByRole("link", { name: /Privacy policy/ })[0]
      .getAttribute("href"),
  ).toBe("/privacy-policy");
});

it("links no privacy policy while it is not published", () => {
  renderPage([
    { slug: "delivery", title: "Delivery" },
    { slug: "returns", title: "Returns" },
  ]);
  const consent = screen.getByRole("checkbox", { name: /Email me once/ });
  expect(consent.closest("label")!.textContent).toBe(holding.consent);
  expect(screen.queryByRole("link", { name: /Privacy/ })).toBeNull();
  expect(
    [
      ...screen
        .getByRole("navigation", { name: "Store policies" })
        .querySelectorAll("a"),
    ].map((link) => link.getAttribute("href")),
  ).toEqual(["/delivery", "/returns"]);
});

it("links only https social profiles", () => {
  renderPage();
  expect(
    screen.getByRole("link", { name: "Instagram" }).getAttribute("href"),
  ).toBe("https://instagram.com/vee");
  expect(screen.queryByRole("link", { name: "TikTok" })).toBeNull();
});

it("adds the email to the launch list once the box is ticked", async () => {
  const fetch = respond(200, { ok: true });
  const user = userEvent.setup();
  renderPage();

  await user.type(screen.getByLabelText("Email address"), " Sara@Example.org ");
  await user.click(screen.getByRole("checkbox", { name: /Email me once/ }));
  await user.click(screen.getByRole("button", { name: "Notify me" }));

  await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
  expect(url).toBe("/wp-json/vee/v1/launch-signups");
  expect(init.method).toBe("POST");
  expect(init.credentials).toBe("same-origin");
  expect(JSON.parse(String(init.body))).toEqual({
    email: "Sara@Example.org",
    consent: true,
    website: "",
  });
  expect((await screen.findByRole("status")).textContent).toContain(
    "You’re on the list.",
  );
  expect(screen.queryByRole("button", { name: "Notify me" })).toBeNull();
});

it("asks for the box to be ticked before sending anything", async () => {
  const fetch = respond(200, { ok: true });
  const user = userEvent.setup();
  renderPage();

  await user.type(screen.getByLabelText("Email address"), "sara@example.org");
  await user.click(screen.getByRole("button", { name: "Notify me" }));

  expect(screen.getByRole("alert").textContent).toBe(
    "Please tick the box so we can email you.",
  );
  expect(fetch).not.toHaveBeenCalled();
});

it("asks for a valid email before sending anything", async () => {
  const fetch = respond(200, { ok: true });
  const user = userEvent.setup();
  renderPage();

  await user.type(screen.getByLabelText("Email address"), "sara@");
  await user.click(screen.getByRole("checkbox", { name: /Email me once/ }));
  await user.click(screen.getByRole("button", { name: "Notify me" }));

  expect(screen.getByRole("alert").textContent).toBe(
    "Please enter a valid email address.",
  );
  expect(fetch).not.toHaveBeenCalled();
});

it("shows Vee's own refusal messages, and a calm one for anything else", async () => {
  const user = userEvent.setup();
  renderPage();
  await user.type(screen.getByLabelText("Email address"), "sara@example.org");
  await user.click(screen.getByRole("checkbox", { name: /Email me once/ }));

  respond(429, {
    code: "vee_rate_limited",
    message: "Too many tries. Please wait a few minutes and try again.",
  });
  await user.click(screen.getByRole("button", { name: "Notify me" }));
  expect((await screen.findByRole("alert")).textContent).toBe(
    "Too many tries. Please wait a few minutes and try again.",
  );

  vi.restoreAllMocks();
  respond(500, { code: "internal_server_error", message: "PHP Fatal error…" });
  await user.click(screen.getByRole("button", { name: "Notify me" }));
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe(
      "We couldn’t add you just now. Please try again in a moment.",
    ),
  );
});

it("keeps a field for bots that people never see", () => {
  renderPage();
  const form = screen.getByRole("form", { name: "Join the launch list" });
  const trap = form.querySelector('input[name="website"]') as HTMLInputElement;
  expect(trap.tabIndex).toBe(-1);
  expect(trap.closest("[aria-hidden='true']")).toBeTruthy();
  expect(within(form).queryByLabelText("Website")).toBeNull();
});

it("treats holding data in the wrong shape as none", () => {
  serve({ holding: { headline: 3 } });
  expect(bootHolding()).toBeNull();
  serve({});
  expect(bootHolding()).toBeNull();
});

it("shows no image, only the words and the form", () => {
  const { container } = renderPage();
  expect(container.querySelector("img, picture, svg[role='img']")).toBeNull();
  expect(container.querySelector(".holding-media")).toBeNull();
});
