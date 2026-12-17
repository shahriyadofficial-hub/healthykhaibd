/**
 * Playwright E2E configuration for HealthyKhai (by Ojon) (`T-22`).
 * Runs mobile (`390x844`, touch-enabled) first for Dhaka FB/IG in-app traffic,
 * followed by desktop (`1440x900`), against a production `next start -p 3130` build.
 * Implements `docs/08-QA-AND-BUGFIX-PLAYBOOK.md` (§2).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium, defineConfig, devices } from "@playwright/test";

/**
 * Resolves a local Chromium executable when the exact Playwright revision isn't
 * downloaded on a developer's Windows machine, while keeping standard Playwright
 * binary discovery intact in CI (`process.env.CI`).
 */
function resolveLocalChromiumExecutable(): string | undefined {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  }

  try {
    const defaultPath = chromium.executablePath();
    if (defaultPath && fs.existsSync(defaultPath)) {
      return undefined;
    }
  } catch {
    // Fall through to local ms-playwright cache discovery.
  }

  if (process.env.CI) {
    return undefined;
  }

  const cacheRoot =
    process.platform === "win32"
      ? path.join(
          process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"),
          "ms-playwright"
        )
      : path.join(os.homedir(), ".cache", "ms-playwright");

  if (!fs.existsSync(cacheRoot)) {
    return undefined;
  }

  const entries = fs.readdirSync(cacheRoot).sort().reverse();
  for (const entry of entries) {
    if (entry.startsWith("chromium_headless_shell-")) {
      const candidate = path.join(
        cacheRoot,
        entry,
        "chrome-headless-shell-win64",
        "chrome-headless-shell.exe"
      );
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
    if (entry.startsWith("chromium-")) {
      const candidate = path.join(
        cacheRoot,
        entry,
        "chrome-win64",
        "chrome.exe"
      );
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }

  return undefined;
}

const localChromiumPath = resolveLocalChromiumExecutable();
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3130";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [["html", { open: "never" }], ["list"]],
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    launchOptions: localChromiumPath
      ? { executablePath: localChromiumPath }
      : undefined,
  },
  projects: [
    {
      name: "mobile-390",
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 390, height: 844 },
        hasTouch: true,
      },
    },
    {
      name: "desktop-1440",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: "npm run build && npm run start -- -p 3130",
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
        env: {
          AUTH_MODE: "instant_soft_verify",
          SESSION_SECRET: "hk_e2e_test_secret_at_least_32_chars_long",
          NEXT_PUBLIC_APP_URL: baseURL,
        },
      },
});
