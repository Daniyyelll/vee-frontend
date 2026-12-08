import { contentPageFromPath } from "./routes";
import type { ContentPageSlug } from "./routes";
/**
 * Boot JSON (ARCHITECTURE.md D2): public catalog data the theme embeds in the page
 * for the URL it served, so the first render needs no API round trip. The page is
 * cached HTML shared by every visitor, so it never carries nonces or session data.
 * Anything missing or malformed here just means "ask the API as usual".
 */

export type Boot = {
  product?: unknown;
  variations?: unknown;
  swatches?: unknown;
  landing?: unknown;
  promo?: unknown;
  page?: unknown;
  holding?: unknown;
  closed?: unknown;
  policies?: unknown;
};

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

/**
 * The embedded variations of the product the page was served for, once, if
 * they belong to the product asked for (`parent` in each).
 */
export function takeBootVariations(productId: string): unknown[] | undefined {
  const data = readBoot();
  const variations = data.variations;
  if (
    !Array.isArray(variations) ||
    !variations.every(
      (item) =>
        !!item &&
        typeof item === "object" &&
        String((item as { parent?: unknown }).parent) === productId,
    )
  ) {
    return undefined;
  }
  delete data.variations;
  return variations;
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

/** A policy page that is published in wp-admin, for links to it. */
export type PolicyLink = { slug: ContentPageSlug; title: string };

/**
 * The policy pages published in wp-admin, in footer order (theme
 * inc/pages.php). A page set to Draft is left out, so nothing links to it.
 * None when the server sent no list: link nothing rather than a missing page.
 */
export function bootPolicies(): PolicyLink[] {
  const policies = readBoot().policies;
  if (!Array.isArray(policies)) return [];
  return policies.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const { slug, title } = item as { slug?: unknown; title?: unknown };
    const known =
      typeof slug === "string" ? contentPageFromPath(`/${slug}`) : null;
    return known && typeof title === "string" && title.trim()
      ? [{ slug: known, title: title.trim() }]
      : [];
  });
}

/** Whether a policy page is published (and so may be linked). */
export function policyPublished(slug: ContentPageSlug): PolicyLink | null {
  return bootPolicies().find((policy) => policy.slug === slug) ?? null;
}

/** A policy page as staff wrote it in wp-admin (theme inc/pages.php). */
export type ContentPageData = {
  title: string;
  /** HTML already reduced by the server; render it with richTextToReact only. */
  html: string;
  /** Last edit as YYYY-MM-DD, or null. */
  modified: string | null;
};

/**
 * The policy page embedded for this URL, if it is the one asked for. Kept for
 * the whole visit, so Back to the page shows it again without a request.
 */
export function bootContentPage(slug: string): ContentPageData | null {
  const page = readBoot().page as Record<string, unknown> | null | undefined;
  if (
    !page ||
    typeof page !== "object" ||
    page.slug !== slug ||
    typeof page.title !== "string" ||
    typeof page.html !== "string"
  ) {
    return null;
  }
  const modified =
    typeof page.modified === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(page.modified)
      ? page.modified
      : null;
  return { title: page.title, html: page.html, modified };
}

/** The "Opening soon" page, set in wp-admin (Appearance → Customize). */
export type HoldingData = {
  headline: string;
  text: string;
  /** The exact wording the server records with each sign-up. */
  consent: string;
  /** Social profiles; https only. */
  links: { label: string; url: string }[];
};

/**
 * Present only while the holding page is on and this visitor is a guest: the
 * server then embeds nothing else, and the page renders only the holding page.
 */
export function bootHolding(): HoldingData | null {
  const holding = readBoot().holding as Record<string, unknown> | null;
  if (
    !holding ||
    typeof holding !== "object" ||
    typeof holding.headline !== "string" ||
    typeof holding.text !== "string" ||
    typeof holding.consent !== "string" ||
    !holding.consent.trim()
  ) {
    return null;
  }
  const links = Array.isArray(holding.links)
    ? holding.links.filter(
        (link): link is { label: string; url: string } =>
          !!link &&
          typeof link.label === "string" &&
          typeof link.url === "string" &&
          /^https:\/\//i.test(link.url),
      )
    : [];
  return {
    headline: holding.headline,
    text: holding.text,
    consent: holding.consent,
    links,
  };
}

/**
 * True while the store is closed to this visitor (holding page on, not staff or
 * preview): the server then embeds the holding page, or on a policy page that
 * page's text with `closed`. React must show nothing of the store either way.
 */
export function bootClosed(): boolean {
  const data = readBoot();
  return data.closed === true || bootHolding() !== null;
}
