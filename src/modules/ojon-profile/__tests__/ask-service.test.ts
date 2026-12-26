/**
 * Unit & route tests for `Ask Ojon` (`T-29`): intent extraction (Bengali digits,
 * budget, Dhaka area, diet tags, calorie facts) and `POST /api/ojon/ask` Zod/rate-limit/fallback.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { POST as postAskOjon } from "@/app/api/ojon/ask/route";
import { resetInMemoryRateLimiter } from "@/lib/rate-limit";
import deshiFoodsRaw from "@/modules/calories/deshi-foods.json";
import type { DeshiFoodItem } from "@/modules/calories/insights-data";
import { listPublicDishFeed, type PublicDishDTO } from "@/modules/kitchens/service";
import { answerAsk, parseAskIntent } from "@/modules/ojon-profile/ask-service";

const DESHI_FOODS = deshiFoodsRaw as readonly DeshiFoodItem[];

describe("Ask Ojon intent parser & deterministic responder", () => {
  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
    resetInMemoryRateLimiter();
  });

  it("normalizes Bengali digits and extracts budget, Mirpur area, lunch slot, and high_protein tag", () => {
    const intent = parseAskIntent("high protein lunch under ৳২০০ in Mirpur");
    expect(intent.maxBudgetBdt).toBe(200);
    expect(intent.areaSlug).toBe("mirpur-10");
    expect(intent.slot).toBe("lunch");
    expect(intent.dietTags).toContain("high_protein");
    expect(intent.isNutritionQuery).toBe(false);
  });

  it("answers Deshi calorie/protein questions with scaled food facts", async () => {
    const dishes = await listPublicDishFeed();
    const intent = parseAskIntent("calories in 2 atta ruti");
    expect(intent.isNutritionQuery).toBe(true);
    expect(intent.quantityMultiplier).toBe(2);

    const res = answerAsk(intent, dishes, DESHI_FOODS);
    expect(res.kind).toBe("food_facts");
    expect(res.foods.length).toBeGreaterThan(0);
    expect(res.foods[0]?.multiplier).toBe(2);
  });

  it("ranks exact phrase 'bhuna khichuri' ahead of single-token 'bhuna' matches (U5)", async () => {
    const dishes = await listPublicDishFeed();
    const intent = parseAskIntent("protein in bhuna khichuri");
    expect(intent.isNutritionQuery).toBe(true);

    const res = answerAsk(intent, dishes, DESHI_FOODS);
    expect(res.kind).toBe("food_facts");
    expect(res.foods.length).toBeGreaterThan(0);
    expect(res.foods[0]?.id).toBe("bhuna-khichuri");
    expect(res.foods[0]?.nameEn).toMatch(/Bhuna Khichuri/i);
  });

  it("strictly enforces <= ৳130 budget filter without returning pricier dishes (U7)", async () => {
    const mockDishes: PublicDishDTO[] = [
      {
        id: "cheap-dish",
        kitchen_id: "k1",
        kitchen_slug: "budget-k",
        kitchen_name: "Budget Kitchen",
        area_slugs: ["mirpur-10"],
        name: "Budget Egg Rice",
        category: "daily",
        price_bdt: 120,
        calories_est: 420,
        protein_g_est: 18,
        diet_tags: ["budget_student"],
        image_url: null,
        resolved_image_url: "/img.webp",
        description: null,
        is_available: true,
      },
      {
        id: "expensive-dish",
        kitchen_id: "k2",
        kitchen_slug: "pricey-k",
        kitchen_name: "Pricey Kitchen",
        area_slugs: ["mirpur-10"],
        name: "Chicken Bowl",
        category: "daily",
        price_bdt: 155,
        calories_est: 500,
        protein_g_est: 30,
        diet_tags: ["high_protein"],
        image_url: null,
        resolved_image_url: "/img.webp",
        description: null,
        is_available: true,
      },
    ];

    const intent = parseAskIntent("lunch under ৳130 in Mirpur");
    expect(intent.maxBudgetBdt).toBe(130);
    const res = answerAsk(intent, mockDishes, DESHI_FOODS);
    expect(res.dishes.every((d) => d.price_bdt <= 130)).toBe(true);
    expect(res.dishes.some((d) => d.id === "expensive-dish")).toBe(false);

    // When zero dishes fit <= ৳100, strictly return zero over-budget dishes.
    const strictIntent = parseAskIntent("lunch under ৳100 in Mirpur");
    const strictRes = answerAsk(strictIntent, mockDishes, DESHI_FOODS);
    expect(strictRes.dishes.every((d) => d.price_bdt <= 100)).toBe(true);
  });

  it("refuses medical advice and returns zero random food picks for diabetes or illness queries", async () => {
    const dishes = await listPublicDishFeed();
    for (const q of [
      "Amar diabetes ache, ki khabo?",
      "আমার ডায়াবেটিস আছে, কী খাবো?",
      "I have high blood pressure and kidney issues",
    ]) {
      const intent = parseAskIntent(q);
      expect(intent.isMedicalQuery).toBe(true);
      const res = answerAsk(intent, dishes, DESHI_FOODS);
      expect(res.kind).toBe("medical_notice");
      expect(res.dishes).toEqual([]);
      expect(res.foods).toEqual([]);
      expect(res.answer.toLowerCase()).toContain("doctor");
    }
  });

  it("POST /api/ojon/ask validates input with Zod, falls back cleanly without GEMINI_API_KEY, and enforces 30/day rate limit", async () => {
    const badRes = await postAskOjon(
      new Request("http://localhost:3000/api/ojon/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "103.10.20.1" },
        body: JSON.stringify({ prompt: "hi" }),
      })
    );
    expect(badRes.status).toBe(400);

    const okRes = await postAskOjon(
      new Request("http://localhost:3000/api/ojon/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "103.10.20.2" },
        body: JSON.stringify({ prompt: "high protein lunch under ৳200 in Mirpur" }),
      })
    );
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as {
      ok: boolean;
      data: { kind: string; answer: string; dishes: unknown[] };
    };
    expect(okJson.ok).toBe(true);
    expect(okJson.data.kind).toBe("dishes");
    expect(okJson.data.dishes.length).toBeGreaterThan(0);

    // Exhaust 30/day quota on a fresh IP
    for (let i = 0; i < 30; i += 1) {
      const r = await postAskOjon(
        new Request("http://localhost:3000/api/ojon/ask", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "103.10.20.99" },
          body: JSON.stringify({ prompt: "calories in khichuri" }),
        })
      );
      expect(r.status).toBe(200);
    }

    const limited = await postAskOjon(
      new Request("http://localhost:3000/api/ojon/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "103.10.20.99" },
        body: JSON.stringify({ prompt: "calories in khichuri" }),
      })
    );
    expect(limited.status).toBe(429);
  });
});
