/**
 * Interactive "Apnar Ojon Koto?" zero-login weight dial and instant macro matcher.
 * Implements Story 1.1 (docs/02-PRD.md) and the Organic Alabaster tactile dial spec
 * from docs/01-BRANDING-DESIGN.md (§2.2, §5.1, §5.2, §6).
 */
"use client";

import { AnimatePresence, m, useMotionValue, useSpring, useTransform } from "framer-motion";
import { Calendar, ChevronDown, MapPin, Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef } from "react";

import { MacroRing } from "@/components/MacroRing";
import { trackEvent } from "@/lib/analytics";
import { EASE_OUT_APPLE, SPRING_SNAPPY } from "@/lib/motion";
import type { OjonGoalType } from "@/lib/supabase/types";
import {
  DEFAULT_AREA_SLUG,
  DHAKA_AREAS,
  FEATURED_AREA_SLUGS,
  MAX_WEIGHT_KG,
  MIN_WEIGHT_KG,
  OJON_GOALS,
  clampWeightKg,
  toMacroRingProps,
  type WeightZoneTone,
} from "../calculations";
import { useOjonProfile } from "../store";

const REACTION_VARIANTS = {
  initial: { opacity: 0, y: 8 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.22, ease: EASE_OUT_APPLE },
  },
  exit: {
    opacity: 0,
    y: -8,
    transition: { duration: 0.16, ease: EASE_OUT_APPLE },
  },
};

const ZONE_TONE_CLASSES: Record<WeightZoneTone, string> = {
  mint: "border-[rgba(15,118,110,0.18)] bg-mint-soft text-[#065F46]",
  emerald: "border-[rgba(15,118,110,0.18)] bg-mint-soft text-[#065F46]",
  terracotta: "border-[rgba(234,88,12,0.20)] bg-apricot-soft text-[#9A3412]",
  amber: "border-[rgba(234,88,12,0.22)] bg-apricot-soft text-[#9A3412]",
};

// Precompute static ruler tick metadata once at module load (every 1 kg from 38 to 130 kg).
const RULER_TICKS = Array.from(
  { length: MAX_WEIGHT_KG - MIN_WEIGHT_KG + 1 },
  (_, index) => {
    const kg = MIN_WEIGHT_KG + index;
    return {
      kg,
      isMajor: kg % 10 === 0,
      isMid: kg % 5 === 0 && kg % 10 !== 0,
    };
  }
);

const RULER_SCALE_LABELS = [
  { kg: 60, label: "60" },
  { kg: 80, label: "80" },
  { kg: 100, label: "100" },
  { kg: 120, label: "120" },
] as const;

const FEATURED_AREAS = FEATURED_AREA_SLUGS.map((slug) =>
  DHAKA_AREAS.find((area) => area.slug === slug)
).filter((area): area is NonNullable<typeof area> => Boolean(area));

function toDialProgress(weightKg: number): number {
  return (clampWeightKg(weightKg) - MIN_WEIGHT_KG) / (MAX_WEIGHT_KG - MIN_WEIGHT_KG);
}

/**
 * Triggers subtle 6ms tactile vibration on supported Android devices when crossing kg steps.
 */
function triggerHapticTick(): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") {
    return;
  }
  try {
    navigator.vibrate(6);
  } catch {
    // Ignore WebViews that block Vibration API without user gesture.
  }
}

export interface OjonHeroDialProps {
  /** Optional smooth-scroll callback or CTA target for downstream kitchen directory integration (T-07). */
  onExploreKitchens?: () => void;
  /** Optional extra wrapper classes. */
  className?: string;
}

/**
 * Full-bleed daylight mesh hero section featuring the interactive weight ruler dial,
 * 6-zone Banglish reactions, Goal & Dhaka Area selectors, and live MacroRing readout.
 */
export function OjonHeroDial({
  onExploreKitchens,
  className = "",
}: OjonHeroDialProps) {
  const { profile, targets, setWeightKg, setGoal, setAreaSlug } = useOjonProfile();

  const dialAnalyticsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastVibratedKgRef = useRef<number>(profile.weightKg);
  const areaSelectRef = useRef<HTMLSelectElement | null>(null);

  // Drive ruler progress fill & thumb transform via MotionValues for 60fps Android dragging.
  const progressMv = useMotionValue(toDialProgress(profile.weightKg));
  const smoothProgress = useSpring(progressMv, SPRING_SNAPPY);
  const thumbOffsetX = useTransform(smoothProgress, (ratio) => `${ratio * 100}%`);

  useEffect(() => {
    progressMv.set(toDialProgress(profile.weightKg));
  }, [profile.weightKg, progressMv]);

  useEffect(() => {
    return () => {
      if (dialAnalyticsTimerRef.current) {
        clearTimeout(dialAnalyticsTimerRef.current);
      }
    };
  }, []);

  const scheduleSliderAnalytics = useCallback(
    (weightKg: number, goalType: OjonGoalType, areaSlug: string) => {
      if (dialAnalyticsTimerRef.current) {
        clearTimeout(dialAnalyticsTimerRef.current);
      }
      // Debounce slider drag telemetry so dragging 38->130 emits 1 clean funnel event.
      dialAnalyticsTimerRef.current = setTimeout(() => {
        trackEvent("ojon_dial_interacted", {
          weight_kg: weightKg,
          goal_type: goalType,
          area_slug: areaSlug,
        });
      }, 350);
    },
    []
  );

  const handleWeightUpdate = useCallback(
    (nextRawWeight: number, immediateAnalytics = false) => {
      const nextWeight = clampWeightKg(nextRawWeight);
      progressMv.set(toDialProgress(nextWeight));

      if (nextWeight !== lastVibratedKgRef.current) {
        lastVibratedKgRef.current = nextWeight;
        triggerHapticTick();
      }

      setWeightKg(nextWeight);

      if (immediateAnalytics) {
        if (dialAnalyticsTimerRef.current) {
          clearTimeout(dialAnalyticsTimerRef.current);
        }
        trackEvent("ojon_dial_interacted", {
          weight_kg: nextWeight,
          goal_type: profile.goal,
          area_slug: profile.areaSlug,
        });
      } else {
        scheduleSliderAnalytics(nextWeight, profile.goal, profile.areaSlug);
      }
    },
    [
      profile.areaSlug,
      profile.goal,
      progressMv,
      scheduleSliderAnalytics,
      setWeightKg,
    ]
  );

  const handleGoalSelect = useCallback(
    (nextGoal: OjonGoalType) => {
      setGoal(nextGoal);
      trackEvent("ojon_dial_interacted", {
        weight_kg: profile.weightKg,
        goal_type: nextGoal,
        area_slug: profile.areaSlug,
      });
    },
    [profile.areaSlug, profile.weightKg, setGoal]
  );

  const handleAreaSelect = useCallback(
    (nextAreaSlug: string) => {
      setAreaSlug(nextAreaSlug);
      trackEvent("ojon_dial_interacted", {
        weight_kg: profile.weightKg,
        goal_type: profile.goal,
        area_slug: nextAreaSlug,
      });
    },
    [profile.goal, profile.weightKg, setAreaSlug]
  );

  const macroRingProps = useMemo(
    () => toMacroRingProps(targets, { previewOneMeal: true }),
    [targets]
  );

  const numberFormatter = useMemo(() => new Intl.NumberFormat("en-US"), []);

  const handleJumpToAreaSelector = useCallback(() => {
    const selectEl = areaSelectRef.current;
    if (!selectEl) return;
    selectEl.scrollIntoView({ behavior: "smooth", block: "center" });
    selectEl.focus({ preventScroll: true });
  }, []);

  return (
    <section
      aria-labelledby="ojon-hero-heading"
      className={`relative overflow-hidden border-b border-[rgba(17,24,21,0.08)] bg-canvas ${className}`}
      style={{ backgroundImage: "var(--grad-hero-mesh)" }}
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 pb-8 pt-4 sm:px-6 sm:pb-10 sm:pt-6">
        {/* Sleek mobile-only brand bar so HealthyKhai leads on 390px viewports where TopNav is hidden */}
        <div className="flex items-center justify-between gap-3 md:hidden">
          <div className="flex min-w-0 items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/healthykhai-logo-horizontal.png"
              alt="HealthyKhai"
              width={131}
              height={28}
              className="h-7 w-auto object-contain"
            />
          </div>

          <button
            type="button"
            onClick={handleJumpToAreaSelector}
            aria-label={`Selected Dhaka area: ${targets.area ? targets.area.nameEn : "All Dhaka"}. Tap to change area`}
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center gap-1.5 rounded-full border border-[rgba(15,118,110,0.22)] bg-mint-soft px-3.5 py-2 text-xs font-bold text-[#065F46] transition-colors duration-150 hover:bg-emerald-brand hover:text-surface touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span className="max-w-[120px] truncate">
              {targets.area ? targets.area.nameEn : "All Dhaka"}
            </span>
          </button>
        </div>

        {/* New Year Jan 1, 2027 urgency banner — exact copy from docs/01-BRANDING-DESIGN.md (§2.2 #20) */}
        <div
          role="note"
          aria-label="January 1 launch urgency notice"
          className="flex items-start gap-2.5 rounded-2xl border border-[rgba(234,88,12,0.18)] bg-apricot-soft px-3.5 py-2.5 sm:items-center"
        >
          <Calendar
            className="mt-0.5 h-4 w-4 shrink-0 text-[#9A3412] sm:mt-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <p className="bangla-safe text-xs font-semibold text-[#9A3412] sm:text-sm">
            Pore korbo bole 2026 shesh. Ajk 1-ta demo box try korun — Jan 1
            theke nearest kitchen lock korun.
          </p>
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
          {/* Left column: Interactive Weight Dial, Banglish Zone, Goal & Dhaka Area controls */}
          <div className="rounded-3xl border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-7 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="bangla-safe inline-flex items-center gap-1.5 rounded-full border border-[rgba(15,118,110,0.18)] bg-mint-soft px-3 py-1 font-display text-xs font-bold tracking-tight text-[#065F46]">
                <span>Ojon</span>
                <span lang="bn">ওজন</span>
                <span aria-hidden="true">·</span>
                <span>Dhaka Meal Match</span>
              </p>
              <span className="rounded-full border border-[rgba(17,24,21,0.08)] bg-subtle px-3 py-1 text-xs font-semibold text-ink-secondary">
                Zero login · 0% commission
              </span>
            </div>

            <h1
              id="ojon-hero-heading"
              className="mt-2.5 font-display text-[34px] font-extrabold leading-[1.08] tracking-[-0.03em] text-ojon-gradient sm:text-5xl"
            >
              Apnar ojon koto?
            </h1>
            <p className="mt-2.5 max-w-xl bangla-safe text-base leading-relaxed text-ink-secondary">
              Slider-ta ghurayen — 10 second-e apnar Dhaka area-r best homemade
              healthy kitchen ber kore dichi.
            </p>

            {/* Giant tabular-nums kg readout + +/- tactile step buttons */}
            <div className="mt-5 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => handleWeightUpdate(profile.weightKg - 1, true)}
                disabled={profile.weightKg <= MIN_WEIGHT_KG}
                aria-label="Decrease weight by 1 kg"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[rgba(17,24,21,0.08)] bg-subtle text-ink transition-colors duration-150 hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-40 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                <Minus className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </button>

              <div className="flex min-w-0 flex-1 flex-col items-center text-center">
                <div className="flex w-full items-baseline justify-center gap-1.5">
                  <output
                    htmlFor="ojon-weight-slider"
                    data-testid="ojon-weight-readout"
                    className="tnum w-[3.1ch] text-center font-display text-[56px] font-extrabold leading-none tracking-[-0.04em] text-ojon-gradient sm:text-[72px]"
                  >
                    {profile.weightKg}
                  </output>
                  <span className="font-display text-xl font-bold text-ink-secondary sm:text-2xl">
                    kg
                  </span>
                </div>
                <span
                  key={targets.zone.id}
                  className="tnum mt-1 w-full text-center text-xs font-semibold text-ink-muted"
                >
                  {targets.zone.rangeLabel} · {targets.zone.badge}
                </span>
              </div>

              <button
                type="button"
                onClick={() => handleWeightUpdate(profile.weightKg + 1, true)}
                disabled={profile.weightKg >= MAX_WEIGHT_KG}
                aria-label="Increase weight by 1 kg"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[rgba(17,24,21,0.08)] bg-subtle text-ink transition-colors duration-150 hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-40 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                <Plus className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            {/* Tactile ruler slider (38–130 kg) with GPU scaleX fill & translateX thumb */}
            <div className="mt-4">
              <label htmlFor="ojon-weight-slider" className="sr-only">
                Apnar ojon (weight in kg from 38 to 130)
              </label>

              <div className="relative flex min-h-[56px] w-full items-center">
                {/* Visual ruler track + ticks */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none relative h-11 w-full overflow-hidden rounded-2xl border border-[rgba(17,24,21,0.08)] bg-subtle"
                >
                  {/* GPU-composited progress wash (scaleX only, zero layout reflow) */}
                  <m.div
                    className="absolute inset-y-0 left-0 w-full origin-left bg-mint-soft"
                    style={{ scaleX: smoothProgress }}
                  />

                  {/* Subtle 1 kg / 5 kg / 10 kg vertical ruler tick marks */}
                  <div className="relative z-10 flex h-full w-full items-end justify-between px-[21px] pb-2">
                    {RULER_TICKS.map((tick) => (
                      <span
                        key={tick.kg}
                        className={
                          tick.isMajor
                            ? "h-4 w-[1.5px] rounded-full bg-ink/45"
                            : tick.isMid
                              ? "h-3 w-px rounded-full bg-ink/30"
                              : "h-1.5 w-px rounded-full bg-ink/15"
                        }
                      />
                    ))}
                  </div>
                </div>

                {/* Native accessible range input (keyboard + touch + screen reader) */}
                <input
                  id="ojon-weight-slider"
                  data-testid="ojon-weight-slider"
                  type="range"
                  min={MIN_WEIGHT_KG}
                  max={MAX_WEIGHT_KG}
                  step={1}
                  value={profile.weightKg}
                  aria-label="Apnar ojon (weight in kg)"
                  aria-valuemin={MIN_WEIGHT_KG}
                  aria-valuemax={MAX_WEIGHT_KG}
                  aria-valuenow={profile.weightKg}
                  aria-valuetext={`${profile.weightKg} kg — ${targets.zone.badge}`}
                  onChange={(event) =>
                    handleWeightUpdate(Number(event.currentTarget.value), false)
                  }
                  onPointerUp={(event) =>
                    handleWeightUpdate(Number(event.currentTarget.value), true)
                  }
                  onKeyUp={(event) =>
                    handleWeightUpdate(Number(event.currentTarget.value), true)
                  }
                  className="peer absolute inset-0 z-20 h-full w-full cursor-grab opacity-0 touch-pan-y active:cursor-grabbing"
                />

                {/* Visual 44x44px tactile dial thumb synced via pure translateX(%) */}
                <m.div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 right-[44px] z-10 flex items-center peer-focus-visible:[&>div]:ring-2 peer-focus-visible:[&>div]:ring-emerald-brand peer-focus-visible:[&>div]:ring-offset-2"
                  style={{ x: thumbOffsetX }}
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[rgba(15,118,110,0.28)] bg-surface shadow-[0_2px_10px_rgba(17,24,21,0.12)]">
                    <span className="h-4 w-1 rounded-full bg-emerald-brand" />
                  </div>
                </m.div>
              </div>

              {/* Scale reference anchors aligned linearly to exact 1 kg ruler ticks */}
              <div
                aria-hidden="true"
                className="tnum relative mt-1.5 h-4 text-[11px] font-semibold text-ink-muted"
              >
                <span className="absolute left-0 top-0">38 kg</span>
                <div className="relative mx-[22px] h-full">
                  {RULER_SCALE_LABELS.map((item) => (
                    <span
                      key={item.kg}
                      className="absolute top-0 -translate-x-1/2"
                      style={{ left: `${toDialProgress(item.kg) * 100}%` }}
                    >
                      {item.label}
                    </span>
                  ))}
                </div>
                <span className="absolute right-0 top-0">130 kg</span>
              </div>
            </div>

            {/* Live 6-zone Banglish reaction inside fixed-min-height container to guarantee CLS = 0 */}
            <div
              aria-live="polite"
              className="mt-4 flex min-h-[96px] items-center sm:min-h-[72px]"
            >
              <AnimatePresence mode="wait" initial={false}>
                <m.div
                  key={targets.zone.id}
                  data-testid="ojon-zone-reaction"
                  variants={REACTION_VARIANTS}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className={`w-full rounded-2xl border px-4 py-2.5 bangla-safe text-sm font-medium ${ZONE_TONE_CLASSES[targets.zone.tone]}`}
                >
                  {targets.zone.reaction}
                </m.div>
              </AnimatePresence>
            </div>

            {/* Goal Selector Pills (>= 44x44px hit targets, 8px spacing) */}
            <fieldset className="mt-5">
              <legend className="text-xs font-bold tracking-tight text-ink-secondary">
                1. Apnar goal select korun
              </legend>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {OJON_GOALS.map((goalOption) => {
                  const active = profile.goal === goalOption.id;
                  return (
                    <button
                      key={goalOption.id}
                      type="button"
                      aria-pressed={active}
                      data-testid={`goal-pill-${goalOption.id}`}
                      onClick={() => handleGoalSelect(goalOption.id)}
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-3.5 py-2 text-left text-sm font-semibold transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                        active
                          ? "border-emerald-brand bg-emerald-brand text-surface"
                          : "border-[rgba(17,24,21,0.08)] bg-canvas text-ink hover:bg-subtle"
                      }`}
                    >
                      {goalOption.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Dhaka Area Selector (>= 44px select + quick-tap neighborhood pills) */}
            <div className="mt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="ojon-area-select"
                  className="inline-flex items-center gap-1.5 text-xs font-bold tracking-tight text-ink-secondary"
                >
                  <MapPin
                    className="h-3.5 w-3.5 text-emerald-brand"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>2. Dhaka neighborhood choose korun</span>
                </label>
                <span className="text-xs font-medium text-ink-muted">
                  19 Dhaka areas covered
                </span>
              </div>

              <div className="relative mt-2">
                <select
                  ref={areaSelectRef}
                  id="ojon-area-select"
                  data-testid="ojon-area-select"
                  value={profile.areaSlug}
                  onChange={(event) => handleAreaSelect(event.currentTarget.value)}
                  className="min-h-[44px] w-full appearance-none rounded-2xl border border-[rgba(17,24,21,0.12)] bg-canvas pl-4 pr-10 text-sm font-semibold text-ink transition-colors duration-150 hover:border-[rgba(17,24,21,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                >
                  <option value={DEFAULT_AREA_SLUG}>
                    All Dhaka Areas (সারা ঢাকা)
                  </option>
                  {DHAKA_AREAS.map((area) => (
                    <option key={area.slug} value={area.slug}>
                      {area.nameEn} ({area.nameBn})
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </div>

              {/* 1-tap quick neighborhood pills for mobile thumb ergonomics */}
              <div
                aria-label="Popular Dhaka areas"
                className="mt-2.5 flex flex-wrap gap-2"
              >
                <button
                  type="button"
                  aria-pressed={profile.areaSlug === DEFAULT_AREA_SLUG}
                  onClick={() => handleAreaSelect(DEFAULT_AREA_SLUG)}
                    className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                      profile.areaSlug === DEFAULT_AREA_SLUG
                        ? "border-[rgba(15,118,110,0.24)] bg-mint-soft text-[#065F46]"
                        : "border-[rgba(17,24,21,0.08)] bg-subtle text-ink-secondary hover:text-ink"
                    }`}
                  >
                    All Dhaka
                  </button>
                  {FEATURED_AREAS.map((area) => {
                    const active = profile.areaSlug === area.slug;
                    return (
                      <button
                        key={area.slug}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleAreaSelect(area.slug)}
                        className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                          active
                            ? "border-[rgba(15,118,110,0.24)] bg-mint-soft text-[#065F46]"
                            : "border-[rgba(17,24,21,0.08)] bg-subtle text-ink-secondary hover:text-ink"
                        }`}
                      >
                        {area.nameEn}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

          {/* Right column: Instant Daily Targets */}
          <div className="flex flex-col gap-4 lg:col-span-5">
            <div className="rounded-3xl border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-display text-lg font-bold tracking-tight text-ink">
                  Apnar Daily Target
                </h2>
                <span className="tnum rounded-full bg-mint-soft px-2.5 py-1 text-xs font-semibold text-[#065F46]">
                  {targets.budgetLabel}
                </span>
              </div>
              <p className="mt-1 text-sm text-ink-secondary">
                {targets.goalMeta.label} ·{" "}
                {targets.area ? targets.area.nameEn : "All Dhaka"}
              </p>

              {/* Clean typographic hairline divider strip — avoids 3-card icon-box AI slop */}
              <dl className="mt-4 grid grid-cols-3 divide-x divide-[rgba(17,24,21,0.08)] border-y border-[rgba(17,24,21,0.08)] py-3">
                <div className="pr-3">
                  <dt className="text-xs font-medium text-ink-muted">
                    Calories
                  </dt>
                  <dd
                    data-testid="ojon-kcal-target"
                    className="tnum mt-0.5 font-display text-xl font-extrabold text-ink sm:text-2xl"
                  >
                    {numberFormatter.format(targets.kcalTarget)}
                    <span className="ml-0.5 text-xs font-semibold text-ink-muted">
                      kcal
                    </span>
                  </dd>
                </div>

                <div className="px-3">
                  <dt className="text-xs font-medium text-ink-muted">
                    Protein
                  </dt>
                  <dd
                    data-testid="ojon-protein-target"
                    className="tnum mt-0.5 font-display text-xl font-extrabold text-emerald-brand sm:text-2xl"
                  >
                    {targets.proteinTargetG}g
                  </dd>
                </div>

                <div className="pl-3">
                  <dt className="text-xs font-medium text-ink-muted">
                    Carbs / Fat
                  </dt>
                  <dd className="tnum mt-0.5 whitespace-nowrap font-display text-sm font-bold text-ink sm:text-lg">
                    {targets.carbsTargetG}g{" "}
                    <span className="text-xs font-medium text-ink-muted">
                      / {targets.fatTargetG}g
                    </span>
                  </dd>
                </div>
              </dl>

              <p className="mt-3 bangla-safe text-xs text-ink-muted">
                Mifflin-St Jeor baseline ({targets.weightKg} kg) — saved
                automatically on this device.
              </p>

              {onExploreKitchens ? (
                <button
                  type="button"
                  onClick={onExploreKitchens}
                  className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-semibold text-surface transition-colors duration-150 hover:bg-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                >
                  Match Kitchens in {targets.area ? targets.area.nameEn : "Dhaka"}
                </button>
              ) : null}
            </div>

            <div className="rounded-3xl border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6">
              <p className="font-display text-sm font-bold tracking-tight text-ink">
                1 HealthyKhai Demo Box Match
              </p>
              <p className="mt-1 bangla-safe text-sm text-ink-secondary">
                Ekta typical {targets.goalMeta.shortLabel.toLowerCase()} lunch box gives{" "}
                <span className="tnum font-semibold text-ink">
                  {targets.sampleMealKcal} kcal
                </span>{" "}
                and{" "}
                <span className="tnum font-semibold text-emerald-brand">
                  {targets.sampleMealProteinG}g protein
                </span>{" "}
                — zero restaurant oil markup.
              </p>
            </div>
          </div>

          {/* Full-width MacroRing row below dial+target so 2x2 legend cards never truncate on desktop */}
          <div className="lg:col-span-12">
            <MacroRing {...macroRingProps} />
          </div>
        </div>
      </div>
    </section>
  );
}
