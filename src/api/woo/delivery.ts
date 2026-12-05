// Vee's delivery areas ↔ WooCommerce addresses (ARCHITECTURE.md D7). All
// three areas sit in the one "Greater Cairo" shipping zone, which matches on
// state; the city is what tells Cairo and New Cairo apart.

import type { DeliveryArea } from "../store";

export type AreaAddress = { country: string; state: string; city: string };

// Shown when WooCommerce offers no delivery for an address (ARCHITECTURE §6).
export const SERVICE_AREA_MESSAGE = "We deliver to Cairo and Giza.";

// Record<DeliveryArea, …> makes tsc fail here if an area is ever added to
// DeliveryArea without an address.
const AREA_ADDRESSES: Record<DeliveryArea, AreaAddress> = {
  Cairo: { country: "EG", state: "EGC", city: "Cairo" },
  "New Cairo": { country: "EG", state: "EGC", city: "New Cairo" },
  Giza: { country: "EG", state: "EGGZ", city: "Giza" },
};

/** The address to send to WooCommerce for a Vee delivery area. */
export function deliveryAreaAddress(area: DeliveryArea): AreaAddress {
  return { ...AREA_ADDRESSES[area] };
}

/** The Vee delivery area an address belongs to, or null. Never guesses. */
export function addressDeliveryArea(address: AreaAddress): DeliveryArea | null {
  const city = address.city.trim().toLowerCase();
  const areas = Object.keys(AREA_ADDRESSES) as DeliveryArea[];
  return (
    areas.find((area) => {
      const known = AREA_ADDRESSES[area];
      return (
        known.country === address.country &&
        known.state === address.state &&
        known.city.toLowerCase() === city
      );
    }) ?? null
  );
}
