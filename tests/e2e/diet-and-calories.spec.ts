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
  test("/diet renders LockedFeatureNotice cleanly with HTTP 423 API guard and zero coach contact leakage", async ({
    page,
    request,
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

    // Phase 1 launch: /diet renders intentional LockedFeatureNotice with zero coach leakage
    await expect(page.getByText(/Coming soon/i).first()).toBeVisible();
    await expect(
      page.getByText(/Diet Plan Builder & Coaches/i).first()
    ).toBeVisible();

    const html = await page.content();
    expect(html).not.toContain("coach_contacts");
    for (const secret of SEEDED_COACH_NUMBERS) {
      expect(html).not.toContain(secret);
    }
    expect(leakedResponses).toEqual([]);

    // Backend API guard returns 423 FEATURE_LOCKED_UPCOMING
    const dietApiRes = await request.post("/api/diet/generate", { data: {} });
    expect(dietApiRes.status()).toBe(423);
    const dietApiBody = (await dietApiRes.json()) as {
      ok: boolean;
      error?: string;
    };
    expect(dietApiBody.ok).toBe(false);
    expect(dietApiBody.error).toBe("FEATURE_LOCKED_UPCOMING");

    // Fit Guide is visible on /calories and /ojon
    await page.goto("/calories");
    await expect(page.locator('img[src*="fit-guide.webp"]').first()).toBeVisible();
    await page.goto("/ojon");
    await expect(page.locator('img[src*="fit-guide.webp"]').first()).toBeVisible();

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
