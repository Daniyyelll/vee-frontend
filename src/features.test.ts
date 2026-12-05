import { afterEach, expect, it, vi } from "vitest";
import { accountsEnabled } from "./features";

afterEach(() => vi.unstubAllEnvs());

it.each([
  ["true", true],
  ["false", false],
  ["", false],
  ["yes", false],
])("treats VITE_FEATURE_ACCOUNTS=%j as accounts %s", (value, enabled) => {
  vi.stubEnv("VITE_FEATURE_ACCOUNTS", value);

  expect(accountsEnabled()).toBe(enabled);
});
