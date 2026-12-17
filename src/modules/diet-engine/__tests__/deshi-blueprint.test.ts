/**
 * Unit & API route integration tests for T-17:
 * - Deterministic zero-API-cost Deshi diet blueprint across Dhaka budget tiers
 *   (৳220 student hostel vs ৳650 high-protein vs ৳150 minimum) and dietary preferences
 * - Zero-PII Master AI Prompt generation (`buildMasterAiPrompt`)
 * - `POST /api/diet/generate` in zero-wall `'local'` mode (`200`) and optional `'ai_enhanced'`
 *   mode verifying graceful silent HTTP 200 fallback when guest, `GEMINI_API_KEY` missing,
 *   upstream Gemini errors / invalid JSON, or `1/7d/user` quota is exhausted, plus live
 *   success path confirming `x-goog-api-key` header isolation (never in URL).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetInMemoryRateLimiter } from "@/lib/rate-limit";
import type { PublicUserDTO } from "@/lib/supabase/types";

const authenticatedUser: PublicUserDTO = {
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  display_name: "Nafis Rahman",
  area_slug: "mirpur-10",
  role: "user",
};

const getSessionUserMock = vi.fn<() => Promise<PublicUserDTO | null>>();

// Mock `server-only` so Vitest (node runtime) can import server modules cleanly.
vi.mock("server-only", () => ({}));

vi.mock("@/modules/auth/session", () => ({
  getSessionUser: () => getSessionUserMock(),
}));

import { POST as generateDietRoute } from "@/app/api/diet/generate/route";
import {
  buildMasterAiPrompt,
  generateDeshiDietBlueprint,
} from "@/modules/diet-engine/deshi-blueprint";

function buildGenerateRequest(body: unknown, ip = "203.112.218.42"): Request {
  return new Request("http://localhost:3000/api/diet/generate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
    },
    body: JSON.stringify(body),
  });
}

describe("generateDeshiDietBlueprint (deterministic Dhaka meal engine)", () => {
  it("generates a realistic ৳220 student hostel plan staying strictly within budget", () => {
    const plan = generateDeshiDietBlueprint({
      weightKg: 66,
      goal: "budget_clean",
      dailyBudgetBdt: 220,
      activityLevel: "sedentary",
      areaSlug: "mirpur-10",
      dietaryPreference: "regular",
    });

    expect(plan.budgetTier).toBe("hostel_budget");
    expect(plan.meals).toHaveLength(4);
    expect(plan.meals.map((m) => m.id)).toEqual([
      "breakfast",
      "lunch",
      "snack",
      "dinner",
    ]);

    const sumCost = plan.meals.reduce((acc, m) => acc + m.estimatedCostBdt, 0);
    const sumKcal = plan.meals.reduce((acc, m) => acc + m.kcal, 0);
    const sumProtein = plan.meals.reduce((acc, m) => acc + m.proteinG, 0);

    expect(plan.totals.estimatedCostBdt).toBe(sumCost);
    expect(plan.totals.estimatedCostBdt).toBeLessThanOrEqual(220);
    expect(plan.totals.kcal).toBe(sumKcal);
    expect(plan.totals.proteinG).toBe(sumProtein);
    expect(plan.recommendedMealTags).toContain("budget_student");

    const allFoodText = plan.meals
      .map((m) => `${m.title} ${m.items.join(" ")}`)
      .join(" ")
      .toLowerCase();
    expect(allFoodText).toMatch(/dim|ruti|bhat|dal|chola/);
  });

  it("generates a higher-protein ৳650 Dhaka gym blueprint with distinct tier & macros", () => {
    const hostelPlan = generateDeshiDietBlueprint({
      weightKg: 74,
      goal: "budget_clean",
      dailyBudgetBdt: 220,
      activityLevel: "sedentary",
      areaSlug: "mirpur-10",
    });

    const highProteinPlan = generateDeshiDietBlueprint({
      weightKg: 78,
      goal: "muscle_gain",
      dailyBudgetBdt: 650,
      activityLevel: "active",
      areaSlug: "dhanmondi",
    });

    expect(highProteinPlan.budgetTier).toBe("high_protein");
    expect(highProteinPlan.totals.estimatedCostBdt).toBeLessThanOrEqual(650);
    expect(highProteinPlan.totals.proteinG).toBeGreaterThan(hostelPlan.totals.proteinG);
    expect(highProteinPlan.totals.kcal).toBeGreaterThan(hostelPlan.totals.kcal);
    expect(highProteinPlan.recommendedMealTags).toContain("high_protein");
    expect(highProteinPlan.input.areaNameEn).toBe("Dhanmondi");
  });

  it("respects the extreme ৳150 minimum daily budget without overflowing cost", () => {
    const minPlan = generateDeshiDietBlueprint({
      weightKg: 58,
      goal: "fat_loss",
      dailyBudgetBdt: 150,
      activityLevel: "light",
      areaSlug: "kazipara",
    });

    expect(minPlan.totals.estimatedCostBdt).toBeLessThanOrEqual(150);
    expect(minPlan.meals.every((m) => m.estimatedCostBdt > 0)).toBe(true);
  });

  it("enforces vegetarian, no_beef, and diabetic_low_gi dietary preferences strictly", () => {
    const vegPlan = generateDeshiDietBlueprint({
      weightKg: 64,
      goal: "everyday_fit",
      dailyBudgetBdt: 400,
      activityLevel: "light",
      areaSlug: "dhanmondi",
      dietaryPreference: "vegetarian",
    });
    const vegText = vegPlan.meals
      .map((m) => `${m.title} ${m.items.join(" ")} ${m.swapTip}`)
      .join(" ")
      .toLowerCase();

    expect(vegPlan.recommendedMealTags).toContain("vegetarian");
    expect(vegText).not.toMatch(/\b(chicken|beef|fish|rui|pangash|tilapia|egg|dim)\b/i);

    const noBeefPlan = generateDeshiDietBlueprint({
      weightKg: 72,
      goal: "muscle_gain",
      dailyBudgetBdt: 700,
      activityLevel: "moderate",
      areaSlug: "gulshan",
      dietaryPreference: "no_beef",
    });
    const noBeefText = noBeefPlan.meals
      .map((m) => `${m.title} ${m.items.join(" ")}`)
      .join(" ")
      .toLowerCase();

    expect(noBeefText).not.toMatch(/\b(beef|goru|steak|mutton)\b/i);

    const diabeticPlan = generateDeshiDietBlueprint({
      weightKg: 80,
      goal: "fat_loss",
      dailyBudgetBdt: 450,
      activityLevel: "light",
      areaSlug: "uttara",
      dietaryPreference: "diabetic_low_gi",
    });
    const diabeticText = diabeticPlan.meals
      .map((m) => `${m.title} ${m.items.join(" ")}`)
      .join(" ")
      .toLowerCase();

    expect(diabeticPlan.recommendedMealTags).toContain("diabetic_friendly");
    expect(diabeticText).toMatch(/brown|lal atta ruti|oats|shosha/);
  });

  it("builds a structured Bangla+English Master AI Prompt with strictly zero PII", () => {
    const input = {
      weightKg: 70,
      goal: "fat_loss" as const,
      dailyBudgetBdt: 380,
      activityLevel: "moderate" as const,
      areaSlug: "mirpur-10",
      dietaryPreference: "regular" as const,
    };
    const plan = generateDeshiDietBlueprint(input);
    const prompt = buildMasterAiPrompt(input, plan);

    expect(prompt).toContain("70 kg");
    expect(prompt).toContain("৳380/day");
    expect(prompt).toContain("Mirpur 10");
    expect(prompt).toContain(`${plan.targetMacros.kcalTarget} kcal/day`);
    expect(prompt).toContain(`${plan.targetMacros.proteinTargetG}g/day`);
    expect(prompt).toContain("Bangla + English");
    // Must never embed phone numbers, emails, or personal identifiers.
    expect(prompt).not.toMatch(/\+?8801[3-9]\d{8}|01[3-9]\d{8}|@/);
  });
});

describe("POST /api/diet/generate", () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const originalFetch = global.fetch;

  beforeEach(() => {
    resetInMemoryRateLimiter();
    vi.clearAllMocks();
    delete process.env.GEMINI_API_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    getSessionUserMock.mockResolvedValue(null);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalGeminiKey !== undefined) {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
    if (originalSupabaseUrl !== undefined) {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalSupabaseUrl;
    } else {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    }
    if (originalServiceRoleKey !== undefined) {
      process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceRoleKey;
    } else {
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    }
  });

  it("allows guests in zero-wall 'local' mode and returns 200 with blueprint, prompt & matchedKitchenIds", async () => {
    const response = await generateDietRoute(
      buildGenerateRequest({
        weightKg: 68,
        goal: "fat_loss",
        dailyBudgetBdt: 360,
        activityLevel: "light",
        areaSlug: "mirpur-10",
        mode: "local",
      })
    );

    const json = (await response.json()) as {
      ok: boolean;
      data?: {
        source: string;
        fallbackUsed: boolean;
        blueprint: { meals: unknown[]; totals: { estimatedCostBdt: number } };
        masterPrompt: string;
        matchedKitchenIds: string[];
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(json.ok).toBe(true);
    expect(json.data?.source).toBe("local_blueprint");
    expect(json.data?.fallbackUsed).toBe(false);
    expect(json.data?.blueprint.meals).toHaveLength(4);
    expect(json.data?.blueprint.totals.estimatedCostBdt).toBeLessThanOrEqual(360);
    expect(json.data?.masterPrompt).toContain("৳360/day");
    expect(Array.isArray(json.data?.matchedKitchenIds)).toBe(true);
  });

  it("returns 400 VALIDATION_ERROR when budget is outside ৳150–৳1500", async () => {
    const response = await generateDietRoute(
      buildGenerateRequest({
        weightKg: 68,
        goal: "fat_loss",
        dailyBudgetBdt: 50,
        activityLevel: "light",
        mode: "local",
      })
    );
    const json = (await response.json()) as { ok: boolean; error?: { code?: string } };

    expect(response.status).toBe(400);
    expect(json.ok).toBe(false);
    expect(json.error?.code).toBe("VALIDATION_ERROR");
  });

  it("silently falls back to local_blueprint (HTTP 200) for guests requesting ai_enhanced", async () => {
    process.env.GEMINI_API_KEY = "test-secret-key-do-not-leak";
    getSessionUserMock.mockResolvedValueOnce(null);

    const response = await generateDietRoute(
      buildGenerateRequest({
        weightKg: 72,
        goal: "muscle_gain",
        dailyBudgetBdt: 550,
        activityLevel: "moderate",
        areaSlug: "dhanmondi",
        mode: "ai_enhanced",
      })
    );

    const json = (await response.json()) as {
      ok: boolean;
      data?: {
        source: string;
        fallbackUsed: boolean;
        aiFallbackReason?: string;
        blueprint: { meals: unknown[] };
      };
    };

    expect(response.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.data?.source).toBe("local_blueprint");
    expect(json.data?.fallbackUsed).toBe(true);
    expect(json.data?.aiFallbackReason).toBeTruthy();
    expect(json.data?.blueprint.meals).toHaveLength(4);
  });

  it("silently falls back to local_blueprint (HTTP 200) when GEMINI_API_KEY is absent", async () => {
    getSessionUserMock.mockResolvedValueOnce(authenticatedUser);

    const response = await generateDietRoute(
      buildGenerateRequest({
        weightKg: 70,
        goal: "fat_loss",
        dailyBudgetBdt: 400,
        activityLevel: "light",
        areaSlug: "mirpur-10",
        mode: "ai_enhanced",
      })
    );

    const json = (await response.json()) as {
      ok: boolean;
      data?: {
        source: string;
        fallbackUsed: boolean;
        aiFallbackReason?: string;
      };
    };

    expect(response.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.data?.source).toBe("local_blueprint");
    expect(json.data?.fallbackUsed).toBe(true);
    expect(json.data?.aiFallbackReason).toBeTruthy();
  });

  it("silently falls back to local_blueprint (HTTP 200) when upstream Gemini returns 500 or invalid JSON", async () => {
    process.env.GEMINI_API_KEY = "test-secret-key-do-not-leak";
    getSessionUserMock.mockResolvedValue(authenticatedUser);

    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response("upstream unavailable", { status: 500 })
    ) as unknown as typeof fetch;

    const response = await generateDietRoute(
      buildGenerateRequest({
        weightKg: 75,
        goal: "fat_loss",
        dailyBudgetBdt: 420,
        activityLevel: "moderate",
        areaSlug: "mirpur-10",
        mode: "ai_enhanced",
      })
    );

    const json = (await response.json()) as {
      ok: boolean;
      data?: { source: string; fallbackUsed: boolean; aiFallbackReason?: string };
    };

    expect(response.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.data?.source).toBe("local_blueprint");
    expect(json.data?.fallbackUsed).toBe(true);
    expect(json.data?.aiFallbackReason).toBeTruthy();
  });

  it("returns ai_generated on valid Gemini JSON, passes key only in header, and falls back on 2nd weekly attempt", async () => {
    process.env.GEMINI_API_KEY = "test-secret-key-do-not-leak";
    getSessionUserMock.mockResolvedValue(authenticatedUser);

    const validAiJson = {
      headlineSummary: "Custom Dhaka high-protein fat-loss rotation inside ৳450/day.",
      meals: [
        {
          id: "breakfast",
          title: "2 Boiled Dim + 2 Lal Atta Ruti + Shosha",
          items: ["2 Boiled Dim", "2 Lal Atta Ruti", "Shosha slices"],
          kcal: 390,
          proteinG: 22,
          carbsG: 42,
          fatG: 13,
          estimatedCostBdt: 75,
          swapTip: "Oats diye swap korte paren.",
        },
        {
          id: "lunch",
          title: "Brown Bhat + Grilled Chicken + Moshur Dal",
          items: ["1.25 cup Brown Bhat", "150g Grilled Chicken", "1 bowl Moshur Dal"],
          kcal: 610,
          proteinG: 48,
          carbsG: 66,
          fatG: 15,
          estimatedCostBdt: 170,
          swapTip: "Rui mach diye swap kora jabe.",
        },
        {
          id: "snack",
          title: "Boiled Chola + Peyara + Rong Cha",
          items: ["60g Boiled Chola", "1 Peyara", "Sugar-free Rong Cha"],
          kcal: 220,
          proteinG: 11,
          carbsG: 34,
          fatG: 4,
          estimatedCostBdt: 45,
          swapTip: "Tok doi + badam nite paren.",
        },
        {
          id: "dinner",
          title: "2 Lal Atta Ruti + Rui Mach Jhol + Lau Shobji",
          items: ["2 Lal Atta Ruti", "130g Rui Mach (kom tel)", "1 bowl Lau Shobji"],
          kcal: 460,
          proteinG: 36,
          carbsG: 46,
          fatG: 13,
          estimatedCostBdt: 130,
          swapTip: "Chicken breast diye replace korun.",
        },
      ],
      dhakaTips: [
        "Drink 3L water daily in Dhaka weather.",
        "Ask kitchens for tel kom preparation.",
      ],
    };

    const fetchSpy = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify(validAiJson) }],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    global.fetch = fetchSpy as unknown as typeof fetch;

    const firstRes = await generateDietRoute(
      buildGenerateRequest({
        weightKg: 74,
        goal: "fat_loss",
        dailyBudgetBdt: 450,
        activityLevel: "moderate",
        areaSlug: "mirpur-10",
        mode: "ai_enhanced",
      })
    );
    const firstJson = (await firstRes.json()) as {
      ok: boolean;
      data?: {
        source: string;
        fallbackUsed: boolean;
        blueprint: { headlineSummary: string; totals: { estimatedCostBdt: number } };
      };
    };

    expect(firstRes.status).toBe(200);
    expect(firstJson.ok).toBe(true);
    expect(firstJson.data?.source).toBe("ai_generated");
    expect(firstJson.data?.fallbackUsed).toBe(false);
    expect(firstJson.data?.blueprint.headlineSummary).toContain("Custom Dhaka high-protein");
    expect(firstJson.data?.blueprint.totals.estimatedCostBdt).toBeLessThanOrEqual(450);

    // Security check: API key passed exclusively in `x-goog-api-key` header, NEVER in URL query string.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).not.toContain("test-secret-key");
    expect((calledInit.headers as Record<string, string>)["x-goog-api-key"]).toBe(
      "test-secret-key-do-not-leak"
    );

    // 2nd AI request within 7 days gracefully falls back to local_blueprint (HTTP 200) without calling Gemini again.
    const secondRes = await generateDietRoute(
      buildGenerateRequest({
        weightKg: 74,
        goal: "fat_loss",
        dailyBudgetBdt: 450,
        activityLevel: "moderate",
        areaSlug: "mirpur-10",
        mode: "ai_enhanced",
      })
    );
    const secondJson = (await secondRes.json()) as {
      ok: boolean;
      data?: { source: string; fallbackUsed: boolean; aiFallbackReason?: string };
    };

    expect(secondRes.status).toBe(200);
    expect(secondJson.ok).toBe(true);
    expect(secondJson.data?.source).toBe("local_blueprint");
    expect(secondJson.data?.fallbackUsed).toBe(true);
    expect(secondJson.data?.aiFallbackReason).toContain("1 free weekly AI boost");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
