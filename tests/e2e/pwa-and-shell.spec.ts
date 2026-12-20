/**
 * E2E Suite 5 (`T-26` + `T-27`): PWA Manifest & Service Worker, `/offline`,
 * Mobile 360/390 Horizontal Overflow Sweep, Zero Third-Party Brand Leakage,
 * and Zero Contact Leakage across public routes.
 */
import { expect, test } from "@playwright/test";

const PUBLIC_ROUTES = [
  "/",
  "/dhaka/mirpur-10",
  "/kitchen/sample-fit-tiffin-mirpur",
  "/diet",
  "/calories",
  "/adda",
  "/ojon",
  "/wallet",
  "/list-your-kitchen",
  "/review/sample-fit-tiffin-mirpur",
  "/partners/ads",
  "/offline",
] as const;

const BRAND_CHECK_ROUTES = ["/", "/calories", "/ojon", "/diet"] as const;
const FORBIDDEN_BRAND_REGEX = /Apple|iPhone|ChatGPT|Gemini|foodpanda|Pathao|Foodi/;

test.describe("PWA Foundation, Overflow Sweep & Brand Scrub", () => {
  test("manifest.webmanifest, /sw.js headers, serviceWorker.ready, and /offline work in production", async ({
    page,
    request,
  }) => {
    const manifestRes = await request.get("/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as {
      name: string;
      display: string;
      icons: Array<{ src: string; sizes?: string; purpose?: string }>;
    };
    expect(manifest.name).toBe("HealthyKhai");
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons.some((i) => i.src.includes("192"))).toBe(true);
    expect(manifest.icons.some((i) => i.src.includes("512"))).toBe(true);
    expect(manifest.icons.some((i) => i.purpose === "maskable")).toBe(true);

    const swRes = await request.get("/sw.js");
    expect(swRes.status()).toBe(200);
    const cacheControl = swRes.headers()["cache-control"] ?? "";
    expect(cacheControl.toLowerCase()).toContain("no-cache");

    await page.goto("/", { waitUntil: "load" });
    const swReady = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      return Boolean(reg && reg.active);
    });
    expect(swReady).toBe(true);

    await page.goto("/offline", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: /offline/i })).toBeVisible();
  });

  test("zero horizontal overflow at 360px and 390px across all public routes", async ({
    page,
  }) => {
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const route of PUBLIC_ROUTES) {
        await page.goto(route, { waitUntil: "domcontentloaded" });
        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(
          overflow.scrollWidth,
          `Route ${route} overflowed at ${width}px (${overflow.scrollWidth} > ${overflow.innerWidth})`
        ).toBeLessThanOrEqual(overflow.innerWidth);
      }
    }
  });

  test("zero third-party brand mentions on core pages and zero +8801 leaks on home", async ({
    page,
    request,
  }) => {
    for (const route of BRAND_CHECK_ROUTES) {
      const res = await request.get(route);
      expect(res.status()).toBe(200);
      const html = (await res.text()).replace(/Apple Color Emoji/g, "");
      expect(html, `Unexpected brand mention in ${route}`).not.toMatch(
        FORBIDDEN_BRAND_REGEX
      );
      if (route === "/") {
        expect(html).not.toMatch(/\+8801[3-9]\d{8}/);
      }

      await page.goto(route, { waitUntil: "domcontentloaded" });
      const metaAndText = await page.evaluate(() => {
        const title = document.title;
        const metas = Array.from(
          document.querySelectorAll('meta[name="description"], meta[property^="og:"]')
        )
          .map((el) => el.getAttribute("content") ?? "")
          .join(" ");
        const bodyText = document.body.innerText;
        return `${title}\n${metas}\n${bodyText}`;
      });
      expect(metaAndText, `Visible brand leak on ${route}`).not.toMatch(
        FORBIDDEN_BRAND_REGEX
      );
    }
  });

  test("navigation shell displays 3 tabs (Khao/Adda/My Ojon) and RegisterSheet opens from top-right Join in My Ojon with Eater + Home Kitchen and no admin", async ({
    page,
  }, testInfo) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });

    const isMobile = testInfo.project.name === "mobile-390";
    const nav = page.getByRole("navigation", {
      name: isMobile ? "Mobile primary navigation" : "Desktop primary navigation",
    });
    await expect(nav).toBeVisible();

    for (const label of ["Khao", "Adda", "My Ojon"]) {
      await expect(nav.getByText(label, { exact: true })).toBeVisible();
    }

    // Open RegisterSheet via top-right Join button inside My Ojon
    await page.goto("/ojon", { waitUntil: "domcontentloaded" });
    await page.getByTestId("ojon-top-join-btn").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Eater", { exact: true })).toBeVisible();
    await expect(dialog.getByText("Home Kitchen", { exact: true })).toBeVisible();
    const dialogText = await dialog.innerText();
    expect(dialogText).not.toMatch(/admin/i);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    if (isMobile) {
      await page.getByTestId("insight-ticker-btn").click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expect(page.getByText(/Daily Insight & Nudges/i)).toBeVisible();
      await page.keyboard.press("Escape");
    }
  });
});
