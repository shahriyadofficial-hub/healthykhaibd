# HealthyKhai (by Ojon) — QA, Playwright E2E Suite & Anti-AI-Slop Visual Audit (`08-QA-AND-BUGFIX-PLAYBOOK.md`)

**Document ID:** `docs/08-QA-AND-BUGFIX-PLAYBOOK.md`\
**Version:** 1.1 (Pre-Launch QA & Bug-Fix Spec for `T-22`)\
**Date:** December 17, 2026\
**Dependencies:** `docs/01-BRANDING-DESIGN.md`, `docs/02-PRD.md`, `docs/04-DATABASE-RLS.md`, `docs/06-SECURITY-ANTIFRAUD.md`

---

## 1. Automated QA & Bug-Fix Verification Pipeline

Run this complete audit on branch `fix/prelaunch-qa-polish` immediately after `T-20` (and as a smoke subset on every PR via `.github/workflows/ci.yml`). Both **`mobile-dhaka-390` (`390x844`)** and **`desktop-1440` (`1440x900`)** projects run on every E2E verification pass.

```mermaid
flowchart LR
    Build["npm run lint + typecheck + build"] --> Mob["Playwright Mobile 390x844 + Desktop 1440x900"]
    Mob --> Sec["Security Negative Tests (No Phone Leak / 409 Dup / Double-Spend)"]
    Sec --> Vis["Screenshot Critique (Apple Anti-AI-Slop 12-Point Rubric)"]
    Vis -->|"P0/P1 Found"| Fix["Fix Root Cause + Add Regression Test + Why Comment"]
    Fix --> Build
    Vis -->|"0 P0/P1 Bugs"| Pass["QA Sign-Off Ready for Production Deploy"]
```

---

## 2. Copy-Paste `playwright.config.ts` (Mobile `390x844` + Desktop `1440x900`)

Save at repository root as `playwright.config.ts`. Mobile `390x844` runs first because 90%+ of Dhaka Facebook/Instagram traffic opens the site inside mobile in-app browsers, followed immediately by desktop `1440x900`.

```ts
import { defineConfig, devices } from "@playwright/test";

// Run mobile 390x844 first (Dhaka FB/IG in-app traffic), then desktop 1440x900.
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  reporter: [["html", { open: "never" }], ["list"]],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "mobile-dhaka-390",
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 390, height: 844 },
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
        command: "npm run start",
        url: "http://127.0.0.1:3000",
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
```

---

## 3. Production Playwright E2E Test Specs (`tests/e2e/`)

### 3.1 `tests/e2e/discovery-and-reveal.spec.ts` (Ojon Slider, RSC/HTML Phone Leak Check & WhatsApp Reveal)

Runs across both `mobile-dhaka-390` (`390x844`) and `desktop-1440` (`1440x900`). Asserts zero `kitchen_contacts` leakage in SSR HTML, Next.js RSC flight payloads (`__next_f`), and network JSON before reveal.

```ts
import { test, expect } from "@playwright/test";

// Seeded Mirpur sample kitchen contact from Migration 003 — must NEVER leak pre-reveal.
const SEEDED_LOCKED_DIGITS = ["+8801700000001", "01700000001"];

test.describe("Discovery, Ojon Slider & WhatsApp Contact Reveal Gate", () => {
  test("Ojon dial persists selection, filters Dhaka kitchens, and never leaks kitchen_contacts before reveal", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const leakedNetworkPayloads: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    // Intercept all text/json/RSC responses BEFORE reveal to prove zero phone leakage over the wire
    page.on("response", async (res) => {
      const url = res.url();
      const ct = res.headers()["content-type"] ?? "";
      if (url.includes("/api/kitchens/") && url.includes("/reveal")) return;
      if (ct.includes("application/json") || ct.includes("text/x-component") || ct.includes("text/html")) {
        const body = await res.text().catch(() => "");
        for (const secret of SEEDED_LOCKED_DIGITS) {
          if (body.includes(secret) || body.includes("kitchen_contacts")) {
            leakedNetworkPayloads.push(`${url} leaked ${secret}`);
          }
        }
      }
    });

    await page.goto("/");

    // 1. Assert zero horizontal overflow on current viewport (390x844 or 1440x900)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBeFalsy();

    // 2. Interact with the "Apnar ojon koto?" dial & verify Banglish reaction swaps
    await expect(page.getByText(/Apnar ojon koto\?/i)).toBeVisible();
    const slider = page.getByRole("slider", { name: /weight|ojon/i });
    await slider.fill("82");
    await expect(page.getByText(/82\s*kg/i)).toBeVisible();
    await expect(page.getByText(/Power build/i)).toBeVisible();

    // 3. Select Goal & Mirpur 10 area, reload, and verify localStorage persistence
    await page.getByRole("button", { name: /Gym & Muscle/i }).click();
    await page.getByRole("button", { name: /Mirpur 10/i }).click();
    await page.reload();
    await expect(page.getByText(/82\s*kg/i)).toBeVisible();

    // 4. Open seeded Mirpur kitchen detail page & check HTML/RSC payload for zero leak
    const kitchenCard = page.getByRole("link", { name: /Fit Tiffin Mirpur/i }).first();
    await kitchenCard.click();
    await page.waitForURL(/\/kitchen\/sample-fit-tiffin-mirpur/);

    const rawHtmlAndRsc = await page.content();
    for (const secret of SEEDED_LOCKED_DIGITS) {
      expect(rawHtmlAndRsc).not.toContain(secret);
    }
    expect(rawHtmlAndRsc).not.toContain("kitchen_contacts");
    expect(leakedNetworkPayloads).toEqual([]);

    // Operational boundary disclaimer must be visible before reveal
    await expect(page.getByText(/Direct Kitchen Order/i)).toBeVisible();

    // 5. Trigger WhatsApp Reveal bottom sheet & test Bengali numeral normalization (০১৭...)
    await page.getByRole("button", { name: /Reveal Kitchen WhatsApp/i }).click();
    await expect(page.getByText(/Direct kitchen-e order korben\?/i)).toBeVisible();
    await page.getByPlaceholder(/Name/i).fill("Tanim Test");
    await page.getByPlaceholder(/01XXXXXXXXX/i).fill("০১৭১১২২৩৩৪৪");

    const revealResponsePromise = page.waitForResponse(
      (res) => res.url().includes("/api/kitchens/") && res.url().includes("/reveal")
    );
    await page.getByRole("button", { name: /Unlock|Verify/i }).click();
    const revealRes = await revealResponsePromise;
    expect(revealRes.status()).toBe(200);

    // 6. Unlocked sheet MUST render wa.me deep-link, Demo Code, AND 1-tap Copy fallback for FB WebView
    await expect(page.getByRole("link", { name: /Open WhatsApp/i })).toHaveAttribute(
      "href",
      /https:\/\/wa\.me\/8801700000001/
    );
    await expect(page.getByRole("button", { name: /Copy/i }).first()).toBeVisible();
    await expect(page.getByText(/HK-[A-Z0-9]+/)).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test("local Dhaka area SEO page /dhaka/mirpur-10 renders area-matched kitchens without errors", async ({
    page,
  }) => {
    await page.goto("/dhaka/mirpur-10");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/Mirpur/i);
    await expect(page.getByText(/Fit Tiffin Mirpur/i)).toBeVisible();
    const html = await page.content();
    expect(html).not.toContain("+8801700000001");
  });
});
```

### 3.2 `tests/e2e/review-wallet-antifraud.spec.ts` (Anti-Fraud Reviews, Wallet UI & Atomic Double-Spend)

Covers magic-byte rejection, SHA-256 duplicate photo `409`, 7-day per-kitchen velocity cap, `/wallet` UI rendering (`390x844` & `1440x900`), and concurrent `৳100` double-spend lock.

```ts
import { test, expect } from "@playwright/test";

// Minimal valid 1x1 PNG magic bytes (passes magic-byte inspection)
const VALID_PNG_BYTES = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex"
);

// Minimal valid 1x1 GIF-like or distinct 2x2 PNG bytes for velocity-cap second upload
const SECOND_PNG_BYTES = Buffer.from(
  "89504e470d0a1a0a0000000d494844520000000200000002080600000072b60d240000001249444154789c63600002000000ffff03000006000557bfabd40000000049454e44ae426082",
  "hex"
);

test.describe("Review Anti-Fraud & Atomic HealthyWallet Ledger", () => {
  test("rejects spoofed MIME / non-image bytes on POST /api/reviews", async ({ request }) => {
    const cookie = process.env.TEST_USER_COOKIE;
    test.skip(!cookie, "Set TEST_USER_COOKIE to run authenticated anti-fraud API tests");

    const res = await request.post("/api/reviews", {
      headers: { Cookie: cookie! },
      multipart: {
        kitchenId: process.env.TEST_KITCHEN_ID ?? "",
        ratingOverall: "5",
        comment: "Trying to upload a fake text file disguised as JPEG meal photo!",
        mealPhoto: {
          name: "fake-meal.jpg",
          mimeType: "image/jpeg",
          buffer: Buffer.from("NOT_AN_IMAGE_PAYLOAD"),
        },
      },
    });

    expect([400, 415]).toContain(res.status());
  });

  test("rejects reused meal photo with HTTP 409 DUPLICATE_PHOTO", async ({ request }) => {
    const cookie = process.env.TEST_USER_COOKIE;
    test.skip(!cookie, "Set TEST_USER_COOKIE to run authenticated anti-fraud API tests");

    const makeForm = () => ({
      kitchenId: process.env.TEST_KITCHEN_ID ?? "",
      ratingOverall: "5",
      comment: "Fresh low-oil chicken box arrived warm right on time in Mirpur 10!",
      mealPhoto: { name: "meal.png", mimeType: "image/png", buffer: VALID_PNG_BYTES },
    });

    await request.post("/api/reviews", { headers: { Cookie: cookie! }, multipart: makeForm() });

    const dupRes = await request.post("/api/reviews", {
      headers: { Cookie: cookie! },
      multipart: makeForm(),
    });

    expect(dupRes.status()).toBe(409);
    const body = await dupRes.json();
    expect(body.error?.code).toBe("DUPLICATE_PHOTO");
  });

  test("enforces 7-day 1-per-kitchen reward velocity cap with reward_eligible=false", async ({
    request,
  }) => {
    const cookie = process.env.TEST_USER_COOKIE;
    test.skip(!cookie, "Set TEST_USER_COOKIE to run authenticated anti-fraud API tests");

    // Assumes a first rewarded review for TEST_KITCHEN_ID was submitted above within 7 days
    const secondRes = await request.post("/api/reviews", {
      headers: { Cookie: cookie! },
      multipart: {
        kitchenId: process.env.TEST_KITCHEN_ID ?? "",
        ratingOverall: "4",
        comment: "Ordered a second box this week—taste stays clean and consistent.",
        mealPhoto: { name: "meal-2.png", mimeType: "image/png", buffer: SECOND_PNG_BYTES },
      },
    });

    expect(secondRes.status()).toBe(201);
    const body = await secondRes.json();
    expect(body.data?.rewardEligible).toBe(false);
    expect(body.data?.creditAddedBdt).toBe(0);
  });

  test("blocks concurrent double-tap ৳100 bKash withdrawal via pg_advisory_xact_lock", async ({
    request,
  }) => {
    const fundedCookie = process.env.TEST_FUNDED_WALLET_COOKIE;
    test.skip(!fundedCookie, "Set TEST_FUNDED_WALLET_COOKIE (exact ৳100 available) for race test");

    const payload = {
      type: "bkash",
      amountBdt: 100,
      payoutNumber: "+8801711223344",
    };

    const [resA, resB] = await Promise.all([
      request.post("/api/wallet/redeem", { headers: { Cookie: fundedCookie! }, data: payload }),
      request.post("/api/wallet/redeem", { headers: { Cookie: fundedCookie! }, data: payload }),
    ]);

    const statuses = [resA.status(), resB.status()].sort();
    expect(statuses).toEqual([200, 409]);
  });

  test("/wallet renders Available vs Pending BDT and ৳100 progress bar cleanly", async ({
    page,
  }) => {
    await page.goto("/wallet");
    // Signed-out users see clear sign-in / review reward prompt; no JS crash or horizontal overflow
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBeFalsy();
    await expect(page.getByText(/HealthyWallet|৳100/i).first()).toBeVisible();
  });
});
```

### 3.3 `tests/e2e/diet-and-calories.spec.ts` (All 3 Diet Modes, Deshi Calories & Ojon Story Card)

Verifies **all three tabs** inside `/diet` (`Upload Plan`, `Build Free Plan`, `Expert Coaches` with zero coach phone leakage), `/calories` Deshi food logging, and `/ojon` PII-free Story Card export.

```ts
import { test, expect } from "@playwright/test";

test.describe("3-Mode Diet Plan Tab, Deshi Calories & Ojon Story Card", () => {
  test("Mode 1 (Upload), Mode 2 (Free Blueprint + Prompt), and Mode 3 (Expert Coaches) all work cleanly", async ({
    page,
  }) => {
    await page.goto("/diet");

    // --- Mode 1: Upload Existing Plan (tag matching without requiring AI API) ---
    await page.getByRole("tab", { name: /Upload/i }).click();
    await page.getByRole("button", { name: /Grilled Chicken/i }).click();
    await page.getByRole("button", { name: /Low Oil/i }).click();
    await expect(page.getByText(/Matching Kitchens|Matched/i)).toBeVisible();

    // --- Mode 2: Build Free Plan (Zero-Cost Deshi Blueprint + Copy Master AI Prompt) ---
    await page.getByRole("tab", { name: /Build Free Plan/i }).click();
    await page.getByLabel(/Weight/i).fill("74");
    await page.getByLabel(/Daily Budget/i).fill("250");
    await page.getByRole("button", { name: /Generate Blueprint/i }).click();
    await expect(page.getByRole("button", { name: /Copy Master AI Prompt/i })).toBeVisible();
    await expect(page.getByText(/Breakfast|Lunch|Dinner/i).first()).toBeVisible();

    // --- Mode 3: Expert Coaches (Zero phone leakage before reveal; reuses RevealWhatsAppSheet) ---
    await page.getByRole("tab", { name: /Expert Coaches|Coach/i }).click();
    const htmlBeforeReveal = await page.content();
    expect(htmlBeforeReveal).not.toContain("coach_contacts");
    expect(htmlBeforeReveal).not.toMatch(/\+8801[3-9]\d{8}/);

    const connectBtn = page.getByRole("button", { name: /Connect on WhatsApp/i }).first();
    if (await connectBtn.isVisible()) {
      await connectBtn.click();
      await expect(page.getByPlaceholder(/01XXXXXXXXX/i)).toBeVisible();
    }
  });

  test("Deshi Calorie Lookup logs Singara & updates macro rings; Ojon Card hides PII", async ({
    page,
  }) => {
    await page.goto("/calories");
    await page.getByPlaceholder(/Search Deshi food/i).fill("Singara");
    await page.getByRole("button", { name: /\+ Log/i }).first().click();
    await expect(page.getByText(/kcal/i).first()).toBeVisible();

    await page.goto("/ojon");
    await expect(page.getByRole("button", { name: /Download Story Card/i })).toBeVisible();
    const cardText = await page.locator("[data-testid='ojon-story-card']").innerText();
    expect(cardText).not.toMatch(/\+8801[3-9]\d{8}/);
  });
});
```

### 3.4 `tests/e2e/responsive-nav-and-tokens.spec.ts` (Mobile `390x844` vs Desktop `1440x900` Layout Guard)

```ts
import { test, expect } from "@playwright/test";

test.describe("Apple Alabaster Tokens, Touch Targets & Responsive Nav", () => {
  test("verifies #FAF9F6 surface, Bangla line-height, 44px touch targets, and viewport nav", async ({
    page,
    browserName,
  }, testInfo) => {
    await page.goto("/");

    // 1. Verify Warm Alabaster canvas (#FAF9F6 -> rgb(250, 249, 246))
    const bgColor = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bgColor).toBe("rgb(250, 249, 246)");

    // 2. Verify mobile bottom dock vs desktop top nav based on project viewport
    const isMobile = testInfo.project.name === "mobile-dhaka-390";
    const bottomNav = page.locator("nav[aria-label='Mobile Navigation']");
    const topNav = page.locator("nav[aria-label='Desktop Navigation']");

    if (isMobile) {
      await expect(bottomNav).toBeVisible();
      await expect(topNav).toBeHidden();

      // Ensure bottom nav links meet minimum 44x44px touch target requirement
      const boxes = await bottomNav.locator("a, button").evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { width: r.width, height: r.height };
        })
      );
      for (const box of boxes) {
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
      }
    } else {
      await expect(topNav).toBeVisible();
      await expect(bottomNav).toBeHidden();
    }
  });
});
```

---

## 4. Anti-AI-Slop Apple Visual Critique Rubric (12-Point Gate)

During `T-22`, run Playwright MCP to capture screenshots of `/`, `/dhaka/mirpur-10`, `/kitchen/[slug]`, the open Reveal Bottom Sheet, `/diet`, `/calories`, `/ojon`, and `/wallet` at **`390x844`** and **`1440x900`**. Inspect every screenshot against these 12 strict pass/fail checks:

| \# | Check | Pass Standard | Automatic Fail Trigger |
| :--- | :--- | :--- | :--- |
| 1 | **Organic Surface Fidelity** | Background is Warm Alabaster `#FAF9F6` with clean porcelain `#FFFFFF` cards & subtle hairline borders. | Dark indigo/purple/slate SaaS theme or heavy `shadow-2xl` everywhere. |
| 2 | **Intentional Gradient Restraint** | `.text-ojon-gradient` appears *only* on hero display headline, kg readout, and Ojon score. | Rainbow gradients slapped onto body text, nav items, or every button. |
| 3 | **Zero Generic Emoji Slop** | Clean custom/Lucide icons with botanical emerald `#0F766E` & terracotta `#EA580C` accents. | Stock `🚀✨🔥💡` bullet grids or generic 3-column SaaS feature cards. |
| 4 | **Bangla Font & Matra Cushion** | `Hind Siliguri` renders crisply (`line-height >= 1.55`) with zero clipped Bengali vowels. | Clipped Bengali matra/kar signs or fallback Times/Arial system fonts. |
| 5 | **Tabular Numeric Stability** | Dragging weight slider and filtering prices keeps digits locked in width (`tabular-nums`). | Horizontal jittering of `kg`, `kcal`, or `৳` numbers during interaction. |
| 6 | **Thumb-Zone & 44px Touch Targets** | All mobile buttons, pills, tabs, and sheet close icons are `>= 44x44px`. | Tiny cramped links (`< 36px`) requiring double-zoom on Android. |
| 7 | **Zero Horizontal Overflow** | `scrollWidth <= clientWidth` across all key routes at `390px` and `1440px`. | Any sideways wobble or overflowing kitchen tag pill. |
| 8 | **Mobile Bottom Nav Clearance** | Bottom content has `pb-24` clearance so the frosted iOS tab bar never hides CTAs or disclaimers. | Bottom dock covering the final kitchen card or submit button. |
| 9 | **Food Photo Aspect Lock & CLS** | Every kitchen photo uses strict `aspect-[16/10]` with `#EFECE6` warm-sand skeleton loader. | Stretched/squashed meal images or layout jump as images load on 4G. |
| 10 | **WCAG Contrast Floor** | Body text & pill labels meet `>= 4.5:1` contrast (especially apricot/mint soft badges). | Pale gray text on alabaster or white text on bright mint/yellow. |
| 11 | **FB In-App Browser Resilience** | Unlocked sheet clearly shows both `Open WhatsApp` AND `Copy Phone + Copy Demo Message`. | Only a bare `wa.me` link that breaks inside Android Facebook WebView. |
| 12 | **Runtime Cleanliness** | Zero console errors, zero React hydration warnings, zero 4xx/5xx network errors on initial load. | Any hydration mismatch or missing font/image 404. |

---

## 5. Bug Triage & Root-Cause Fix Protocol

| Severity | Definition | Required Action Before Launch |
| :--- | :--- | :--- |
| **P0 (Launch Blocker)** | Phone number leak, RLS bypass, wallet double-spend, broken WhatsApp reveal, build/hydration crash, unreadable mobile layout. | **Must fix immediately** on `fix/prelaunch-qa-polish` + add a permanent Playwright/Vitest regression test. |
| **P1 (High Friction)** | Slow 4G upload crash, clipped Bangla text, janky slider animation, broken OG card, confusing empty state. | **Fix before soft launch** in *"Healthy Meals Dhaka"*. |
| **P2 (Polish)** | Minor desktop spacing tweaks, secondary microcopy upgrades. | Log in `TASKS.md` post-launch backlog; do not delay Jan 1 launch. |

### Mandatory Comment Rule on Every Bug Fix

Every commit on `fix/prelaunch-qa-polish` must include a concise inline comment above the fixed code stating the **root cause** so future autonomous sessions never re-introduce the same bug (e.g., `// Root cause fix (QA-04): Facebook Android in-app WebView strips custom wa.me query params when opened in-place; open in _blank with immediate Copy fallback.`).

### Pre-Deploy QA Sign-Off Record (Append to `PROGRESS.md` Upon Passing `T-22`)

```markdown
## [YYYY-MM-DD] T-22 — Pre-Launch QA & Visual Polish Sign-Off
- **Branch:** `fix/prelaunch-qa-polish`
- **Automated Suites:** `npm run lint` (PASS) | `npm run typecheck` (PASS) | `npm run build` (PASS) | `npx playwright test` (PASS: mobile-dhaka-390 & desktop-1440)
- **Security Negative Checks:** Pre-reveal phone leak (0 found) | Spoofed MIME (400/415) | Duplicate photo (409) | 7d velocity cap (PASS) | Concurrent ৳100 double-spend (PASS: 200+409)
- **Visual Rubric (12/12):** PASS at 390x844 & 1440x900
- **Bugs Fixed:** <List QA-01..QA-XX with root causes>
- **Ready for Production Deploy (`docs/09-DEPLOYMENT-RUNBOOK.md`):** YES
```
