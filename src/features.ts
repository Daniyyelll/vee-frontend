// Build-time feature flags. Vite inlines import.meta.env when it builds, so in a
// build without the flag accountsEnabled() compiles to `return false` and the
// account UI never renders. The account code itself still ships (the minifier
// does not remove branches behind a function call); that is dead weight, not
// reachable UI, and Phase 4 switches it on.

/**
 * Accounts (sign-in, profile, saved carts, writing reviews) launch in Phase 4.
 * Off unless explicitly "true", so a build without configuration is the
 * guest-only launch (ARCHITECTURE.md §4).
 */
export function accountsEnabled(): boolean {
  return import.meta.env.VITE_FEATURE_ACCOUNTS === "true";
}
