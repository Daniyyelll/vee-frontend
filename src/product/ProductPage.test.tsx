import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import variableFixture from "../../wordpress/fixtures/store-product-variable.json";
import variationsFixture from "../../wordpress/fixtures/store-variations.json";
import { storeApi } from "../api/store";
import type { Product } from "../api/store";
import { mapProduct } from "../api/woo/mappers";
import type { WooProduct } from "../api/woo/types";
import { resetBoot } from "../boot";
import ProductPage from "./ProductPage";

vi.mock("../auth/Session", () => ({
  useSession: () => ({ user: null, token: null }),
}));

// Velvet Lip Tint (wordpress/fixtures/seed-variations.php): Shade (colours,
// Nude by default) × Size (buttons); Rose 10 ml sold out; Berry in any size.
const tintRaw: WooProduct = variableFixture;
const variationsRaw: WooProduct[] = variationsFixture;
const tint = mapProduct(tintRaw);
const variations = variationsRaw.map(mapProduct);
const variation = (shade: string, size = "") =>
  variations.find(
    (item) =>
      item.choices!.every(
        (choice) =>
          choice.value === null ||
          choice.value === (choice.key === "pa_shade" ? shade : size),
      ) &&
      item.choices!.find((choice) => choice.key === "pa_shade")!.value ===
        shade,
  )!;

function boot(data: object) {
  document.head.innerHTML = `<script type="application/json" id="vee-boot">${JSON.stringify(data)}</script>`;
  resetBoot();
}

function renderPage(product: Product = tint) {
  const onAdd = vi.fn();
  vi.spyOn(storeApi, "product").mockResolvedValue(product);
  const list = vi.spyOn(storeApi, "variations").mockResolvedValue(variations);
  vi.spyOn(storeApi, "reviews").mockResolvedValue([]);
  render(
    <ProductPage
      slug="velvet-lip-tint"
      categories={[]}
      onAdd={onAdd}
      onSignIn={vi.fn()}
      onLoaded={vi.fn()}
    />,
  );
  return { onAdd, list };
}

beforeEach(() => {
  window.history.replaceState({}, "", "/products/velvet-lip-tint");
});

afterEach(() => {
  document.head.innerHTML = "";
  resetBoot();
  vi.restoreAllMocks();
});

describe("a variable product", () => {
  it("draws colour swatches and size buttons, starting on wp-admin's default", async () => {
    renderPage();

    const shade = await screen.findByRole("group", { name: "Shade" });
    const nude = within(shade).getByRole("radio", { name: "Nude" });
    expect((nude as HTMLInputElement).checked).toBe(true);
    expect(
      nude.closest("label")!.querySelector<HTMLElement>(".swatch-fill")!.style
        .background,
    ).toBe("rgb(217, 165, 139)");
    // Circle, 32 px (set on the Shade attribute).
    expect(nude.closest("label")!.style.borderRadius).toBe("50%");
    expect(nude.closest("label")!.style.width).toBe("32px");
    const size = screen.getByRole("group", { name: "Size" });
    expect(within(size).getByText("10 ml")).toBeTruthy();
    expect(screen.getByText("EGP 150.00 – EGP 250.00")).toBeTruthy();
    expect(screen.getByText("Choose size")).toBeTruthy();
    expect(
      (
        screen.getByRole("button", {
          name: /Choose your options/,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("adds the variation the choices name, at its price", async () => {
    const { onAdd } = renderPage();
    const user = userEvent.setup();

    await user.click(await screen.findByRole("radio", { name: "10 ml" }));

    await waitFor(() => expect(screen.getByText("EGP 250.00")).toBeTruthy());
    expect(screen.getByText("Available")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Add to bag" }));
    expect(onAdd).toHaveBeenCalledWith(variation("nude", "10-ml"), {});
  });

  it("adds an Any variation with the value chosen for it", async () => {
    const { onAdd } = renderPage();
    const user = userEvent.setup();

    await user.click(await screen.findByRole("radio", { name: "Berry" }));
    await user.click(screen.getByRole("radio", { name: "5 ml" }));
    await user.click(screen.getByRole("button", { name: "Add to bag" }));

    expect(onAdd).toHaveBeenCalledWith(variation("berry"), { pa_size: "5-ml" });
  });

  it("blurs a sold-out value and refuses it", async () => {
    renderPage();
    const user = userEvent.setup();

    await user.click(await screen.findByRole("radio", { name: "Rose" }));

    const soldOut = await screen.findByRole("radio", {
      name: "10 ml (out of stock)",
    });
    expect((soldOut as HTMLInputElement).disabled).toBe(true);
    expect(soldOut.closest("label")!.className).toContain("is-disabled blur");
  });

  it("clears a value on a second click, and all of them with Clear selection", async () => {
    renderPage();
    const user = userEvent.setup();
    const nude = (await screen.findByRole("radio", {
      name: "Nude",
    })) as HTMLInputElement;

    await user.click(nude);
    expect(nude.checked).toBe(false);
    await user.click(nude);
    await user.click(screen.getByRole("radio", { name: "5 ml" }));
    await user.click(screen.getByRole("button", { name: "Clear selection" }));

    expect(nude.checked).toBe(false);
    expect(screen.getByText("Choose shade and size")).toBeTruthy();
  });

  it("opens on the values in a WooCommerce variation link, with its photo first", async () => {
    window.history.replaceState(
      {},
      "",
      "/products/velvet-lip-tint?attribute_pa_shade=rose&attribute_pa_size=5-ml",
    );
    renderPage();

    await waitFor(() => expect(screen.getByText("EGP 150.00")).toBeTruthy());
    const rose = variation("rose", "5-ml");
    expect(rose.imageUrl).not.toBe(tint.imageUrl);
    expect(
      screen
        .getByRole("group", { name: "Product photos" })
        .querySelector("img")!
        .getAttribute("src"),
    ).toBe(rose.imageUrl);
  });
});

describe("the swatch settings from wp-admin", () => {
  it("shows the option name with the choice when labels are stacked", async () => {
    boot({ swatches: { product: { labelPosition: "stacked" } } });
    renderPage();

    expect(await screen.findByText(": Nude")).toBeTruthy();
    expect(screen.getByText("Shade", { selector: "legend" }).className).toBe(
      "swatch-legend",
    );
  });

  it("leaves out values that cannot be chosen when set to hide", async () => {
    boot({ swatches: { product: { disabledStyle: "hide" } } });
    window.history.replaceState(
      {},
      "",
      "/products/velvet-lip-tint?attribute_pa_shade=rose",
    );
    renderPage();

    await screen.findByRole("radio", { name: "5 ml" });
    await waitFor(() =>
      expect(screen.queryByRole("radio", { name: /10 ml/ })).toBeNull(),
    );
  });

  it("uses drop-downs when swatches are off", async () => {
    boot({ swatches: { product: { enabled: false } } });
    const { onAdd } = renderPage();
    const user = userEvent.setup();

    await user.selectOptions(
      await screen.findByRole("combobox", { name: "Size" }),
      "5-ml",
    );
    await user.click(screen.getByRole("button", { name: "Add to bag" }));

    expect(screen.queryByRole("radio")).toBeNull();
    expect(onAdd).toHaveBeenCalledWith(variation("nude", "5-ml"), {});
  });

  it("applies the tooltip and border colours", async () => {
    boot({
      swatches: {
        style: { tooltipBackground: "#ab1d44", borderColor: "#23171c" },
      },
    });
    renderPage();

    const nude = await screen.findByRole("radio", { name: "Nude" });
    const picker = nude.closest<HTMLElement>(".option-picker")!;
    expect(picker.style.getPropertyValue("--swatch-tooltip-bg")).toBe(
      "#ab1d44",
    );
    expect(picker.style.getPropertyValue("--swatch-border-color")).toBe(
      "#23171c",
    );
    expect(
      nude.closest("label")!.querySelector(".swatch-tooltip")!.textContent,
    ).toBe("Nude");
  });
});
