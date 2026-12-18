/**
 * Picture-first `Khao` discovery home feed (`KhaoHome`).
 * Opens directly with mouth-watering homemade Bangladeshi meal photos, circular
 * craving chips, `Dishes | Kitchens` segmented switcher, real active kitchen dishes,
 * and clearly labeled `Calorie Peek` nutrition reference tiles (never fake kitchens).
 */
"use client";

import { Flame, MapPin, Sparkles, Store, Utensils } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";

import type { PublicKitchenDTO } from "@/lib/supabase/types";
import { KitchenExplorer } from "@/modules/kitchens/components/KitchenExplorer";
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
type FeedViewMode = "dishes" | "kitchens";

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

interface CaloriePeekTile {
  readonly foodId: string;
  readonly title: string;
  readonly subtitleBn: string;
  readonly kcal: number;
  readonly proteinG: number;
  readonly imageUrl: string;
  readonly tags: readonly KitchenDietTagValue[];
}

/**
 * Curated Deshi Calorie Peek tiles backed by real `deshi-foods.json` entries and
 * our local `.webp` food photography. Rendered ONLY to pad the visual food grid
 * up to 8+ tiles and explicitly badged `Calorie Peek` (linking to `/calories?food=<id>`).
 */
const CALORIE_PEEK_TILES: readonly CaloriePeekTile[] = [
  {
    foodId: "chicken-breast-grilled",
    title: "Grilled Chicken & Red Rice",
    subtitleBn: "লো-অয়েল গ্রিলড চিকেন ও লাল চালের ভাত",
    kcal: 340,
    proteinG: 35,
    imageUrl: "/images/food/grilled-chicken-red-rice.webp",
    tags: ["high_protein", "low_oil"],
  },
  {
    foodId: "khichuri-soft",
    title: "Moong Khichuri & Boiled Egg",
    subtitleBn: "বাসার পাতলা খিচুড়ি ও সিদ্ধ ডিম",
    kcal: 373,
    proteinG: 15.8,
    imageUrl: "/images/food/bhuna-khichuri-egg.webp",
    tags: ["budget_student", "balanced_deshi"],
  },
  {
    foodId: "rui-mach-jhol",
    title: "Light Rui Macher Jhol Plate",
    subtitleBn: "কম তেলে রুই মাছের ঝোল ও সবজি",
    kcal: 370,
    proteinG: 22.5,
    imageUrl: "/images/food/rui-fish-curry.webp",
    tags: ["low_oil", "balanced_deshi", "high_protein"],
  },
  {
    foodId: "ghono-dal",
    title: "Moshur Dal, Shobji & Lal Ruti",
    subtitleBn: "ঘন মসুর ডাল, শাক-সবজি ও লাল আটার রুটি",
    kcal: 400,
    proteinG: 17.5,
    imageUrl: "/images/food/dal-sabzi-thali.webp",
    tags: ["low_oil", "budget_student", "balanced_deshi"],
  },
  {
    foodId: "chola-bhuna",
    title: "Fresh Chola Cucumber Chaat",
    subtitleBn: "সিদ্ধ ছোলা, শসা ও ধনেপাতা বোল",
    kcal: 240,
    proteinG: 11.5,
    imageUrl: "/images/food/chickpea-chaat.webp",
    tags: ["budget_student", "low_oil", "balanced_deshi"],
  },
  {
    foodId: "murgir-jhol-low-oil",
    title: "Homemade Chicken Shorba",
    subtitleBn: "হালকা মসলায় চিকেন ব্রথ ও সবজি",
    kcal: 215,
    proteinG: 24,
    imageUrl: "/images/food/chicken-shorba.webp",
    tags: ["high_protein", "low_oil"],
  },
  {
    foodId: "patla-masoor-dal",
    title: "Golden Roasted Cumin Dal Bowl",
    subtitleBn: "জিরা ফোড়ন পাতলা মসুর ডাল স্যুপ",
    kcal: 115,
    proteinG: 6.5,
    imageUrl: "/images/food/lentil-soup.webp",
    tags: ["low_oil", "budget_student"],
  },
  {
    foodId: "chira-dry",
    title: "Overnight Oats & Guava Bowl",
    subtitleBn: "ওটস, কলা, পেয়ারা ও বাদাম নাস্তা",
    kcal: 285,
    proteinG: 10,
    imageUrl: "/images/food/oats-fruit-bowl.webp",
    tags: ["balanced_deshi", "low_oil"],
  },
  {
    foodId: "shosha-gajor-salad",
    title: "Tok Doi & Seasonal Fruit Bowl",
    subtitleBn: "টক দই, পেঁপে, ডালিম ও কাঠবাদাম",
    kcal: 210,
    proteinG: 9.5,
    imageUrl: "/images/food/yogurt-fruit-bowl.webp",
    tags: ["low_oil", "balanced_deshi"],
  },
] as const;

export function KhaoHome({
  initialDishes,
  initialKitchens,
  areas,
  askBarSlot,
}: KhaoHomeProps) {
  const { profile, targets, setAreaSlug } = useOjonProfile();

  const [craving, setCraving] = useState<CravingFilter>("all");
  const [viewMode, setViewMode] = useState<FeedViewMode>("dishes");

  const activeAreaMeta = useMemo(
    () => DHAKA_AREAS.find((a) => a.slug === profile.areaSlug) ?? null,
    [profile.areaSlug]
  );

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

  const fillerPeeks = useMemo(() => {
    if (filteredDishes.length >= 8) return [];
    const needed = Math.max(0, 8 - filteredDishes.length);
    const matching = CALORIE_PEEK_TILES.filter(
      (tile) => craving === "all" || tile.tags.includes(craving)
    );
    const pool = matching.length > 0 ? matching : CALORIE_PEEK_TILES;
    return pool.slice(0, Math.max(needed, 6));
  }, [craving, filteredDishes.length]);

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
              {activeAreaMeta ? activeAreaMeta.nameEn : "All Dhaka"} · tuned for{" "}
              <span className="tnum font-semibold text-[#065F46]">
                {targets.kcalTarget} kcal / {targets.proteinTargetG}g protein
              </span>{" "}
              — tap any plate to lock in.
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
                  ? "border-emerald-brand bg-emerald-brand text-surface shadow-xs"
                  : "border-[rgba(17,24,21,0.08)] bg-surface text-ink hover:bg-subtle"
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

      {/* Segmented Control: Dishes | Kitchens */}
      <div className="mt-4 flex items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Khao view mode"
          className="inline-flex rounded-full border border-[rgba(17,24,21,0.08)] bg-subtle p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "dishes"}
            data-testid="khao-tab-dishes"
            onClick={() => setViewMode("dishes")}
            className={`inline-flex min-h-[44px] min-w-[104px] items-center justify-center gap-1.5 rounded-full px-4 text-xs font-bold transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand sm:text-sm ${
              viewMode === "dishes"
                ? "bg-surface text-[#065F46] shadow-xs"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            <Utensils className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Dishes</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "kitchens"}
            data-testid="khao-tab-kitchens"
            onClick={() => setViewMode("kitchens")}
            className={`inline-flex min-h-[44px] min-w-[108px] items-center justify-center gap-1.5 rounded-full px-4 text-xs font-bold transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand sm:text-sm ${
              viewMode === "kitchens"
                ? "bg-surface text-[#065F46] shadow-xs"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            <Store className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Kitchens</span>
          </button>
        </div>

        <Link
          href="/ojon"
          className="tnum inline-flex min-h-[44px] items-center rounded-full border border-[rgba(17,24,21,0.08)] bg-surface px-3.5 py-2 text-xs font-semibold text-ink-secondary transition-colors hover:border-emerald-brand/40 hover:text-ink"
        >
          {profile.weightKg} kg · {targets.goalMeta.shortLabel}
        </Link>
      </div>

      {/* View A: Picture-First 2-col Mobile / 4-col Desktop Dish Grid */}
      {viewMode === "dishes" ? (
        <section
          aria-label="Homemade Dish Photo Feed"
          data-testid="khao-dishes-grid"
          className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
        >
          {filteredDishes.map((dish, idx) => (
            <Link
              key={dish.id}
              href={`/kitchen/${dish.kitchen_slug}#menu-${dish.id}`}
              prefetch={false}
              data-testid={`dish-card-${dish.kitchen_slug}`}
              className="group flex flex-col overflow-hidden rounded-[22px] border border-[rgba(17,24,21,0.08)] bg-surface transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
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
                    <Flame className="h-3 w-3 text-terracotta" aria-hidden="true" />
                    <span>{dish.calories_est} kcal</span>
                  </span>
                ) : null}

                <span className="tnum absolute bottom-2.5 right-2.5 rounded-full bg-ink/85 px-2.5 py-1 text-xs font-extrabold text-surface backdrop-blur-xs">
                  ৳{dish.price_bdt}
                </span>
              </div>

              <div className="flex flex-1 flex-col justify-between gap-1.5 p-3">
                <div>
                  <h2 className="line-clamp-2 font-display text-sm font-bold leading-snug text-ink">
                    {dish.name}
                  </h2>
                  <p className="mt-0.5 truncate text-[11px] font-semibold text-[#065F46]">
                    {dish.kitchen_name}
                  </p>
                </div>

                {dish.protein_g_est !== null ? (
                  <p className="tnum text-[11px] font-semibold text-ink-muted">
                    {dish.protein_g_est}g protein · Direct order
                  </p>
                ) : null}
              </div>
            </Link>
          ))}

          {/* Clearly labeled Calorie Peek filler cards when < 8 kitchen dishes match */}
          {fillerPeeks.map((peek, idx) => (
            <Link
              key={`peek-${peek.foodId}`}
              href={`/calories?food=${encodeURIComponent(peek.foodId)}`}
              prefetch={false}
              data-testid={`calorie-peek-${peek.foodId}`}
              className="group flex flex-col overflow-hidden rounded-[22px] border border-[rgba(15,118,110,0.16)] bg-surface transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
            >
              <div className="relative aspect-square w-full overflow-hidden bg-subtle">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={peek.imageUrl}
                  alt={peek.title}
                  width={540}
                  height={540}
                  loading={filteredDishes.length + idx < 4 ? "eager" : "lazy"}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full border border-[rgba(15,118,110,0.22)] bg-mint-soft/95 px-2.5 py-1 text-[10px] font-extrabold text-[#065F46]">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  <span>Calorie Peek</span>
                </span>

                <span className="tnum surface-glass absolute bottom-2.5 left-2.5 rounded-full px-2.5 py-1 text-[11px] font-bold text-ink">
                  {peek.kcal} kcal · {peek.proteinG}g P
                </span>
              </div>

              <div className="flex flex-1 flex-col justify-between gap-1 p-3">
                <div>
                  <h2 className="line-clamp-2 font-display text-sm font-bold leading-snug text-ink">
                    {peek.title}
                  </h2>
                  <p
                    lang="bn"
                    className="mt-0.5 line-clamp-1 bangla-safe text-[11px] text-ink-secondary"
                  >
                    {peek.subtitleBn}
                  </p>
                </div>
                <p className="text-[11px] font-bold text-emerald-brand">
                  Tap to log in Calorie →
                </p>
              </div>
            </Link>
          ))}
        </section>
      ) : (
        <div className="mt-2 -mx-4 sm:-mx-6">
          <KitchenExplorer initialKitchens={initialKitchens} areas={areas} />
        </div>
      )}
    </div>
  );
}
