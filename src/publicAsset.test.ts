import { afterEach, expect, it, vi } from "vitest";
import { publicAsset } from "./publicAsset";

const themeBase = "/wp-content/themes/vee/dist/";

afterEach(() => {
  vi.unstubAllEnvs();
});

it("serves public files from the site root in development", () => {
  expect(publicAsset("images/vee-atelier.webp")).toBe(
    "/images/vee-atelier.webp",
  );
});

it("serves public files from the theme folder in a theme build", () => {
  vi.stubEnv("BASE_URL", themeBase);
  expect(publicAsset("images/vee-atelier.webp")).toBe(
    "/wp-content/themes/vee/dist/images/vee-atelier.webp",
  );
  expect(publicAsset("/favicon.svg")).toBe(
    "/wp-content/themes/vee/dist/favicon.svg",
  );
});

it("keeps landing fallbacks reachable when the bundle lives in the theme", async () => {
  vi.stubEnv("BASE_URL", themeBase);
  vi.resetModules();
  const { fallbackLandingImages, landingImageUrl } =
    await import("./api/landing");

  for (const image of Object.values(fallbackLandingImages)) {
    expect(image.imageUrl.startsWith(`${themeBase}images/`)).toBe(true);
    expect(image.smallImageUrl.startsWith(`${themeBase}images/`)).toBe(true);
    expect(landingImageUrl(image.imageUrl)).toBe(image.imageUrl);
  }
});
