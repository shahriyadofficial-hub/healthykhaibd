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
import { listPublicDishFeed } from "@/modules/kitchens/service";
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
