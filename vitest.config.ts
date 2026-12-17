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
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
});
