/**
 * E2E Suite 1 (`T-22`): Ojon Hero Dial, Dhaka Kitchen Directory, Empty Area Voting,
 * Zero Pre-Reveal Contact Leakage Proof, WhatsApp Reveal Flow (with FB WebView copy
 * fallbacks), and 12-point Apple Visual & Console Rubric across `/`, `/dhaka/mirpur-10`,
 * and `/kitchen/sample-fit-tiffin-mirpur`.
 *
 * Implements `docs/08-QA-AND-BUGFIX-PLAYBOOK.md` (§3.1, §3.4, §4).
 */
import { expect, test } from "@playwright/test";

// Seeded Mirpur sample kitchen & coach contacts — must NEVER leak pre-reveal in SSR HTML,
// Next.js RSC flight payloads, or network responses.
const SEEDED_LOCKED_DIGITS = [
  "+8801700000001",
  "01700000001",
  "+8801700000002",
  "01700000002",
] as const;

const SEEDED_PRIVATE_TABLE_NAMES = ["kitchen_contacts", "coach_contacts"] as const;

function uniqueTestIp(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const oct3 = (hash >> 8) & 250;
  const oct4 = (hash & 250) || 11;
  return `103.99.${oct3}.${oct4}`;
}

test.describe("Discovery, Ojon Slider, Zero-Leak Proof & WhatsApp Reveal", () => {
  test("Ojon hero slider persists Goal & Area across reload and filters kitchens cleanly", async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const failedResponses: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("response", (res) => {
      if (res.status() >= 400) {
        failedResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.setExtraHTTPHeaders({
      "x-forwarded-for": uniqueTestIp(`${testInfo.project.name}-ojon`),
    });

    await page.goto("/");

    // 1. Apple Alabaster surface (#FAF9F6 -> rgb(250, 249, 246)) & zero horizontal overflow
    const bgColor = await page.evaluate(
      () => getComputedStyle(document.body).backgroundColor
    );
    expect(bgColor).toBe("rgb(250, 249, 246)");

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(hasOverflow).toBe(false);

    // 2. Mobile 390 vs Desktop 1440 navigation visibility + 44x44px touch targets
    const isMobile = testInfo.project.name === "mobile-390";
    const mobileNav = page.locator("nav[aria-label='Mobile primary navigation']");
    const desktopNav = page.locator("nav[aria-label='Desktop primary navigation']");

    if (isMobile) {
      await expect(mobileNav).toBeVisible();
      await expect(desktopNav).toBeHidden();

      const navBoxes = await mobileNav.locator("a, button").evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { width: r.width, height: r.height };
        })
      );
      for (const box of navBoxes) {
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
      }

      // Check every visible interactive control on mobile meets >= 44px touch target floor
      const undersizedControls = await page.evaluate(() => {
        const els = Array.from(
          document.querySelectorAll<HTMLElement>(
            "a, button, input:not([type='hidden']):not(.sr-only), select, textarea"
          )
        );
        const failures: string[] = [];
        for (const el of els) {
          const style = getComputedStyle(el);
          if (style.display === "none" || style.visibility === "hidden") continue;
          if (el.classList.contains("sr-only")) continue;
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          if (rect.height < 44 || rect.width < 44) {
            failures.push(
              `${el.tagName.toLowerCase()}("${(el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 32)}")=${Math.round(rect.width)}x${Math.round(rect.height)}`
            );
          }
        }
        return failures;
      });
      expect(undersizedControls).toEqual([]);
    } else {
      await expect(desktopNav).toBeVisible();
      await expect(mobileNav).toBeHidden();
    }

    // 3. Kitchens-first Khao view is visible by default (no Fit Guide on /) + All Dishes toggle works
    await expect(
      page.getByTestId("khao-tab-kitchens")
    ).toHaveAttribute("aria-selected", "true");
    await expect(
      page.locator('img[src*="fit-guide.webp"]')
    ).toHaveCount(0);
    await expect(
      page.locator("a[href='/kitchen/sample-fit-tiffin-mirpur']").first()
    ).toBeVisible();

    await page.getByTestId("khao-tab-dishes").click();
    await expect(page.getByTestId("khao-dishes-grid")).toBeVisible();
    await expect(
      page.getByTestId("dish-card-sample-fit-tiffin-mirpur").first()
    ).toBeVisible();

    // 4. Launch IntroExperience via ?intro=1, interact with WeightRuler (38–130 kg), pick Goal & Area, and verify persistence
    await page.goto("/?intro=1");
    const introOverlay = page.getByTestId("intro-experience-overlay");
    await expect(introOverlay).toBeVisible();

    await page.getByTestId("intro-start-btn").click();
    const slider = page.getByTestId("ojon-weight-slider");
    await expect(slider).toHaveAttribute("min", "38");
    await expect(slider).toHaveAttribute("max", "130");

    await slider.fill("45");
    await expect(page.getByTestId("ojon-weight-readout")).toHaveText("45");
    await expect(page.getByTestId("ojon-zone-reaction")).toContainText(
      /Featherweight mode/i
    );

    await slider.fill("82");
    await expect(page.getByTestId("ojon-weight-readout")).toHaveText("82");
    await expect(page.getByTestId("ojon-zone-reaction")).toContainText(
      /Power build/i
    );

    await page.getByTestId("intro-next-goal-btn").click();
    await page.getByTestId("intro-goal-muscle_gain").click();
    await page.getByTestId("intro-area-mirpur-10").click();

    // Skip/finish loader and verify intro does NOT reappear on reload
    await page.getByTestId("intro-skip-btn").click();
    await expect(introOverlay).toBeHidden();

    await page.reload();
    await expect(introOverlay).toBeHidden();
    await expect(page.getByText(/82 kg · Gym & Muscle/i)).toBeVisible();

    // 5. Switch to Kitchens tab on Khao and verify sample Mirpur kitchen filtering
    await page.getByTestId("khao-tab-kitchens").click();
    const kitchenLink = page
      .locator("a[href='/kitchen/sample-fit-tiffin-mirpur']")
      .first();
    await expect(kitchenLink).toBeVisible();

    await page.getByTestId("craving-chip-high_protein").click();
    await expect(kitchenLink).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(failedResponses).toEqual([]);
  });

  test("Zero contact leakage proof on /kitchen/sample-fit-tiffin-mirpur and /diet + full WhatsApp Reveal flow", async ({
    page,
    request,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const leakedNetworkPayloads: string[] = [];
    const unexpectedHttpErrors: string[] = [];

    // Raw HTTP HTML check BEFORE browser hydration / reveal
    for (const route of ["/kitchen/sample-fit-tiffin-mirpur", "/diet"]) {
      const rawRes = await request.get(route);
      expect(rawRes.status()).toBe(200);
      const rawHtml = await rawRes.text();
      for (const secret of SEEDED_LOCKED_DIGITS) {
        expect(rawHtml).not.toContain(secret);
      }
      for (const tableName of SEEDED_PRIVATE_TABLE_NAMES) {
        expect(rawHtml).not.toContain(tableName);
      }
    }

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    page.on("response", async (res) => {
      const url = res.url();
      const status = res.status();
      if (status >= 400 && !url.includes("/api/auth/me")) {
        unexpectedHttpErrors.push(`${status} ${url}`);
      }
      if (url.includes("/api/kitchens/") && url.includes("/reveal")) {
        return;
      }
      const ct = res.headers()["content-type"] ?? "";
      if (
        ct.includes("application/json") ||
        ct.includes("text/x-component") ||
        ct.includes("text/html")
      ) {
        const body = await res.text().catch(() => "");
        for (const secret of SEEDED_LOCKED_DIGITS) {
          if (body.includes(secret)) {
            leakedNetworkPayloads.push(`${url} leaked ${secret}`);
          }
        }
        for (const tableName of SEEDED_PRIVATE_TABLE_NAMES) {
          if (body.includes(tableName)) {
            leakedNetworkPayloads.push(`${url} leaked ${tableName}`);
          }
        }
      }
    });

    await page.setExtraHTTPHeaders({
      "x-forwarded-for": uniqueTestIp(
        `${testInfo.project.name}-reveal-${Date.now()}`
      ),
    });

    await page.goto("/kitchen/sample-fit-tiffin-mirpur");

    // 1. Assert zero horizontal overflow & visual rubric on kitchen page
    const kitchenOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(kitchenOverflow).toBe(false);

    // 2. Assert hydrated DOM & RSC content contain zero leaked contacts before reveal
    const hydratedHtml = await page.content();
    for (const secret of SEEDED_LOCKED_DIGITS) {
      expect(hydratedHtml).not.toContain(secret);
    }
    for (const tableName of SEEDED_PRIVATE_TABLE_NAMES) {
      expect(hydratedHtml).not.toContain(tableName);
    }
    expect(leakedNetworkPayloads).toEqual([]);

    // Operational boundary disclaimer must be visible before reveal
    await expect(page.getByText(/Direct Kitchen Order/i).first()).toBeVisible();

    // 3. Open Reveal sheet and verify <DisclaimerBanner /> inside sheet
    await page.getByTestId("unlock-whatsapp-cta").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/Direct Kitchen Order/i)).toBeVisible();

    // 4. Fill BD phone using Bengali numerals (০১৭...) and verify instant unlock
    await dialog.getByLabel(/Your Name/i).fill("Tanim Test");
    await dialog.getByLabel(/Bangladeshi WhatsApp Number/i).fill("০১৭১১২২৩৩৪৪");

    const revealPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/kitchens/") &&
        res.url().includes("/reveal") &&
        res.request().method() === "POST"
    );

    await page.getByTestId("reveal-auth-submit").click();
    const revealRes = await revealPromise;
    expect(revealRes.status()).toBe(200);

    // 5. Verify unlocked state renders Demo Code, wa.me deep-link, Copy Phone & Copy Demo Message
    await expect(page.getByTestId("reveal-unlocked-state")).toBeVisible();
    await expect(page.getByTestId("reveal-demo-code")).toContainText(
      /HK-[A-Z0-9]+/
    );
    await expect(page.getByTestId("reveal-open-whatsapp")).toHaveAttribute(
      "href",
      /https:\/\/wa\.me\/8801700000001/
    );
    await expect(page.getByTestId("reveal-copy-phone")).toBeVisible();
    await expect(page.getByTestId("reveal-copy-message")).toBeVisible();
    await expect(
      page.getByTestId("reveal-unlocked-state").getByText(/Direct Kitchen Order/i)
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(unexpectedHttpErrors).toEqual([]);
  });

  test("Hyper-local /dhaka/mirpur-10 renders area kitchens and /dhaka/dhanmondi empty-area vote succeeds", async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.setExtraHTTPHeaders({
      "x-forwarded-for": uniqueTestIp(
        `${testInfo.project.name}-areas-${Date.now()}`
      ),
    });

    // 1. /dhaka/mirpur-10 shows seeded Mirpur kitchen with zero contact leak & zero overflow
    await page.goto("/dhaka/mirpur-10");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      /Mirpur/i
    );
    await expect(page.getByText(/Fit Tiffin Mirpur/i).first()).toBeVisible();

    const mirpurHtml = await page.content();
    for (const secret of SEEDED_LOCKED_DIGITS) {
      expect(mirpurHtml).not.toContain(secret);
    }

    const mirpurOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(mirpurOverflow).toBe(false);

    // 2. /dhaka/dhanmondi empty-area demand voting returns 201 and renders success state
    await page.goto("/dhaka/dhanmondi");
    await expect(page.getByTestId("empty-area-vote-card")).toBeVisible();

    await page
      .locator("#vote-whatsapp-dhanmondi")
      .fill("01712345678");

    const votePromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/areas/vote") &&
        res.request().method() === "POST"
    );
    await page.getByTestId("submit-area-vote-btn").click();
    const voteRes = await votePromise;
    expect(voteRes.status()).toBe(201);

    await expect(page.getByTestId("area-vote-success")).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
