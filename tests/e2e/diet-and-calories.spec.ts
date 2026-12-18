/**
 * E2E Suite 3 (`T-22`): 3-Mode Diet Plan Tab (`/diet`: Upload Plan tag matching,
 * Build Free Plan Deshi blueprint + AI graceful fallback, Expert Coaches reveal gate
 * with zero pre-reveal leak) and Deshi Calorie Lookup (`/calories`: instant search,
 * 1-tap log, MacroRing persistence across reload, and zero overflow with Health Insights).
 *
 * Implements `docs/08-QA-AND-BUGFIX-PLAYBOOK.md` (§3.3, §4).
 */
import { expect, test } from "@playwright/test";

const SEEDED_COACH_NUMBERS = ["+8801700000002", "01700000002"] as const;

function uniqueTestIp(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const oct3 = ((hash >> 8) % 240) + 10;
  const oct4 = (hash % 240) + 10;
  return `103.55.${oct3}.${oct4}`;
}

test.describe("3-Mode Diet Plan Tab & Deshi Calorie Tracker", () => {
  test("/diet 3 tabs work cleanly with zero coach contact leakage before reveal", async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const leakedResponses: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("response", async (res) => {
      const url = res.url();
      if (url.includes("/api/kitchens/") && url.includes("/reveal")) return;
      const ct = res.headers()["content-type"] ?? "";
      if (
        ct.includes("application/json") ||
        ct.includes("text/x-component") ||
        ct.includes("text/html")
      ) {
        const body = await res.text().catch(() => "");
        if (
          body.includes("coach_contacts") ||
          SEEDED_COACH_NUMBERS.some((num) => body.includes(num))
        ) {
          leakedResponses.push(url);
        }
      }
    });

    await page.setExtraHTTPHeaders({
      "x-forwarded-for": uniqueTestIp(
        `${testInfo.project.name}-diet-${Date.now()}`
      ),
    });

    await page.goto("/diet");

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);

    // --- Tab 1: Upload Plan (instant zero-wall meal tag matching) ---
    await page.getByTestId("diet-tab-upload").click();
    await page.getByTestId("diet-tag-budget_student").click();
    await page.getByTestId("diet-tag-low_carb").click();
    await expect(page.getByText(/Matched Kitchens for Your Plan/i)).toBeVisible();
    await expect(
      page.getByText(/Fit Tiffin Mirpur/i).first()
    ).toBeVisible();

    // --- Tab 2: Build Free Plan (Deshi Blueprint + AI graceful fallback) ---
    await page.getByTestId("diet-tab-builder").click();
    await expect(page.getByTestId("diet-panel-builder")).toBeVisible();

    await page.getByTestId("builder-budget-220").click();
    await expect(page.getByTestId("builder-budget-readout")).toHaveText(
      "৳220/day"
    );

    await page.getByTestId("generate-local-plan-btn").click();
    await expect(page.getByTestId("blueprint-source-badge")).toContainText(
      /Instant Local Deshi Blueprint/i
    );
    await expect(page.getByTestId("diet-meal-breakfast")).toBeVisible();
    await expect(page.getByTestId("diet-meal-lunch")).toBeVisible();
    await expect(page.getByTestId("diet-meal-dinner")).toBeVisible();
    await expect(page.getByTestId("copy-master-prompt-btn")).toBeVisible();

    // Optional Gemini Flash button gracefully falls back to local_blueprint when GEMINI_API_KEY is unset
    const aiPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/diet/generate") &&
        res.request().method() === "POST"
    );
    await page.getByTestId("enhance-ai-plan-btn").click();
    const aiRes = await aiPromise;
    expect(aiRes.status()).toBe(200);
    await expect(page.getByTestId("ai-fallback-banner")).toBeVisible();

    // --- Tab 3: Expert Coaches (zero pre-reveal phone leak + RevealWhatsAppSheet) ---
    await page.getByTestId("diet-tab-coaches").click();
    await expect(page.getByTestId("coach-directory")).toBeVisible();

    const htmlBeforeReveal = await page.content();
    expect(htmlBeforeReveal).not.toContain("coach_contacts");
    for (const secret of SEEDED_COACH_NUMBERS) {
      expect(htmlBeforeReveal).not.toContain(secret);
    }
    expect(leakedResponses).toEqual([]);

    const connectBtn = page
      .getByRole("button", { name: /Connect on WhatsApp/i })
      .first();
    await expect(connectBtn).toBeVisible();
    await connectBtn.click();

    const sheetDialog = page.getByRole("dialog");
    await expect(sheetDialog).toBeVisible();
    await expect(
      sheetDialog.getByLabel(/Bangladeshi WhatsApp Number/i)
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("/calories searches bhat, singara, dim -> 1-tap log updates MacroRing & persists across reload with zero overflow", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.goto("/calories");

    const initialOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(initialOverflow).toBe(false);

    const searchInput = page.locator("#deshi-food-search");

    // 1. Search bhat -> verify match
    await searchInput.fill("bhat");
    await expect(page.getByText(/Sada Bhat/i).first()).toBeVisible();

    // 2. Search dim -> verify match
    await searchInput.fill("dim");
    await expect(page.getByText(/Boiled Egg/i).first()).toBeVisible();

    // 3. Search singara -> 1-tap log -> MacroRing & Ajker Plate update
    await searchInput.fill("singara");
    const addSingaraBtn = page
      .locator('section[aria-label="Deshi Food Calorie Lookup"]')
      .getByRole("button", { name: /^Add.*Singara/i })
      .first();
    await expect(addSingaraBtn).toBeVisible();
    await addSingaraBtn.click();

    await expect(page.getByText(/1 item logged/i)).toBeVisible();
    const plateTextBeforeReload = await page
      .locator("section[aria-label=\"Today's Logged Meals\"]")
      .innerText();
    expect(plateTextBeforeReload).toMatch(/Singara/i);

    // 4. Verify Quick-Type meal parser & Water tracker + reload persistence
    await expect(page.getByTestId("calorie-week-strip")).toBeVisible();
    await page.getByTestId("water-add-btn").click();
    await expect(page.getByTestId("water-tracker-card")).toContainText("1 / 8 glasses");

    await page.getByTestId("quick-type-meal-input").fill("2 atta ruti");
    await page.getByTestId("quick-type-log-btn").click();
    await expect(page.getByText(/2 items logged/i)).toBeVisible();

    await page.reload();
    await expect(page.getByText(/2 items logged/i)).toBeVisible();
    await expect(
      page.locator("section[aria-label=\"Today's Logged Meals\"]")
    ).toContainText(/Singara/i);

    // 5. Verify Health Insights carousel causes zero horizontal overflow
    await expect(
      page.locator("section[aria-label='Dhaka Health Insights']")
    ).toBeVisible();
    const postLogOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(postLogOverflow).toBe(false);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
