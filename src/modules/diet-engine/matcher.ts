/**
 * Pure deterministic kitchen-to-diet matching engine and canonical meal tag taxonomy.
 * Shared across Option 1 (Upload Existing Plan — T-16) and Option 2 (Smart Diet Builder — T-17).
 * Implements docs/02-PRD.md (Stories 5.1–5.2) and AGENTS.md (§1.3, §4.1, §5).
 */
import type { KitchenVerificationTier, PublicKitchenDTO } from "@/lib/supabase/types";
import { getDhakaAreaBySlug } from "@/modules/ojon-profile/calculations";

/**
 * Canonical meal tag identifiers shared across Upload Plan chips and Smart Diet Builder.
 */
export type DietMealTag =
  | "high_protein"
  | "low_oil"
  | "budget_student"
  | "low_carb"
  | "diabetic_friendly"
  | "boiled_clean"
  | "vegetarian";

/**
 * Display metadata for a selectable meal tag chip (English + Bangla for Dhaka mobile UX).
 */
export interface DietMealTagOption {
  readonly id: DietMealTag;
  readonly label: string;
  readonly labelBn: string;
  readonly shortHint: string;
  /** Kitchen `diet_tags` values considered equivalent when scoring matches. */
  readonly kitchenTagAliases: readonly string[];
}

/**
 * Canonical meal tag catalog exported for both Option 1 (Upload) and Option 2 (Smart Builder).
 */
export const DIET_MEAL_TAG_OPTIONS: readonly DietMealTagOption[] = [
  {
    id: "high_protein",
    label: "High Protein",
    labelBn: "হাই প্রোটিন",
    shortHint: "Grilled chicken, dim, lean fish",
    kitchenTagAliases: ["high_protein"],
  },
  {
    id: "low_oil",
    label: "Low Oil",
    labelBn: "কম তেল",
    shortHint: "Light home cooking, fat loss friendly",
    kitchenTagAliases: ["low_oil"],
  },
  {
    id: "budget_student",
    label: "Student Budget",
    labelBn: "বাজেট ফ্রেন্ডলি",
    shortHint: "Pocket-friendly hostel & office boxes",
    kitchenTagAliases: ["budget_student"],
  },
  {
    id: "low_carb",
    label: "Low Carb",
    labelBn: "লো কার্ব",
    shortHint: "Kom bhat, keto & cutting meals",
    kitchenTagAliases: ["low_carb", "keto_friendly"],
  },
  {
    id: "diabetic_friendly",
    label: "Diabetic Friendly",
    labelBn: "ডায়াবেটিক ফ্রেন্ডলি",
    shortHint: "Brown rice, controlled GI portions",
    kitchenTagAliases: ["diabetic_friendly"],
  },
  {
    id: "boiled_clean",
    label: "Boiled & Clean",
    labelBn: "সিদ্ধ ও ক্লিন",
    shortHint: "Steamed veg, boiled egg, zero heavy gravy",
    kitchenTagAliases: ["boiled_clean"],
  },
  {
    id: "vegetarian",
    label: "Vegetarian",
    labelBn: "ভেজ / নিরামিষ",
    shortHint: "Dal, shak-shobji, paneer & plant protein",
    kitchenTagAliases: ["vegetarian"],
  },
] as const;

const TAG_OPTION_BY_ID: ReadonlyMap<DietMealTag, DietMealTagOption> = new Map(
  DIET_MEAL_TAG_OPTIONS.map((option) => [option.id, option])
);

const TAG_ALIAS_TO_CANONICAL: ReadonlyMap<string, DietMealTag> = (() => {
  const map = new Map<string, DietMealTag>();
  for (const option of DIET_MEAL_TAG_OPTIONS) {
    map.set(option.id, option.id);
    for (const alias of option.kitchenTagAliases) {
      map.set(alias, option.id);
    }
  }
  return map;
})();

/** Verification tier priority (`verified_partner > tasted > listed`). */
const VERIFICATION_TIER_SCORE: Readonly<Record<KitchenVerificationTier, number>> = {
  verified_partner: 15,
  tasted: 10,
  listed: 4,
};

const VERIFICATION_TIER_RANK: Readonly<Record<KitchenVerificationTier, number>> = {
  verified_partner: 3,
  tasted: 2,
  listed: 1,
};

/**
 * Input criteria accepted by `matchKitchensToDiet`.
 */
export interface MatchKitchensInput {
  /** Strictly public kitchen DTO list (never contains private phone/contact fields). */
  readonly kitchens: readonly PublicKitchenDTO[];
  /** Optional Dhaka neighborhood slug (e.g. `"mirpur-10"`, `"dhanmondi"`, or `"all"`). */
  readonly areaSlug?: string | null;
  /** Selected diet/meal tags from Upload chips or Smart Diet Builder. */
  readonly mealTags?: readonly string[];
  /** Optional per-meal budget ceiling in BDT (e.g. `160` or `200`). */
  readonly maxPriceBdt?: number | null;
  /** Optional cap on number of returned matches. Omit to return all ranked kitchens. */
  readonly limit?: number;
}

/**
 * Scored kitchen match returned by `matchKitchensToDiet` with transparent UI badges.
 */
export interface MatchedKitchenResult {
  readonly kitchen: PublicKitchenDTO;
  /** Deterministic composite match score (higher is a stronger fit). */
  readonly score: number;
  /** `true` when the kitchen delivers directly to the requested Dhaka neighborhood. */
  readonly areaMatch: boolean;
  /** `true` when the kitchen delivers to a neighboring area in the same Co-Op cluster. */
  readonly clusterMatch: boolean;
  /** Canonical requested meal tags satisfied by this kitchen. */
  readonly matchedTags: readonly DietMealTag[];
  /** `true` when the kitchen's starting meal price fits `maxPriceBdt` (or no cap was set). */
  readonly withinBudget: boolean;
  /** Concise human-readable explanations suitable for pill badges. */
  readonly matchReasons: readonly string[];
}

/**
 * Normalizes an arbitrary list of tag strings into deduplicated canonical `DietMealTag` values.
 * Maps known kitchen aliases (e.g., `keto_friendly` -> `low_carb`) and drops unknown strings.
 *
 * @param tags - Raw tag values from UI state, query strings, or multipart requests.
 * @returns Deduplicated array of canonical `DietMealTag` IDs preserving input order.
 */
export function normalizeDietMealTags(tags: readonly string[] | undefined): DietMealTag[] {
  if (!tags || tags.length === 0) {
    return [];
  }

  const seen = new Set<DietMealTag>();
  const normalized: DietMealTag[] = [];

  for (const raw of tags) {
    const key = raw.trim().toLowerCase();
    const canonical = TAG_ALIAS_TO_CANONICAL.get(key);
    if (canonical && !seen.has(canonical)) {
      seen.add(canonical);
      normalized.push(canonical);
    }
  }

  return normalized;
}

/**
 * Resolves a human-readable English label for a canonical `DietMealTag`.
 *
 * @param tag - Canonical diet meal tag.
 * @returns Display label (e.g., `"High Protein"`).
 */
export function getDietMealTagLabel(tag: DietMealTag): string {
  return TAG_OPTION_BY_ID.get(tag)?.label ?? tag;
}

function kitchenMatchesCanonicalTag(
  kitchenDietTags: readonly string[],
  requestedTag: DietMealTag
): boolean {
  const option = TAG_OPTION_BY_ID.get(requestedTag);
  if (!option) {
    return kitchenDietTags.includes(requestedTag);
  }
  return option.kitchenTagAliases.some((alias) => kitchenDietTags.includes(alias));
}

function hasSameDhakaCluster(
  kitchenAreaSlugs: readonly string[],
  requestedAreaSlug: string
): boolean {
  const requestedArea = getDhakaAreaBySlug(requestedAreaSlug);
  if (!requestedArea) {
    return false;
  }
  return kitchenAreaSlugs.some(
    (slug) => getDhakaAreaBySlug(slug)?.clusterId === requestedArea.clusterId
  );
}

/**
 * Deterministically scores and ranks `PublicKitchenDTO` records against a user's
 * Dhaka neighborhood, selected meal tags, and optional per-meal BDT budget.
 *
 * Scoring breakdown (monotonic & transparent):
 * - Dhaka Area Match: `+45` exact neighborhood, `+18` same Co-Op cluster fallback.
 * - Diet / Meal Tag Overlap: `+22` per matched tag plus up to `+16` full-coverage bonus.
 * - Budget Fit: `+20` starting meal `<= maxPriceBdt` (`+5` extra if `<= 85%`),
 *   `+8` if Demo Meal fits budget, `-12` if regular price exceeds budget by `> 20%`.
 * - Verification Tier: `verified_partner` (`+15`) > `tasted` (`+10`) > `listed` (`+4`).
 * - Rating & Review Confidence: `avg_rating * 2` (max `+10`) + review volume tie-breaker (max `+3`).
 *
 * @param input - Public kitchens, optional Dhaka area, meal tags, budget ceiling, and result limit.
 * @returns Ranked `MatchedKitchenResult[]` with zero mutation of the input array.
 */
export function matchKitchensToDiet(
  input: MatchKitchensInput
): MatchedKitchenResult[] {
  const normalizedArea = input.areaSlug?.trim().toLowerCase() ?? "";
  const hasAreaFilter = normalizedArea.length > 0 && normalizedArea !== "all";
  const requestedAreaInfo = hasAreaFilter ? getDhakaAreaBySlug(normalizedArea) : null;

  const requestedTags = normalizeDietMealTags(input.mealTags);
  const maxPriceBdt =
    typeof input.maxPriceBdt === "number" &&
    Number.isFinite(input.maxPriceBdt) &&
    input.maxPriceBdt > 0
      ? input.maxPriceBdt
      : null;

  const scored: MatchedKitchenResult[] = input.kitchens.map((kitchen) => {
    let score = 0;
    const matchReasons: string[] = [];

    // 1. Dhaka neighborhood & nearby cluster matching.
    const areaMatch = hasAreaFilter && kitchen.area_slugs.includes(normalizedArea);
    const clusterMatch =
      hasAreaFilter && !areaMatch && hasSameDhakaCluster(kitchen.area_slugs, normalizedArea);

    if (areaMatch) {
      score += 45;
      matchReasons.push(`Delivers to ${requestedAreaInfo?.nameEn ?? normalizedArea}`);
    } else if (clusterMatch) {
      score += 18;
      matchReasons.push("Nearby Dhaka cluster");
    }

    // 2. Overlapping diet & meal tags.
    const matchedTags: DietMealTag[] = [];
    for (const tag of requestedTags) {
      if (kitchenMatchesCanonicalTag(kitchen.diet_tags, tag)) {
        matchedTags.push(tag);
      }
    }

    if (requestedTags.length > 0 && matchedTags.length > 0) {
      score += matchedTags.length * 22;
      score += Math.round((matchedTags.length / requestedTags.length) * 16);
      matchReasons.push(
        matchedTags.length === requestedTags.length
          ? `Matches all ${matchedTags.length} tags`
          : `${matchedTags.length}/${requestedTags.length} meal tags`
      );
    }

    // 3. Per-meal BDT budget fit.
    let withinBudget = true;
    if (maxPriceBdt !== null) {
      if (kitchen.min_meal_price <= maxPriceBdt) {
        score += 20;
        if (kitchen.min_meal_price <= maxPriceBdt * 0.85) {
          score += 5;
        }
        matchReasons.push(`Within ৳${Math.round(maxPriceBdt)} budget`);
      } else {
        withinBudget = false;
        if (kitchen.demo_price !== null && kitchen.demo_price <= maxPriceBdt) {
          score += 8;
          matchReasons.push(`Demo ৳${kitchen.demo_price} fits budget`);
        } else if (kitchen.min_meal_price > maxPriceBdt * 1.2) {
          score -= 12;
        }
      }
    }

    // 4. Verification tier (`verified_partner > tasted > listed`).
    score += VERIFICATION_TIER_SCORE[kitchen.verification_tier];

    // 5. Community rating + bounded review-count confidence.
    const clampedRating = Math.min(5, Math.max(0, kitchen.avg_rating));
    score += Math.round(clampedRating * 2 * 10) / 10;
    score += Math.min(3, Math.floor(Math.max(0, kitchen.review_count) / 5));

    return {
      kitchen,
      score: Math.round(score * 10) / 10,
      areaMatch,
      clusterMatch,
      matchedTags,
      withinBudget,
      matchReasons,
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.areaMatch !== b.areaMatch) return a.areaMatch ? -1 : 1;
    if (b.matchedTags.length !== a.matchedTags.length) {
      return b.matchedTags.length - a.matchedTags.length;
    }

    const tierDiff =
      VERIFICATION_TIER_RANK[b.kitchen.verification_tier] -
      VERIFICATION_TIER_RANK[a.kitchen.verification_tier];
    if (tierDiff !== 0) return tierDiff;

    if (b.kitchen.avg_rating !== a.kitchen.avg_rating) {
      return b.kitchen.avg_rating - a.kitchen.avg_rating;
    }

    if (a.kitchen.min_meal_price !== b.kitchen.min_meal_price) {
      return a.kitchen.min_meal_price - b.kitchen.min_meal_price;
    }

    return a.kitchen.slug.localeCompare(b.kitchen.slug);
  });

  if (typeof input.limit === "number" && Number.isFinite(input.limit) && input.limit > 0) {
    return scored.slice(0, Math.floor(input.limit));
  }

  return scored;
}
