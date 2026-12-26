/**
 * Open-canvas `Khao` discovery home feed inspired by Swiggy, Zomato, and Foodpanda BD.
 * Eliminates nested wireframe card boxes: sections sit directly on the open canvas with
 * generous whitespace, borderless circular "What's on your mind?" craving thumbnails,
 * a horizontal swipeable dish shelf, and flat kitchen rows with inline swipeable plates.
 */
"use client";

import {
  BadgeCheck,
  ChevronRight,
  Flame,
  MapPin,
  Star,
  Store,
  Utensils,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";

import type { PublicKitchenDTO } from "@/lib/supabase/types";
import { EmptyAreaVoteCard } from "@/modules/kitchens/components/EmptyAreaVoteCard";
import type { KitchenDietTagValue } from "@/modules/kitchens/schemas";
import type { PublicAreaDTO, PublicDishDTO } from "@/modules/kitchens/service";
import { DEFAULT_AREA_SLUG, DHAKA_AREAS } from "@/modules/ojon-profile/calculations";
import { useOjonProfile } from "@/modules/ojon-profile/store";

export interface KhaoHomeProps {
  readonly initialDishes: readonly PublicDishDTO[];
  readonly initialKitchens: readonly PublicKitchenDTO[];
  readonly areas: readonly PublicAreaDTO[];
  readonly askBarSlot?: ReactNode;
}

type CravingFilter = "all" | KitchenDietTagValue;
type FeedViewMode = "kitchens" | "dishes";

interface CravingChipMeta {
  readonly id: CravingFilter;
  readonly label: string;
  readonly imageSrc: string;
}

const CRAVING_CHIPS: readonly CravingChipMeta[] = [
  {
    id: "all",
    label: "All Plates",
    imageSrc: "/images/food/real/all-plates.jpg",
  },
  {
    id: "high_protein",
    label: "High Protein",
    imageSrc: "/images/food/real/high-protein.jpg",
  },
  {
    id: "low_oil",
    label: "Low Oil",
    imageSrc: "/images/food/real/low-oil.jpg",
  },
  {
    id: "budget_student",
    label: "Budget Clean",
    imageSrc: "/images/food/real/budget-clean.jpg",
  },
  {
    id: "balanced_deshi",
    label: "Balanced Deshi",
    imageSrc: "/images/food/real/balanced-deshi.jpg",
  },
] as const;

const VERIFICATION_WEIGHT: Record<PublicKitchenDTO["verification_tier"], number> = {
  verified_partner: 3,
  tasted: 2,
  listed: 1,
};

const VERIFICATION_LABELS: Record<PublicKitchenDTO["verification_tier"], string> = {
  verified_partner: "Verified Partner",
  tasted: "Taste Checked",
  listed: "Listed",
};

const INLINE_MEAL_LIMIT = 8;

export function KhaoHome({
  initialDishes,
  initialKitchens,
  areas,
  askBarSlot,
}: KhaoHomeProps) {
  const { profile, targets, setAreaSlug } = useOjonProfile();

  const [craving, setCraving] = useState<CravingFilter>("all");
  const [viewMode, setViewMode] = useState<FeedViewMode>("kitchens");

  const activeAreaMeta = useMemo(
    () =>
      areas.find((a) => a.slug === profile.areaSlug) ??
      DHAKA_AREAS.find((a) => a.slug === profile.areaSlug) ??
      null,
    [areas, profile.areaSlug]
  );

  const activeAreaName =
    activeAreaMeta && "name_en" in activeAreaMeta
      ? activeAreaMeta.name_en
      : activeAreaMeta && "nameEn" in activeAreaMeta
        ? activeAreaMeta.nameEn
        : "All Bangladesh";

  const dishesByKitchenId = useMemo(() => {
    const grouped = new Map<string, PublicDishDTO[]>();
    for (const dish of initialDishes) {
      const existing = grouped.get(dish.kitchen_id);
      if (existing) {
        existing.push(dish);
      } else {
        grouped.set(dish.kitchen_id, [dish]);
      }
    }
    return grouped;
  }, [initialDishes]);

  const filteredDishes = useMemo(() => {
    return initialDishes.filter((dish) => {
      if (
        profile.areaSlug !== DEFAULT_AREA_SLUG &&
        !dish.area_slugs.includes(profile.areaSlug)
      ) {
        return false;
      }
      if (craving !== "all" && !dish.diet_tags.includes(craving)) {
        return false;
      }
      return true;
    });
  }, [craving, initialDishes, profile.areaSlug]);

  const kitchenFeed = useMemo(() => {
    const matching = initialKitchens.filter((kitchen) => {
      if (
        profile.areaSlug !== DEFAULT_AREA_SLUG &&
        !kitchen.area_slugs.includes(profile.areaSlug)
      ) {
        return false;
      }
      if (craving !== "all") {
        const kitchenMatches = kitchen.diet_tags.includes(craving);
        const allMeals = dishesByKitchenId.get(kitchen.id) ?? [];
        const hasMatchingMeal = allMeals.some((d) => d.diet_tags.includes(craving));
        if (!kitchenMatches && !hasMatchingMeal) {
          return false;
        }
      }
      return true;
    });

    const sorted = [...matching].sort((a, b) => {
      const tierDiff =
        VERIFICATION_WEIGHT[b.verification_tier] -
        VERIFICATION_WEIGHT[a.verification_tier];
      if (tierDiff !== 0) return tierDiff;
      const ratingDiff = b.avg_rating - a.avg_rating;
      if (ratingDiff !== 0) return ratingDiff;
      return a.min_meal_price - b.min_meal_price;
    });

    return sorted.map((kitchen) => {
      const allMeals = dishesByKitchenId.get(kitchen.id) ?? [];
      const matchingMeals =
        craving === "all"
          ? allMeals
          : allMeals.filter((d) => d.diet_tags.includes(craving));
      const meals = matchingMeals.length > 0 ? matchingMeals : allMeals;
      return {
        kitchen,
        totalMeals: meals.length,
        previewMeals: meals.slice(0, INLINE_MEAL_LIMIT),
      };
    });
  }, [craving, dishesByKitchenId, initialKitchens, profile.areaSlug]);

  const hasActiveFilter =
    craving !== "all" || profile.areaSlug !== DEFAULT_AREA_SLUG;

  const spotlightDishes = filteredDishes.slice(0, 8);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-3 sm:px-6 sm:pb-12 sm:pt-6">
      {/* Open-canvas greeting + desktop area selector */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-phunky text-[30px] font-semibold leading-tight text-ink sm:text-[40px]">
              Ki khawa jay ?
            </h1>
            <p className="mt-0.5 text-sm font-medium text-ink-secondary sm:text-base">
              What&rsquo;s cooking in {activeAreaName}?
            </p>
            <p className="mt-1 bangla-safe text-xs text-ink-muted sm:text-[13px]">
              {profile.updatedAt ? (
                <>
                  Tuned for{" "}
                  <Link
                    href="/ojon"
                    className="tnum font-semibold text-emerald-badge underline decoration-emerald-brand/30 underline-offset-2 hover:decoration-emerald-brand"
                  >
                    {targets.kcalTarget} kcal · {targets.proteinTargetG}g protein
                  </Link>
                </>
              ) : (
                <Link
                  href="/ojon"
                  className="font-semibold text-emerald-badge underline decoration-emerald-brand/30 underline-offset-2 hover:decoration-emerald-brand"
                >
                  Set your target →
                </Link>
              )}
            </p>
          </div>

          <div className="hidden items-center gap-2 md:flex">
            <label htmlFor="khao-desktop-area" className="sr-only">
              Dhaka neighborhood
            </label>
            <div className="relative flex items-center">
              <MapPin
                className="pointer-events-none absolute left-3.5 h-4 w-4 text-emerald-brand"
                aria-hidden="true"
              />
              <select
                id="khao-desktop-area"
                data-testid="khao-desktop-area-select"
                value={profile.areaSlug}
                onChange={(e) => setAreaSlug(e.target.value)}
                className="min-h-[44px] rounded-full bg-surface pl-10 pr-8 text-xs font-semibold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                <option value="all">All Bangladesh</option>
                {DHAKA_AREAS.map((area) => (
                  <option key={area.slug} value={area.slug}>
                    {area.nameEn}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {askBarSlot ? <div className="mt-1">{askBarSlot}</div> : null}

        {/* Concise How HealthyKhai Works strip */}
        <ol
          aria-label="How HealthyKhai works"
          data-testid="how-it-works-strip"
          className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-hairline py-2.5 text-xs text-ink-secondary"
        >
          <li className="flex items-center gap-1.5">
            <span className="tnum inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-mint-soft text-[11px] font-bold text-emerald-badge">
              1
            </span>
            <span>Browse homemade kitchens</span>
          </li>
          <li className="flex items-center gap-1.5">
            <span className="tnum inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-mint-soft text-[11px] font-bold text-emerald-badge">
              2
            </span>
            <span>Message on WhatsApp directly</span>
          </li>
          <li className="flex items-center gap-1.5">
            <span className="tnum inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-mint-soft text-[11px] font-bold text-emerald-badge">
              3
            </span>
            <span>Pay kitchen directly (bKash / Nagad / COD)</span>
          </li>
        </ol>
      </div>

      {/* Real-photo circular craving rail with safe padding so active rings never clip */}
      <section aria-label="Filter dishes by dietary craving" className="mt-6">
        <div
          role="group"
          aria-label="Dietary cravings"
          className="-mx-2 flex gap-4 overflow-x-auto px-2 pb-3 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-7"
        >
          {CRAVING_CHIPS.map((chip) => {
            const active = craving === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setCraving(chip.id)}
                aria-pressed={active}
                data-testid={`craving-chip-${chip.id}`}
                className="group flex shrink-0 flex-col items-center gap-2 focus-visible:outline-none"
              >
                <span
                  className={`relative block h-[72px] w-[72px] overflow-hidden rounded-full border border-hairline bg-subtle shadow-[0_4px_14px_rgba(20,29,24,0.06)] transition-transform duration-200 group-active:scale-95 sm:h-[84px] sm:w-[84px] ${
                    active
                      ? "ring-2 ring-emerald-brand ring-offset-2 ring-offset-canvas"
                      : "group-hover:border-emerald-brand/40"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={chip.imageSrc}
                    alt={chip.label}
                    width={96}
                    height={96}
                    className="h-full w-full object-cover object-center"
                  />
                </span>
                <span
                  className={`text-xs transition-colors sm:text-[13px] ${
                    active
                      ? "font-semibold text-emerald-badge"
                      : "font-medium text-ink-secondary group-hover:text-ink"
                  }`}
                >
                  {chip.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Open-canvas horizontal swipeable dish spotlight (Foodpanda / Swiggy flow) */}
      {viewMode === "kitchens" && spotlightDishes.length > 0 ? (
        <section
          aria-label="Popular plates near you"
          className="mt-7"
        >
          <div className="mb-3.5 flex items-baseline justify-between gap-3">
            <h2 className="font-phunky text-xl font-semibold text-ink sm:text-2xl">
              Top plates right now
            </h2>
            <button
              type="button"
              onClick={() => setViewMode("dishes")}
              className="text-xs font-semibold text-emerald-badge hover:underline"
            >
              See all
            </button>
          </div>

          <div className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {spotlightDishes.map((dish, idx) => (
              <Link
                key={`spot-${dish.id}`}
                href={`/kitchen/${dish.kitchen_slug}#menu-${dish.id}`}
                prefetch={false}
                className="group w-[200px] shrink-0 snap-start sm:w-[228px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-subtle">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={dish.resolved_image_url}
                    alt={dish.name}
                    width={456}
                    height={342}
                    loading={idx < 3 ? "eager" : "lazy"}
                    className="h-full w-full object-cover"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/65 to-transparent"
                  />
                  <span className="tnum absolute bottom-2 left-3 text-sm font-bold text-white">
                    ৳{dish.price_bdt}
                  </span>
                  {dish.calories_est !== null ? (
                    <span className="tnum absolute bottom-2 right-3 text-[11px] font-medium text-white/95">
                      {dish.calories_est} kcal
                    </span>
                  ) : null}
                </div>

                {/* Naked typography directly on open canvas — zero nested card box */}
                <div className="mt-2.5 px-0.5">
                  <h3 className="line-clamp-1 font-display text-[15px] font-semibold text-ink group-hover:text-emerald-badge">
                    {dish.name}
                  </h3>
                  <p className="mt-0.5 truncate text-xs text-ink-secondary">
                    {dish.kitchen_name}
                    {dish.protein_g_est !== null ? ` · ${dish.protein_g_est}g P` : ""}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* Minimal underline view tabs (Swiggy/Zomato style, not bulky segmented pills) */}
      <div className="mt-8 flex items-center justify-between gap-4 border-b border-hairline">
        <div
          role="tablist"
          aria-label="Khawa view mode"
          className="flex items-center gap-6"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "kitchens"}
            data-testid="khao-tab-kitchens"
            onClick={() => setViewMode("kitchens")}
            className={`relative inline-flex min-h-[44px] items-center gap-2 pb-2 text-sm font-semibold transition-colors touch-manipulation focus-visible:outline-none ${
              viewMode === "kitchens"
                ? "text-emerald-badge"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <Store className="h-4 w-4" aria-hidden="true" />
            <span>Home Kitchens</span>
            {viewMode === "kitchens" ? (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-emerald-brand"
              />
            ) : null}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "dishes"}
            data-testid="khao-tab-dishes"
            onClick={() => setViewMode("dishes")}
            className={`relative inline-flex min-h-[44px] items-center gap-2 pb-2 text-sm font-semibold transition-colors touch-manipulation focus-visible:outline-none ${
              viewMode === "dishes"
                ? "text-emerald-badge"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <Utensils className="h-4 w-4" aria-hidden="true" />
            <span>All Dishes</span>
            {viewMode === "dishes" ? (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-emerald-brand"
              />
            ) : null}
          </button>
        </div>

        <Link
          href="/ojon"
          className="tnum hidden text-xs font-medium text-ink-secondary hover:text-ink sm:inline"
        >
          {profile.updatedAt
            ? `${profile.weightKg} kg · ${targets.goalMeta.shortLabel}`
            : "Set your target"}
        </Link>
      </div>

      {/* View A: Open-canvas Kitchen Rows separated by whitespace + soft horizontal hairline */}
      {viewMode === "kitchens" ? (
        <section
          aria-label="Home Kitchens and Meals"
          data-testid="khao-kitchens-feed"
          className="mt-2 divide-y divide-hairline"
        >
          {kitchenFeed.length > 0 ? (
            kitchenFeed.map(({ kitchen, previewMeals, totalMeals }, kitchenIdx) => (
              <article
                key={kitchen.id}
                data-testid={`kitchen-feed-card-${kitchen.slug}`}
                className="py-6 sm:py-7"
              >
                {/* Flat Kitchen Header Row (no card box wrapping it) */}
                <Link
                  href={`/kitchen/${kitchen.slug}`}
                  prefetch={false}
                  className="group flex items-center gap-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                >
                  <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full bg-subtle sm:h-16 sm:w-16">
                    {kitchen.hero_image_url ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={kitchen.hero_image_url}
                        alt={kitchen.name}
                        width={128}
                        height={128}
                        loading={kitchenIdx < 2 ? "eager" : "lazy"}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-emerald-brand">
                        <Store className="h-6 w-6" aria-hidden="true" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-phunky truncate text-lg font-semibold text-ink group-hover:text-emerald-badge sm:text-xl">
                        {kitchen.name}
                      </h2>
                      {kitchen.verification_tier === "tasted" ||
                      kitchen.verification_tier === "verified_partner" ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-badge">
                          <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{VERIFICATION_LABELS[kitchen.verification_tier]}</span>
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-ink-secondary sm:text-[13px]">
                      <span className="tnum inline-flex items-center gap-1 font-semibold text-ink">
                        <Star
                          className="h-3.5 w-3.5 fill-emerald-brand text-emerald-brand"
                          aria-hidden="true"
                        />
                        {kitchen.review_count > 0
                          ? `${kitchen.avg_rating.toFixed(1)} (${kitchen.review_count})`
                          : "New"}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tnum">From ৳{kitchen.min_meal_price}</span>
                      {kitchen.demo_price !== null ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tnum font-semibold text-terracotta-ink">
                            Trial ৳{kitchen.demo_price}
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>

                  <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-emerald-badge">
                    <span className="hidden sm:inline">Menu</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </Link>

                {/* Naked horizontal swipeable dish shelf directly under kitchen header */}
                {previewMeals.length > 0 ? (
                  <div className="mt-4">
                    <div className="flex snap-x snap-mandatory gap-3.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      {previewMeals.map((dish, dishIdx) => (
                        <Link
                          key={dish.id}
                          href={`/kitchen/${dish.kitchen_slug}#menu-${dish.id}`}
                          prefetch={false}
                          data-testid={`dish-card-${dish.kitchen_slug}`}
                          className="group w-[176px] shrink-0 snap-start sm:w-[210px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                        >
                          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-subtle">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={dish.resolved_image_url}
                              alt={dish.name}
                              width={420}
                              height={315}
                              loading={kitchenIdx === 0 && dishIdx < 2 ? "eager" : "lazy"}
                              className="h-full w-full object-cover"
                            />
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/65 to-transparent"
                            />
                            <span className="tnum absolute bottom-2 left-2.5 text-xs font-bold text-white sm:text-sm">
                              ৳{dish.price_bdt}
                            </span>
                            {dish.calories_est !== null ? (
                              <span className="tnum absolute bottom-2 right-2.5 inline-flex items-center gap-0.5 text-[10px] font-medium text-white/95">
                                <Flame className="h-2.5 w-2.5" aria-hidden="true" />
                                {dish.calories_est}
                              </span>
                            ) : null}
                          </div>

                          <h3 className="mt-2 line-clamp-1 font-display text-sm font-semibold text-ink group-hover:text-emerald-badge">
                            {dish.name}
                          </h3>
                          <p className="tnum mt-0.5 text-[11px] text-ink-muted">
                            {dish.protein_g_est !== null
                              ? `${dish.protein_g_est}g protein`
                              : "Direct order"}
                          </p>
                        </Link>
                      ))}
                    </div>

                    {totalMeals > INLINE_MEAL_LIMIT ? (
                      <div className="mt-2 flex justify-end">
                        <Link
                          href={`/kitchen/${kitchen.slug}`}
                          prefetch={false}
                          className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-emerald-badge hover:underline"
                        >
                          <span>See all {totalMeals} dishes</span>
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-ink-muted">
                    Menu items are being updated. Open this kitchen to check today&rsquo;s plates directly.
                  </p>
                )}
              </article>
            ))
          ) : (
            <div className="space-y-6 py-8">
              {profile.areaSlug !== DEFAULT_AREA_SLUG ? (
                <EmptyAreaVoteCard
                  areaSlug={profile.areaSlug}
                  areaName={activeAreaName}
                  areaNameBn={
                    activeAreaMeta && "name_bn" in activeAreaMeta
                      ? activeAreaMeta.name_bn
                      : activeAreaMeta && "nameBn" in activeAreaMeta
                        ? activeAreaMeta.nameBn
                        : undefined
                  }
                  onViewAllAreas={
                    initialKitchens.length > 0
                      ? () => {
                          setCraving("all");
                          setAreaSlug(DEFAULT_AREA_SLUG);
                        }
                      : undefined
                  }
                />
              ) : (
                <div className="py-6 text-center">
                  <Store className="mx-auto h-8 w-8 text-ink-muted" aria-hidden="true" />
                  <h2 className="font-phunky mt-3 text-xl font-semibold text-ink">
                    No active kitchens match right now
                  </h2>
                  <p className="mt-1.5 text-sm text-ink-secondary">
                    {craving !== "all" && initialKitchens.length > 0
                      ? "Try clearing your craving filter to see available home kitchens."
                      : "Home kitchens are being verified and added soon. Pick your area above to vote for launch first."}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-3">
                {profile.areaSlug !== DEFAULT_AREA_SLUG ? (
                  <Link
                    href={`/dhaka/${profile.areaSlug}`}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-hairline bg-surface px-5 text-xs font-semibold text-ink transition-colors hover:bg-subtle"
                  >
                    Open {activeAreaName} page
                  </Link>
                ) : null}
                {hasActiveFilter && initialKitchens.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCraving("all");
                      setAreaSlug(DEFAULT_AREA_SLUG);
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-emerald-brand px-6 text-xs font-semibold text-white transition-colors hover:bg-emerald-deep"
                  >
                    Show all kitchens
                  </button>
                ) : null}
                <Link
                  href="/list-your-kitchen"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-subtle px-6 text-xs font-semibold text-ink transition-colors hover:bg-surface"
                >
                  List your kitchen
                </Link>
              </div>
            </div>
          )}
        </section>
      ) : (
        /* View B: Open-canvas Dish Grid (Zomato / Swiggy borderless photo + naked caption) */
        <section
          aria-label="All Orderable Homemade Dishes"
          data-testid="khao-dishes-grid"
          className="mt-6"
        >
          {filteredDishes.length > 0 ? (
            <div className="grid grid-cols-2 gap-x-3.5 gap-y-6 sm:gap-x-5 sm:gap-y-7 lg:grid-cols-4">
              {filteredDishes.map((dish, idx) => (
                <Link
                  key={dish.id}
                  href={`/kitchen/${dish.kitchen_slug}#menu-${dish.id}`}
                  prefetch={false}
                  data-testid={`dish-card-${dish.kitchen_slug}`}
                  className="group flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-subtle">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={dish.resolved_image_url}
                      alt={dish.name}
                      width={540}
                      height={405}
                      loading={idx < 4 ? "eager" : "lazy"}
                      className="h-full w-full object-cover"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/65 to-transparent"
                    />
                    <span className="tnum absolute bottom-2 left-3 text-sm font-bold text-white">
                      ৳{dish.price_bdt}
                    </span>
                    {dish.calories_est !== null ? (
                      <span className="tnum absolute bottom-2 right-3 text-[11px] font-medium text-white/95">
                        {dish.calories_est} kcal
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-2.5 px-0.5">
                    <h2 className="line-clamp-1 font-display text-[15px] font-semibold leading-snug text-ink group-hover:text-emerald-badge">
                      {dish.name}
                    </h2>
                    <p className="mt-0.5 truncate text-xs font-medium text-emerald-badge">
                      {dish.kitchen_name}
                    </p>
                    <p className="tnum mt-0.5 text-[11px] text-ink-muted">
                      {dish.protein_g_est !== null
                        ? `${dish.protein_g_est}g protein · Direct`
                        : "Direct order"}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="py-12 text-center">
              <Utensils className="mx-auto h-8 w-8 text-ink-muted" aria-hidden="true" />
              <h2 className="font-phunky mt-3 text-xl font-semibold text-ink">
                No dishes match this filter
              </h2>
              <p className="mt-1.5 text-sm text-ink-secondary">
                {hasActiveFilter
                  ? "No active kitchen dishes match your current area or dietary choice. Reset filters to browse all available plates."
                  : "No orderable dishes are listed right now. Check back soon or browse our active kitchens."}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                {hasActiveFilter ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCraving("all");
                      setAreaSlug(DEFAULT_AREA_SLUG);
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-emerald-brand px-6 text-xs font-semibold text-white transition-colors hover:bg-emerald-deep"
                  >
                    Clear filters
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setViewMode("kitchens")}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-subtle px-6 text-xs font-semibold text-ink transition-colors hover:bg-surface"
                >
                  Browse kitchens
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
