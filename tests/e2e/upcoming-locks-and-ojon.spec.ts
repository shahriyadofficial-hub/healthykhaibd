/**
 * E2E Suite 4 (`T-22`): Ojon Habit Quiz & PII-Free `1080x1920` Story PNG Export (`/ojon`),
 * Transparent Co-Op Meta Ad Pool Ledger (`/partners/ads` with zero `[COOP_AD_PRICE_TBD]` leak),
 * Upcoming Locked Phase 2 Flows (`/seller`, `/subscriptions`, and `423 FEATURE_LOCKED_UPCOMING`
 * API checks), and `/admin` 403 Guest Gate with zero leaked ops data.
 *
 * Implements `docs/08-QA-AND-BUGFIX-PLAYBOOK.md` (§3.3, §4) and `AGENTS.md` (§1.3–§1.4).
 */
import fs from "node:fs";
import { expect, test } from "@playwright/test";

/**
 * Parses PNG IHDR dimensions (bytes 16..24) from a downloaded file buffer.
 */
function readPngDimensions(buffer: Buffer): { width: number; height: number } {
  const signature = buffer.subarray(0, 8).toString("hex");
  expect(signature).toBe("89504e470d0a1a0a");
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  return { width, height };
}

test.describe("Ojon Story PNG, Co-Op Ad Ledger, Locked Phase 2 & Admin Gate", () => {
  test("/ojon habit quiz reveals score and Download PNG exports valid 1080x1920 PNG with zero PII", async ({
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

    await page.goto("/ojon");

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);

    // Open Update Profile dish box on the Dining Table, then open 5-Tap Habit Quiz
    await page.getByTestId("dining-dish-profile").click();
    await page.getByRole("button", { name: "5-Tap Habit Quiz" }).click();
    const quizSection = page.locator("section[aria-label='Ojon Habit Check Quiz']");
    await expect(quizSection).toBeVisible();
    for (let step = 0; step < 5; step++) {
      const optionBtn = quizSection.locator("button[aria-pressed]").first();
      await expect(optionBtn).toBeVisible();
      await optionBtn.click();
    }

    // Score reveal + archetype inside quiz summary & open 9:16 Story Card sheet
    await expect(page.getByTestId("ojon-score-value").first()).toBeVisible();
    await expect(page.getByTestId("ojon-archetype-name").first()).toBeVisible();
    await page.getByTestId("open-story-card-from-quiz-btn").click();

    const storyCard = page.getByTestId("ojon-story-card");
    await expect(storyCard).toBeVisible();
    const cardText = await storyCard.innerText();
    expect(cardText).not.toMatch(/\+8801[3-9]\d{8}/);
    expect(cardText).not.toMatch(/01[3-9]\d{8}/);
    expect(cardText).toContain("healthykhaibd.com");

    // Trigger Download PNG and verify valid 1080x1920 PNG bytes
    const downloadPromise = page.waitForEvent("download");
    await page.getByTestId("download-story-png").click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("healthykhaibd-ojon-score.png");

    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const pngBytes = fs.readFileSync(downloadPath!);
    const { width, height } = readPngDimensions(pngBytes);
    expect(width).toBe(1080);
    expect(height).toBe(1920);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("/partners/ads renders transparently without leaking [COOP_AD_PRICE_TBD]", async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    const rawRes = await request.get("/partners/ads");
    expect(rawRes.status()).toBe(200);
    const rawHtml = await rawRes.text();
    expect(rawHtml).not.toContain("[COOP_AD_PRICE_TBD]");

    await page.goto("/partners/ads");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);

    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      /Co-Op.*Meta Ad Pool/i
    );
    const bodyText = await page.locator("main").innerText();
    expect(bodyText).not.toContain("[COOP_AD_PRICE_TBD]");
    expect(bodyText).not.toMatch(/\+8801[3-9]\d{8}/);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("/seller and /subscriptions render Phase 2 Locked cleanly and APIs return 423 FEATURE_LOCKED_UPCOMING", async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    // 1. UI checks for /seller
    await page.goto("/seller");
    const sellerOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(sellerOverflow).toBe(false);
    await expect(page.getByText(/Coming soon/i).first()).toBeVisible();

    // 2. UI checks for /subscriptions
    await page.goto("/subscriptions");
    const subsOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(subsOverflow).toBe(false);
    await expect(page.getByText(/Coming soon/i).first()).toBeVisible();

    // 3. Backend lock checks -> 423 FEATURE_LOCKED_UPCOMING
    for (const endpoint of [
      "/api/seller/inventory",
      "/api/seller/profile",
      "/api/subscriptions",
    ]) {
      const apiRes = await request.post(endpoint, { data: {} });
      expect(apiRes.status()).toBe(423);
      const body = (await apiRes.json()) as {
        ok: boolean;
        error?: string;
      };
      expect(body.ok).toBe(false);
      expect(body.error).toBe("FEATURE_LOCKED_UPCOMING");
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("/admin enforces 403 gate for guests with zero leaked ops data", async ({
    page,
    request,
  }) => {
    const rawRes = await request.get("/admin");
    const rawHtml = await rawRes.text();
    expect(rawHtml).toContain("Admin Access Required");
    expect(rawHtml).toContain("HTTP 403");
    expect(rawHtml).not.toContain("+8801700000001");
    expect(rawHtml).not.toContain("private-uploads");
    expect(rawHtml).not.toContain("admin_audit_logs");

    await page.goto("/admin");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);

    await expect(
      page.getByRole("heading", { name: /Admin Access Required/i })
    ).toBeVisible();
    await expect(page.getByText(/HTTP 403/i)).toBeVisible();
  });
});
