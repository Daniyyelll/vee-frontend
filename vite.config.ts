import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  const target = env.VEE_API_TARGET || "http://127.0.0.1:8084";
  // Local WordPress from wordpress/docker-compose.yml (ARCHITECTURE.md D10).
  // Cookies ignore ports, so localhost:3000 shares WooCommerce's session.
  const wordpress = env.VEE_WP_TARGET || "http://localhost:8097";
  return {
    plugins: [react()],
    server: {
      proxy: {
        "/wp-json": { target: wordpress, changeOrigin: true },
        "/wp-content": { target: wordpress, changeOrigin: true },
        // FastAPI, still used by the account UI until Phase 4.
        "/api": { target, changeOrigin: true },
        "/uploads": { target, changeOrigin: true },
      },
    },
  };
});
