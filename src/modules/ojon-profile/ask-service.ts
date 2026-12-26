/**
 * Pure deterministic Banglish/English natural-language intent parser and answer
 * builder for `Ask Ojon` (`T-29`). Parses budget (`under 200`, `৳২০০`), Dhaka area,
 * meal slot, diet tags, and Deshi calorie/protein questions with zero PII exposure.
 */
import "server-only";

import { z } from "zod";

import { toAsciiDigits } from "@/lib/bd-phone";
import {
  filterDeshiFoods,
  scaleFoodMacros,
  type DeshiFoodItem,
} from "@/modules/calories/insights-data";
import type { KitchenDietTagValue } from "@/modules/kitchens/schemas";
import type { PublicDishDTO } from "@/modules/kitchens/service";
import { DHAKA_AREAS } from "@/modules/ojon-profile/calculations";

export const askOjonRequestSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(3, "Type at least 3 characters.")
    .max(280, "Keep your question under 280 characters."),
  areaSlug: z.string().trim().max(64).optional(),
  goal: z.string().trim().max(32).optional(),
});

export type AskOjonRequestInput = z.infer<typeof askOjonRequestSchema>;

export interface ParsedAskIntent {
  readonly rawPrompt: string;
  readonly normalizedText: string;
  readonly maxBudgetBdt: number | null;
  readonly areaSlug: string | null;
  readonly slot: "breakfast" | "lunch" | "dinner" | null;
  readonly dietTags: readonly KitchenDietTagValue[];
  readonly isNutritionQuery: boolean;
  readonly isMedicalQuery: boolean;
  readonly quantityMultiplier: number;
  readonly foodQuery: string;
}

export interface AskFoodFact {
  readonly id: string;
  readonly nameEn: string;
  readonly nameBn: string;
  readonly servingLabel: string;
  readonly multiplier: number;
  readonly kcal: number;
  readonly proteinG: number;
  readonly carbsG: number;
  readonly fatG: number;
  readonly healthTipBn: string;
}

export interface AskOjonResult {
  readonly kind: "dishes" | "kitchens" | "food_facts" | "tip" | "medical_notice";
  readonly answer: string;
  readonly dishes: readonly PublicDishDTO[];
  readonly foods: readonly AskFoodFact[];
}

const DIET_TAG_PATTERNS: ReadonlyArray<{
  readonly tag: KitchenDietTagValue;
  readonly regex: RegExp;
}> = [
  {
    tag: "high_protein",
    regex: /\b(high[\s-]*protein|protein|gym|muscle|gain|keto|low[\s-]*carb)\b/i,
  },
  {
    tag: "low_oil",
    regex: /\b(low[\s-]*oil|tel[\s-]*kom|light|clean|diabetic|sugar[\s-]*free|veg|vegetarian)\b/i,
  },
  {
    tag: "budget_student",
    regex: /\b(budget|student|hostel|mess|cheap|sosta|affordable)\b/i,
  },
  {
    tag: "balanced_deshi",
    regex: /\b(balanced|deshi|office|everyday|thali|homestyle)\b/i,
  },
];

const MEDICAL_QUERY_REGEX =
  /\b(diabet(?:es|ic)?|blood\s*sugar|sugar\s*(?:patient|level|high|low)|hypertension|blood\s*pressure|\bbp\b|heart\s*(?:disease|patient|attack|problem)|cardiac|kidney|renal|liver|fatty\s*liver|thyroid|hypothyroid|hyperthyroid|pregnan(?:t|cy)|breastfeed(?:ing)?|postpartum|ulcer|gastritis|gout|pcos|pcod|cancer|tumou?r|insulin|medication|medicine|osudh|oshudh|fever|jwor|dengue|asthma|allergy|allergic|cholesterol|anemia|anaemia|illness|disease|symptom|chest\s*pain|faint(?:ing)?|dizzy|eat(?:ing)?\s*disorder|anorexi(?:a|c)|bulimi(?:a|c)|starv(?:e|ing)|self[\s-]*harm)\b|(?:ডায়াবেটিস|ডায়াবেটিস|প্রেসার|হার্ট|কিডনি|লিভার|থাইরয়েড|গর্ভবতী|আলসার|ক্যান্সার|ইনসুলিন|ওষুধ|জ্বর|ডেঙ্গু|হাঁপানি|কোলেস্টেরল|অ্যালার্জি|রোগ|অসুস্থ)/i;

/**
 * Extracts structured Dhaka meal & calorie intent from a natural Banglish/English prompt.
 */
export function parseAskIntent(prompt: string): ParsedAskIntent {
  const ascii = toAsciiDigits(prompt.trim());
  const lower = ascii.toLowerCase();

  // Detect medical conditions early so health queries never return random food picks.
  const isMedicalQuery = MEDICAL_QUERY_REGEX.test(prompt) || MEDICAL_QUERY_REGEX.test(lower);

  // Budget extraction: "under 200", "<= 180", "৳200", "200 taka", "200 tk", "200 bdt"
  let maxBudgetBdt: number | null = null;
  const budgetMatch =
    lower.match(/(?:under|below|max|within|kom|<=?)\s*(?:৳|tk|taka|bdt)?\s*(\d{2,4})\b/i) ??
    lower.match(/(?:৳)\s*(\d{2,4})\b/i) ??
    lower.match(/\b(\d{2,4})\s*(?:tk|taka|bdt)\b/i);

  if (budgetMatch?.[1]) {
    const parsed = Number(budgetMatch[1]);
    if (Number.isFinite(parsed) && parsed >= 30 && parsed <= 5000) {
      maxBudgetBdt = parsed;
    }
  }

  // Area extraction against DHAKA_AREAS
  let areaSlug: string | null = null;
  for (const area of DHAKA_AREAS) {
    const nameLower = area.nameEn.toLowerCase().replace(/\s+r\/a$/i, "");
    if (
      lower.includes(area.slug) ||
      lower.includes(nameLower) ||
      prompt.includes(area.nameBn)
    ) {
      areaSlug = area.slug;
      break;
    }
  }
  if (!areaSlug && /\bmirpur\b/i.test(lower)) {
    areaSlug = "mirpur-10";
  }

  // Meal slot extraction
  let slot: "breakfast" | "lunch" | "dinner" | null = null;
  if (/\b(breakfast|nasta|sokal|morning)\b/i.test(lower)) {
    slot = "breakfast";
  } else if (/\b(lunch|dupur|noon|tiffin)\b/i.test(lower)) {
    slot = "lunch";
  } else if (/\b(dinner|raat|night|supper)\b/i.test(lower)) {
    slot = "dinner";
  }

  const dietTags: KitchenDietTagValue[] = [];
  for (const rule of DIET_TAG_PATTERNS) {
    if (rule.regex.test(lower)) {
      dietTags.push(rule.tag);
    }
  }

  const hasNutritionKeyword =
    /\b(calories?|kcal|macros?|koto|how\s+much|how\s+many|nutrition|carbs?|fat)\b/i.test(
      lower
    ) ||
    (/\bprotein\b/i.test(lower) && /\b(in|koto|of)\b/i.test(lower));

  const hasDiscoveryKeyword =
    maxBudgetBdt !== null ||
    areaSlug !== null ||
    slot !== null ||
    /\b(kitchen|box|meal|order|deliver|near|find|suggest|recommend|lunch|dinner)\b/i.test(
      lower
    );

  // Multiplier extraction for food fact queries ("2 ruti", "3 dim", "half plate")
  let quantityMultiplier = 1;
  if (/\bhalf\b/i.test(lower)) {
    quantityMultiplier = 0.5;
  } else {
    const qtyMatch = lower.match(/\b(\d+(?:\.\d+)?)\s*(?:ta|ti|piece|pcs|cup|plate|x)?\s+[a-z]/i);
    if (qtyMatch?.[1] && !maxBudgetBdt) {
      const q = Number(qtyMatch[1]);
      if (Number.isFinite(q) && q > 0 && q <= 12) {
        quantityMultiplier = q;
      }
    }
  }

  const cleanedFoodQuery = lower
    .replace(
      /\b(calories?|kcal|protein|macros?|in|of|koto|how|much|many|ache|theke|and|ar|plus|\d+(?:\.\d+)?|ta|ti|piece|pcs|cup|plate|half)\b/gi,
      " "
    )
    .replace(/[+?,.!]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return {
    rawPrompt: prompt.trim(),
    normalizedText: lower,
    maxBudgetBdt,
    areaSlug,
    slot,
    dietTags,
    isNutritionQuery: hasNutritionKeyword && !hasDiscoveryKeyword,
    isMedicalQuery,
    quantityMultiplier,
    foodQuery: cleanedFoodQuery,
  };
}

/**
 * Generates an instant deterministic Dhaka Banglish answer plus matching dishes or food facts.
 */
export function answerAsk(
  intent: ParsedAskIntent,
  dishes: readonly PublicDishDTO[],
  foods: readonly DeshiFoodItem[],
  fallbackAreaSlug?: string
): AskOjonResult {
  // 0. Medical safety gate: never suggest random meals for clinical conditions or illness.
  if (intent.isMedicalQuery) {
    return {
      kind: "medical_notice",
      answer:
        "Gullu can't give medical or clinical diet advice. For health conditions like diabetes, blood pressure, pregnancy, allergies, or illness, please ask a qualified doctor or registered dietitian before changing what you eat.",
      dishes: [],
      foods: [],
    };
  }

  // 1. Try matching Deshi food macro queries first when user asks about calories/macros.
  // Score full-phrase matches above partial token overlaps so "bhuna khichuri" ranks
  // Bhuna Khichuri ahead of Chicken Bhuna.
  const matchedFoodsRaw = (() => {
    const rawQuery = intent.foodQuery.trim();
    if (rawQuery.length < 2) return [];

    const segments = rawQuery
      .split(/\s*(?:\+|,|\/|\bba\b)\s*/i)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);

    const results: DeshiFoodItem[] = [];
    for (const seg of segments.length > 0 ? segments : [rawQuery]) {
      const phraseHits = filterDeshiFoods(foods, seg, "all");
      if (phraseHits.length > 0) {
        results.push(...phraseHits.slice(0, 3));
        continue;
      }
      // Fall back to individual token matching only if the full phrase matched nothing.
      const tokens = seg.split(/\s+/).filter((t) => t.length >= 2);
      const tokenScore = new Map<string, { item: DeshiFoodItem; hits: number }>();
      for (const token of tokens) {
        for (const hit of filterDeshiFoods(foods, token, "all").slice(0, 5)) {
          const prev = tokenScore.get(hit.id);
          tokenScore.set(hit.id, { item: hit, hits: (prev?.hits ?? 0) + 1 });
        }
      }
      const ranked = [...tokenScore.values()]
        .sort((a, b) => b.hits - a.hits)
        .slice(0, 3)
        .map((entry) => entry.item);
      results.push(...ranked);
    }
    return results;
  })();

  const uniqueFoods: DeshiFoodItem[] = [];
  const seenFoodIds = new Set<string>();
  for (const item of matchedFoodsRaw) {
    if (!seenFoodIds.has(item.id)) {
      seenFoodIds.add(item.id);
      uniqueFoods.push(item);
    }
    if (uniqueFoods.length >= 5) break;
  }

  if (intent.isNutritionQuery && uniqueFoods.length > 0) {
    const mult = intent.quantityMultiplier;
    const facts: AskFoodFact[] = uniqueFoods.map((food) => {
      const scaled = scaleFoodMacros(food, mult);
      return {
        id: food.id,
        nameEn: food.nameEn,
        nameBn: food.nameBn,
        servingLabel: food.servingLabel,
        multiplier: mult,
        kcal: scaled.caloriesKcal,
        proteinG: scaled.proteinG,
        carbsG: scaled.carbsG,
        fatG: scaled.fatG,
        healthTipBn: food.healthTipBn,
      };
    });

    const first = facts[0]!;
    const multLabel = mult !== 1 ? `${mult}x ` : "";
    return {
      kind: "food_facts",
      answer: `${multLabel}${first.nameEn}-e ache ~${first.kcal} kcal ar ${first.proteinG}g protein. Niche full macro breakdown dekhun, 1 tap-e Calorie-te log korte parben.`,
      dishes: [],
      foods: facts,
    };
  }

  // 2. Dish discovery filtering
  const targetArea =
    intent.areaSlug ??
    (fallbackAreaSlug && fallbackAreaSlug !== "all" ? fallbackAreaSlug : null);

  let candidateDishes = [...dishes];
  if (targetArea) {
    const areaFiltered = candidateDishes.filter((d) =>
      d.area_slugs.includes(targetArea)
    );
    if (areaFiltered.length > 0) {
      candidateDishes = areaFiltered;
    }
  }

  if (intent.maxBudgetBdt !== null) {
    const budget = intent.maxBudgetBdt;
    // Strictly enforce the user's max budget ceiling so <= ৳130 never returns ৳155 dishes.
    candidateDishes = candidateDishes.filter((d) => d.price_bdt <= budget);
  }

  if (intent.dietTags.length > 0) {
    const tagFiltered = candidateDishes.filter((d) =>
      intent.dietTags.some((t) => d.diet_tags.includes(t))
    );
    if (tagFiltered.length > 0) {
      candidateDishes = tagFiltered;
    }
  }

  const topDishes = candidateDishes.slice(0, 8);

  // If prompt closely matched a specific Deshi food (e.g. "singara", "ruti") and wasn't explicitly a kitchen filter, return food facts!
  if (
    !intent.maxBudgetBdt &&
    !intent.areaSlug &&
    intent.dietTags.length === 0 &&
    !intent.slot &&
    uniqueFoods.length > 0
  ) {
    const facts: AskFoodFact[] = uniqueFoods.map((food) => {
      const scaled = scaleFoodMacros(food, intent.quantityMultiplier);
      return {
        id: food.id,
        nameEn: food.nameEn,
        nameBn: food.nameBn,
        servingLabel: food.servingLabel,
        multiplier: intent.quantityMultiplier,
        kcal: scaled.caloriesKcal,
        proteinG: scaled.proteinG,
        carbsG: scaled.carbsG,
        fatG: scaled.fatG,
        healthTipBn: food.healthTipBn,
      };
    });
    const first = facts[0]!;
    return {
      kind: "food_facts",
      answer: `${first.nameEn} (~${first.kcal} kcal · ${first.proteinG}g protein) peyechi! Tap kore Calorie tracker-e add kore nin.`,
      dishes: [],
      foods: facts,
    };
  }

  if (topDishes.length > 0) {
    const areaMeta = targetArea
      ? DHAKA_AREAS.find((a) => a.slug === targetArea)
      : null;
    const areaPhrase = areaMeta ? `near ${areaMeta.nameEn}` : "across Dhaka";
    const budgetPhrase =
      intent.maxBudgetBdt !== null ? ` under ৳${intent.maxBudgetBdt}` : "";

    return {
      kind: "dishes",
      answer: `Found homemade plates ${areaPhrase}${budgetPhrase}. Message the kitchen directly on WhatsApp to order.`,
      dishes: topDishes,
      foods: [],
    };
  }

  return {
    kind: "tip",
    answer:
      intent.maxBudgetBdt !== null
        ? `No dishes found under ৳${intent.maxBudgetBdt} right now. Try increasing your budget slightly or check everyday Deshi food macros below.`
        : "Plate-e 1 cup bhat + double protein (dim/mach/chicken) + shosha rakhlei Dhaka routine-e steady fat loss hoy, niche popular Deshi macros ba kitchens check korun!",
    dishes: intent.maxBudgetBdt !== null ? [] : dishes.slice(0, 4),
    foods: uniqueFoods.slice(0, 3).map((food) => ({
      id: food.id,
      nameEn: food.nameEn,
      nameBn: food.nameBn,
      servingLabel: food.servingLabel,
      multiplier: 1,
      kcal: food.kcal,
      proteinG: food.proteinG,
      carbsG: food.carbsG,
      fatG: food.fatG,
      healthTipBn: food.healthTipBn,
    })),
  };
}
