/**
 * Vitest configuration for HealthyKhai (by Ojon).
 * Resolves the `@/*` TypeScript path alias to `./src/*` without extra Vite plugins.
 */
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    // Wallet and diet routes are locked at launch; their unit tests exercise the logic behind the lock.
    env: { HK_PHASE2_STAGING_FLAGS: "walletRewards,dietPlan" },
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
});
