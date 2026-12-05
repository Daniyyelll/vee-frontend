import { describe, expect, it } from "vitest";
import cartFixture from "../../../wordpress/fixtures/store-cart-giza.json";
import receiptFixture from "../../../wordpress/fixtures/store-order-receipt.json";
import type { DeliveryArea } from "../store";
import { addressDeliveryArea, deliveryAreaAddress } from "./delivery";

// ARCHITECTURE.md D7.
const areas: [DeliveryArea, string, string][] = [
  ["Cairo", "EGC", "Cairo"],
  ["New Cairo", "EGC", "New Cairo"],
  ["Giza", "EGGZ", "Giza"],
];

describe("deliveryAreaAddress", () => {
  it.each(areas)("sends %s as EG / %s / %s", (area, state, city) => {
    expect(deliveryAreaAddress(area)).toEqual({ country: "EG", state, city });
  });
});

describe("addressDeliveryArea", () => {
  it.each(areas)("reads %s back from its own address", (area) => {
    expect(addressDeliveryArea(deliveryAreaAddress(area))).toBe(area);
  });

  it("reads the captured receipt's New Cairo address", () => {
    expect(addressDeliveryArea(receiptFixture.shipping_address)).toBe(
      "New Cairo",
    );
  });

  it("reads the captured cart's Giza address", () => {
    expect(addressDeliveryArea(cartFixture.shipping_address)).toBe("Giza");
  });

  it("ignores case and surrounding spaces in the city", () => {
    const address = { country: "EG", state: "EGC", city: "  new cairo " };

    expect(addressDeliveryArea(address)).toBe("New Cairo");
  });

  it.each([
    ["EG", "EGC", "Nasr City", "unknown city: never guess Cairo"],
    ["EG", "EGGZ", "Cairo", "state and city disagree"],
    ["EG", "EGALX", "Alexandria", "outside the service area"],
    ["SA", "EGC", "Cairo", "another country"],
    ["", "", "", "empty address"],
  ])("has no area for %s / %s / %j (%s)", (country, state, city) => {
    expect(addressDeliveryArea({ country, state, city })).toBeNull();
  });
});
