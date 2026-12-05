import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    // Accounts are off in production builds until Phase 4; the account UI
    // tests run with them on, and each "accounts off" test stubs this.
    env: { VITE_FEATURE_ACCOUNTS: "true" },
  },
});
