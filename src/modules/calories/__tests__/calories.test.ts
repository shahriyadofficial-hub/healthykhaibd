/**
 * Unit & API security tests for T-19: Deshi 80+ Food Calorie Lookup, Apple Macro Rings,
 * Health Insights & `/api/calories/log`.
 *
 * Verifies:
 * 1. `deshi-foods.json` has >= 82 unique items across all 8 categories with valid
 *    non-negative macros and matches key English, Banglish, and Bangla search terms.
 * 2. `GET`, `POST`, and `DELETE /api/calories/log` enforce `401 UNAUTHORIZED` for guests
 *    with `Cache-Control: no-store`.
 * 3. Authenticated User A can log, list, and delete their own calorie entry with Zod validation.
 * 4. Cross-user IDOR protection: User B cannot read or delete User A's calorie log (`404`).
 * 5. Fail-closed `503 SERVICE_UNAVAILABLE` guard when `VERCEL=1` without Supabase credentials.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetInMemoryRateLimiter } from "@/lib/rate-limit";
import type { PublicUserDTO } from "@/lib/supabase/types";

const userA: PublicUserDTO = {
  id: "11111111-1111-4111-8111-111111111111",
  display_name: "Tanvir Mirpur",
  area_slug: "mirpur-10",
  role: "user",
};

const userB: PublicUserDTO = {
  id: "22222222-2222-4222-8222-222222222222",
  display_name: "Sadia Dhanmondi",
  area_slug: "dhanmondi",
  role: "user",
};

const getSessionUserMock = vi.fn<() => Promise<PublicUserDTO | null>>();

// Allow Vitest node runtime to import server-only route handlers cleanly.
vi.mock("server-only", () => ({}));

vi.mock("@/modules/auth/session", () => ({
  getSessionUser: () => getSessionUserMock(),
}));

import {
  DELETE as deleteCalorieLogRoute,
  GET as getCalorieLogRoute,
  POST as postCalorieLogRoute,
} from "@/app/api/calories/log/route";
import deshiFoodsRaw from "@/modules/calories/deshi-foods.json";
import {
  DESHI_FOOD_CATEGORIES,
  HEALTH_INSIGHTS,
  filterDeshiFoods,
  scaleFoodMacros,
  type DeshiFoodCategory,
  type DeshiFoodItem,
} from "@/modules/calories/insights-data";

const deshiFoods = deshiFoodsRaw as readonly DeshiFoodItem[];

function clearOfflineCalorieStore(): void {
  const g = globalThis as typeof globalThis & { __hkOfflineCalorieLogs?: unknown[] };
  g.__hkOfflineCalorieLogs = [];
}

describe("Deshi 80+ Food Dataset & Insights", () => {
  it("contains >= 82 unique Bangladeshi food items across all 8 categories with valid macros", () => {
    expect(deshiFoods.length).toBeGreaterThanOrEqual(82);

    const validCategories = new Set<DeshiFoodCategory>(
      DESHI_FOOD_CATEGORIES.map((category) => category.id)
    );
    const seenIds = new Set<string>();
    const seenCategories = new Set<DeshiFoodCategory>();

    for (const item of deshiFoods) {
      expect(item.id.trim().length).toBeGreaterThan(0);
      expect(seenIds.has(item.id)).toBe(false);
      seenIds.add(item.id);

      expect(item.nameEn.trim().length).toBeGreaterThan(0);
      expect(item.nameBn.trim().length).toBeGreaterThan(0);
      expect(Array.isArray(item.aliases)).toBe(true);
      expect(item.aliases.length).toBeGreaterThan(0);
      expect(validCategories.has(item.category)).toBe(true);
      seenCategories.add(item.category);

      expect(item.servingLabel.trim().length).toBeGreaterThan(0);
      expect(item.healthTipBn.trim().length).toBeGreaterThan(10);

      expect(Number.isFinite(item.kcal) && item.kcal >= 0).toBe(true);
      expect(Number.isFinite(item.proteinG) && item.proteinG >= 0).toBe(true);
      expect(Number.isFinite(item.carbsG) && item.carbsG >= 0).toBe(true);
      expect(Number.isFinite(item.fatG) && item.fatG >= 0).toBe(true);
    }

    // Confirm every defined category is represented in the dataset.
    expect(seenCategories.size).toBe(validCategories.size);
  });

  it("matches required staple, street, Banglish, and Bangla search terms immediately", () => {
    const requiredQueries = [
      "bhat",
      "dal",
      "ruti",
      "dim",
      "chicken",
      "singara",
      "cha",
      "oats",
      "khichuri",
      "bhorta",
      "fuchka",
      "tehari",
      "paratha",
      "muri",
      "chira",
      "doi",
      "kalabhuna",
      "ilish",
      "rui",
      "pangash",
      "shosha",
      "peyara",
      "ভাত",
      "ডিম",
      "চা",
    ];

    for (const query of requiredQueries) {
      const hits = filterDeshiFoods(deshiFoods, query, "all");
      expect(hits.length, `Expected search results for "${query}"`).toBeGreaterThan(0);
    }
  });

  it("provides 8-10 Dhaka health insight cards and accurate serving macro scaling", () => {
    expect(HEALTH_INSIGHTS.length).toBeGreaterThanOrEqual(8);
    expect(HEALTH_INSIGHTS.length).toBeLessThanOrEqual(10);

    const uniqueIds = new Set(HEALTH_INSIGHTS.map((card) => card.id));
    expect(uniqueIds.size).toBe(HEALTH_INSIGHTS.length);

    const bhat = deshiFoods.find((item) => item.id === "bhat-sada");
    expect(bhat).toBeDefined();
    if (bhat) {
      const half = scaleFoodMacros(bhat, 0.5);
      const double = scaleFoodMacros(bhat, 2);
      expect(half.caloriesKcal).toBe(Math.round(bhat.kcal * 0.5));
      expect(double.caloriesKcal).toBe(Math.round(bhat.kcal * 2));
      expect(double.proteinG).toBeCloseTo(bhat.proteinG * 2, 1);
    }
  });
});

describe("/api/calories/log Security & CRUD", () => {
  const originalSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const originalVercel = process.env.VERCEL;

  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.VERCEL;
    clearOfflineCalorieStore();
    resetInMemoryRateLimiter();
    getSessionUserMock.mockReset();
  });

  afterEach(() => {
    if (originalSupabaseUrl !== undefined) {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalSupabaseUrl;
    } else {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    }
    if (originalServiceKey !== undefined) {
      process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceKey;
    } else {
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    }
    if (originalVercel !== undefined) {
      process.env.VERCEL = originalVercel;
    } else {
      delete process.env.VERCEL;
    }
  });

  it("returns 401 UNAUTHORIZED with Cache-Control: no-store for guests on GET, POST, and DELETE", async () => {
    getSessionUserMock.mockResolvedValue(null);

    const getRes = await getCalorieLogRoute(
      new Request("http://localhost:3000/api/calories/log?date=2027-01-05")
    );
    expect(getRes.status).toBe(401);
    expect(getRes.headers.get("cache-control")).toBe("no-store");

    const postRes = await postCalorieLogRoute(
      new Request("http://localhost:3000/api/calories/log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          foodId: "bhat-sada",
          foodName: "Steamed White Rice (Bhat)",
          servings: 1,
          caloriesKcal: 195,
          proteinG: 4,
          carbsG: 43,
          fatG: 0.4,
        }),
      })
    );
    expect(postRes.status).toBe(401);
    expect(postRes.headers.get("cache-control")).toBe("no-store");

    const deleteRes = await deleteCalorieLogRoute(
      new Request(
        "http://localhost:3000/api/calories/log?id=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        { method: "DELETE" }
      )
    );
    expect(deleteRes.status).toBe(401);
    expect(deleteRes.headers.get("cache-control")).toBe("no-store");
  });

  it("allows an authenticated user to log, list, and delete their own calorie entry", async () => {
    getSessionUserMock.mockResolvedValue(userA);
    const testDate = "2027-01-05";

    const createRes = await postCalorieLogRoute(
      new Request("http://localhost:3000/api/calories/log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          foodId: "dim-shiddho",
          foodName: "Boiled Egg (Dim Shiddho)",
          servings: 2,
          caloriesKcal: 156,
          proteinG: 12.6,
          carbsG: 1.2,
          fatG: 10.6,
          loggedDate: testDate,
        }),
      })
    );

    expect(createRes.status).toBe(201);
    expect(createRes.headers.get("cache-control")).toBe("no-store");
    const createdJson = (await createRes.json()) as {
      ok: boolean;
      data: { log: { id: string; foodId: string; caloriesKcal: number; servings: number } };
    };
    expect(createdJson.ok).toBe(true);
    expect(createdJson.data.log.foodId).toBe("dim-shiddho");
    expect(createdJson.data.log.caloriesKcal).toBe(156);
    expect(createdJson.data.log.servings).toBe(2);

    const logId = createdJson.data.log.id;

    // List User A's entries for the date.
    const listRes = await getCalorieLogRoute(
      new Request(`http://localhost:3000/api/calories/log?date=${testDate}`)
    );
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      ok: boolean;
      data: {
        date: string;
        logs: Array<{ id: string }>;
        totals: { caloriesKcal: number; proteinG: number };
      };
    };
    expect(listJson.ok).toBe(true);
    expect(listJson.data.date).toBe(testDate);
    expect(listJson.data.logs).toHaveLength(1);
    expect(listJson.data.logs[0]?.id).toBe(logId);
    expect(listJson.data.totals.caloriesKcal).toBe(156);
    expect(listJson.data.totals.proteinG).toBe(12.6);

    // Delete User A's own entry.
    const delRes = await deleteCalorieLogRoute(
      new Request(`http://localhost:3000/api/calories/log?id=${logId}`, {
        method: "DELETE",
      })
    );
    expect(delRes.status).toBe(200);

    // Confirm entry is gone.
    const afterDelRes = await getCalorieLogRoute(
      new Request(`http://localhost:3000/api/calories/log?date=${testDate}`)
    );
    const afterDelJson = (await afterDelRes.json()) as {
      data: { logs: unknown[]; totals: { caloriesKcal: number } };
    };
    expect(afterDelJson.data.logs).toHaveLength(0);
    expect(afterDelJson.data.totals.caloriesKcal).toBe(0);
  });

  it("blocks cross-user IDOR: User B cannot read or delete User A's calorie log", async () => {
    const testDate = "2027-01-06";

    // User A creates a calorie log entry.
    getSessionUserMock.mockResolvedValue(userA);
    const createRes = await postCalorieLogRoute(
      new Request("http://localhost:3000/api/calories/log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          foodId: "singara",
          foodName: "Dhaka Street Singara",
          servings: 1,
          caloriesKcal: 245,
          proteinG: 4.5,
          carbsG: 28,
          fatG: 12.5,
          loggedDate: testDate,
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const { data } = (await createRes.json()) as { data: { log: { id: string } } };
    const userALogId = data.log.id;

    // Switch session to User B.
    getSessionUserMock.mockResolvedValue(userB);

    // User B must see 0 logs for that date.
    const userBListRes = await getCalorieLogRoute(
      new Request(`http://localhost:3000/api/calories/log?date=${testDate}`)
    );
    expect(userBListRes.status).toBe(200);
    const userBListJson = (await userBListRes.json()) as { data: { logs: unknown[] } };
    expect(userBListJson.data.logs).toHaveLength(0);

    // User B attempts to delete User A's log by UUID -> must fail with 404/403!
    const idorDeleteRes = await deleteCalorieLogRoute(
      new Request(`http://localhost:3000/api/calories/log?id=${userALogId}`, {
        method: "DELETE",
      })
    );
    expect([403, 404]).toContain(idorDeleteRes.status);

    // Switch back to User A and confirm the entry is still intact.
    getSessionUserMock.mockResolvedValue(userA);
    const verifyRes = await getCalorieLogRoute(
      new Request(`http://localhost:3000/api/calories/log?date=${testDate}`)
    );
    const verifyJson = (await verifyRes.json()) as {
      data: { logs: Array<{ id: string }> };
    };
    expect(verifyJson.data.logs).toHaveLength(1);
    expect(verifyJson.data.logs[0]?.id).toBe(userALogId);
  });

  it("rejects malformed payloads and fails closed (503) on Vercel prod without Supabase env", async () => {
    getSessionUserMock.mockResolvedValue(userA);

    const badServingsRes = await postCalorieLogRoute(
      new Request("http://localhost:3000/api/calories/log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          foodId: "bhat-sada",
          foodName: "Steamed White Rice",
          servings: 99,
          caloriesKcal: 195,
          proteinG: 4,
          carbsG: 43,
          fatG: 0.4,
        }),
      })
    );
    expect(badServingsRes.status).toBe(400);

    const badDateRes = await getCalorieLogRoute(
      new Request("http://localhost:3000/api/calories/log?date=2027-02-30")
    );
    expect(badDateRes.status).toBe(400);

    process.env.VERCEL = "1";
    const prodRes = await getCalorieLogRoute(
      new Request("http://localhost:3000/api/calories/log?date=2027-01-05")
    );
    expect(prodRes.status).toBe(503);
  });
});
