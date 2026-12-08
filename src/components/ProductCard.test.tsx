import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import variableFixture from "../../wordpress/fixtures/store-product-variable.json";
import variationsFixture from "../../wordpress/fixtures/store-variations.json";
import { storeApi } from "../api/store";
import type { Product } from "../api/store";
import { mapProduct } from "../api/woo/mappers";
import type { WooProduct } from "../api/woo/types";
import { resetBoot } from "../boot";
import ProductCard from "./ProductCard";

const tintRaw: WooProduct = variableFixture;
const variationsRaw: WooProduct[] = variationsFixture;
const tint = mapProduct(tintRaw);
const variations = variationsRaw.map(mapProduct);
const lipBalm: Product = {
  id: "12",
  productSlug: "lip-balm",
  categoryId: "16",
  productName: "Lip Balm",
  description: null,
  price: "170.00",
  currency: "EGP",
  stockQuantity: 5,
  imageUrl: null,
};

function boot(data: object) {
  document.head.innerHTML = `<script type="application/json" id="vee-boot">${JSON.stringify(data)}</script>`;
  resetBoot();
}

function renderCard(product: Product) {
  const onAdd = vi.fn();
  const list = vi.spyOn(storeApi, "variations").mockResolvedValue(variations);
  render(<ProductCard product={product} bagQuantity={0} onAdd={onAdd} />);
  return { onAdd, list };
}

afterEach(() => {
  document.head.innerHTML = "";
  resetBoot();
  vi.restoreAllMocks();
});

describe("ProductCard", () => {
  it("adds a simple product straight away", async () => {
    const { onAdd } = renderCard(lipBalm);

    await userEvent.click(
      screen.getByRole("button", { name: "Add Lip Balm to bag" }),
    );

    expect(onAdd).toHaveBeenCalledWith(lipBalm);
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("lets a variable product be chosen on the card, then added", async () => {
    const { onAdd, list } = renderCard(tint);
    const user = userEvent.setup();

    expect(screen.getByText("From EGP 150.00")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Choose options for Velvet Lip Tint" })
        .getAttribute("href"),
    ).toBe("/products/velvet-lip-tint");

    await user.click(screen.getByRole("radio", { name: "Nude" }));
    await user.click(screen.getByRole("radio", { name: "5 ml" }));

    const add = await screen.findByRole("button", {
      name: "Add Velvet Lip Tint (Nude · 5 ml) to bag",
    });
    expect(screen.getByText("EGP 150.00")).toBeTruthy();
    await user.click(add);
    expect(onAdd).toHaveBeenCalledWith(
      expect.objectContaining({ parentId: tint.id, price: "150.00" }),
      {},
    );
    expect(list).toHaveBeenCalledTimes(1);
  });

  it("sends a part-chosen product to its page with the choice in the link", async () => {
    renderCard(tint);

    await userEvent.click(screen.getByRole("radio", { name: "Rose" }));

    await waitFor(() =>
      expect(
        screen
          .getByRole("link", { name: "Choose options for Velvet Lip Tint" })
          .getAttribute("href"),
      ).toBe("/products/velvet-lip-tint?attribute_pa_shade=rose"),
    );
  });

  it("shows one option in catalog mode, with +N more past the limit", () => {
    boot({
      swatches: { shop: { catalogMode: true, limit: 2, showLabel: true } },
    });
    renderCard(tint);

    const shade = screen.getByRole("group", { name: "Shade" });
    expect(within(shade).getAllByRole("radio")).toHaveLength(2);
    expect(screen.queryByRole("group", { name: "Size" })).toBeNull();
    expect(
      within(shade).getByRole("link", { name: "+1 more" }).getAttribute("href"),
    ).toBe("/products/velvet-lip-tint");
    expect(screen.getByText("Shade", { selector: "legend" }).className).toBe(
      "swatch-legend",
    );
  });

  it("uses the product's own catalog option", () => {
    boot({ swatches: { shop: { catalogMode: true } } });
    renderCard({ ...tint, catalogOption: "pa_size" });

    expect(screen.getByRole("group", { name: "Size" })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Shade" })).toBeNull();
  });

  it("puts the swatches where wp-admin says, aligned as set", () => {
    boot({
      swatches: { shop: { position: "before_title", alignment: "center" } },
    });
    renderCard(tint);

    const picker = document.querySelector(".option-picker")!;
    const name = screen.getByRole("link", { name: "Velvet Lip Tint" });
    expect(
      picker.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(picker.className).toContain("align-center");
  });

  it("shows no swatches on cards when they are off for the shop", () => {
    boot({ swatches: { shop: { enabled: false } } });
    renderCard(tint);

    expect(screen.queryByRole("radio")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Choose options for Velvet Lip Tint" }),
    ).toBeTruthy();
  });
});
