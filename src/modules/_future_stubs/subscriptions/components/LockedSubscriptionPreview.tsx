/**
 * Interactive Phase 2 Locked Preview for `/subscriptions` — Consumer Weekly (7d) &
 * Monthly (30d) Meal Subscriptions with Customizing/Skipping Calendar Dates.
 *
 * Strictly locked behind `UPCOMING_FEATURE_FLAGS.customSubscriptions` (`false` in MVP)
 * and guides users back to `/` and `/kitchen/sample-fit-tiffin-mirpur` to order a Demo Box
 * via WhatsApp today (`AGENTS.md` §1.1, §3, §5).
 */
"use client";

import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Lock,
  MessageCircle,
  PauseCircle,
  RotateCcw,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import type {
  SubscriptionMealSlot,
  SubscriptionPlanType,
} from "@/lib/supabase/types";
import { buildCustomDateSubscriptionPlan } from "@/modules/_future_stubs/subscriptions/calculator";

const SAMPLE_START_DATE = "2027-01-03";
const SAMPLE_PRICE_PER_MEAL_BDT = 155;

const WEEKDAY_OPTIONS: ReadonlyArray<{ readonly value: number; readonly label: string }> = [
  { value: 0, label: "Sun" },
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
];

const MEAL_SLOT_OPTIONS: ReadonlyArray<{
  readonly value: SubscriptionMealSlot;
  readonly label: string;
  readonly subLabel: string;
}> = [
  { value: "lunch", label: "Lunch Only", subLabel: "1 meal/day" },
  { value: "dinner", label: "Dinner Only", subLabel: "1 meal/day" },
  { value: "both", label: "Lunch + Dinner", subLabel: "2 meals/day" },
];

/**
 * Interactive Phase 2 Locked Custom-Date Meal Subscription Preview rendered at `/subscriptions`.
 */
export function LockedSubscriptionPreview() {
  const [planType, setPlanType] = useState<SubscriptionPlanType>("weekly");
  const [mealSlot, setMealSlot] = useState<SubscriptionMealSlot>("lunch");
  // Dhaka office/university workweek default: Sunday through Thursday.
  const [selectedWeekdays, setSelectedWeekdays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [skippedDates, setSkippedDates] = useState<string[]>(["2027-01-06"]);

  const plan = useMemo(
    () =>
      buildCustomDateSubscriptionPlan({
        planType,
        startDate: SAMPLE_START_DATE,
        selectedWeekdays,
        skippedDates,
        mealSlot,
        pricePerMealBdt: SAMPLE_PRICE_PER_MEAL_BDT,
      }),
    [planType, selectedWeekdays, skippedDates, mealSlot]
  );

  function toggleWeekday(day: number) {
    setSelectedWeekdays((prev) => {
      if (prev.includes(day)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== day);
      }
      return [...prev, day].sort((a, b) => a - b);
    });
  }

  function toggleCalendarDate(isoDate: string, isWeekdaySelected: boolean) {
    if (!isWeekdaySelected) return;
    setSkippedDates((prev) =>
      prev.includes(isoDate)
        ? prev.filter((item) => item !== isoDate)
        : [...prev, isoDate]
    );
  }

  return (
    <main
      id="main-content"
      className="min-h-dvh bg-canvas text-ink"
      style={{ backgroundImage: "var(--grad-hero-mesh)" }}
    >
      <div className="mx-auto w-full max-w-6xl px-4 pb-16 pt-5 sm:px-6 sm:pt-8">
        {/* Top Bar (>= 44px touch target) */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[rgba(17,24,21,0.1)] bg-surface/90 px-4 text-sm font-semibold text-ink-secondary transition-colors hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Back to Dhaka Kitchens</span>
          </Link>

          <span className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[rgba(234,88,12,0.28)] bg-apricot-soft px-3.5 py-1 text-xs font-bold text-[#9A3412]">
            <Lock className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            <span>Upcoming · Phase 2 (Locked in MVP)</span>
          </span>
        </div>

        {/* Hero Header + Active Phase 1 WhatsApp Demo Card */}
        <header className="rounded-[28px] border border-[rgba(17,24,21,0.08)] bg-surface p-6 shadow-[0_8px_32px_rgba(17,24,21,0.04)] sm:p-8">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7">
              <p className="inline-flex items-center gap-2 rounded-full border border-[rgba(15,118,110,0.2)] bg-mint-soft px-3.5 py-1 text-xs font-semibold text-[#065F46]">
                <CalendarDays
                  className="h-3.5 w-3.5 text-emerald-brand"
                  aria-hidden="true"
                />
                <span>Custom-Date Tiffin Calendar Preview</span>
              </p>

              <h1 className="mt-3 font-display text-3xl font-extrabold leading-[1.12] tracking-tight text-ink sm:text-4xl">
                Weekly &amp; monthly plans with{" "}
                <span className="text-ojon-gradient">custom skip dates</span>
              </h1>

              <p className="mt-3 bangla-safe text-sm leading-relaxed text-ink-secondary sm:text-base">
                Office off-day, varsity break, ba home-dinner thakle shei date
                gulo 1-tap-e pause ba skip korun — shudhu jei din meal lagbe
                tar direct kitchen bill dekhun. Automated saving Phase 2-te
                unlock hobe.
              </p>
            </div>

            {/* Mandatory Phase 1 Action Card */}
            <aside className="rounded-[22px] border border-[rgba(234,88,12,0.22)] bg-apricot-soft/75 p-5 lg:col-span-5">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[#9A3412]">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Upcoming · Phase 2 Locked — Order Demo via WhatsApp Today</span>
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[#7C2D12]">
                Online subscription booking is locked in Phase 1. Pick a kitchen,
                try their discounted First-Time Demo Box, and arrange weekly/monthly
                dates directly on WhatsApp.
              </p>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <Link
                  href="/kitchen/sample-fit-tiffin-mirpur"
                  style={{ backgroundImage: "var(--grad-vitality)" }}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-surface transition-opacity hover:opacity-95"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Order Demo Box</span>
                </Link>
                <Link
                  href="/"
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[rgba(17,24,21,0.12)] bg-surface px-4 py-2 text-xs font-semibold text-ink hover:bg-subtle"
                >
                  <span>Browse Kitchens</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </aside>
          </div>
        </header>

        {/* Interactive Schedule Configurator + Live Summary */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left: Interactive Calendar Customizer */}
          <section
            aria-label="Custom date subscription builder"
            className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6 lg:col-span-8"
          >
            {/* 1. Plan Window Toggle */}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-ink">
                  1. Choose Plan Duration &amp; Meal Slot
                </h2>
                <p className="text-xs text-ink-secondary">
                  Interactive preview using ৳{SAMPLE_PRICE_PER_MEAL_BDT}/meal sample rate.
                </p>
              </div>

              <div
                role="group"
                aria-label="Plan duration"
                className="inline-flex rounded-full border border-[rgba(17,24,21,0.1)] bg-canvas p-1"
              >
                <button
                  type="button"
                  onClick={() => setPlanType("weekly")}
                  className={`min-h-[44px] rounded-full px-4 text-xs font-bold transition-colors touch-manipulation ${
                    planType === "weekly"
                      ? "bg-emerald-brand text-surface"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  Weekly (7 Days)
                </button>
                <button
                  type="button"
                  onClick={() => setPlanType("monthly")}
                  className={`min-h-[44px] rounded-full px-4 text-xs font-bold transition-colors touch-manipulation ${
                    planType === "monthly"
                      ? "bg-emerald-brand text-surface"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  Monthly (30 Days)
                </button>
              </div>
            </div>

            {/* Meal Slot Pills */}
            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {MEAL_SLOT_OPTIONS.map((option) => {
                const selected = mealSlot === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setMealSlot(option.value)}
                    className={`flex min-h-[48px] items-center justify-between rounded-2xl border px-4 py-2.5 text-left transition-colors touch-manipulation ${
                      selected
                        ? "border-emerald-brand bg-mint-soft text-[#065F46]"
                        : "border-[rgba(17,24,21,0.08)] bg-canvas text-ink-secondary hover:bg-subtle"
                    }`}
                  >
                    <span className="text-sm font-bold">{option.label}</span>
                    <span className="tnum text-xs font-semibold">
                      {option.subLabel}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 2. Recurring Weekdays */}
            <div className="mt-6 border-t border-[rgba(17,24,21,0.08)] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-ink">
                  2. Active Dhaka Weekdays
                </h2>
                <span className="text-xs text-ink-secondary">
                  Default: Sun–Thu Dhaka workweek
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {WEEKDAY_OPTIONS.map((day) => {
                  const active = selectedWeekdays.includes(day.value);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      onClick={() => toggleWeekday(day.value)}
                      className={`inline-flex min-h-[44px] min-w-[52px] items-center justify-center rounded-full border px-3.5 text-xs font-bold transition-colors touch-manipulation ${
                        active
                          ? "border-emerald-brand bg-mint-soft text-[#065F46]"
                          : "border-[rgba(17,24,21,0.1)] bg-canvas text-ink-secondary hover:bg-subtle"
                      }`}
                    >
                      {day.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Tappable Calendar Date Chips (>= 44px touch targets) */}
            <div className="mt-6 border-t border-[rgba(17,24,21,0.08)] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-ink">
                    3. Tap Specific Dates to Skip or Pause
                  </h2>
                  <p className="text-xs text-ink-secondary">
                    Green = delivery scheduled · Terracotta = skipped date · Grey
                    = off-weekday
                  </p>
                </div>

                {skippedDates.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setSkippedDates([])}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[rgba(17,24,21,0.1)] bg-canvas px-3.5 text-xs font-semibold text-ink-secondary hover:bg-subtle hover:text-ink"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reset skipped</span>
                  </button>
                ) : null}
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-7">
                {plan.calendarDays.map((day) => {
                  const isDisabled = !day.isWeekdaySelected;
                  return (
                    <button
                      key={day.date}
                      type="button"
                      disabled={isDisabled}
                      onClick={() =>
                        toggleCalendarDate(day.date, day.isWeekdaySelected)
                      }
                      aria-pressed={day.isActiveDelivery}
                      className={`flex min-h-[56px] min-w-[44px] flex-col items-center justify-center rounded-2xl border px-2 py-2 text-center transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                        isDisabled
                          ? "cursor-not-allowed border-[rgba(17,24,21,0.06)] bg-subtle/60 text-ink-muted"
                          : day.isSkipped
                            ? "border-[rgba(234,88,12,0.35)] bg-apricot-soft text-[#9A3412]"
                            : "border-[rgba(15,118,110,0.28)] bg-mint-soft text-[#065F46] hover:border-emerald-brand"
                      }`}
                    >
                      <span className="text-[11px] font-semibold">
                        {day.dayLabel}
                      </span>
                      <span className="tnum text-xs font-bold">
                        {day.shortDateLabel}
                      </span>
                      <span className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-bold">
                        {isDisabled ? (
                          "Off"
                        ) : day.isSkipped ? (
                          <>
                            <PauseCircle className="h-3 w-3" aria-hidden="true" />
                            <span>Skip</span>
                          </>
                        ) : (
                          <>
                            <Check className="h-3 w-3" aria-hidden="true" />
                            <span className="tnum">{day.mealsCount}x</span>
                          </>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Right: Live Direct-to-Kitchen Summary Card */}
          <aside
            aria-label="Subscription cost summary"
            className="space-y-4 rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6 lg:sticky lg:top-24 lg:col-span-4"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-emerald-brand">
                {plan.planType === "weekly" ? "7-Day Schedule" : "30-Day Schedule"}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-apricot-soft px-2.5 py-0.5 text-[11px] font-bold text-[#9A3412]">
                <Lock className="h-3 w-3" aria-hidden="true" />
                Phase 2 Preview
              </span>
            </div>

            <div>
              <p className="text-xs font-medium text-ink-secondary">
                Estimated Direct-to-Kitchen Total
              </p>
              <p className="tnum mt-1 font-display text-3xl font-extrabold tracking-tight text-ink">
                ৳{plan.estimatedTotalBdt.toLocaleString("en-US")}
              </p>
              <p className="tnum mt-0.5 text-xs text-ink-secondary">
                {plan.startDate} to {plan.endDate} · ৳{plan.pricePerMealBdt}/meal
              </p>
            </div>

            <dl className="space-y-2.5 border-y border-[rgba(17,24,21,0.08)] py-4 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-ink-secondary">Active delivery days</dt>
                <dd className="tnum font-bold text-ink">
                  {plan.totalActiveDays} days
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-ink-secondary">Skipped / paused dates</dt>
                <dd className="tnum font-bold text-terracotta">
                  {plan.totalSkippedCount}{" "}
                  {plan.totalSkippedCount === 1 ? "date" : "dates"}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-ink-secondary">Total meal boxes</dt>
                <dd className="tnum font-bold text-emerald-brand">
                  {plan.totalMeals} meals
                </dd>
              </div>
            </dl>

            <button
              type="button"
              disabled
              aria-disabled="true"
              className="inline-flex min-h-[44px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-full border border-[rgba(234,88,12,0.28)] bg-apricot-soft px-4 py-2.5 text-sm font-bold text-[#9A3412]"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              <span>Save Custom Plan (Locked · Phase 2)</span>
            </button>

            <Link
              href="/kitchen/sample-fit-tiffin-mirpur"
              style={{ backgroundImage: "var(--grad-vitality)" }}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold text-surface transition-opacity hover:opacity-95"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              <span>Order Demo via WhatsApp Today</span>
            </Link>

            <DisclaimerBanner variant="compact" />
          </aside>
        </div>
      </div>
    </main>
  );
}
