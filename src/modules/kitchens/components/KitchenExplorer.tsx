/**
 * Client-side public kitchen explorer synced live with `useOjonProfile()`.
 * Supports Area, Budget tier, Diet tag, Delivery slot (`lunch`/`dinner`), and sorting
 * (`Recommended`, `Lowest Price`, `Top Rated`), empty-area demand voting, and PostHog telemetry.
 * Implements docs/02-PRD.md (Story 2.1, §4) and docs/01-BRANDING-DESIGN.md (§5.2, §6).
 */
"use client";

import {
  ArrowUpDown,
  ChevronDown,
  MapPin,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { useCallback, useMemo, useState } from "react";

import { trackEvent } from "@/lib/analytics";
import type { PublicKitchenDTO } from "@/lib/supabase/types";
import { DEFAULT_AREA_SLUG } from "@/modules/ojon-profile/calculations";
import { useOjonProfile } from "@/modules/ojon-profile/store";
import type {
  DeliverySlotFilter,
  KitchenSortOption,
  PriceTierFilter,
  PublicAreaDTO,
} from "../service";
import { EmptyAreaVoteCard } from "./EmptyAreaVoteCard";
import { KitchenCard } from "./KitchenCard";

type DietFilterValue =
  | "all"
  | "high_protein"
  | "low_oil"
  | "budget_student"
  | "balanced_deshi";

const PRICE_TIER_OPTIONS: ReadonlyArray<{
  value: PriceTierFilter;
  label: string;
}> = [
  { value: "all", label: "Any Budget" },
  { value: "under_150", label: "Under ৳150" },
  { value: "150_220", label: "৳150–৳220" },
  { value: "220_plus", label: "৳220+" },
];

const DIET_TAG_OPTIONS: ReadonlyArray<{
  value: DietFilterValue;
  label: string;
}> = [
  { value: "all", label: "All Diets" },
  { value: "high_protein", label: "High Protein" },
  { value: "low_oil", label: "Low Oil / Fat Loss" },
  { value: "budget_student", label: "Budget Student" },
  { value: "balanced_deshi", label: "Balanced Deshi" },
];

const SLOT_OPTIONS: ReadonlyArray<{
  value: DeliverySlotFilter;
  label: string;
}> = [
  { value: "all", label: "Lunch & Dinner" },
  { value: "lunch", label: "Lunch" },
  { value: "dinner", label: "Dinner" },
];

const SORT_OPTIONS: ReadonlyArray<{
  value: KitchenSortOption;
  label: string;
}> = [
  { value: "recommended", label: "Recommended" },
  { value: "lowest_price", label: "Lowest Price" },
  { value: "top_rated", label: "Top Rated" },
];

const VERIFICATION_WEIGHT: Record<PublicKitchenDTO["verification_tier"], number> = {
  verified_partner: 3,
  tasted: 2,
  listed: 1,
};

function matchesPriceTier(minMealPrice: number, tier: PriceTierFilter): boolean {
  if (tier === "under_150") return minMealPrice < 150;
  if (tier === "150_220") return minMealPrice >= 150 && minMealPrice <= 220;
  if (tier === "220_plus") return minMealPrice > 220;
  return true;
}

function applyExplorerFilters(
  kitchens: readonly PublicKitchenDTO[],
  params: {
    areaSlug: string;
    priceTier: PriceTierFilter;
    dietTag: DietFilterValue;
    deliverySlot: DeliverySlotFilter;
    sort: KitchenSortOption;
    preferredDietTag: string;
  }
): PublicKitchenDTO[] {
  const filtered = kitchens.filter((kitchen) => {
    if (
      params.areaSlug !== DEFAULT_AREA_SLUG &&
      !kitchen.area_slugs.includes(params.areaSlug)
    ) {
      return false;
    }
    if (!matchesPriceTier(kitchen.min_meal_price, params.priceTier)) {
      return false;
    }
    if (params.dietTag !== "all" && !kitchen.diet_tags.includes(params.dietTag)) {
      return false;
    }
    if (
      params.deliverySlot !== "all" &&
      !kitchen.delivery_slots.includes(params.deliverySlot)
    ) {
      return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (params.sort === "lowest_price") {
      const priceDiff = a.min_meal_price - b.min_meal_price;
      if (priceDiff !== 0) return priceDiff;
      return (a.demo_price ?? a.min_meal_price) - (b.demo_price ?? b.min_meal_price);
    }

    if (params.sort === "top_rated") {
      const ratingDiff = b.avg_rating - a.avg_rating;
      if (ratingDiff !== 0) return ratingDiff;
      return b.review_count - a.review_count;
    }

    // "recommended": boost kitchens aligned with the user's Ojon hero goal, then verified/tasted tier.
    const aGoalMatch = a.diet_tags.includes(params.preferredDietTag) ? 1 : 0;
    const bGoalMatch = b.diet_tags.includes(params.preferredDietTag) ? 1 : 0;
    if (aGoalMatch !== bGoalMatch) return bGoalMatch - aGoalMatch;

    const tierDiff =
      VERIFICATION_WEIGHT[b.verification_tier] -
      VERIFICATION_WEIGHT[a.verification_tier];
    if (tierDiff !== 0) return tierDiff;

    const ratingDiff = b.avg_rating - a.avg_rating;
    if (ratingDiff !== 0) return ratingDiff;

    return a.min_meal_price - b.min_meal_price;
  });
}

export interface KitchenExplorerProps {
  /** ISR-fetched active public kitchens (zero private contact fields). */
  initialKitchens: readonly PublicKitchenDTO[];
  /** Active Dhaka neighborhoods for area filtering and empty-area voting labels. */
  areas: readonly PublicAreaDTO[];
  /**
   * Optional route-scoped Dhaka area slug (used by `/dhaka/[area]` landing pages).
   * Keeps SSR and initial hydration pre-filtered to the URL neighborhood without
   * flashing "All Dhaka" or clashing with a stale `localStorage` selection.
   */
  initialAreaSlug?: string;
}

/**
 * Interactive Dhaka kitchen directory below the Ojon hero dial or neighborhood header.
 * Syncs neighborhood selection and recommended ranking live with `useOjonProfile()`.
 */
export function KitchenExplorer({
  initialKitchens,
  areas,
  initialAreaSlug,
}: KitchenExplorerProps) {
  const { profile, targets, setAreaSlug } = useOjonProfile();

  const isRouteScoped = initialAreaSlug !== undefined;
  const resetTargetArea = initialAreaSlug ?? DEFAULT_AREA_SLUG;
  const [scopedAreaSlug, setScopedAreaSlug] = useState<string>(resetTargetArea);
  const activeAreaSlug = isRouteScoped ? scopedAreaSlug : profile.areaSlug;

  const [priceTier, setPriceTier] = useState<PriceTierFilter>("all");
  const [dietTag, setDietTag] = useState<DietFilterValue>("all");
  const [deliverySlot, setDeliverySlot] = useState<DeliverySlotFilter>("all");
  const [sortBy, setSortBy] = useState<KitchenSortOption>("recommended");

  const selectedArea = useMemo(
    () => areas.find((area) => area.slug === activeAreaSlug) ?? null,
    [areas, activeAreaSlug]
  );

  // Track kitchens in the chosen Dhaka neighborhood BEFORE secondary filters so we can
  // distinguish an uncovered area (EmptyAreaVoteCard) from overly narrow budget/diet filters.
  const areaKitchens = useMemo(() => {
    if (activeAreaSlug === DEFAULT_AREA_SLUG) return initialKitchens;
    return initialKitchens.filter((kitchen) =>
      kitchen.area_slugs.includes(activeAreaSlug)
    );
  }, [initialKitchens, activeAreaSlug]);

  const visibleKitchens = useMemo(
    () =>
      applyExplorerFilters(initialKitchens, {
        areaSlug: activeAreaSlug,
        priceTier,
        dietTag,
        deliverySlot,
        sort: sortBy,
        preferredDietTag: targets.recommendedDietTag,
      }),
    [
      initialKitchens,
      activeAreaSlug,
      priceTier,
      dietTag,
      deliverySlot,
      sortBy,
      targets.recommendedDietTag,
    ]
  );

  const isEmptyArea =
    activeAreaSlug !== DEFAULT_AREA_SLUG && areaKitchens.length === 0;

  const hasSecondaryFilters =
    priceTier !== "all" || dietTag !== "all" || deliverySlot !== "all";

  const emitFilterEvent = useCallback(
    (next: {
      areaSlug: string;
      priceTier: PriceTierFilter;
      dietTag: DietFilterValue;
      deliverySlot: DeliverySlotFilter;
      sort: KitchenSortOption;
    }) => {
      const nextCount = applyExplorerFilters(initialKitchens, {
        ...next,
        preferredDietTag: targets.recommendedDietTag,
      }).length;

      // Uses canonical PRD §4 event name typed in src/lib/analytics.ts.
      trackEvent("kitchen_list_filtered", {
        area_slug: next.areaSlug,
        price_tier: next.priceTier,
        diet_tag: next.dietTag,
        results_count: nextCount,
      });
    },
    [initialKitchens, targets.recommendedDietTag]
  );

  const handleAreaChange = useCallback(
    (nextAreaSlug: string) => {
      if (isRouteScoped) {
        setScopedAreaSlug(nextAreaSlug);
      }
      setAreaSlug(nextAreaSlug);
      emitFilterEvent({
        areaSlug: nextAreaSlug,
        priceTier,
        dietTag,
        deliverySlot,
        sort: sortBy,
      });
    },
    [
      isRouteScoped,
      setAreaSlug,
      emitFilterEvent,
      priceTier,
      dietTag,
      deliverySlot,
      sortBy,
    ]
  );

  const handlePriceTierChange = useCallback(
    (nextPriceTier: PriceTierFilter) => {
      setPriceTier(nextPriceTier);
      emitFilterEvent({
        areaSlug: activeAreaSlug,
        priceTier: nextPriceTier,
        dietTag,
        deliverySlot,
        sort: sortBy,
      });
    },
    [emitFilterEvent, activeAreaSlug, dietTag, deliverySlot, sortBy]
  );

  const handleDietTagChange = useCallback(
    (nextDietTag: DietFilterValue) => {
      setDietTag(nextDietTag);
      emitFilterEvent({
        areaSlug: activeAreaSlug,
        priceTier,
        dietTag: nextDietTag,
        deliverySlot,
        sort: sortBy,
      });
    },
    [emitFilterEvent, activeAreaSlug, priceTier, deliverySlot, sortBy]
  );

  const handleDeliverySlotChange = useCallback(
    (nextSlot: DeliverySlotFilter) => {
      setDeliverySlot(nextSlot);
      emitFilterEvent({
        areaSlug: activeAreaSlug,
        priceTier,
        dietTag,
        deliverySlot: nextSlot,
        sort: sortBy,
      });
    },
    [emitFilterEvent, activeAreaSlug, priceTier, dietTag, sortBy]
  );

  const handleSortChange = useCallback(
    (nextSort: KitchenSortOption) => {
      setSortBy(nextSort);
      emitFilterEvent({
        areaSlug: activeAreaSlug,
        priceTier,
        dietTag,
        deliverySlot,
        sort: nextSort,
      });
    },
    [emitFilterEvent, activeAreaSlug, priceTier, dietTag, deliverySlot]
  );

  const handleResetFilters = useCallback(() => {
    setPriceTier("all");
    setDietTag("all");
    setDeliverySlot("all");
    setSortBy("recommended");
    emitFilterEvent({
      areaSlug: activeAreaSlug,
      priceTier: "all",
      dietTag: "all",
      deliverySlot: "all",
      sort: "recommended",
    });
  }, [emitFilterEvent, activeAreaSlug]);

  // Reset every filter including area in one step so analytics emits a single clean event without stale closures.
  const handleResetAll = useCallback(() => {
    setPriceTier("all");
    setDietTag("all");
    setDeliverySlot("all");
    setSortBy("recommended");
    if (isRouteScoped) {
      setScopedAreaSlug(resetTargetArea);
    } else {
      setAreaSlug(DEFAULT_AREA_SLUG);
    }
    emitFilterEvent({
      areaSlug: resetTargetArea,
      priceTier: "all",
      dietTag: "all",
      deliverySlot: "all",
      sort: "recommended",
    });
  }, [emitFilterEvent, isRouteScoped, resetTargetArea, setAreaSlug]);

  const handleApplyOjonRecommendation = useCallback(() => {
    const nextDiet = targets.recommendedDietTag as DietFilterValue;
    const nextPrice = targets.budgetTier;
    setDietTag(nextDiet);
    setPriceTier(nextPrice);
    emitFilterEvent({
      areaSlug: activeAreaSlug,
      priceTier: nextPrice,
      dietTag: nextDiet,
      deliverySlot,
      sort: "recommended",
    });
  }, [
    targets.recommendedDietTag,
    targets.budgetTier,
    emitFilterEvent,
    activeAreaSlug,
    deliverySlot,
  ]);

  const activeAreaLabel = selectedArea ? selectedArea.name_en : "All Dhaka";

  return (
    <section
      id="kitchen-directory"
      aria-labelledby="kitchen-directory-heading"
      className="mx-auto w-full max-w-6xl px-4 pt-8 sm:px-6 sm:pt-10"
    >
      {/* Directory Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2
            id="kitchen-directory-heading"
            className="font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl"
          >
            Tasted Dhaka Home Kitchens
          </h2>
          <p className="mt-1 bangla-safe text-sm text-ink-secondary">
            Zero-commission homemade boxes in{" "}
            <span className="font-semibold text-ink">{activeAreaLabel}</span> —
            ranked for{" "}
            <span className="font-semibold text-emerald-brand">
              {targets.goalMeta.shortLabel}
            </span>{" "}
            (<span className="tnum">{targets.weightKg} kg</span>).
          </p>
        </div>

        <button
          type="button"
          onClick={handleApplyOjonRecommendation}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 self-start rounded-full border border-[rgba(15,118,110,0.22)] bg-mint-soft px-4 py-2 text-xs font-bold text-emerald-deep transition-colors duration-150 hover:bg-emerald-brand hover:text-surface sm:self-auto touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
        >
          <SlidersHorizontal
            className="h-3.5 w-3.5"
            strokeWidth={1.9}
            aria-hidden="true"
          />
          <span>
            Filter by Ojon Match ({targets.budgetLabel})
          </span>
        </button>
      </div>

      {/* Filter Bar Container */}
      <div className="mt-5 rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-4 sm:p-5">
        {/* Top Row: Area + Sort selects */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-7">
            <label
              htmlFor="directory-area-select"
              className="inline-flex items-center gap-1.5 text-xs font-bold tracking-tight text-ink-secondary"
            >
              <MapPin
                className="h-3.5 w-3.5 text-emerald-brand"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Dhaka Neighborhood</span>
            </label>
            <div className="relative mt-1.5">
              <select
                id="directory-area-select"
                data-testid="directory-area-select"
                value={activeAreaSlug}
                onChange={(event) => handleAreaChange(event.currentTarget.value)}
                className="min-h-[44px] w-full appearance-none rounded-2xl border border-[rgba(17,24,21,0.12)] bg-canvas pl-4 pr-10 text-sm font-semibold text-ink transition-colors duration-150 hover:border-[rgba(17,24,21,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                <option value={DEFAULT_AREA_SLUG}>
                  All Dhaka Areas (সারা ঢাকা)
                </option>
                {areas.map((area) => (
                  <option key={area.slug} value={area.slug}>
                    {area.name_en} ({area.name_bn})
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
          </div>

          <div className="sm:col-span-5">
            <label
              htmlFor="directory-sort-select"
              className="inline-flex items-center gap-1.5 text-xs font-bold tracking-tight text-ink-secondary"
            >
              <ArrowUpDown
                className="h-3.5 w-3.5 text-emerald-brand"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Sort Kitchens</span>
            </label>
            <div className="relative mt-1.5">
              <select
                id="directory-sort-select"
                data-testid="directory-sort-select"
                value={sortBy}
                onChange={(event) =>
                  handleSortChange(event.currentTarget.value as KitchenSortOption)
                }
                className="min-h-[44px] w-full appearance-none rounded-2xl border border-[rgba(17,24,21,0.12)] bg-canvas pl-4 pr-10 text-sm font-semibold text-ink transition-colors duration-150 hover:border-[rgba(17,24,21,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
          </div>
        </div>

        {/* Filter Pill Rows (>= 44px touch targets, >= 8px gap) */}
        <div className="mt-4 space-y-3 border-t border-[rgba(17,24,21,0.08)] pt-4">
          {/* Diet Tag Filter */}
          <fieldset>
            <legend className="text-xs font-bold tracking-tight text-ink-secondary">
              Diet Focus
            </legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {DIET_TAG_OPTIONS.map((option) => {
                const active = dietTag === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    data-testid={`diet-pill-${option.value}`}
                    onClick={() => handleDietTagChange(option.value)}
                    className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                      active
                        ? "border-emerald-brand bg-emerald-brand text-surface"
                        : "border-[rgba(17,24,21,0.08)] bg-canvas text-ink hover:bg-subtle"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Budget & Delivery Slot Filters */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <fieldset className="md:col-span-7">
              <legend className="text-xs font-bold tracking-tight text-ink-secondary">
                Budget Per Meal
              </legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {PRICE_TIER_OPTIONS.map((option) => {
                  const active = priceTier === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      data-testid={`budget-pill-${option.value}`}
                      onClick={() => handlePriceTierChange(option.value)}
                      className={`tnum inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                        active
                          ? "border-emerald-brand bg-emerald-brand text-surface"
                          : "border-[rgba(17,24,21,0.08)] bg-canvas text-ink hover:bg-subtle"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="md:col-span-5">
              <legend className="text-xs font-bold tracking-tight text-ink-secondary">
                Delivery Slot
              </legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {SLOT_OPTIONS.map((option) => {
                  const active = deliverySlot === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      data-testid={`slot-pill-${option.value}`}
                      onClick={() => handleDeliverySlotChange(option.value)}
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                        active
                          ? "border-emerald-brand bg-emerald-brand text-surface"
                          : "border-[rgba(17,24,21,0.08)] bg-canvas text-ink hover:bg-subtle"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>
        </div>

        {/* Live Result Summary Bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(17,24,21,0.08)] pt-3">
          <p
            aria-live="polite"
            data-testid="kitchen-results-count"
            className="tnum text-xs font-semibold text-ink-secondary"
          >
            {visibleKitchens.length === 1
              ? `1 kitchen available in ${activeAreaLabel}`
              : `${visibleKitchens.length} kitchens available in ${activeAreaLabel}`}
          </p>

          {hasSecondaryFilters || activeAreaSlug !== resetTargetArea ? (
            <button
              type="button"
              onClick={handleResetAll}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold text-emerald-brand transition-colors duration-150 hover:bg-mint-soft hover:text-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.85} aria-hidden="true" />
              <span>Reset All</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Results Area: Empty Area Vote Card vs Filtered Empty vs Kitchen Grid */}
      <div className="mt-6">
        {isEmptyArea && selectedArea ? (
          <div className="space-y-6">
            <EmptyAreaVoteCard
              key={selectedArea.slug}
              areaSlug={selectedArea.slug}
              areaName={selectedArea.name_en}
              areaNameBn={selectedArea.name_bn}
              onViewAllAreas={() => handleAreaChange(DEFAULT_AREA_SLUG)}
            />

            {/* Nearby / Other Active Dhaka Kitchens Fallback per PRD Story 2.1 */}
            {initialKitchens.length > 0 ? (
              <div>
                <h3 className="font-display text-base font-bold tracking-tight text-ink">
                  Meanwhile, active tasted kitchens in Dhaka
                </h3>
                <p className="mt-1 text-xs text-ink-secondary">
                  Check out live partner kitchens in neighboring areas while we
                  onboard {selectedArea.name_en}.
                </p>
                <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {initialKitchens.map((kitchen, idx) => (
                    <KitchenCard
                      key={kitchen.id}
                      kitchen={kitchen}
                      index={idx}
                      matchesOjonGoal={kitchen.diet_tags.includes(
                        targets.recommendedDietTag
                      )}
                    />
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : visibleKitchens.length === 0 ? (
          <div
            data-testid="kitchen-filter-empty"
            className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-6 text-center sm:p-8"
          >
            <h3 className="font-display text-lg font-bold tracking-tight text-ink">
              Ei filter-e kono kitchen pawa jayni
            </h3>
            <p className="mx-auto mt-1.5 max-w-md bangla-safe text-sm text-ink-secondary">
              Budget ba diet filter ektu loose kore dekhun — {activeAreaLabel}-e
              baki tasted kitchen-gulo dekhte parben.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-4 inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-semibold text-surface transition-colors duration-150 hover:bg-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.85} aria-hidden="true" />
              <span>Reset Filters</span>
            </button>
          </div>
        ) : (
          <div
            data-testid="kitchen-grid"
            className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3"
          >
            {visibleKitchens.map((kitchen, idx) => (
              <KitchenCard
                key={kitchen.id}
                kitchen={kitchen}
                index={idx}
                matchesOjonGoal={kitchen.diet_tags.includes(
                  targets.recommendedDietTag
                )}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
