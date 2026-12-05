// Build-time feature flags. Vite inlines import.meta.env when it builds, so a
// production bundle only contains the branch that was switched on.

/**
 * Accounts (sign-in, profile, saved carts, writing reviews) launch in Phase 4.
 * Off unless explicitly "true", so a build without configuration is the
 * guest-only launch (ARCHITECTURE.md §4).
 */
export function accountsEnabled(): boolean {
  return import.meta.env.VITE_FEATURE_ACCOUNTS === "true";
}
