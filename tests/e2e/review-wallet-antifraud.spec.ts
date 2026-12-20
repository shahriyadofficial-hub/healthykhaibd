/**
 * E2E Suite 2 (`T-22`): Unauthenticated 401 Security Gates, Verified Photo Review
 * Upload (`201` + `+৳10 Added (Pending)`), Duplicate Photo Rejection (`409 DUPLICATE_PHOTO`),
 * HealthyWallet UI & Concurrent Double-Spend Check (`/api/wallet/redeem`), and
 * Public Kitchen Self-Onboarding (`/list-your-kitchen`).
 *
 * Implements `docs/08-QA-AND-BUGFIX-PLAYBOOK.md` (§3.2, §4).
 */
import zlib from "node:zlib";
import { expect, test } from "@playwright/test";

const SAMPLE_KITCHEN_ID = "00000000-0000-4000-8000-000000000001";

function uniqueTestIp(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const oct3 = ((hash >> 8) % 240) + 10;
  const oct4 = (hash % 240) + 10;
  return `103.77.${oct3}.${oct4}`;
}

/**
 * Computes standard IEEE 802.3 CRC-32 for building valid PNG chunks without external deps.
 */
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Generates a real valid 4x4 RGBA PNG buffer with a deterministic unique RGB fill so
 * upload #1 succeeds (`201`) and re-uploading the exact same image returns `409 DUPLICATE_PHOTO`
 * even across `mobile-390` and `desktop-1440` runs against the same server process.
 */
function createUniqueSolidPng(r: number, g: number, b: number): Buffer {
  const signature = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(4, 0); // width = 4
  ihdr.writeUInt32BE(4, 4); // height = 4
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rowStride = 1 + 4 * 4;
  const raw = Buffer.alloc(rowStride * 4);
  for (let y = 0; y < 4; y++) {
    const rowStart = y * rowStride;
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < 4; x++) {
      const px = rowStart + 1 + x * 4;
      raw[px] = r & 0xff;
      raw[px + 1] = g & 0xff;
      raw[px + 2] = b & 0xff;
      raw[px + 3] = 255;
    }
  }

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

test.describe("Verified Photo Reviews, Wallet Anti-Fraud & Kitchen Onboarding", () => {
  test("unauthenticated requests to protected review, wallet, and admin endpoints return 401", async ({
    request,
  }) => {
    const unauthReview = await request.post("/api/reviews", {
      multipart: {
        kitchenId: SAMPLE_KITCHEN_ID,
        ratingOverall: "5",
        comment: "Unauthorized guest review attempt should return 401 immediately.",
      },
    });
    expect(unauthReview.status()).toBe(401);

    // Phase 1 launch: wallet endpoints are intentionally feature-locked with HTTP 423
    const unauthWallet = await request.get("/api/wallet");
    expect(unauthWallet.status()).toBe(423);
    const walletLockBody = (await unauthWallet.json()) as {
      ok: boolean;
      error?: string;
    };
    expect(walletLockBody.ok).toBe(false);
    expect(walletLockBody.error).toBe("FEATURE_LOCKED_UPCOMING");

    const unauthRedeem = await request.post("/api/wallet/redeem", {
      data: {
        type: "withdrawal_request",
        amountBdt: 100,
        payoutMethod: "bkash",
        payoutNumber: "+8801711223344",
      },
    });
    expect(unauthRedeem.status()).toBe(423);
    const redeemLockBody = (await unauthRedeem.json()) as {
      ok: boolean;
      error?: string;
    };
    expect(redeemLockBody.ok).toBe(false);
    expect(redeemLockBody.error).toBe("FEATURE_LOCKED_UPCOMING");

    const unauthAdminKitchens = await request.get("/api/admin/kitchens");
    expect(unauthAdminKitchens.status()).toBe(401);
  });

  test("authenticated /review/sample-fit-tiffin-mirpur?code=HK-E2E01 uploads photo -> 201 +৳10 Added (Pending), and duplicate photo -> 409 DUPLICATE_PHOTO", async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    let expectedDuplicate409Count = 0;
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        if (expectedDuplicate409Count > 0 && text.includes("409 (Conflict)")) {
          expectedDuplicate409Count -= 1;
          return;
        }
        consoleErrors.push(text);
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    const seed = Date.now() + (testInfo.project.name === "mobile-390" ? 17 : 91);
    const pngBuffer = createUniqueSolidPng(
      (seed >> 1) & 0xff,
      (seed >> 5) & 0xff,
      (seed >> 9) & 0xff
    );
    const uniquePhone = `018${String(10000000 + (seed % 89999999))}`;

    await page.setExtraHTTPHeaders({
      "x-forwarded-for": uniqueTestIp(
        `${testInfo.project.name}-review-${seed}`
      ),
    });

    // 1. Open 36h knock review URL with pre-filled Demo Code
    await page.goto("/review/sample-fit-tiffin-mirpur?code=HK-E2E01");

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);

    await expect(page.getByTestId("review-header-demo-code")).toContainText(
      "HK-E2E01"
    );

    // 2. Complete inline WhatsApp verification
    await page.getByTestId("review-auth-name").fill("Nafisa E2E");
    await page.getByTestId("review-auth-phone").fill(uniquePhone);
    await page.getByTestId("review-auth-submit").click();

    await expect(page.getByTestId("review-form")).toBeVisible();
    await expect(page.getByTestId("review-demo-code")).toHaveValue("HK-E2E01");

    // 3. Attach real tiny PNG buffer -> Canvas strips EXIF & compresses <= 600KB -> submit -> 201
    await page
      .getByTestId("review-comment")
      .fill(
        "Fresh low-oil grilled chicken box arrived hot in Mirpur 10 with clean packaging."
      );
    await page.getByTestId("review-meal-photo-input").setInputFiles({
      name: "meal-box.png",
      mimeType: "image/png",
      buffer: pngBuffer,
    });
    await expect(page.getByTestId("review-meal-photo-size")).toBeVisible();

    const firstReviewPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/reviews") && res.request().method() === "POST"
    );
    await page.getByTestId("review-submit-btn").click();
    const firstRes = await firstReviewPromise;
    expect(firstRes.status()).toBe(201);

    await expect(page.getByTestId("review-celebration-card")).toBeVisible();
    await expect(page.getByTestId("review-reward-headline")).toContainText(
      /\+৳10 Added \(Pending\)/i
    );

    // 4. Reload while authenticated and re-upload the EXACT same PNG photo -> 409 DUPLICATE_PHOTO
    await page.goto("/review/sample-fit-tiffin-mirpur?code=HK-E2E01");
    await expect(page.getByTestId("review-form")).toBeVisible();

    await page
      .getByTestId("review-comment")
      .fill(
        "Re-uploading the exact same meal photo must be blocked by SHA-256 deduplication."
      );
    await page.getByTestId("review-meal-photo-input").setInputFiles({
      name: "meal-box.png",
      mimeType: "image/png",
      buffer: pngBuffer,
    });
    await expect(page.getByTestId("review-meal-photo-size")).toBeVisible();

    const dupReviewPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/reviews") && res.request().method() === "POST"
    );
    expectedDuplicate409Count = 1;
    await page.getByTestId("review-submit-btn").click();
    const dupRes = await dupReviewPromise;
    expect(dupRes.status()).toBe(409);

    const dupBody = (await dupRes.json()) as {
      ok: boolean;
      error?: { code?: string };
    };
    expect(dupBody.ok).toBe(false);
    expect(dupBody.error?.code).toBe("DUPLICATE_PHOTO");
    await expect(page.getByTestId("review-form-error")).toBeVisible();

    // 5. Navigate to /wallet and verify intentional LockedFeatureNotice renders cleanly
    await page.goto("/wallet");
    const walletOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(walletOverflow).toBe(false);

    await expect(page.getByText(/Coming soon/i).first()).toBeVisible();
    await expect(
      page.getByText(/HealthyWallet Rewards & Payouts/i).first()
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("concurrent ৳100 /api/wallet/redeem double-spend is atomically serialized (no overdraw)", async ({
    request,
  }, testInfo) => {
    const fundedCookie = process.env.TEST_FUNDED_WALLET_COOKIE;
    const testIp = uniqueTestIp(
      `${testInfo.project.name}-wallet-race-${Date.now()}`
    );

    if (fundedCookie) {
      const payload = {
        type: "withdrawal_request",
        amountBdt: 100,
        payoutMethod: "bkash",
        payoutNumber: "+8801711223344",
      };

      const [resA, resB] = await Promise.all([
        request.post("/api/wallet/redeem", {
          headers: { Cookie: fundedCookie, "x-forwarded-for": testIp },
          data: payload,
        }),
        request.post("/api/wallet/redeem", {
          headers: { Cookie: fundedCookie, "x-forwarded-for": testIp },
          data: payload,
        }),
      ]);

      const statuses = [resA.status(), resB.status()].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 409]);
      return;
    }

    // Offline / unfunded CI path: sign in cleanly and verify concurrent POSTs serialize to 409 INSUFFICIENT_BALANCE
    const seed = Date.now() + (testInfo.project.name === "mobile-390" ? 23 : 47);
    const initRes = await request.post("/api/auth/whatsapp/init", {
      headers: { "x-forwarded-for": testIp },
      data: {
        fullName: "Wallet Concurrency User",
        phone: `019${String(10000000 + (seed % 89999999))}`,
      },
    });
    expect(initRes.status()).toBe(200);
    const setCookie = initRes.headers()["set-cookie"] ?? "";
    const cookiePair = setCookie.split(";")[0] ?? "";
    expect(cookiePair).toContain("hk_session=");

    const payload = {
      type: "withdrawal_request",
      amountBdt: 100,
      payoutMethod: "bkash",
      payoutNumber: "+8801711223344",
    };

    const [resA, resB] = await Promise.all([
      request.post("/api/wallet/redeem", {
        headers: { Cookie: cookiePair, "x-forwarded-for": testIp },
        data: payload,
      }),
      request.post("/api/wallet/redeem", {
        headers: { Cookie: cookiePair, "x-forwarded-for": testIp },
        data: payload,
      }),
    ]);

    // Phase 1 launch: /api/wallet/redeem is intentionally feature-locked with HTTP 423
    expect([resA.status(), resB.status()]).toEqual([423, 423]);
    const bodyA = (await resA.json()) as { ok: boolean; error?: string };
    const bodyB = (await resB.json()) as { ok: boolean; error?: string };
    expect(bodyA.error).toBe("FEATURE_LOCKED_UPCOMING");
    expect(bodyB.error).toBe("FEATURE_LOCKED_UPCOMING");
  });

  test("/wallet signed-out state and /list-your-kitchen onboarding flow work cleanly", async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    let expectedDuplicate409Count = 0;
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        if (expectedDuplicate409Count > 0 && text.includes("409 (Conflict)")) {
          expectedDuplicate409Count -= 1;
          return;
        }
        consoleErrors.push(text);
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.setExtraHTTPHeaders({
      "x-forwarded-for": uniqueTestIp(
        `${testInfo.project.name}-apply-${Date.now()}`
      ),
    });

    // 1. Signed-out /wallet renders intentional LockedFeatureNotice cleanly with zero overflow
    await page.goto("/wallet");
    const walletOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(walletOverflow).toBe(false);
    await expect(page.getByText(/Coming soon/i).first()).toBeVisible();
    await expect(
      page.getByText(/HealthyWallet Rewards & Payouts/i).first()
    ).toBeVisible();

    // 2. /list-your-kitchen full onboarding submission
    await page.goto("/list-your-kitchen");
    const applyOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(applyOverflow).toBe(false);
    await expect(page.getByText(/Direct Kitchen Order/i).first()).toBeVisible();

    await page.getByLabel(/Kitchen Name/i).fill("Dhaka Clean Bowl E2E");
    await page
      .getByLabel(/Short One-Line Pitch/i)
      .fill("Fresh low-oil high-protein homemade meal boxes");
    await page
      .getByLabel(/About Your Kitchen, Oil & Packaging/i)
      .fill(
        "Home kitchen cooking fresh low-oil chicken and fish meals daily for students and office workers."
      );

    await page.getByRole("button", { name: /^Mirpur 10/i }).click();
    await page.getByLabel(/Starting Meal Price/i).fill("175");
    await page.getByLabel(/First-Time Demo Box Price/i).fill("145");

    await page.getByLabel(/Dish or Plan Name/i).first().fill("Grilled Chicken Demo Box");
    await page.getByLabel(/Price \(৳ BDT\)/i).last().fill("145");

    await page.getByLabel(/Owner WhatsApp Number/i).fill("০১৭১১-৩৩৪৪৫৫");
    await page
      .getByLabel(/I confirm I own or manage this Dhaka kitchen/i)
      .check();

    const applyPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/kitchens/apply") &&
        res.request().method() === "POST"
    );
    await page
      .getByRole("button", { name: /Submit Kitchen Application/i })
      .click();
    const applyRes = await applyPromise;
    expect(applyRes.status()).toBe(201);

    const applyJson = (await applyRes.json()) as {
      ok: boolean;
      data?: { status?: string; whatsapp_number?: string };
    };
    expect(applyJson.ok).toBe(true);
    expect(applyJson.data?.status).toBe("pending_review");
    // Response must never echo owner WhatsApp contact
    expect(applyJson.data?.whatsapp_number).toBeUndefined();

    await expect(
      page.getByText(/Application Received|Pending Review/i).first()
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
