/**
 * Pure, deterministic Ojon weight-zone, macro-target, and Dhaka area calculations.
 * Implements Story 1.1 (Mifflin-St Jeor baseline & area matching) from docs/02-PRD.md
 * and the 6-zone Banglish reaction bank from docs/01-BRANDING-DESIGN.md (§2.2).
 */
import type { OjonGoalType } from "@/lib/supabase/types";

export const MIN_WEIGHT_KG = 38;
export const MAX_WEIGHT_KG = 130;
export const DEFAULT_WEIGHT_KG = 68;
export const DEFAULT_OJON_GOAL: OjonGoalType = "fat_loss";
export const DEFAULT_AREA_SLUG = "all";

/**
 * Accepts both canonical DB goal slugs (`OjonGoalType`) and shorthand macro aliases
 * (`cut`, `maintain`, `gain`) so external callers and URL params normalize cleanly.
 */
export type OjonGoalInput = OjonGoalType | "cut" | "maintain" | "gain";

export type WeightZoneId =
  | "under_50"
  | "50_to_62"
  | "63_to_75"
  | "76_to_88"
  | "89_to_105"
  | "105_plus";

export type WeightZoneTone = "mint" | "emerald" | "terracotta" | "amber";

export interface WeightZoneInfo {
  id: WeightZoneId;
  rangeLabel: string;
  badge: string;
  reaction: string;
  tone: WeightZoneTone;
}

export type KitchenDietTag =
  | "low_oil"
  | "high_protein"
  | "budget_student"
  | "balanced_deshi";

export type MealBudgetTier = "under_150" | "150_220" | "220_plus";

export interface OjonGoalMeta {
  id: OjonGoalType;
  alias: "cut" | "maintain" | "gain";
  label: string;
  shortLabel: string;
  banglishHint: string;
  recommendedDietTag: KitchenDietTag;
  budgetTier: MealBudgetTier;
  budgetLabel: string;
}

export interface DhakaAreaOption {
  slug: string;
  nameEn: string;
  nameBn: string;
  clusterId: string;
}

export type OjonSex = "male" | "female" | "other";
export type OjonActivityLevel = "sedentary" | "light" | "moderate" | "active";
export type OjonDietPreference = "veg" | "fish" | "chicken" | "everything";
export type OjonSpiceLevel = "mild" | "medium" | "spicy";

export interface OjonTargetInput {
  weightKg: number;
  goal: OjonGoalInput;
  areaSlug?: string;
  heightCm?: number;
  ageYears?: number;
  sex?: OjonSex;
  activityLevel?: OjonActivityLevel;
}

export interface OjonMacroTargets {
  weightKg: number;
  goal: OjonGoalType;
  goalMeta: OjonGoalMeta;
  areaSlug: string;
  area: DhakaAreaOption | null;
  zone: WeightZoneInfo;
  bmrKcal: number;
  tdeeKcal: number;
  kcalTarget: number;
  proteinTargetG: number;
  carbsTargetG: number;
  fatTargetG: number;
  /** Estimated nutrition for 1 balanced HealthyKhai homemade lunch/dinner box. */
  sampleMealKcal: number;
  sampleMealProteinG: number;
  sampleMealCarbsG: number;
  sampleMealFatG: number;
  recommendedDietTag: KitchenDietTag;
  budgetTier: MealBudgetTier;
  budgetLabel: string;
  /** True when user selects fat_loss at a low body weight (<= 45 kg) or underweight BMI (< 18.5). */
  lowWeightCaution: boolean;
  /** Supportive safety message shown when fat loss deficit is paused for low weight. */
  lowWeightWarning: string | null;
}

export interface MacroRingConsumed {
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

export interface MacroRingAdapterProps {
  kcal: number;
  kcalTarget: number;
  protein: number;
  proteinTarget: number;
  carbs: number;
  carbsTarget: number;
  fat: number;
  fatTarget: number;
  title: string;
  subtitle: string;
}

/**
 * Exact 4 goal options from docs/01-BRANDING-DESIGN.md (§2.2 #9) & docs/02-PRD.md (Story 1.1),
 * mapped onto canonical `ojon_profiles.goal_type` values.
 */
export const OJON_GOALS: readonly OjonGoalMeta[] = [
  {
    id: "fat_loss",
    alias: "cut",
    label: "Fat Loss (Light & Clean)",
    shortLabel: "Fat Loss",
    banglishHint: "Balanced portion, steady energy",
    recommendedDietTag: "low_oil",
    budgetTier: "150_220",
    budgetLabel: "৳150–৳220/meal",
  },
  {
    id: "muscle_gain",
    alias: "gain",
    label: "Gym & Muscle (High Protein)",
    shortLabel: "Gym & Muscle",
    banglishHint: "High-protein fuel",
    recommendedDietTag: "high_protein",
    budgetTier: "220_plus",
    budgetLabel: "৳180–৳260/meal",
  },
  {
    id: "budget_clean",
    alias: "maintain",
    label: "Hostel / Budget Clean",
    shortLabel: "Hostel / Budget Clean",
    banglishHint: "Student-friendly clean",
    recommendedDietTag: "budget_student",
    budgetTier: "under_150",
    budgetLabel: "Under ৳150/meal",
  },
  {
    id: "everyday_fit",
    alias: "maintain",
    label: "Office Everyday Fit",
    shortLabel: "Office Everyday Fit",
    banglishHint: "Balanced deshi tiffin",
    recommendedDietTag: "balanced_deshi",
    budgetTier: "150_220",
    budgetLabel: "৳150–৳220/meal",
  },
] as const;

/**
 * 19 Dhaka neighborhoods matching supabase/migrations/003_seed_dhaka_areas_and_sample_data.sql.
 * Kept static here so hero filtering works instantaneously at 0ms without a client DB round-trip.
 */
export const DHAKA_AREAS: readonly DhakaAreaOption[] = [
  { slug: "dhanmondi", nameEn: "Dhanmondi", nameBn: "ধানমন্ডি", clusterId: "cluster_dhanmondi" },
  { slug: "mohammadpur", nameEn: "Mohammadpur", nameBn: "মোহাম্মদপুর", clusterId: "cluster_dhanmondi" },
  { slug: "lalmatia", nameEn: "Lalmatia", nameBn: "লালমাটিয়া", clusterId: "cluster_dhanmondi" },
  { slug: "farmgate", nameEn: "Farmgate", nameBn: "ফার্মগেট", clusterId: "cluster_dhanmondi" },
  { slug: "mirpur-10", nameEn: "Mirpur 10", nameBn: "মিরপুর ১০", clusterId: "cluster_mirpur" },
  { slug: "mirpur-1", nameEn: "Mirpur 1", nameBn: "মিরপুর ১", clusterId: "cluster_mirpur" },
  { slug: "kazipara", nameEn: "Kazipara", nameBn: "কাজীপাড়া", clusterId: "cluster_mirpur" },
  { slug: "shewrapara", nameEn: "Shewrapara", nameBn: "শেওড়াপাড়া", clusterId: "cluster_mirpur" },
  { slug: "gulshan", nameEn: "Gulshan", nameBn: "গুলশান", clusterId: "cluster_gulshan" },
  { slug: "banani", nameEn: "Banani", nameBn: "বনানী", clusterId: "cluster_gulshan" },
  { slug: "mohakhali", nameEn: "Mohakhali", nameBn: "মহাখালী", clusterId: "cluster_gulshan" },
  { slug: "bashundhara", nameEn: "Bashundhara R/A", nameBn: "বসুন্ধরা আ/এ", clusterId: "cluster_gulshan" },
  { slug: "badda", nameEn: "Badda", nameBn: "বাড্ডা", clusterId: "cluster_gulshan" },
  { slug: "uttara", nameEn: "Uttara", nameBn: "উত্তরা", clusterId: "cluster_uttara" },
  { slug: "nikunja", nameEn: "Nikunja", nameBn: "নিকুঞ্জ", clusterId: "cluster_uttara" },
  { slug: "motijheel", nameEn: "Motijheel", nameBn: "মতিঝিল", clusterId: "cluster_central" },
  { slug: "khilgaon", nameEn: "Khilgaon", nameBn: "খিলগাঁও", clusterId: "cluster_central" },
  { slug: "rampura", nameEn: "Rampura", nameBn: "রামপুরা", clusterId: "cluster_central" },
  { slug: "bailey-road", nameEn: "Bailey Road", nameBn: "বেইলি রোড", clusterId: "cluster_central" },
  // Major cities across Bangladesh
  { slug: "chittagong", nameEn: "Chittagong", nameBn: "চট্টগ্রাম", clusterId: "cluster_bd_cities" },
  { slug: "cumilla", nameEn: "Cumilla", nameBn: "কুমিল্লা", clusterId: "cluster_bd_cities" },
  { slug: "brahmanbaria", nameEn: "Brahmanbaria", nameBn: "ব্রাহ্মণবাড়িয়া", clusterId: "cluster_bd_cities" },
  { slug: "feni", nameEn: "Feni", nameBn: "ফেনী", clusterId: "cluster_bd_cities" },
  { slug: "rajshahi", nameEn: "Rajshahi", nameBn: "রাজশাহী", clusterId: "cluster_bd_cities" },
  { slug: "sylhet", nameEn: "Sylhet", nameBn: "সিলেট", clusterId: "cluster_bd_cities" },
  { slug: "khulna", nameEn: "Khulna", nameBn: "খুলনা", clusterId: "cluster_bd_cities" },
  { slug: "barishal", nameEn: "Barishal", nameBn: "বরিশাল", clusterId: "cluster_bd_cities" },
  { slug: "rangpur", nameEn: "Rangpur", nameBn: "রংপুর", clusterId: "cluster_bd_cities" },
  { slug: "mymensingh", nameEn: "Mymensingh", nameBn: "ময়মনসিংহ", clusterId: "cluster_bd_cities" },
] as const;

export const FEATURED_AREA_SLUGS: readonly string[] = [
  "mirpur-10",
  "dhanmondi",
  "gulshan",
  "banani",
  "uttara",
  "mohammadpur",
  "bashundhara",
] as const;

// Reference adult baseline used when only weight is supplied on the zero-friction hero dial
// (average height 168cm, age 27, gender-neutral Mifflin-St Jeor offset -78, light-active 1.375).
const BASELINE_HEIGHT_CM = 168;
const BASELINE_AGE_YEARS = 27;
const BASELINE_SEX_OFFSET = -78;
const BASELINE_ACTIVITY_FACTOR = 1.375;

const GOAL_MACRO_CONFIG: Record<
  OjonGoalType,
  {
    kcalDelta: number;
    minKcal: number;
    maxKcal: number;
    proteinPerKg: number;
    minProteinG: number;
    maxProteinG: number;
    fatRatio: number;
  }
> = {
  fat_loss: {
    kcalDelta: -400,
    minKcal: 1250,
    maxKcal: 3200,
    proteinPerKg: 1.8,
    minProteinG: 55,
    maxProteinG: 220,
    fatRatio: 0.26,
  },
  muscle_gain: {
    kcalDelta: 300,
    minKcal: 1750,
    maxKcal: 4200,
    proteinPerKg: 2.0,
    minProteinG: 65,
    maxProteinG: 240,
    fatRatio: 0.24,
  },
  budget_clean: {
    kcalDelta: -150,
    minKcal: 1400,
    maxKcal: 3400,
    proteinPerKg: 1.4,
    minProteinG: 50,
    maxProteinG: 180,
    fatRatio: 0.27,
  },
  everyday_fit: {
    kcalDelta: 0,
    minKcal: 1450,
    maxKcal: 3500,
    proteinPerKg: 1.5,
    minProteinG: 52,
    maxProteinG: 190,
    fatRatio: 0.28,
  },
};

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Clamps any user or stored weight input to the supported `[38, 130]` kg dial range.
 * Non-finite inputs safely fall back to `DEFAULT_WEIGHT_KG` (68 kg).
 *
 * @param weightKg - Raw weight in kilograms.
 * @returns Rounded integer weight within `[38, 130]`.
 */
export function clampWeightKg(weightKg: number): number {
  if (!Number.isFinite(weightKg)) {
    return DEFAULT_WEIGHT_KG;
  }
  return clampNumber(Math.round(weightKg), MIN_WEIGHT_KG, MAX_WEIGHT_KG);
}

/**
 * Normalizes goal identifiers (including `"cut"`, `"maintain"`, `"gain"` aliases)
 * into a canonical `OjonGoalType` matching the Postgres `ojon_profiles.goal_type` constraint.
 *
 * @param goal - Raw goal string from UI state, query params, or localStorage.
 * @returns Canonical `OjonGoalType`.
 */
export function normalizeOjonGoal(goal: string | null | undefined): OjonGoalType {
  switch (goal) {
    case "fat_loss":
    case "cut":
      return "fat_loss";
    case "muscle_gain":
    case "gain":
      return "muscle_gain";
    case "budget_clean":
      return "budget_clean";
    case "everyday_fit":
    case "maintain":
      return "everyday_fit";
    default:
      return DEFAULT_OJON_GOAL;
  }
}

/**
 * Normalizes a Dhaka area slug against the seeded 19 neighborhoods (or `"all"`).
 *
 * @param areaSlug - Candidate area slug.
 * @returns Validated area slug or `"all"`.
 */
export function normalizeAreaSlug(areaSlug: string | null | undefined): string {
  if (!areaSlug || areaSlug === "all") {
    return DEFAULT_AREA_SLUG;
  }
  const matched = DHAKA_AREAS.find((area) => area.slug === areaSlug);
  return matched ? matched.slug : DEFAULT_AREA_SLUG;
}

/**
 * Looks up Dhaka neighborhood metadata by slug (`null` when `"all"` or unknown).
 *
 * @param areaSlug - Canonical area slug.
 * @returns Matching `DhakaAreaOption` or `null`.
 */
export function getDhakaAreaBySlug(areaSlug: string): DhakaAreaOption | null {
  return DHAKA_AREAS.find((area) => area.slug === areaSlug) ?? null;
}

/**
 * Returns display metadata for a normalized or aliased goal.
 *
 * @param goal - Goal identifier or alias.
 * @returns Goal metadata including Banglish hint and kitchen diet tag.
 */
export function getOjonGoalMeta(goal: OjonGoalInput): OjonGoalMeta {
  const canonical = normalizeOjonGoal(goal);
  return OJON_GOALS.find((item) => item.id === canonical) ?? OJON_GOALS[0];
}

/**
 * Maps a weight in kg onto one of the 6 warm, zero-body-shaming Banglish reaction zones
 * defined in `docs/01-BRANDING-DESIGN.md` (§2.2 #3–#8).
 *
 * @param weightKg - Weight in kilograms (automatically clamped to `38–130 kg`).
 * @returns Zone id, human label, tone token, and exact Banglish micro-reaction copy.
 */
export function getWeightZone(weightKg: number): WeightZoneInfo {
  const weight = clampWeightKg(weightKg);

  if (weight < 50) {
    return {
      id: "under_50",
      rangeLabel: "< 50 kg",
      badge: "Featherweight mode",
      reaction: "Featherweight mode! Clean bulking + high-protein deshi meal lagbe naki?",
      tone: "mint",
    };
  }

  if (weight <= 62) {
    return {
      id: "50_to_62",
      rangeLabel: "50–62 kg",
      badge: "Solid base",
      reaction: "Solid base! Lean muscle rakhben naki everyday clean eating?",
      tone: "emerald",
    };
  }

  if (weight <= 75) {
    return {
      id: "63_to_75",
      rangeLabel: "63–75 kg",
      badge: "Dhaka classic zone",
      reaction: "Dhaka classic zone. Clean protein ar balanced portion rakhlei game change!",
      tone: "emerald",
    };
  }

  if (weight <= 88) {
    return {
      id: "76_to_88",
      rangeLabel: "76–88 kg",
      badge: "Power build",
      reaction: "Power build! Fat cut korben naki strength er jonno clean fuel?",
      tone: "terracotta",
    };
  }

  if (weight <= 105) {
    return {
      id: "89_to_105",
      rangeLabel: "89–105 kg",
      badge: "Action mode",
      reaction: "Respect for starting today. Ekta tasty low-oil demo meal diyei shuru hok!",
      tone: "terracotta",
    };
  }

  return {
    id: "105_plus",
    rangeLabel: "105+ kg",
    badge: "Big goals",
    reaction: "Big goals start with one clean lunch. Amra apnar nearest kitchen khuje dichi.",
    tone: "amber",
  };
}

/**
 * Computes deterministic daily calorie, protein, carb, fat, and kitchen-matching targets
 * from `(weightKg, goal, areaSlug)` using a Mifflin-St Jeor baseline.
 *
 * @param input - Current dial weight, goal, and optional Dhaka area slug.
 * @returns Full macro targets, weight zone reaction, and sample single-meal macro preview.
 */
const ACTIVITY_FACTORS: Record<OjonActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
};

export function calculateOjonTargets(input: OjonTargetInput): OjonMacroTargets {
  const weightKg = clampWeightKg(input.weightKg);
  const goal = normalizeOjonGoal(input.goal);
  const goalMeta = getOjonGoalMeta(goal);
  const areaSlug = normalizeAreaSlug(input.areaSlug);
  const area = getDhakaAreaBySlug(areaSlug);
  const zone = getWeightZone(weightKg);
  const config = GOAL_MACRO_CONFIG[goal];

  const hasFullBiometrics =
    typeof input.heightCm === "number" &&
    Number.isFinite(input.heightCm) &&
    input.heightCm >= 110 &&
    input.heightCm <= 230 &&
    typeof input.ageYears === "number" &&
    Number.isFinite(input.ageYears) &&
    input.ageYears >= 13 &&
    input.ageYears <= 100 &&
    (input.sex === "male" || input.sex === "female" || input.sex === "other");

  const heightCm = hasFullBiometrics ? Math.round(input.heightCm!) : BASELINE_HEIGHT_CM;
  const ageYears = hasFullBiometrics ? Math.round(input.ageYears!) : BASELINE_AGE_YEARS;
  const sexOffset = hasFullBiometrics
    ? input.sex === "male"
      ? 5
      : input.sex === "female"
        ? -161
        : BASELINE_SEX_OFFSET
    : BASELINE_SEX_OFFSET;
  const activityFactor =
    hasFullBiometrics && input.activityLevel && ACTIVITY_FACTORS[input.activityLevel]
      ? ACTIVITY_FACTORS[input.activityLevel]
      : BASELINE_ACTIVITY_FACTOR;

  const bmrKcal = Math.round(
    10 * weightKg + 6.25 * heightCm - 5 * ageYears + sexOffset
  );
  const tdeeKcal = Math.round(bmrKcal * activityFactor);

  const bmi = hasFullBiometrics
    ? weightKg / ((heightCm / 100) * (heightCm / 100))
    : null;
  const lowWeightCaution =
    goal === "fat_loss" && (weightKg <= 45 || (bmi !== null && bmi < 18.5));
  const lowWeightWarning = lowWeightCaution
    ? "At this weight, a fat-loss deficit may not be safe. We've shown an estimated maintenance target instead — please talk to a doctor or registered dietitian before trying to lose weight."
    : null;

  // Round to nearest 10 kcal for clean, human-readable Dhaka meal-plan targets.
  const effectiveDelta = lowWeightCaution ? 0 : config.kcalDelta;
  const rawKcal = Math.round((tdeeKcal + effectiveDelta) / 10) * 10;
  const kcalTarget = clampNumber(
    rawKcal,
    lowWeightCaution ? Math.max(1500, config.minKcal) : config.minKcal,
    config.maxKcal
  );

  const proteinTargetG = clampNumber(
    Math.round(weightKg * config.proteinPerKg),
    config.minProteinG,
    config.maxProteinG
  );
  const fatTargetG = Math.max(35, Math.round((kcalTarget * config.fatRatio) / 9));
  const remainingCarbsKcal = kcalTarget - proteinTargetG * 4 - fatTargetG * 9;
  const carbsTargetG = Math.max(60, Math.round(remainingCarbsKcal / 4));

  // Represent 1 typical HealthyKhai homemade meal box (~36% daily kcal, ~40% daily protein).
  const sampleMealKcal = Math.round((kcalTarget * 0.36) / 5) * 5;
  const sampleMealProteinG = Math.round(proteinTargetG * 0.4);
  const sampleMealCarbsG = Math.round(carbsTargetG * 0.35);
  const sampleMealFatG = Math.round(fatTargetG * 0.3);

  return {
    weightKg,
    goal,
    goalMeta,
    areaSlug,
    area,
    zone,
    bmrKcal,
    tdeeKcal,
    kcalTarget,
    proteinTargetG,
    carbsTargetG,
    fatTargetG,
    sampleMealKcal,
    sampleMealProteinG,
    sampleMealCarbsG,
    sampleMealFatG,
    recommendedDietTag: goalMeta.recommendedDietTag,
    budgetTier: goalMeta.budgetTier,
    budgetLabel: goalMeta.budgetLabel,
    lowWeightCaution,
    lowWeightWarning,
  };
}

/**
 * Adapts `OjonMacroTargets` into props ready for `<MacroRing />`.
 * When `consumed` is omitted, defaults to `0` logged intake (for CalorieTracker/Ojon tabs);
 * pass `previewOneMeal: true` on the landing hero to visualize 1 HealthyKhai demo lunch box
 * against the user's daily target.
 *
 * @param targets - Output of `calculateOjonTargets`.
 * @param consumed - Optional logged macro intake (or `{ previewOneMeal: true }`).
 * @returns Props compatible with `@/components/MacroRing`.
 */
export function toMacroRingProps(
  targets: OjonMacroTargets,
  consumed?: MacroRingConsumed & { previewOneMeal?: boolean }
): MacroRingAdapterProps {
  const usePreview = Boolean(consumed?.previewOneMeal);
  const areaLabel = targets.area ? targets.area.nameEn : "Dhaka";

  return {
    kcal: Math.max(0, Math.round(consumed?.kcal ?? (usePreview ? targets.sampleMealKcal : 0))),
    kcalTarget: targets.kcalTarget,
    protein: Math.max(
      0,
      Math.round(consumed?.protein ?? (usePreview ? targets.sampleMealProteinG : 0))
    ),
    proteinTarget: targets.proteinTargetG,
    carbs: Math.max(0, Math.round(consumed?.carbs ?? (usePreview ? targets.sampleMealCarbsG : 0))),
    carbsTarget: targets.carbsTargetG,
    fat: Math.max(0, Math.round(consumed?.fat ?? (usePreview ? targets.sampleMealFatG : 0))),
    fatTarget: targets.fatTargetG,
    title: usePreview ? "1 Demo Box vs Daily Target" : "Daily Macro Target",
    subtitle: usePreview
      ? `${targets.goalMeta.shortLabel} · ${areaLabel} · 1 lunch box ≈ ${targets.sampleMealKcal} kcal & ${targets.sampleMealProteinG}g protein`
      : `${targets.goalMeta.shortLabel} · ${targets.weightKg} kg baseline (${areaLabel})`,
  };
}
