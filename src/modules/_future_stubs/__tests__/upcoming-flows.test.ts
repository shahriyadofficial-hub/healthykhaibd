/**
 * Unit and API route integration tests for upcoming Phase 2 locked flows:
 * 1. `UPCOMING_FEATURE_FLAGS` default-locked invariant (`false` across all 3 keys).
 * 2. `423 FEATURE_LOCKED_UPCOMING` (`Cache-Control: no-store`) on `/api/seller/inventory`,
 *    `/api/seller/profile`, and `/api/subscriptions`.
 * 3. `computeDailyInventoryPlan` accuracy for order counts, delivery schedule windows,
 *    and "what to buy" bazar shopping deficits + BDT budget.
 * 4. `buildCustomDateSubscriptionPlan` accuracy for weekly (7d) and monthly (30d)
 *    custom weekdays, skipped dates, and 1x/2x meal slot BDT calculations.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mock `server-only` so Vitest node runtime can import API routes cleanly.
vi.mock("server-only", () => ({}));

import {
  GET as getSellerInventory,
  PATCH as patchSellerInventory,
  POST as postSellerInventory,
} from "@/app/api/seller/inventory/route";
import {
  GET as getSellerProfile,
  PATCH as patchSellerProfile,
  POST as postSellerProfile,
} from "@/app/api/seller/profile/route";
import {
  GET as getSubscriptions,
  PATCH as patchSubscriptions,
  POST as postSubscriptions,
} from "@/app/api/subscriptions/route";
import {
  UPCOMING_FEATURE_FLAGS,
  isFeatureEnabled,
} from "@/lib/feature-flags";
import { computeDailyInventoryPlan } from "@/modules/_future_stubs/seller-inventory/calculator";
import {
  sellerInventoryBatchSchema,
  sellerProfileUpdateSchema,
} from "@/modules/_future_stubs/seller-inventory/schemas";
import { buildCustomDateSubscriptionPlan } from "@/modules/_future_stubs/subscriptions/calculator";
import { customSubscriptionSchema } from "@/modules/_future_stubs/subscriptions/schemas";

describe("Phase 2 Upcoming Flows (Locked Behind Feature Flags)", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.HK_PHASE2_STAGING_FLAGS;
    delete process.env.VERCEL_ENV;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("keeps all 6 upcoming feature flags strictly locked (false) by default", () => {
    expect(UPCOMING_FEATURE_FLAGS).toEqual({
      sellerInventory: false,
      customSubscriptions: false,
      sellerSelfPortal: false,
      walletRewards: false,
      dietPlan: false,
      healthyBuddy: false,
    });

    expect(isFeatureEnabled("sellerInventory")).toBe(false);
    expect(isFeatureEnabled("customSubscriptions")).toBe(false);
    expect(isFeatureEnabled("sellerSelfPortal")).toBe(false);
    expect(isFeatureEnabled("walletRewards")).toBe(false);
    expect(isFeatureEnabled("dietPlan")).toBe(false);
    expect(isFeatureEnabled("healthyBuddy")).toBe(false);

    // Even if staging override env var is present, production never unlocks defaults.
    process.env.VERCEL_ENV = "production";
    process.env.HK_PHASE2_STAGING_FLAGS =
      "sellerInventory,customSubscriptions,sellerSelfPortal";
    expect(isFeatureEnabled("sellerInventory")).toBe(false);
    expect(isFeatureEnabled("customSubscriptions")).toBe(false);
    expect(isFeatureEnabled("sellerSelfPortal")).toBe(false);
  });

  it("returns HTTP 423 FEATURE_LOCKED_UPCOMING with Cache-Control: no-store across all locked endpoints", async () => {
    const calls: Array<{
      name: string;
      expectedFeature: string;
      responsePromise: Promise<Response>;
    }> = [
      {
        name: "GET /api/seller/inventory",
        expectedFeature: "sellerInventory",
        responsePromise: getSellerInventory(
          new Request("http://localhost:3000/api/seller/inventory", {
            method: "GET",
          })
        ),
      },
      {
        name: "POST /api/seller/inventory",
        expectedFeature: "sellerInventory",
        responsePromise: postSellerInventory(
          new Request("http://localhost:3000/api/seller/inventory", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({}),
          })
        ),
      },
      {
        name: "PATCH /api/seller/inventory",
        expectedFeature: "sellerInventory",
        responsePromise: patchSellerInventory(
          new Request("http://localhost:3000/api/seller/inventory", {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({}),
          })
        ),
      },
      {
        name: "GET /api/seller/profile",
        expectedFeature: "sellerSelfPortal",
        responsePromise: getSellerProfile(
          new Request("http://localhost:3000/api/seller/profile", {
            method: "GET",
          })
        ),
      },
      {
        name: "POST /api/seller/profile",
        expectedFeature: "sellerSelfPortal",
        responsePromise: postSellerProfile(
          new Request("http://localhost:3000/api/seller/profile", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({}),
          })
        ),
      },
      {
        name: "PATCH /api/seller/profile",
        expectedFeature: "sellerSelfPortal",
        responsePromise: patchSellerProfile(
          new Request("http://localhost:3000/api/seller/profile", {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({}),
          })
        ),
      },
      {
        name: "GET /api/subscriptions",
        expectedFeature: "customSubscriptions",
        responsePromise: getSubscriptions(
          new Request("http://localhost:3000/api/subscriptions", {
            method: "GET",
          })
        ),
      },
      {
        name: "POST /api/subscriptions",
        expectedFeature: "customSubscriptions",
        responsePromise: postSubscriptions(
          new Request("http://localhost:3000/api/subscriptions", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({}),
          })
        ),
      },
      {
        name: "PATCH /api/subscriptions",
        expectedFeature: "customSubscriptions",
        responsePromise: patchSubscriptions(
          new Request("http://localhost:3000/api/subscriptions", {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({}),
          })
        ),
      },
    ];

    for (const call of calls) {
      const response = await call.responsePromise;
      expect(response.status, `${call.name} should return 423`).toBe(423);
      expect(response.headers.get("cache-control")).toContain("no-store");

      const body = (await response.json()) as {
        ok: boolean;
        error: string;
        phase: string;
        feature: string;
        message: string;
      };
      expect(body.ok).toBe(false);
      expect(body.error).toBe("FEATURE_LOCKED_UPCOMING");
      expect(body.phase).toBe("Phase 2");
      expect(body.feature).toBe(call.expectedFeature);
      expect(body.message.length).toBeGreaterThan(10);
    }
  });

  it("computes daily orders, chronological delivery schedule, and bazar shopping deficits accurately", () => {
    const plan = computeDailyInventoryPlan({
      batches: [
        {
          id: "batch-dinner",
          batchDate: "2027-01-03",
          deliverySlot: "dinner",
          deliveryWindowLabel: "7:30 PM – 8:30 PM",
          maxBoxes: 30,
          ordersCount: 15,
          prepStatus: "scheduled",
          menuOrders: [{ menuItemId: "dish-chicken", servings: 15 }],
        },
        {
          id: "batch-lunch",
          batchDate: "2027-01-03",
          deliverySlot: "lunch",
          deliveryWindowLabel: "12:30 PM – 1:30 PM",
          maxBoxes: 40,
          ordersCount: 25,
          prepStatus: "prepping",
          menuOrders: [{ menuItemId: "dish-chicken", servings: 25 }],
        },
      ],
      menuIngredients: [
        {
          menuItemId: "dish-chicken",
          ingredientId: "ing-chicken",
          qtyPerServing: 0.2,
        },
        {
          menuItemId: "dish-chicken",
          ingredientId: "ing-rice",
          qtyPerServing: 0.15,
        },
        {
          menuItemId: "dish-chicken",
          ingredientId: "ing-box",
          qtyPerServing: 1,
        },
      ],
      stock: [
        {
          ingredientId: "ing-chicken",
          name: "Chicken Breast",
          unit: "kg",
          stockQty: 3, // Needed = 40 * 0.2 = 8kg -> toBuy = 5kg * 400 = ৳2,000
          reorderThreshold: 2,
          unitCostBdt: 400,
        },
        {
          ingredientId: "ing-rice",
          name: "Miniket Rice",
          unit: "kg",
          stockQty: 10, // Needed = 40 * 0.15 = 6kg -> toBuy = 0kg (remaining 4kg > 2kg threshold)
          reorderThreshold: 2,
          unitCostBdt: 80,
        },
        {
          ingredientId: "ing-box",
          name: "Meal Box",
          unit: "pcs",
          stockQty: 35, // Needed = 40 * 1 = 40 -> toBuy = 5pcs * 15 = ৳75
          reorderThreshold: 10,
          unitCostBdt: 15,
        },
      ],
    });

    expect(plan.totalOrdersCount).toBe(40);
    expect(plan.totalCapacityBoxes).toBe(70);
    expect(plan.remainingCapacityBoxes).toBe(30);
    expect(plan.utilizationPercent).toBe(57);

    // Chronological sort places lunch before dinner on the same date.
    expect(plan.deliverySchedule.map((s) => s.deliverySlot)).toEqual([
      "lunch",
      "dinner",
    ]);
    expect(plan.deliverySchedule[0]?.remainingBoxes).toBe(15);
    expect(plan.deliverySchedule[1]?.remainingBoxes).toBe(15);

    const chicken = plan.shoppingList.find((i) => i.ingredientId === "ing-chicken");
    const rice = plan.shoppingList.find((i) => i.ingredientId === "ing-rice");
    const box = plan.shoppingList.find((i) => i.ingredientId === "ing-box");

    expect(chicken?.requiredQty).toBe(8);
    expect(chicken?.toBuyQty).toBe(5);
    expect(chicken?.estimatedCostBdt).toBe(2000);
    expect(chicken?.needsReorder).toBe(true);

    expect(rice?.requiredQty).toBe(6);
    expect(rice?.toBuyQty).toBe(0);
    expect(rice?.estimatedCostBdt).toBe(0);
    expect(rice?.needsReorder).toBe(false);

    expect(box?.toBuyQty).toBe(5);
    expect(box?.estimatedCostBdt).toBe(75);

    expect(plan.totalBazarBudgetBdt).toBe(2075);
    expect(plan.prepReadiness.isBazarRequired).toBe(true);
    expect(plan.prepReadiness.preppingCount).toBe(1);
  });

  it("builds accurate weekly (7d) and monthly (30d) custom-date subscription schedules with skipped dates", () => {
    // 2027-01-03 is a Sunday (weekday = 0). Sun-Thu = [0, 1, 2, 3, 4] -> 5 days in 7d window.
    // Skipping 2027-01-05 (Tue) leaves 4 active delivery days.
    const weekly = buildCustomDateSubscriptionPlan({
      planType: "weekly",
      startDate: "2027-01-03",
      selectedWeekdays: [0, 1, 2, 3, 4],
      skippedDates: ["2027-01-05", "2027-01-08"], // 2027-01-08 is Friday (already unselected)
      mealSlot: "lunch",
      pricePerMealBdt: 160,
    });

    expect(weekly.totalWindowDays).toBe(7);
    expect(weekly.startDate).toBe("2027-01-03");
    expect(weekly.endDate).toBe("2027-01-09");
    expect(weekly.customDates).toEqual([
      "2027-01-03",
      "2027-01-04",
      "2027-01-06",
      "2027-01-07",
    ]);
    expect(weekly.skippedDates).toEqual(["2027-01-05"]);
    expect(weekly.totalActiveDays).toBe(4);
    expect(weekly.totalSkippedCount).toBe(1);
    expect(weekly.totalMeals).toBe(4);
    expect(weekly.estimatedTotalBdt).toBe(640);

    // Monthly (30 days) with "both" (lunch + dinner = 2 meals/day) across all 7 weekdays, skipping 2 dates.
    const monthly = buildCustomDateSubscriptionPlan({
      planType: "monthly",
      startDate: "2027-01-03",
      selectedWeekdays: [0, 1, 2, 3, 4, 5, 6],
      skippedDates: ["2027-01-10", "2027-01-20"],
      mealSlot: "both",
      pricePerMealBdt: 150,
    });

    expect(monthly.totalWindowDays).toBe(30);
    expect(monthly.startDate).toBe("2027-01-03");
    expect(monthly.endDate).toBe("2027-02-01");
    expect(monthly.mealsPerActiveDay).toBe(2);
    expect(monthly.totalActiveDays).toBe(28);
    expect(monthly.totalSkippedCount).toBe(2);
    expect(monthly.totalMeals).toBe(56);
    expect(monthly.estimatedTotalBdt).toBe(8400);
  });

  it("validates Phase 2 Zod schemas (BD phone normalization, batch bounds, custom subscription inputs)", () => {
    const profileParsed = sellerProfileUpdateSchema.safeParse({
      kitchenId: "00000000-0000-4000-8000-000000000001",
      whatsappNumber: "০১৭১২-৩৪৫৬৭৮",
      areaSlugs: ["mirpur-10", "dhanmondi"],
    });
    expect(profileParsed.success).toBe(true);
    if (profileParsed.success) {
      expect(profileParsed.data.whatsappNumber).toBe("+8801712345678");
    }

    const overCapacityBatch = sellerInventoryBatchSchema.safeParse({
      kitchenId: "00000000-0000-4000-8000-000000000001",
      batchDate: "2027-01-03",
      deliverySlot: "lunch",
      deliveryWindowLabel: "12:30 PM – 1:30 PM",
      maxBoxes: 20,
      ordersCount: 25,
    });
    expect(overCapacityBatch.success).toBe(false);

    const subParsed = customSubscriptionSchema.safeParse({
      kitchenId: "00000000-0000-4000-8000-000000000001",
      planType: "weekly",
      mealSlot: "dinner",
      startDate: "2027-01-03",
      selectedWeekdays: [0, 2, 4],
      skippedDates: ["2027-01-05"],
      pricePerMealBdt: 165,
    });
    expect(subParsed.success).toBe(true);
  });
});
