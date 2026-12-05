/**
 * Boot JSON (ARCHITECTURE.md D2): public catalog data the theme embeds in the page
 * for the URL it served, so the first render needs no API round trip. The page is
 * cached HTML shared by every visitor, so it never carries nonces or session data.
 * Anything missing or malformed here just means "ask the API as usual".
 */

export type Boot = { product?: unknown; landing?: unknown; promo?: unknown };

let boot: Boot | null = null;

export function readBoot(): Boot {
  if (boot) return boot;
  boot = {};
  const text = document.getElementById("vee-boot")?.textContent;
  if (text) {
    try {
      const value: unknown = JSON.parse(text);
      if (value && typeof value === "object" && !Array.isArray(value)) {
        boot = value as Boot;
      }
    } catch {
      // Treat unreadable boot data as none.
    }
  }
  return boot;
}

/** Forget the parsed boot data, so the next read parses the page again. */
export function resetBoot(): void {
  boot = null;
}

/**
 * The embedded product if it is the one asked for, once: it describes the page as
 * it was served, so later visits to the product fetch fresh stock and prices.
 */
export function takeBootProduct(slug: string): unknown {
  const data = readBoot();
  const product = data.product;
  if (
    !product ||
    typeof product !== "object" ||
    (product as { slug?: unknown }).slug !== slug
  ) {
    return undefined;
  }
  delete data.product;
  return product;
}

export type Promo = { text: string; link: string | null };

/** Same-site paths ("/collection") and http(s) URLs; never `//host`, `javascript:`… */
function isSafeLink(link: string): boolean {
  return /^\/(?!\/)/.test(link) || /^https?:\/\//i.test(link);
}

/** The promo message set in wp-admin (Appearance → Customize), if any. */
export function bootPromo(): Promo | null {
  const promo = readBoot().promo as { text?: unknown; link?: unknown } | null;
  if (!promo || typeof promo !== "object" || typeof promo.text !== "string") {
    return null;
  }
  const text = promo.text.trim();
  if (!text) return null;
  const link =
    typeof promo.link === "string" && isSafeLink(promo.link.trim())
      ? promo.link.trim()
      : null;
  return { text, link };
}

/** Landing settings from wp-admin, as raw data for src/api/landing.ts to check. */
export function bootLanding(): Record<string, unknown> | null {
  const landing = readBoot().landing;
  return landing && typeof landing === "object" && !Array.isArray(landing)
    ? (landing as Record<string, unknown>)
    : null;
}
