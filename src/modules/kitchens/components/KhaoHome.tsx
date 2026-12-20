/**
 * Kitchens-first `Khao` discovery home feed (`KhaoHome`).
 * Defaults to active home kitchens with their real orderable meals listed directly
 * below each kitchen card (Foodpanda/Foodie clarity). Switching to `All Dishes`
 * shows only real orderable kitchen dishes with an honest empty state.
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
import type { KitchenDietTagValue } from "@/modules/kitchens/schemas";
import type { PublicAreaDTO, PublicDishDTO } from "@/modules/kitchens/service";
import { DEFAULT_AREA_SLUG, DHAKA_AREAS } from "@/modules/ojon-profile/calculations";
import { useOjonProfile } from "@/modules/ojon-profile/store";

export interface KhaoHomeProps {
  readonly initialDishes: readonly PublicDishDTO[];
  readonly initialKitchens: readonly PublicKitchenDTO[];
  readonly areas: readonly PublicAreaDTO[];
  /** Optional `AskOjonBar` slot mounted above the cravings rail (wired in T-29). */
  readonly askBarSlot?: ReactNode;
}

type CravingFilter = "all" | KitchenDietTagValue;
type FeedViewMode = "kitchens" | "dishes";

interface CravingChipMeta {
  readonly id: CravingFilter;
  readonly label: string;
  readonly thumbUrl: string;
}

const CRAVING_CHIPS: readonly CravingChipMeta[] = [
  {
    id: "all",
    label: "All Plates",
    thumbUrl: "/images/food/thumb/dal-sabzi-thali.webp",
  },
  {
    id: "high_protein",
    label: "High Protein",
    thumbUrl: "/images/food/thumb/grilled-chicken-red-rice.webp",
  },
  {
    id: "low_oil",
    label: "Low Oil",
    thumbUrl: "/images/food/thumb/rui-fish-curry.webp",
  },
  {
    id: "budget_student",
    label: "Budget Clean",
    thumbUrl: "/images/food/thumb/bhuna-khichuri-egg.webp",
  },
  {
    id: "balanced_deshi",
    label: "Balanced Deshi",
    thumbUrl: "/images/food/thumb/chickpea-chaat.webp",
  },
] as const;

const VERIFICATION_WEIGHT: Record<PublicKitchenDTO["verification_tier"], number> = {
  verified_partner: 3,
  tasted: 2,
  listed: 1,
};

const VERIFICATION_LABELS: Record<PublicKitchenDTO["verification_tier"], string> = {
  verified_partner: "Verified",
  tasted: "Tasted",
  listed: "Listed",
};

const INLINE_MEAL_LIMIT = 4;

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
        : "All Dhaka";

  // Pre-group real orderable dishes by parent kitchen_id for O(1) lookup in Kitchens view.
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

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-4 sm:px-6 sm:pt-6">
      {/* Compact Header + Desktop Area Selector + AskOjon Slot */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              Fresh Homemade Plates
            </h1>
            <p className="mt-0.5 bangla-safe text-xs text-ink-secondary sm:text-sm">
              {activeAreaName} · tuned for{" "}
              <span className="tnum font-semibold text-emerald-badge">
                {targets.kcalTarget} kcal / {targets.proteinTargetG}g protein
              </span>
              . Pick a kitchen or meal to order directly.
            </p>
          </div>

          {/* Desktop neighborhood quick selector (Mobile uses MobileAppBar chip) */}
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
                className="min-h-[44px] rounded-full border border-[rgba(15,118,110,0.22)] bg-surface pl-9 pr-8 text-xs font-bold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                <option value="all">All Dhaka</option>
                {DHAKA_AREAS.map((area) => (
                  <option key={area.slug} value={area.slug}>
                    {area.nameEn}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {askBarSlot ? <div>{askBarSlot}</div> : null}

        {/* Compact 3-step trust strip (U11) */}
        <ol
          aria-label="How HealthyKhai works"
          className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-2xl border border-hairline bg-surface/80 px-3.5 py-2 text-[11px] font-medium text-ink-secondary sm:text-xs"
        >
          <li className="inline-flex items-center gap-1.5">
            <span className="tnum inline-flex h-4 w-4 items-center justify-center rounded-full bg-mint-soft text-[10px] font-bold text-emerald-badge">
              1
            </span>
            <span>Pick area &amp; kitchen</span>
          </li>
          <li aria-hidden="true" className="hidden text-ink-muted sm:inline">
            →
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span className="tnum inline-flex h-4 w-4 items-center justify-center rounded-full bg-mint-soft text-[10px] font-bold text-emerald-badge">
              2
            </span>
            <span>Unlock WhatsApp</span>
          </li>
          <li aria-hidden="true" className="hidden text-ink-muted sm:inline">
            →
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span className="tnum inline-flex h-4 w-4 items-center justify-center rounded-full bg-mint-soft text-[10px] font-bold text-emerald-badge">
              3
            </span>
            <span>Order &amp; pay kitchen directly</span>
          </li>
        </ol>
      </div>

      {/* Cravings Photo Chips Rail (>= 44px touch targets) */}
      <div
        role="group"
        aria-label="Filter dishes by dietary craving"
        className="mt-4 flex gap-2.5 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
              className={`inline-flex min-h-[48px] shrink-0 items-center gap-2.5 rounded-full border p-1.5 pr-4 text-xs font-bold transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand ${
                active
                  ? "border-emerald-brand bg-emerald-brand text-white shadow-xs"
                  : "border-hairline bg-surface text-ink hover:bg-subtle"
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={chip.thumbUrl}
                alt=""
                width={36}
                height={36}
                className="h-9 w-9 shrink-0 rounded-full object-cover"
              />
              <span>{chip.label}</span>
            </button>
          );
        })}
      </div>

      {/* Segmented Control: Kitchens (default) | All Dishes */}
      <div className="mt-4 flex items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Khao view mode"
          className="inline-flex rounded-full border border-hairline bg-subtle p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "kitchens"}
            data-testid="khao-tab-kitchens"
            onClick={() => setViewMode("kitchens")}
            className={`inline-flex min-h-[44px] min-w-[108px] items-center justify-center gap-1.5 rounded-full px-4 text-xs font-bold transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand sm:text-sm ${
              viewMode === "kitchens"
                ? "bg-surface text-emerald-badge shadow-xs"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            <Store className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Kitchens</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "dishes"}
            data-testid="khao-tab-dishes"
            onClick={() => setViewMode("dishes")}
            className={`inline-flex min-h-[44px] min-w-[108px] items-center justify-center gap-1.5 rounded-full px-4 text-xs font-bold transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand sm:text-sm ${
              viewMode === "dishes"
                ? "bg-surface text-emerald-badge shadow-xs"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            <Utensils className="h-3.5 w-3.5" aria-hidden="true" />
            <span>All Dishes</span>
          </button>
        </div>

        <Link
          href="/ojon"
          className="tnum inline-flex min-h-[44px] items-center rounded-full border border-hairline bg-surface px-3.5 py-2 text-xs font-semibold text-ink-secondary transition-colors hover:border-emerald-brand/40 hover:text-ink"
        >
          {profile.weightKg} kg · {targets.goalMeta.shortLabel}
        </Link>
      </div>

      {/* View A (Default): Kitchens-first feed with each kitchen's real meals below */}
      {viewMode === "kitchens" ? (
        <section
          aria-label="Home Kitchens and Meals"
          data-testid="khao-kitchens-feed"
          className="mt-5 flex flex-col gap-5"
        >
          {kitchenFeed.length > 0 ? (
            kitchenFeed.map(({ kitchen, previewMeals, totalMeals }, kitchenIdx) => (
              <article
                key={kitchen.id}
                data-testid={`kitchen-feed-card-${kitchen.slug}`}
                className="overflow-hidden rounded-[24px] border border-hairline bg-surface"
              >
                {/* Kitchen Header Row */}
                <Link
                  href={`/kitchen/${kitchen.slug}`}
                  prefetch={false}
                  className="group flex items-center gap-3.5 p-4 transition-colors hover:bg-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-brand sm:p-5"
                >
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-hairline bg-subtle sm:h-[72px] sm:w-[72px]">
                    {kitchen.hero_image_url ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={kitchen.hero_image_url}
                        alt={kitchen.name}
                        width={144}
                        height={144}
                        loading={kitchenIdx < 2 ? "eager" : "lazy"}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-emerald-brand">
                        <Store className="h-6 w-6" aria-hidden="true" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate font-display text-base font-extrabold tracking-tight text-ink sm:text-lg">
                        {kitchen.name}
                      </h2>
                      <span className="inline-flex items-center gap-1 rounded-full bg-mint-soft px-2 py-0.5 text-[10px] font-bold text-emerald-badge">
                        <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                        <span>{VERIFICATION_LABELS[kitchen.verification_tier]}</span>
                      </span>
                    </div>

                    {kitchen.tagline ? (
                      <p className="mt-0.5 line-clamp-1 bangla-safe text-xs text-ink-secondary sm:text-sm">
                        {kitchen.tagline}
                      </p>
                    ) : null}

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-ink-muted">
                      <span className="tnum inline-flex items-center gap-1 text-ink">
                        <Star
                          className="h-3.5 w-3.5 fill-amber-400 text-amber-400"
                          aria-hidden="true"
                        />
                        {kitchen.review_count > 0
                          ? `${kitchen.avg_rating.toFixed(1)} (${kitchen.review_count})`
                          : "New kitchen"}
                      </span>
                      <span className="tnum">From ৳{kitchen.min_meal_price}</span>
                      {kitchen.demo_price !== null ? (
                        <span className="tnum rounded-full bg-terracotta/12 px-2 py-0.5 text-[11px] font-bold text-terracotta">
                          Trial ৳{kitchen.demo_price}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <span className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-full border border-hairline bg-canvas px-3 text-xs font-bold text-ink transition-colors group-hover:border-emerald-brand/40 group-hover:text-emerald-badge">
                    <span className="hidden sm:inline">View menu</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </Link>

                {/* Inline Real Orderable Meals */}
                {previewMeals.length > 0 ? (
                  <div className="border-t border-hairline p-4 pt-3.5 sm:p-5 sm:pt-4">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 md:grid-cols-4">
                      {previewMeals.map((dish, dishIdx) => (
                        <Link
                          key={dish.id}
                          href={`/kitchen/${dish.kitchen_slug}#menu-${dish.id}`}
                          prefetch={false}
                          data-testid={`dish-card-${dish.kitchen_slug}`}
                          className="group flex flex-col overflow-hidden rounded-[18px] border border-hairline bg-canvas transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                        >
                          <div className="relative aspect-[4/3] w-full overflow-hidden bg-subtle">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={dish.resolved_image_url}
                              alt={dish.name}
                              width={480}
                              height={360}
                              loading={kitchenIdx === 0 && dishIdx < 2 ? "eager" : "lazy"}
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                            />
                            {dish.calories_est !== null ? (
                              <span className="tnum surface-glass absolute left-2 top-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold text-ink">
                                <Flame
                                  className="h-3 w-3 text-terracotta"
                                  aria-hidden="true"
                                />
                                <span>{dish.calories_est} kcal</span>
                              </span>
                            ) : null}

                            <span className="tnum absolute bottom-2 right-2 rounded-full bg-[#111815]/85 px-2.5 py-0.5 text-xs font-extrabold text-white backdrop-blur-xs">
                              ৳{dish.price_bdt}
                            </span>
                          </div>

                          <div className="flex flex-1 flex-col justify-between gap-1 p-2.5">
                            <h3 className="line-clamp-2 font-display text-xs font-bold leading-snug text-ink sm:text-sm">
                              {dish.name}
                            </h3>
                            <p className="tnum text-[11px] font-semibold text-ink-muted">
                              {dish.protein_g_est !== null
                                ? `${dish.protein_g_est}g protein · Direct order`
                                : "Direct order"}
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>

                    {totalMeals > INLINE_MEAL_LIMIT ? (
                      <div className="mt-3 flex justify-end">
                        <Link
                          href={`/kitchen/${kitchen.slug}`}
                          prefetch={false}
                          className="inline-flex min-h-[44px] items-center gap-1 px-2 text-xs font-bold text-emerald-badge hover:underline"
                        >
                          <span>See all {totalMeals} dishes</span>
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="border-t border-hairline px-4 py-3 text-xs text-ink-muted sm:px-5">
                    Menu items are being updated. Open this kitchen to check today&rsquo;s plates directly.
                  </div>
                )}
              </article>
            ))
          ) : (
            <div className="rounded-[24px] border border-hairline bg-surface p-8 text-center">
              <Store className="mx-auto h-8 w-8 text-ink-muted" aria-hidden="true" />
              <h2 className="mt-3 font-display text-lg font-extrabold text-ink">
                No active kitchens match right now
              </h2>
              <p className="mt-1.5 text-sm text-ink-secondary">
                {hasActiveFilter
                  ? "Try clearing your filter or switching to All Dhaka to see available home kitchens."
                  : "Home kitchens are being verified and added soon."}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                {hasActiveFilter ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCraving("all");
                      setAreaSlug(DEFAULT_AREA_SLUG);
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-emerald-brand px-5 text-xs font-bold text-white transition-colors hover:bg-emerald-deep"
                  >
                    Show all Dhaka kitchens
                  </button>
                ) : null}
                <Link
                  href="/list-your-kitchen"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-hairline bg-canvas px-5 text-xs font-bold text-ink transition-colors hover:bg-subtle"
                >
                  List your kitchen
                </Link>
              </div>
            </div>
          )}
        </section>
      ) : (
        /* View B: All real orderable kitchen dishes (zero filler cards) */
        <section
          aria-label="All Orderable Homemade Dishes"
          data-testid="khao-dishes-grid"
          className="mt-5"
        >
          {filteredDishes.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {filteredDishes.map((dish, idx) => (
                <Link
                  key={dish.id}
                  href={`/kitchen/${dish.kitchen_slug}#menu-${dish.id}`}
                  prefetch={false}
                  data-testid={`dish-card-${dish.kitchen_slug}`}
                  className="group flex flex-col overflow-hidden rounded-[22px] border border-hairline bg-surface transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                >
                  <div className="relative aspect-square w-full overflow-hidden bg-subtle">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={dish.resolved_image_url}
                      alt={dish.name}
                      width={540}
                      height={540}
                      loading={idx < 4 ? "eager" : "lazy"}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    {dish.calories_est !== null ? (
                      <span className="tnum surface-glass absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold text-ink">
                        <Flame
                          className="h-3 w-3 text-terracotta"
                          aria-hidden="true"
                        />
                        <span>{dish.calories_est} kcal</span>
                      </span>
                    ) : null}

                    <span className="tnum absolute bottom-2.5 right-2.5 rounded-full bg-[#111815]/85 px-2.5 py-1 text-xs font-extrabold text-white backdrop-blur-xs">
                      ৳{dish.price_bdt}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col justify-between gap-1.5 p-3">
                    <div>
                      <h2 className="line-clamp-2 font-display text-sm font-bold leading-snug text-ink">
                        {dish.name}
                      </h2>
                      <p className="mt-0.5 truncate text-[11px] font-semibold text-emerald-badge">
                        {dish.kitchen_name}
                      </p>
                    </div>

                    <p className="tnum text-[11px] font-semibold text-ink-muted">
                      {dish.protein_g_est !== null
                        ? `${dish.protein_g_est}g protein · Direct order`
                        : "Direct order"}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-[24px] border border-hairline bg-surface p-8 text-center">
              <Utensils className="mx-auto h-8 w-8 text-ink-muted" aria-hidden="true" />
              <h2 className="mt-3 font-display text-lg font-extrabold text-ink">
                No dishes match this filter
              </h2>
              <p className="mt-1.5 text-sm text-ink-secondary">
                {hasActiveFilter
                  ? "No active kitchen dishes match your current area or dietary choice. Reset filters to browse all available plates."
                  : "No orderable dishes are listed right now. Check back soon or browse our active kitchens."}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                {hasActiveFilter ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCraving("all");
                      setAreaSlug(DEFAULT_AREA_SLUG);
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-emerald-brand px-5 text-xs font-bold text-white transition-colors hover:bg-emerald-deep"
                  >
                    Clear filters
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setViewMode("kitchens")}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-hairline bg-canvas px-5 text-xs font-bold text-ink transition-colors hover:bg-subtle"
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
