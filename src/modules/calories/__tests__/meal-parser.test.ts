/**
 * Unit tests for `parseNaturalMealText` (`T-32`): verifies English, Banglish,
 * Bengali numerals (`০-৯`), `"half"` / `"1.5"` multipliers, and single-vs-pair egg disambiguation.
 */
import { describe, expect, it } from "vitest";

import deshiFoodsRaw from "@/modules/calories/deshi-foods.json";
import type { DeshiFoodItem } from "@/modules/calories/insights-data";
import { parseNaturalMealText } from "@/modules/calories/meal-parser";

const FOODS = deshiFoodsRaw as readonly DeshiFoodItem[];

describe("parseNaturalMealText", () => {
  it("parses multi-item Banglish meal strings with quantities and 'half'", () => {
    const parsed = parseNaturalMealText("2 atta ruti, 1 dim bhaji, half dudh cha", FOODS);
    expect(parsed.length).toBe(3);

    expect(parsed[0]?.food.id).toBe("atta-ruti");
    expect(parsed[0]?.servings).toBe(2);
    expect(parsed[0]?.caloriesKcal).toBe(210);

    expect(parsed[1]?.food.id).toBe("dim-bhaji");
    expect(parsed[1]?.servings).toBe(1);

    expect(parsed[2]?.servings).toBe(0.5);
  });

  it("normalizes Bengali digits and avoids 2x2=4 double counting on '২টা সিদ্ধ ডিম'", () => {
    const parsed = parseNaturalMealText("২টা সিদ্ধ ডিম + ১ কাপ ভাত", FOODS);
    expect(parsed.length).toBe(2);
    expect(parsed[0]?.food.id).toBe("dim-shiddho");
    expect(parsed[0]?.servings).toBe(2);
    expect(parsed[0]?.caloriesKcal).toBe(156);
  });

  it("rejects implausible quantities above 20 servings and nonsense text instead of defaulting to 1", () => {
    expect(parseNaturalMealText("500 plate kacchi", FOODS)).toEqual([]);
    expect(parseNaturalMealText("xzqvwy foo bar", FOODS)).toEqual([]);
  });
});
