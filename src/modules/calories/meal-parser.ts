/**
 * Pure natural-language Bangladeshi meal text parser (`T-32`).
 * Turns freeform Banglish/Bangla/English strings like `"2 ruti, 1 dim bhaji, half dudh cha"`
 * or `"২টা রুটি + ১টা ডিম"` into scaled `DeshiFoodItem` matches for 1-tap logging.
 */
import { toAsciiDigits } from "@/lib/bd-phone";
import {
  filterDeshiFoods,
  scaleFoodMacros,
  type DeshiFoodItem,
} from "@/modules/calories/insights-data";

export interface ParsedMealMatch {
  readonly segment: string;
  readonly food: DeshiFoodItem;
  readonly servings: number;
  readonly caloriesKcal: number;
  readonly proteinG: number;
  readonly carbsG: number;
  readonly fatG: number;
}

const QUANTITY_UNIT_WORDS =
  /^(?:ta|ti|টা|টি|কাপ|প্লেট|বাটি|গ্লাস|পিস|piece|pieces|pcs|cup|cups|plate|plates|bowl|bowls|glass|glasses|x)(?=\s|$)\s*/i;

/**
 * Splits a multi-item meal description and matches each segment against `deshi-foods.json`.
 */
export function parseNaturalMealText(
  rawText: string,
  foods: readonly DeshiFoodItem[]
): ParsedMealMatch[] {
  const ascii = toAsciiDigits(rawText.trim());
  if (!ascii) return [];

  const segments = ascii
    .split(/\s*(?:,|\+|\band\b|\bar\b|\bwith\b|&|\n|;)\s*/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  const results: ParsedMealMatch[] = [];

  for (const seg of segments) {
    let servings = 1;
    let queryPart = seg;

    const halfMatch = queryPart.match(/^(?:half|adha|আধা)\s+(.+)$/i);
    const numMatch = queryPart.match(/^(\d+(?:\.\d+)?)\s*(.*)$/);

    if (halfMatch?.[1]) {
      servings = 0.5;
      queryPart = halfMatch[1].replace(QUANTITY_UNIT_WORDS, "").trim();
    } else if (numMatch?.[1] && numMatch[2]) {
      const parsedNum = Number(numMatch[1]);
      if (!Number.isFinite(parsedNum) || parsedNum <= 0 || parsedNum > 20) {
        continue;
      }
      servings = Math.round(parsedNum * 2) / 2; // snap to 0.5 steps
      queryPart = numMatch[2].replace(QUANTITY_UNIT_WORDS, "").trim();
    }

    if (queryPart.length < 2) continue;

    // Special guard: if user typed "2 dim" (single boiled egg x 2 vs "2 Boiled Eggs" pair item),
    // prefer single-unit base item when servings > 1 so "2 dim" isn't 2 x (2 eggs) = 4 eggs!
    const matches = filterDeshiFoods(foods, queryPart, "all");
    if (matches.length === 0) continue;

    let best = matches[0]!;
    if (servings > 1 && best.id === "dim-shiddho-pair") {
      const singleEgg = matches.find((m) => m.id === "dim-shiddho");
      if (singleEgg) {
        best = singleEgg;
      }
    }

    const scaled = scaleFoodMacros(best, servings);
    results.push({
      segment: seg,
      food: best,
      servings,
      caloriesKcal: scaled.caloriesKcal,
      proteinG: scaled.proteinG,
      carbsG: scaled.carbsG,
      fatG: scaled.fatG,
    });
  }

  return results;
}
