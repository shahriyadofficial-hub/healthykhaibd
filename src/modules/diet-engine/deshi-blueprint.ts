/**
 * Deterministic zero-API-cost Bangladeshi (Dhaka) meal blueprint generator,
 * Zod request/AI-response schemas, and zero-PII Master AI Prompt builder.
 * Shared across client-side instant previews (`SmartDietBuilder`) and server
 * generation (`POST /api/diet/generate`) with `matchKitchensToDiet()` integration.
 * Implements docs/02-PRD.md (Story 5.2), docs/03-TRD.md (§4), and AGENTS.md (§1.2, §3–§5).
 */
import { z } from "zod";

import type { OjonGoalType } from "@/lib/supabase/types";
import type { DietMealTag } from "@/modules/diet-engine/matcher";
import {
  DEFAULT_AREA_SLUG,
  MAX_WEIGHT_KG,
  MIN_WEIGHT_KG,
  calculateOjonTargets,
  clampWeightKg,
  getDhakaAreaBySlug,
  normalizeAreaSlug,
  normalizeOjonGoal,
  type OjonGoalInput,
} from "@/modules/ojon-profile/calculations";

/** Supported daily food budget bounds in Bangladeshi Taka (docs/02-PRD.md Story 5.2). */
export const MIN_DAILY_BUDGET_BDT = 150;
export const MAX_DAILY_BUDGET_BDT = 1500;
export const DEFAULT_DAILY_BUDGET_BDT = 380;

/** Supported physical activity levels for TDEE refinement. */
export type ActivityLevel = "sedentary" | "light" | "moderate" | "active";

/** Optional dietary preferences tailored to Dhaka households & medical needs. */
export type DietaryPreference =
  | "regular"
  | "no_beef"
  | "vegetarian"
  | "diabetic_low_gi";

/** Budget tier labels mapped from `dailyBudgetBdt`. */
export type BudgetTierId = "hostel_budget" | "everyday_dhaka" | "high_protein";

/** Canonical 4-meal Dhaka daily timeline slots. */
export type MealSlotId = "breakfast" | "lunch" | "snack" | "dinner";

/**
 * Input parameters for deterministic Deshi diet blueprint generation.
 */
export interface DeshiBlueprintInput {
  readonly weightKg: number;
  readonly goal: OjonGoalInput;
  readonly dailyBudgetBdt: number;
  readonly activityLevel: ActivityLevel;
  readonly areaSlug?: string | null;
  readonly dietaryPreference?: DietaryPreference;
}

/**
 * Normalized, clamped blueprint input guaranteed safe for calculations & prompt output.
 */
export interface NormalizedDeshiBlueprintInput {
  readonly weightKg: number;
  readonly goal: OjonGoalType;
  readonly dailyBudgetBdt: number;
  readonly activityLevel: ActivityLevel;
  readonly areaSlug: string;
  readonly areaNameEn: string;
  readonly dietaryPreference: DietaryPreference;
}

/**
 * Single meal entry inside the 4-meal Dhaka daily blueprint.
 */
export interface DeshiMealSlot {
  readonly id: MealSlotId;
  readonly slotLabel: string;
  readonly slotLabelBn: string;
  readonly timeWindow: string;
  readonly title: string;
  readonly items: readonly string[];
  readonly kcal: number;
  readonly proteinG: number;
  readonly carbsG: number;
  readonly fatG: number;
  readonly estimatedCostBdt: number;
  readonly swapTip: string;
}

/**
 * Aggregated daily macro and BDT totals derived directly from the 4 meal slots.
 */
export interface DeshiBlueprintTotals {
  readonly kcal: number;
  readonly proteinG: number;
  readonly carbsG: number;
  readonly fatG: number;
  readonly estimatedCostBdt: number;
}

/**
 * Complete daily Bangladeshi diet blueprint consumed by UI, API, and `matchKitchensToDiet`.
 */
export interface DeshiDietBlueprint {
  readonly input: NormalizedDeshiBlueprintInput;
  readonly budgetTier: BudgetTierId;
  readonly budgetTierLabel: string;
  readonly headlineSummary: string;
  readonly targetMacros: {
    readonly kcalTarget: number;
    readonly proteinTargetG: number;
    readonly carbsTargetG: number;
    readonly fatTargetG: number;
  };
  readonly meals: readonly DeshiMealSlot[];
  readonly totals: DeshiBlueprintTotals;
  /** Per-meal lunch/dinner ceiling in BDT for matching Dhaka homemade kitchens. */
  readonly perMealKitchenBudgetBdt: number;
  /** Canonical tags passed straight into `matchKitchensToDiet()`. */
  readonly recommendedMealTags: readonly DietMealTag[];
  readonly dhakaTips: readonly string[];
}

export interface ActivityOptionMeta {
  readonly id: ActivityLevel;
  readonly label: string;
  readonly shortHint: string;
  readonly multiplier: number;
}

export interface DietaryPreferenceMeta {
  readonly id: DietaryPreference;
  readonly label: string;
  readonly labelBn: string;
}

/**
 * Activity level metadata used by both UI selectors and Mifflin-St Jeor TDEE scaling.
 */
export const ACTIVITY_LEVEL_OPTIONS: readonly ActivityOptionMeta[] = [
  {
    id: "sedentary",
    label: "Desk / Study",
    shortHint: "Mostly sitting, < 4k steps",
    multiplier: 1.2,
  },
  {
    id: "light",
    label: "Light Active",
    shortHint: "Daily walk or 1–2 workouts/wk",
    multiplier: 1.375,
  },
  {
    id: "moderate",
    label: "Gym 3–4x/wk",
    shortHint: "Regular training or active commute",
    multiplier: 1.55,
  },
  {
    id: "active",
    label: "Very Active",
    shortHint: "Heavy training or physical job",
    multiplier: 1.725,
  },
] as const;

/**
 * Optional dietary toggle catalog for Dhaka food preferences.
 */
export const DIETARY_PREFERENCE_OPTIONS: readonly DietaryPreferenceMeta[] = [
  { id: "regular", label: "Regular Deshi", labelBn: "সব খাবার" },
  { id: "no_beef", label: "No Beef", labelBn: "গরু ছাড়া" },
  { id: "vegetarian", label: "Vegetarian", labelBn: "নিরামিষ" },
  { id: "diabetic_low_gi", label: "Diabetic / Low-GI", labelBn: "লো-জিআই" },
] as const;

/**
 * Quick-select Dhaka daily food budget presets (BDT/day).
 */
export const DAILY_BUDGET_PRESETS: ReadonlyArray<{
  readonly amount: number;
  readonly label: string;
  readonly subLabel: string;
}> = [
  { amount: 220, label: "৳220", subLabel: "Hostel / Mess" },
  { amount: 380, label: "৳380", subLabel: "Everyday Dhaka" },
  { amount: 600, label: "৳600", subLabel: "High Protein" },
  { amount: 900, label: "৳900", subLabel: "Gym Pro" },
] as const;

/**
 * Strict Zod schema for validating incoming `POST /api/diet/generate` payloads.
 * Accepts both `'ai_enhanced'` and TRD alias `'gemini'` and normalizes them safely.
 */
export const dietGenerateRequestSchema = z.object({
  weightKg: z.coerce
    .number()
    .finite()
    .min(MIN_WEIGHT_KG, `Weight must be between ${MIN_WEIGHT_KG} and ${MAX_WEIGHT_KG} kg.`)
    .max(MAX_WEIGHT_KG, `Weight must be between ${MIN_WEIGHT_KG} and ${MAX_WEIGHT_KG} kg.`),
  goal: z
    .enum([
      "fat_loss",
      "muscle_gain",
      "budget_clean",
      "everyday_fit",
      "cut",
      "maintain",
      "gain",
    ])
    .default("fat_loss"),
  dailyBudgetBdt: z.coerce
    .number()
    .finite()
    .min(
      MIN_DAILY_BUDGET_BDT,
      `Daily budget must be between ৳${MIN_DAILY_BUDGET_BDT} and ৳${MAX_DAILY_BUDGET_BDT}.`
    )
    .max(
      MAX_DAILY_BUDGET_BDT,
      `Daily budget must be between ৳${MIN_DAILY_BUDGET_BDT} and ৳${MAX_DAILY_BUDGET_BDT}.`
    ),
  activityLevel: z
    .enum(["sedentary", "light", "moderate", "active"])
    .default("light"),
  areaSlug: z
    .string()
    .trim()
    .toLowerCase()
    .max(64)
    .regex(/^[a-z0-9-]+$/, "Invalid Dhaka area slug.")
    .optional()
    .default(DEFAULT_AREA_SLUG),
  dietaryPreference: z
    .enum(["regular", "no_beef", "vegetarian", "diabetic_low_gi"])
    .optional()
    .default("regular"),
  mode: z
    .enum(["local", "ai_enhanced", "gemini"])
    .optional()
    .default("local"),
});

export type DietGenerateRequestPayload = z.infer<typeof dietGenerateRequestSchema>;

/**
 * Strict Zod schema validating structured JSON returned by optional Gemini Flash enhancement.
 * Any malformed or out-of-bounds LLM output fails validation and falls back cleanly to local blueprint.
 */
export const aiEnhancedPlanOutputSchema = z.object({
  headlineSummary: z.string().trim().min(10).max(220),
  meals: z
    .array(
      z.object({
        id: z.enum(["breakfast", "lunch", "snack", "dinner"]),
        title: z.string().trim().min(4).max(140),
        items: z.array(z.string().trim().min(2).max(120)).min(1).max(6),
        kcal: z.coerce.number().int().min(60).max(1600),
        proteinG: z.coerce.number().int().min(2).max(110),
        carbsG: z.coerce.number().int().min(2).max(220),
        fatG: z.coerce.number().int().min(1).max(80),
        estimatedCostBdt: z.coerce.number().int().min(15).max(800),
        swapTip: z.string().trim().min(4).max(180),
      })
    )
    .length(4),
  dhakaTips: z.array(z.string().trim().min(8).max(200)).min(2).max(4),
});

export type AiEnhancedPlanOutput = z.infer<typeof aiEnhancedPlanOutputSchema>;

const ACTIVITY_MULTIPLIER: Readonly<Record<ActivityLevel, number>> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
};

const GOAL_KCAL_DELTA: Readonly<Record<OjonGoalType, number>> = {
  fat_loss: -400,
  muscle_gain: 300,
  budget_clean: -150,
  everyday_fit: 0,
};

const GOAL_LABELS: Readonly<Record<OjonGoalType, string>> = {
  fat_loss: "Fat Loss (Light & Clean)",
  muscle_gain: "Gym & Muscle Gain (High Protein)",
  budget_clean: "Hostel / Budget Clean",
  everyday_fit: "Office Everyday Fit",
};

const DIETARY_LABELS: Readonly<Record<DietaryPreference, string>> = {
  regular: "Regular Deshi",
  no_beef: "No Beef (Poultry, Fish & Egg)",
  vegetarian: "Vegetarian (Dal, Paneer, Chola & Shak-Shobji)",
  diabetic_low_gi: "Diabetic / Low-GI (Controlled Carbs)",
};

const SLOT_META: Readonly<
  Record<
    MealSlotId,
    { slotLabel: string; slotLabelBn: string; timeWindow: string; kcalShare: number }
  >
> = {
  breakfast: {
    slotLabel: "Breakfast",
    slotLabelBn: "সকালের নাস্তা",
    timeWindow: "7:30, 9:00 AM",
    kcalShare: 0.24,
  },
  lunch: {
    slotLabel: "Lunch",
    slotLabelBn: "দুপুরের খাবার",
    timeWindow: "1:00, 2:30 PM",
    kcalShare: 0.36,
  },
  snack: {
    slotLabel: "Afternoon Snack",
    slotLabelBn: "বিকালের নাস্তা",
    timeWindow: "5:00, 6:00 PM",
    kcalShare: 0.14,
  },
  dinner: {
    slotLabel: "Dinner",
    slotLabelBn: "রাতের খাবার",
    timeWindow: "8:00, 9:30 PM",
    kcalShare: 0.26,
  },
};

interface MealTemplate {
  readonly id: MealSlotId;
  readonly title: string;
  readonly items: readonly string[];
  readonly baseKcal: number;
  readonly baseProteinG: number;
  readonly baseCarbsG: number;
  readonly baseFatG: number;
  readonly baseCostBdt: number;
  readonly swapTip: string;
}

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

/**
 * Clamps daily BDT food budget to the supported `[150, 1500]` range.
 *
 * @param budget - Raw BDT daily budget input.
 * @returns Integer BDT budget within `[150, 1500]`.
 */
export function clampDailyBudgetBdt(budget: number): number {
  if (!Number.isFinite(budget)) {
    return DEFAULT_DAILY_BUDGET_BDT;
  }
  return clampInt(budget, MIN_DAILY_BUDGET_BDT, MAX_DAILY_BUDGET_BDT);
}

/**
 * Resolves the Dhaka budget tier from a clamped daily BDT amount.
 */
function resolveBudgetTier(dailyBudgetBdt: number): {
  tier: BudgetTierId;
  label: string;
} {
  if (dailyBudgetBdt <= 300) {
    return { tier: "hostel_budget", label: "Hostel & Student Budget" };
  }
  if (dailyBudgetBdt <= 520) {
    return { tier: "everyday_dhaka", label: "Everyday Dhaka Clean" };
  }
  return { tier: "high_protein", label: "High-Protein Fuel" };
}

/**
 * Selects authentic 4-meal Dhaka food templates matching both budget tier and dietary preference.
 * Zero beef is included in `no_beef`, zero meat/fish/egg in `vegetarian`, and strictly
 * low-GI complex carbs in `diabetic_low_gi`.
 */
function selectMealTemplates(
  tier: BudgetTierId,
  pref: DietaryPreference,
  goal: OjonGoalType
): readonly MealTemplate[] {
  if (pref === "vegetarian") {
    if (tier === "hostel_budget") {
      return [
        {
          id: "breakfast",
          title: "Lal Atta Ruti + Thick Moshur Dal + Shosha",
          items: [
            "2 pcs Lal Atta Ruti (tel chara)",
            "1 bowl thick Moshur Dal (150ml)",
            "Fresh Shosha & Gajor slices",
          ],
          baseKcal: 380,
          baseProteinG: 15,
          baseCarbsG: 62,
          baseFatG: 7,
          baseCostBdt: 40,
          swapTip: "Ruti na thakle 45g oats + 1 banana diye quick swap korun.",
        },
        {
          id: "lunch",
          title: "Miniket Bhat + Soya Chunks Bhuna + Moshur Dal + Shak",
          items: [
            "1.5 cup Miniket or Brown Bhat",
            "50g dry-weight Soya Chunks low-oil bhuna",
            "1 bowl Moshur Dal + Lal Shak bhaji (kom tel)",
          ],
          baseKcal: 610,
          baseProteinG: 32,
          baseCarbsG: 88,
          baseFatG: 12,
          baseCostBdt: 75,
          swapTip: "Soya chunks Dhaka bazar-e shobcheye pocket-friendly plant protein.",
        },
        {
          id: "snack",
          title: "Boiled Chola + Roasted Badam + Rong Cha",
          items: [
            "60g boiled Chola with lemon, onion & green chili",
            "15g roasted Deshi Chinabadam",
            "1 cup Rong Cha (without sugar)",
          ],
          baseKcal: 240,
          baseProteinG: 11,
          baseCarbsG: 28,
          baseFatG: 9,
          baseCostBdt: 30,
          swapTip: "Bikale singara-puri skip kore chola-muri-shosha rakhun.",
        },
        {
          id: "dinner",
          title: "Lal Atta Ruti + Mug Dal + Mixed Shobji",
          items: [
            "2 pcs Lal Atta Ruti",
            "1 bowl roasted Mug Dal",
            "Seasonal Mixed Shobji (lau/pepe/patol, kom tel)",
          ],
          baseKcal: 430,
          baseProteinG: 17,
          baseCarbsG: 66,
          baseFatG: 10,
          baseCostBdt: 55,
          swapTip: "Dinner-e bhat komiye ruti + dal rakhle digestion halka thake.",
        },
      ];
    }

    if (tier === "everyday_dhaka") {
      return [
        {
          id: "breakfast",
          title: "Oats + Tok Doi + Chola Sprouts Bowl",
          items: [
            "50g Rolled Oats cooked in water/low-fat milk",
            "100g Tok Doi (unsweetened) + 1 small Shobri Kola",
            "15g roasted Chinabadam / Chia seeds",
          ],
          baseKcal: 430,
          baseProteinG: 18,
          baseCarbsG: 60,
          baseFatG: 12,
          baseCostBdt: 80,
          swapTip: "Sokal-e hasty thakle 2 Lal Atta Ruti + Paneer bhurji nite paren.",
        },
        {
          id: "lunch",
          title: "Brown Bhat + Pan-Seared Paneer + Moshur Dal + Shak",
          items: [
            "1.5 cup Brown or Miniket Bhat",
            "100g low-oil Pan-Seared Paneer / Chana curry",
            "1 bowl thick Moshur Dal + Shosha-Tomato salad",
          ],
          baseKcal: 670,
          baseProteinG: 33,
          baseCarbsG: 80,
          baseFatG: 22,
          baseCostBdt: 145,
          swapTip: "Paneer-er bodole 60g Soya + 1 bowl Rajma/Chola mix-o bhalo option.",
        },
        {
          id: "snack",
          title: "Chola Chaat + Guava (Peyara) + Black Coffee",
          items: [
            "70g boiled Chola + Shosha + Lebu",
            "1 medium Deshi Peyara",
            "Black Coffee or Rong Cha (zero sugar)",
          ],
          baseKcal: 245,
          baseProteinG: 11,
          baseCarbsG: 38,
          baseFatG: 5,
          baseCostBdt: 45,
          swapTip: "Office desk-e roasted chola + 1 peyara 4 PM hunger lock kore.",
        },
        {
          id: "dinner",
          title: "Lal Atta Ruti + Soya-Shobji Bhuna + Tok Doi",
          items: [
            "2 pcs Lal Atta Ruti",
            "55g Soya Chunks & seasonal Shobji (tel kom)",
            "80g Tok Doi side",
          ],
          baseKcal: 475,
          baseProteinG: 31,
          baseCarbsG: 58,
          baseFatG: 12,
          baseCostBdt: 100,
          swapTip: "Raate tel-er poriborte jira-dhonia fhoron dile taste bhalo thake.",
        },
      ];
    }

    return [
      {
        id: "breakfast",
        title: "High-Protein Oats + Paneer Bhurji + Lal Atta Ruti",
        items: [
          "2 pcs Lal Atta Ruti",
          "100g spiced Paneer Bhurji (minimal olive/mustard oil)",
          "100g Tok Doi + 15g Almonds/Peanuts",
        ],
        baseKcal: 540,
        baseProteinG: 30,
        baseCarbsG: 52,
        baseFatG: 22,
        baseCostBdt: 145,
        swapTip: "Pre-workout morning hole 1 banana + black coffee add korun.",
      },
      {
        id: "lunch",
        title: "Brown Bhat + Grilled Paneer & Soya Bowl + Thick Dal",
        items: [
          "1.5 cup Brown Bhat",
          "120g Grilled Paneer + 40g Soya Chunks sauté",
          "1.5 bowls thick Moshur Dal + Shak & Shosha salad",
        ],
        baseKcal: 780,
        baseProteinG: 48,
        baseCarbsG: 86,
        baseFatG: 25,
        baseCostBdt: 215,
        swapTip: "HealthyKhai veg-friendly kitchens theke lunch box subscribe korte paren.",
      },
      {
        id: "snack",
        title: "Tok Doi + Roasted Chola + Mixed Nuts",
        items: [
          "150g thick Tok Doi",
          "60g boiled Chola + 20g roasted Almonds/Peanuts",
          "1 seasonal fruit (Peyara / Amra)",
        ],
        baseKcal: 330,
        baseProteinG: 18,
        baseCarbsG: 34,
        baseFatG: 14,
        baseCostBdt: 95,
        swapTip: "Post-gym protein boost-er jonno chola + tok doi unbeatable combo.",
      },
      {
        id: "dinner",
        title: "Lal Atta Ruti + Tofu/Paneer Tikka + Mixed Shak-Shobji",
        items: [
          "2 pcs Lal Atta Ruti",
          "110g pan-grilled Paneer or Tofu Tikka",
          "Steamed Broccoli/Pepe/Gajor + 1 bowl Mug Dal",
        ],
        baseKcal: 530,
        baseProteinG: 34,
        baseCarbsG: 52,
        baseFatG: 19,
        baseCostBdt: 165,
        swapTip: "Carb cut korle 1 ruti + extra steamed shobji rakhun.",
      },
    ];
  }

  if (pref === "diabetic_low_gi") {
    if (tier === "hostel_budget") {
      return [
        {
          id: "breakfast",
          title: "2 Boiled Dim + 2 Lal Atta Ruti + Shosha",
          items: [
            "2 Boiled Dim (whole eggs)",
            "2 thin Lal Atta Ruti (no maida/porota)",
            "1 full Shosha + 1 cup unsweetened Rong Cha",
          ],
          baseKcal: 360,
          baseProteinG: 20,
          baseCarbsG: 36,
          baseFatG: 14,
          baseCostBdt: 48,
          swapTip: "Porota-bhaji er poriborte lal atta ruti blood sugar steady rakhe.",
        },
        {
          id: "lunch",
          title: "Portioned Brown Bhat + Pangash/Tilapia + Thick Dal + Shak",
          items: [
            "1 cup Brown or Red Rice (controlled portion)",
            "120g low-oil Pangash or Tilapia jhol",
            "1 bowl Moshur Dal + Lal Shak + Shosha salad",
          ],
          baseKcal: 540,
          baseProteinG: 34,
          baseCarbsG: 54,
          baseFatG: 18,
          baseCostBdt: 85,
          swapTip: "Bhat khawar age salad + shak khele glucose spike onek kome.",
        },
        {
          id: "snack",
          title: "Boiled Chola + 1 Boiled Dim + Peyara",
          items: [
            "45g boiled Chola with lemon & green chili",
            "1 Boiled Dim white/whole",
            "Half Deshi Peyara + sugar-free Rong Cha",
          ],
          baseKcal: 215,
          baseProteinG: 14,
          baseCarbsG: 22,
          baseFatG: 7,
          baseCostBdt: 35,
          swapTip: "Biscuit ba chini-cha er bodole peyara + chola best low-GI snack.",
        },
        {
          id: "dinner",
          title: "2 Lal Atta Ruti + Chicken/Egg Curry (Kom Tel) + Lau Shobji",
          items: [
            "2 thin Lal Atta Ruti",
            "100g low-oil Chicken breast or 2 Dim curry",
            "1 bowl Lau / Pepe shobji",
          ],
          baseKcal: 430,
          baseProteinG: 30,
          baseCarbsG: 40,
          baseFatG: 15,
          baseCostBdt: 72,
          swapTip: "Raat 9 tar moddhe dinner sesh korle fasting sugar bhalo thake.",
        },
      ];
    }

    if (tier === "everyday_dhaka") {
      return [
        {
          id: "breakfast",
          title: "Savory Oats + 2 Boiled Dim + Shosha-Tomato",
          items: [
            "40g Rolled Oats savory khichuri with veggies",
            "2 Boiled Dim",
            "Fresh Shosha & Tomato salad (no sugar tea)",
          ],
          baseKcal: 410,
          baseProteinG: 22,
          baseCarbsG: 40,
          baseFatG: 16,
          baseCostBdt: 75,
          swapTip: "Oats bhalo na lagle 2 Lal Atta Ruti + 2 Dim omelet (1 tsp oil) nin.",
        },
        {
          id: "lunch",
          title: "1 Cup Brown Bhat + Grilled Chicken / Rui Mach + Dal + Shak",
          items: [
            "1 cup Brown Bhat (low-GI)",
            "140g Grilled Chicken Breast or Rui Mach jhol (tel kom)",
            "1 bowl Moshur Dal + Shak bhaji + large Shosha salad",
          ],
          baseKcal: 580,
          baseProteinG: 44,
          baseCarbsG: 54,
          baseFatG: 18,
          baseCostBdt: 155,
          swapTip: "Half plate shobji-salad, quarter protein, quarter brown bhat rule follow korun.",
        },
        {
          id: "snack",
          title: "Tok Doi + Roasted Badam + Peyara",
          items: [
            "100g unsweetened Tok Doi",
            "15g roasted Chinabadam / Almonds",
            "1 small Deshi Peyara",
          ],
          baseKcal: 230,
          baseProteinG: 11,
          baseCarbsG: 18,
          baseFatG: 12,
          baseCostBdt: 55,
          swapTip: "Tok doi-e ektu bit-lobon ar bhaja jira dile দারুণ lage.",
        },
        {
          id: "dinner",
          title: "2 Lal Atta Ruti + Rui/Chicken + Sautéed Green Shobji",
          items: [
            "2 thin Lal Atta Ruti",
            "130g Pan-Grilled Chicken or Rui Mach",
            "Steamed Korola/Pepe/Beans + 1 bowl clear Dal",
          ],
          baseKcal: 455,
          baseProteinG: 38,
          baseCarbsG: 40,
          baseFatG: 14,
          baseCostBdt: 125,
          swapTip: "Alu avoid kore pepe, lau, korola, ar shosha beshi rakhun.",
        },
      ];
    }

    return [
      {
        id: "breakfast",
        title: "3-Egg Veg Omelet + 2 Lal Atta Ruti + Chia Water",
        items: [
          "2 Whole Dim + 2 Egg Whites with spinach & tomato",
          "2 thin Lal Atta Ruti",
          "1 tsp soaked Chia seeds + Lemon water",
        ],
        baseKcal: 450,
        baseProteinG: 32,
        baseCarbsG: 36,
        baseFatG: 18,
        baseCostBdt: 110,
        swapTip: "Morning walk-er por ei high-protein breakfast whole day steady energy dey.",
      },
      {
        id: "lunch",
        title: "Brown Bhat + 180g Grilled Chicken / Rui + Dal + Green Salad",
        items: [
          "1 cup Brown Rice",
          "180g Herb-Grilled Chicken Breast or Baked Rui",
          "1 bowl Moshur Dal + Shak + Shosha-Gajor-Lebu salad",
        ],
        baseKcal: 640,
        baseProteinG: 54,
        baseCarbsG: 52,
        baseFatG: 20,
        baseCostBdt: 220,
        swapTip: "Dhaka diabetic-friendly kitchen box order korle oil-measurement consistent thake.",
      },
      {
        id: "snack",
        title: "Tok Doi + Roasted Almonds + Boiled Chola",
        items: [
          "120g unsweetened Tok Doi",
          "20g Almonds / Peanuts",
          "40g boiled Chola with cucumber",
        ],
        baseKcal: 280,
        baseProteinG: 15,
        baseCarbsG: 20,
        baseFatG: 15,
        baseCostBdt: 95,
        swapTip: "Evening hunger-e fruit juice নয়, whole peyara ba chola best.",
      },
      {
        id: "dinner",
        title: "Grilled Fish/Chicken + 1 Lal Atta Ruti + Loaded Veggies",
        items: [
          "160g Grilled Chicken Breast or Rui Fillet",
          "1 Lal Atta Ruti",
          "Large bowl sautéed Broccoli, Beans, Pepe & Shosha",
        ],
        baseKcal: 460,
        baseProteinG: 44,
        baseCarbsG: 32,
        baseFatG: 16,
        baseCostBdt: 185,
        swapTip: "Dinner-er 15 min por 10-minute halka hata blood sugar control-e magic kaj kore.",
      },
    ];
  }

  // `regular` and `no_beef` both center on lean poultry, Bangladeshi river fish, eggs & dal
  // (zero beef included so `no_beef` is strictly honored while keeping Dhaka meals authentic & lean).
  if (tier === "hostel_budget") {
    return [
      {
        id: "breakfast",
        title: "2 Boiled Dim + 2 Lal Atta Ruti + Shosha",
        items: [
          "2 Boiled Dim (whole eggs)",
          "2 pcs Lal Atta Ruti (tel chara)",
          "Fresh Shosha slices + sugar-free Rong Cha",
        ],
        baseKcal: 375,
        baseProteinG: 20,
        baseCarbsG: 42,
        baseFatG: 13,
        baseCostBdt: 45,
        swapTip: "Hostel-e ruti na thakle 45g oats + 2 boiled dim quick & cheap.",
      },
      {
        id: "lunch",
        title: "Miniket Bhat + Pangash / Chicken Curry + Moshur Dal + Shak",
        items: [
          goal === "fat_loss" ? "1.25 cup Miniket/Brown Bhat" : "1.75 cup Miniket Bhat",
          "120g low-oil Pangash fish or Broiler Chicken curry",
          "1 bowl thick Moshur Dal + Lal Shak bhaji",
        ],
        baseKcal: goal === "fat_loss" ? 560 : 650,
        baseProteinG: 36,
        baseCarbsG: goal === "fat_loss" ? 68 : 88,
        baseFatG: 16,
        baseCostBdt: 85,
        swapTip: "Mess/hotel-er jhol theke extra oil chake tule nile 120+ kcal bache.",
      },
      {
        id: "snack",
        title: "Boiled Chola + 1 Boiled Dim + Lebu",
        items: [
          "50g boiled Chola with onion, chili & lemon",
          "1 Boiled Dim",
          "1 cup Rong Cha (chini chara)",
        ],
        baseKcal: 230,
        baseProteinG: 14,
        baseCarbsG: 26,
        baseFatG: 7,
        baseCostBdt: 30,
        swapTip: "Tea-stall-er 15-taka singara skip korle budget-o bache, tel-o kom khaben.",
      },
      {
        id: "dinner",
        title: "2 Lal Atta Ruti + 2 Dim Bhuna / Chicken + Shobji",
        items: [
          "2 pcs Lal Atta Ruti",
          "2 Dim or 100g low-oil Chicken curry",
          "1 bowl Mixed Shobji (lau/pepe) + Shosha",
        ],
        baseKcal: 445,
        baseProteinG: 26,
        baseCarbsG: 48,
        baseFatG: 15,
        baseCostBdt: 60,
        swapTip: "Night mess-e ruti na paile 1 cup bhat + thick dal + 2 dim nin.",
      },
    ];
  }

  if (tier === "everyday_dhaka") {
    return [
      {
        id: "breakfast",
        title: "2 Boiled Dim + 1 Egg White + Oats / Lal Atta Ruti",
        items: [
          "2 Whole Dim + 1 Egg White (boiled or 1-tsp-oil poach)",
          "2 pcs Lal Atta Ruti or 45g Rolled Oats",
          "Shosha + 1 small Shobri Kola (optional pre-walk)",
        ],
        baseKcal: 430,
        baseProteinG: 25,
        baseCarbsG: 48,
        baseFatG: 14,
        baseCostBdt: 75,
        swapTip: "Office rush-e oats overnight tok doi diye bhijiye rakhle 2 min-e ready.",
      },
      {
        id: "lunch",
        title: "Brown/Miniket Bhat + Grilled Chicken or Rui Mach + Dal + Shak",
        items: [
          goal === "fat_loss" ? "1.25 cup Brown/Miniket Bhat" : "1.5 cup Miniket Bhat",
          "140g Grilled Chicken Breast or low-oil Rui Mach",
          "1 bowl Moshur Dal + Shak bhaji + Shosha-Tomato salad",
        ],
        baseKcal: 640,
        baseProteinG: 46,
        baseCarbsG: 72,
        baseFatG: 17,
        baseCostBdt: 155,
        swapTip: "Office lunch-e HealthyKhai tasted kitchen box niye try korte paren.",
      },
      {
        id: "snack",
        title: "Boiled Chola + Tok Doi / Peyara + Black Coffee",
        items: [
          "60g boiled Chola + 100g Tok Doi (or 1 Peyara)",
          "15g roasted Deshi Chinabadam",
          "Black Coffee / Rong Cha (no sugar)",
        ],
        baseKcal: 260,
        baseProteinG: 13,
        baseCarbsG: 30,
        baseFatG: 9,
        baseCostBdt: 50,
        swapTip: "Bikaler 5 PM craving-e 1 cup tok doi + badam pet bhora rakhe.",
      },
      {
        id: "dinner",
        title: "2 Lal Atta Ruti + Pan-Seared Chicken / Tilapia + Mixed Shobji",
        items: [
          "2 pcs Lal Atta Ruti",
          "130g Pan-Seared Chicken Breast or Tilapia/Rui",
          "1 bowl seasonal Shobji (tel kom) + Shosha",
        ],
        baseKcal: 470,
        baseProteinG: 38,
        baseCarbsG: 46,
        baseFatG: 13,
        baseCostBdt: 100,
        swapTip: "Gym day hole dinner-e 1 extra egg white ba half cup dal add korun.",
      },
    ];
  }

  // `high_protein` (> 520 BDT/day)
  return [
    {
      id: "breakfast",
      title: "3-Egg Protein Plate + Oats / Lal Atta Ruti + Banana",
      items: [
        "2 Whole Dim + 3 Egg Whites (boiled or low-oil scramble)",
        "55g Rolled Oats or 2 Lal Atta Ruti",
        "1 medium Shobri Kola + Black Coffee",
      ],
      baseKcal: 530,
      baseProteinG: 34,
      baseCarbsG: 62,
      baseFatG: 15,
      baseCostBdt: 120,
      swapTip: "Morning gym-er age banana + coffee, porer meal-e oats + dim best.",
    },
    {
      id: "lunch",
      title: "Brown/Miniket Bhat + 180g Grilled Chicken Breast + Dal + Shak",
      items: [
        goal === "muscle_gain" ? "2 cups Miniket/Brown Bhat" : "1.5 cups Brown Bhat",
        "180g Herb-Grilled Chicken Breast (or 180g Rui Mach)",
        "1 bowl thick Moshur Dal + Shak + Shosha-Lebu salad",
      ],
      baseKcal: goal === "muscle_gain" ? 780 : 690,
      baseProteinG: 58,
      baseCarbsG: goal === "muscle_gain" ? 96 : 74,
      baseFatG: 17,
      baseCostBdt: 215,
      swapTip: "High-protein Dhaka kitchen box-e extra chicken add-on chaite paren.",
    },
    {
      id: "snack",
      title: "Tok Doi + Boiled Chola + 2 Egg Whites + Roasted Nuts",
      items: [
        "150g unsweetened Tok Doi",
        "50g boiled Chola + 2 Boiled Egg Whites",
        "20g roasted Almonds or Chinabadam",
      ],
      baseKcal: 330,
      baseProteinG: 24,
      baseCarbsG: 28,
      baseFatG: 13,
      baseCostBdt: 105,
      swapTip: "Whey protein charai deshi bazar theke 24g clean snack protein!",
    },
    {
      id: "dinner",
      title: "170g Grilled Rui/Chicken + 2 Lal Atta Ruti + Sautéed Veggies",
      items: [
        "170g Pan-Grilled Rui Mach or Chicken Breast",
        "2 pcs Lal Atta Ruti",
        "Sautéed Broccoli, Gajor, Pepe & Shosha (1 tsp olive/mustard oil)",
      ],
      baseKcal: 540,
      baseProteinG: 48,
      baseCarbsG: 48,
      baseFatG: 16,
      baseCostBdt: 175,
      swapTip:
        pref === "no_beef"
          ? "Zero red meat: alternate Chicken Breast with Rui, Coral, or Tilapia."
          : "Week-e 1–2 din grilled chicken-er jaygay lean fish (Rui/Coral) rotate korun.",
    },
  ];
}

/**
 * Derives canonical `DietMealTag[]` to hand straight into `matchKitchensToDiet()`.
 */
function deriveRecommendedMealTags(
  input: NormalizedDeshiBlueprintInput,
  tier: BudgetTierId
): readonly DietMealTag[] {
  const tags: DietMealTag[] = [];

  if (input.dietaryPreference === "vegetarian") {
    tags.push("vegetarian");
  }
  if (input.dietaryPreference === "diabetic_low_gi") {
    tags.push("diabetic_friendly", "low_carb");
  }

  if (input.goal === "muscle_gain") {
    tags.push("high_protein");
  } else if (input.goal === "fat_loss") {
    tags.push("low_oil", "high_protein");
  } else if (input.goal === "budget_clean") {
    tags.push("budget_student", "low_oil");
  } else {
    tags.push("low_oil", "boiled_clean");
  }

  if (tier === "hostel_budget") {
    tags.push("budget_student");
  } else if (tier === "high_protein") {
    tags.push("high_protein");
  }

  // Deduplicate preserving priority order and cap at 3 focused tags for sharp matching.
  const seen = new Set<DietMealTag>();
  const unique: DietMealTag[] = [];
  for (const tag of tags) {
    if (!seen.has(tag)) {
      seen.add(tag);
      unique.push(tag);
    }
    if (unique.length >= 3) break;
  }

  return unique;
}

/**
 * Scales meal estimated BDT costs proportionally so the 4-meal sum NEVER exceeds `dailyBudgetBdt`
 * while keeping per-meal numbers realistic and strictly positive.
 */
function reconcileMealCosts(
  rawCosts: readonly number[],
  dailyBudgetBdt: number
): number[] {
  const rawSum = rawCosts.reduce((acc, c) => acc + c, 0);
  if (rawSum <= 0) {
    return [40, 60, 20, 30];
  }

  // Cap target spend cleanly within dailyBudgetBdt (allow natural headroom when budget is generous).
  const targetSpend =
    rawSum > dailyBudgetBdt
      ? dailyBudgetBdt
      : Math.min(dailyBudgetBdt, Math.round(rawSum * Math.min(1.12, dailyBudgetBdt / rawSum)));

  const ratio = targetSpend / rawSum;
  const scaled = rawCosts.map((cost) => Math.max(15, Math.floor((cost * ratio) / 5) * 5));

  // Enforce strict invariant: sum(scaled) <= dailyBudgetBdt even for ৳150 edge case.
  let total = scaled.reduce((acc, c) => acc + c, 0);
  while (total > dailyBudgetBdt) {
    let largestIdx = 0;
    for (let i = 1; i < scaled.length; i++) {
      if ((scaled[i] ?? 0) > (scaled[largestIdx] ?? 0)) {
        largestIdx = i;
      }
    }
    const current = scaled[largestIdx] ?? 0;
    if (current <= 10) break;
    const step = Math.min(5, total - dailyBudgetBdt);
    scaled[largestIdx] = current - step;
    total -= step;
  }

  return scaled;
}

/**
 * Recomputes aggregated totals directly from meal rows so displayed daily numbers
 * always match the exact sum of the 4 meals.
 */
export function computeBlueprintTotals(
  meals: readonly DeshiMealSlot[]
): DeshiBlueprintTotals {
  let kcal = 0;
  let proteinG = 0;
  let carbsG = 0;
  let fatG = 0;
  let estimatedCostBdt = 0;

  for (const meal of meals) {
    kcal += meal.kcal;
    proteinG += meal.proteinG;
    carbsG += meal.carbsG;
    fatG += meal.fatG;
    estimatedCostBdt += meal.estimatedCostBdt;
  }

  return { kcal, proteinG, carbsG, fatG, estimatedCostBdt };
}

/**
 * Generates a deterministic, zero-API-cost Bangladeshi daily meal blueprint tailored to
 * weight, goal, daily BDT budget (`150–1500`), activity level, Dhaka area, and dietary preference.
 *
 * Why deterministic: guarantees 0ms response and ৳0 API burn on Dhaka 4G even when free AI quotas
 * are exhausted or users browse as guests without signing in (`docs/02-PRD.md` Story 5.2 & §3).
 *
 * @param rawInput - 5 core fields + optional dietary preference.
 * @returns Full 4-meal Dhaka blueprint, totals, recommended kitchen tags, and tips.
 */
export function generateDeshiDietBlueprint(
  rawInput: DeshiBlueprintInput
): DeshiDietBlueprint {
  const weightKg = clampWeightKg(rawInput.weightKg);
  const goal = normalizeOjonGoal(rawInput.goal);
  const dailyBudgetBdt = clampDailyBudgetBdt(rawInput.dailyBudgetBdt);
  const activityLevel: ActivityLevel =
    rawInput.activityLevel in ACTIVITY_MULTIPLIER ? rawInput.activityLevel : "light";
  const areaSlug = normalizeAreaSlug(rawInput.areaSlug);
  const areaMeta = getDhakaAreaBySlug(areaSlug);
  const areaNameEn = areaMeta ? areaMeta.nameEn : "Dhaka";
  const dietaryPreference: DietaryPreference = rawInput.dietaryPreference ?? "regular";

  const normalizedInput: NormalizedDeshiBlueprintInput = {
    weightKg,
    goal,
    dailyBudgetBdt,
    activityLevel,
    areaSlug,
    areaNameEn,
    dietaryPreference,
  };

  // Start from canonical Ojon BMR baseline, then scale TDEE by chosen activity level.
  const ojonBase = calculateOjonTargets({ weightKg, goal, areaSlug });
  const activityTdee = Math.round(ojonBase.bmrKcal * ACTIVITY_MULTIPLIER[activityLevel]);
  const rawKcal = Math.round((activityTdee + GOAL_KCAL_DELTA[goal]) / 10) * 10;
  const kcalTarget = clampInt(rawKcal, 1250, 3800);

  const proteinFactor =
    goal === "muscle_gain"
      ? 2.0
      : goal === "fat_loss"
        ? 1.8
        : goal === "budget_clean"
          ? 1.45
          : 1.55;
  // Slightly moderate plant-only protein target on tight hostel budgets so meal plans stay realistic.
  const vegAdjustment =
    dietaryPreference === "vegetarian" && dailyBudgetBdt <= 300 ? 0.85 : 1;
  const proteinTargetG = clampInt(weightKg * proteinFactor * vegAdjustment, 50, 220);

  const fatRatio = dietaryPreference === "diabetic_low_gi" ? 0.3 : 0.26;
  const fatTargetG = Math.max(35, Math.round((kcalTarget * fatRatio) / 9));
  const carbsKcal = kcalTarget - proteinTargetG * 4 - fatTargetG * 9;
  const carbsTargetG = Math.max(
    dietaryPreference === "diabetic_low_gi" ? 80 : 90,
    Math.round(carbsKcal / 4)
  );

  const { tier, label: budgetTierLabel } = resolveBudgetTier(dailyBudgetBdt);
  const templates = selectMealTemplates(tier, dietaryPreference, goal);

  // Scale template macros gently toward the user's calculated daily calorie target
  // (bounded [0.82, 1.35] so portions remain realistic for Bangladeshi home plates).
  const baseKcalSum = templates.reduce((acc, m) => acc + m.baseKcal, 0);
  const macroScale = Math.max(0.82, Math.min(1.35, kcalTarget / Math.max(1, baseKcalSum)));

  const reconciledCosts = reconcileMealCosts(
    templates.map((t) => t.baseCostBdt),
    dailyBudgetBdt
  );

  const meals: DeshiMealSlot[] = templates.map((template, index) => {
    const meta = SLOT_META[template.id];
    const kcal = Math.round((template.baseKcal * macroScale) / 5) * 5;
    const proteinG = Math.max(6, Math.round(template.baseProteinG * macroScale));
    const carbsG = Math.max(10, Math.round(template.baseCarbsG * macroScale));
    const fatG = Math.max(3, Math.round(template.baseFatG * macroScale));

    return {
      id: template.id,
      slotLabel: meta.slotLabel,
      slotLabelBn: meta.slotLabelBn,
      timeWindow: meta.timeWindow,
      title: template.title,
      items: template.items,
      kcal,
      proteinG,
      carbsG,
      fatG,
      estimatedCostBdt: reconciledCosts[index] ?? template.baseCostBdt,
      swapTip: template.swapTip,
    };
  });

  const totals = computeBlueprintTotals(meals);
  const recommendedMealTags = deriveRecommendedMealTags(normalizedInput, tier);

  // Realistic single lunch/dinner homemade box budget (~42% of daily spend, minimum ৳130).
  const perMealKitchenBudgetBdt = clampInt(dailyBudgetBdt * 0.42, 130, 500);

  const headlineSummary = `${GOAL_LABELS[goal]} blueprint for ${weightKg} kg in ${areaNameEn}: ~${totals.kcal} kcal, ${totals.proteinG}g protein inside ৳${dailyBudgetBdt}/day.`;

  const dhakaTips: string[] = [
    `Water target: ${Math.max(2.5, Math.round((weightKg * 0.038) * 10) / 10)}L/day. Dhaka heat e cha komiye pani barale craving half hoye jay.`,
    dietaryPreference === "diabetic_low_gi"
      ? "Plate order: Prothome shosha/shak, tarpor protein (dim/mach/chicken), shesh e brown bhat ba lal atta ruti."
      : "Portion balance: Kitchen ba mess e order korar somoy measured oil o clean gravy bollei daily 150+ hidden calories bache.",
    tier === "hostel_budget"
      ? "Budget hack: Boiled dim, moshur dal ar chola Dhaka te shobcheye sosta clean protein trio."
      : `Area match: ${areaNameEn} nearby home kitchens theke lunch box nile weekday consistency 3x bare.`,
  ];

  return {
    input: normalizedInput,
    budgetTier: tier,
    budgetTierLabel,
    headlineSummary,
    targetMacros: {
      kcalTarget,
      proteinTargetG,
      carbsTargetG,
      fatTargetG,
    },
    meals,
    totals,
    perMealKitchenBudgetBdt,
    recommendedMealTags,
    dhakaTips,
  };
}

/**
 * Merges a Zod-validated Gemini Flash AI response into an existing deterministic blueprint
 * while enforcing budget and slot metadata invariants.
 *
 * @param base - Deterministic local blueprint generated for the same user input.
 * @param aiOutput - Strict Zod-validated response from Gemini Flash.
 * @returns Enhanced `DeshiDietBlueprint` with reconciled totals and slot labels.
 */
export function mergeAiEnhancedBlueprint(
  base: DeshiDietBlueprint,
  aiOutput: AiEnhancedPlanOutput
): DeshiDietBlueprint {
  const byId = new Map(aiOutput.meals.map((meal) => [meal.id, meal]));
  const slotOrder: readonly MealSlotId[] = ["breakfast", "lunch", "snack", "dinner"];

  // Require all 4 canonical slots to be uniquely present; otherwise preserve base safely.
  const orderedAiMeals = slotOrder.map((slotId) => byId.get(slotId));
  if (orderedAiMeals.some((entry) => !entry)) {
    return base;
  }

  const rawCosts = orderedAiMeals.map((entry) => entry!.estimatedCostBdt);
  const reconciledCosts = reconcileMealCosts(rawCosts, base.input.dailyBudgetBdt);

  const mergedMeals: DeshiMealSlot[] = slotOrder.map((slotId, index) => {
    const aiMeal = orderedAiMeals[index]!;
    const meta = SLOT_META[slotId];
    return {
      id: slotId,
      slotLabel: meta.slotLabel,
      slotLabelBn: meta.slotLabelBn,
      timeWindow: meta.timeWindow,
      title: aiMeal.title,
      items: aiMeal.items,
      kcal: aiMeal.kcal,
      proteinG: aiMeal.proteinG,
      carbsG: aiMeal.carbsG,
      fatG: aiMeal.fatG,
      estimatedCostBdt: reconciledCosts[index] ?? aiMeal.estimatedCostBdt,
      swapTip: aiMeal.swapTip,
    };
  });

  const totals = computeBlueprintTotals(mergedMeals);

  return {
    ...base,
    headlineSummary: aiOutput.headlineSummary,
    meals: mergedMeals,
    totals,
    dhakaTips: aiOutput.dhakaTips,
  };
}

/**
 * Builds a clean, structured, ready-to-paste Master AI Prompt (Bangla + English Dhaka context)
 * for ChatGPT, Gemini, or Claude. Strictly contains ZERO PII (no name, phone, email, or user ID).
 *
 * @param input - User's 5-field diet configuration.
 * @param blueprint - Generated `DeshiDietBlueprint` supplying exact macro & BDT targets.
 * @returns Copy-ready multi-section prompt string.
 */
export function buildMasterAiPrompt(
  input: DeshiBlueprintInput,
  blueprint: DeshiDietBlueprint
): string {
  const normalized = blueprint.input;
  const activityMeta =
    ACTIVITY_LEVEL_OPTIONS.find((item) => item.id === normalized.activityLevel) ??
    ACTIVITY_LEVEL_OPTIONS[1];

  const mealLines = blueprint.meals
    .map(
      (meal) =>
        `- ${meal.slotLabel} (${meal.timeWindow}): ${meal.title}, ${meal.kcal} kcal, ${meal.proteinG}g protein, ~৳${meal.estimatedCostBdt}`
    )
    .join("\n");

  const dietaryConstraint =
    normalized.dietaryPreference === "vegetarian"
      ? "Strictly Vegetarian (no meat, fish, or eggs, use dal, paneer, soya chunks, chola, tok doi, shak-shobji)."
      : normalized.dietaryPreference === "no_beef"
        ? "No beef or red meat (use chicken, local fish like rui/pangash/tilapia, eggs, dal, veggies)."
        : normalized.dietaryPreference === "diabetic_low_gi"
          ? "Diabetic-friendly / Low-GI (strictly avoid refined sugar, white maida porota, and oversized white rice portions; prioritize lal atta ruti, brown rice, fiber-rich shosha/shak, and lean protein)."
          : "Regular Bangladeshi home-style food (low oil / tel kom, practical Dhaka bazar ingredients).";

  return [
    "You are a certified Bangladeshi clinical nutritionist & fitness meal planner who understands Dhaka daily life, hostel/office routines, and local kacha-bazar prices in BDT (৳).",
    "",
    "### My Profile (Anonymous, Zero PII)",
    `- Current Weight: ${clampWeightKg(input.weightKg)} kg`,
    `- Goal: ${GOAL_LABELS[normalized.goal]}`,
    `- Activity Level: ${activityMeta.label} (${activityMeta.shortHint})`,
    `- Location Context: ${normalized.areaNameEn}, Dhaka, Bangladesh`,
    `- Daily Food Budget Ceiling: ৳${normalized.dailyBudgetBdt}/day (strictly stay within budget)`,
    `- Dietary Rule: ${DIETARY_LABELS[normalized.dietaryPreference]}, ${dietaryConstraint}`,
    "",
    "### Daily Nutrition Targets",
    `- Calories: ~${blueprint.targetMacros.kcalTarget} kcal/day`,
    `- Protein: ~${blueprint.targetMacros.proteinTargetG}g/day`,
    `- Carbs: ~${blueprint.targetMacros.carbsTargetG}g/day`,
    `- Healthy Fats: ~${blueprint.targetMacros.fatTargetG}g/day`,
    "",
    "### My Baseline 1-Day HealthyKhai Dhaka Blueprint",
    mealLines,
    "",
    "### What I Want You to Generate (Bangla + English / Easy Banglish)",
    "1. A practical **7-Day Dhaka Meal Rotation** (Breakfast, Lunch, Afternoon Snack, Dinner) using easily available Bangladeshi foods (dim, lal atta ruti, miniket/brown bhat, moshur dal, grilled/low-oil chicken, rui/pangash fish, chola, oats, tok doi, shosha, shak-shobji) that stays under ৳" +
      normalized.dailyBudgetBdt +
      "/day.",
    "2. Show exact gram/cup/piece portions, estimated kcal, protein (g), and Dhaka cost in ৳ for each meal.",
    "3. Include a **Weekly Dhaka Bazar Shopping List** grouped by protein, carbs, veggies, and pantry with approximate BDT totals.",
    "4. Add 3 quick **Emergency Swaps** for busy Dhaka office/hostel days when I cannot cook (low-oil restaurant or homemade tiffin box guidelines).",
    "5. Keep the tone encouraging, realistic, and zero-body-shaming. Avoid exotic imported ingredients like salmon, quinoa, or avocado.",
  ].join("\n");
}
