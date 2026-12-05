import { bootLanding } from "../boot";
import { publicAsset } from "../publicAsset";
import { imageUrl, request } from "./client";

export type LandingSlot = "hero" | "ritual";
export type LandingImage = {
  slot: LandingSlot;
  imageUrl: string;
  smallImageUrl: string;
  altText: string;
  caption: string;
  focalX: number;
  focalY: number;
  /** Every size WordPress generated, with true widths; overrides the 640/1024 pair. */
  srcSet?: string;
};

export const fallbackLandingImages: Record<LandingSlot, LandingImage> = {
  hero: {
    slot: "hero",
    imageUrl: publicAsset("images/vee-atelier.webp"),
    smallImageUrl: publicAsset("images/vee-atelier-640.webp"),
    altText:
      "Vee concept cosmetics in soft peach-blush and rose gold, arranged on sunlit natural stone",
    caption: "Visual concept. Products shown are illustrative.",
    focalX: 50,
    focalY: 54,
  },
  ritual: {
    slot: "ritual",
    imageUrl: publicAsset("images/stone-ritual.webp"),
    smallImageUrl: publicAsset("images/stone-ritual-640.webp"),
    altText:
      "Ivory and amber concept cosmetics on natural limestone, surrounded by dried botanicals",
    caption: "Visual concept. Products shown are illustrative.",
    focalX: 50,
    focalY: 58,
  },
};

export function landingImageUrl(value: string): string | null {
  if (value.startsWith(publicAsset("images/"))) return value;
  return imageUrl(value);
}

export const landingApi = {
  list: (signal?: AbortSignal) =>
    request<LandingImage[]>("/landing-images", { signal }),
  publish: (token: string, slot: LandingSlot, data: FormData) =>
    request<LandingImage>(`/landing-images/${slot}`, {
      method: "PATCH",
      token,
      body: data,
      timeoutMs: 60000,
    }),
};

function percent(value: unknown, fallback: number): number {
  return typeof value === "number" && value >= 0 && value <= 100
    ? value
    : fallback;
}

/**
 * Landing images chosen in wp-admin (Appearance → Customize → Vee landing page),
 * from the page's boot JSON. A slot with no image chosen keeps the bundled one;
 * the caption, when set (even to ""), applies to both.
 */
export function landingImagesFromBoot(): Record<LandingSlot, LandingImage> {
  const landing = bootLanding();
  const images = { ...fallbackLandingImages };
  if (!landing) return images;
  for (const slot of ["hero", "ritual"] as const) {
    const raw = landing[slot] as Record<string, unknown> | undefined;
    if (
      raw &&
      typeof raw === "object" &&
      typeof raw.imageUrl === "string" &&
      typeof raw.altText === "string"
    ) {
      images[slot] = {
        ...images[slot],
        imageUrl: raw.imageUrl,
        smallImageUrl: raw.imageUrl,
        srcSet: typeof raw.srcSet === "string" ? raw.srcSet : undefined,
        altText: raw.altText,
        focalX: percent(raw.focalX, images[slot].focalX),
        focalY: percent(raw.focalY, images[slot].focalY),
      };
    }
  }
  if (typeof landing.caption === "string") {
    images.hero = { ...images.hero, caption: landing.caption };
    images.ritual = { ...images.ritual, caption: landing.caption };
  }
  return images;
}
