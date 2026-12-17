/**
 * Pure deterministic Phase 2 calculator for consumer weekly (7d) and monthly (30d)
 * meal subscriptions with custom delivery weekdays, skipped/paused dates, per-slot meal
 * counts, and direct-to-kitchen BDT totals.
 *
 * Implements Phase 2 Custom Subscriptions domain logic (locked behind `customSubscriptions`
 * flag in MVP) per AGENTS.md (§1.1, §1.3, §5).
 */
import type {
  SubscriptionMealSlot,
  SubscriptionPlanType,
} from "@/lib/supabase/types";

export interface BuildCustomDateSubscriptionInput {
  readonly planType: SubscriptionPlanType;
  /** Inclusive ISO start date (`YYYY-MM-DD`). */
  readonly startDate: string;
  /** Selected JS weekdays (`0 = Sun` through `6 = Sat`). */
  readonly selectedWeekdays: readonly number[];
  /** Specific `YYYY-MM-DD` dates paused or skipped by the consumer. */
  readonly skippedDates: readonly string[];
  readonly mealSlot: SubscriptionMealSlot;
  readonly pricePerMealBdt: number;
}

export interface SubscriptionCalendarDay {
  readonly date: string;
  readonly weekday: number;
  readonly dayLabel: string;
  readonly shortDateLabel: string;
  readonly isWeekdaySelected: boolean;
  readonly isSkipped: boolean;
  readonly isActiveDelivery: boolean;
  readonly mealsCount: number;
  readonly costBdt: number;
}

export interface CustomDateSubscriptionPlanResult {
  readonly planType: SubscriptionPlanType;
  readonly mealSlot: SubscriptionMealSlot;
  readonly startDate: string;
  readonly endDate: string;
  readonly totalWindowDays: number;
  readonly mealsPerActiveDay: 1 | 2;
  readonly calendarDays: readonly SubscriptionCalendarDay[];
  readonly customDates: readonly string[];
  readonly skippedDates: readonly string[];
  readonly totalActiveDays: number;
  readonly totalSkippedCount: number;
  readonly totalMeals: number;
  readonly pricePerMealBdt: number;
  readonly estimatedTotalBdt: number;
  readonly directPaymentNote: string;
}

const WEEKDAY_SHORT_LABELS = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

const MONTH_SHORT_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * Parses `YYYY-MM-DD` strictly at UTC midnight so SSR and client calendar grids
 * never shift dates across Dhaka (`Asia/Dhaka`) and UTC boundaries.
 */
function parseIsoDateUtc(isoDate: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) {
    throw new Error(`Invalid ISO date "${isoDate}". Expected YYYY-MM-DD.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new Error(`Calendar date "${isoDate}" does not exist.`);
  }
  return parsed;
}

function formatUtcIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Builds a deterministic weekly (7-day) or monthly (30-day) custom delivery calendar
 * with skipped/paused date exclusions and direct-to-kitchen BDT pricing.
 *
 * @param input - Plan window, start date, selected weekdays, skipped dates, slot, and BDT meal rate.
 * @returns Full calendar breakdown, active custom delivery dates, skipped count, and BDT total.
 */
export function buildCustomDateSubscriptionPlan(
  input: BuildCustomDateSubscriptionInput
): CustomDateSubscriptionPlanResult {
  const startUtc = parseIsoDateUtc(input.startDate);
  const totalWindowDays = input.planType === "weekly" ? 7 : 30;
  const mealsPerActiveDay: 1 | 2 = input.mealSlot === "both" ? 2 : 1;
  const safePricePerMeal = Math.max(0, Math.round(input.pricePerMealBdt));

  const selectedWeekdaySet = new Set(
    input.selectedWeekdays.filter((day) => day >= 0 && day <= 6)
  );
  const skippedDateSet = new Set(input.skippedDates.map((d) => d.trim()));

  const calendarDays: SubscriptionCalendarDay[] = [];
  const customDates: string[] = [];
  const normalizedSkippedInWindow: string[] = [];

  for (let offset = 0; offset < totalWindowDays; offset += 1) {
    const dayDate = new Date(
      Date.UTC(
        startUtc.getUTCFullYear(),
        startUtc.getUTCMonth(),
        startUtc.getUTCDate() + offset
      )
    );
    const iso = formatUtcIsoDate(dayDate);
    const weekday = dayDate.getUTCDay();
    const dayLabel = WEEKDAY_SHORT_LABELS[weekday] ?? "Day";
    const monthLabel = MONTH_SHORT_LABELS[dayDate.getUTCMonth()] ?? "Jan";
    const shortDateLabel = `${monthLabel} ${dayDate.getUTCDate()}`;

    const isWeekdaySelected = selectedWeekdaySet.has(weekday);
    const isSkipped = skippedDateSet.has(iso);
    const isActiveDelivery = isWeekdaySelected && !isSkipped;

    if (isActiveDelivery) {
      customDates.push(iso);
    } else if (isWeekdaySelected && isSkipped) {
      normalizedSkippedInWindow.push(iso);
    }

    const mealsCount = isActiveDelivery ? mealsPerActiveDay : 0;
    const costBdt = mealsCount * safePricePerMeal;

    calendarDays.push({
      date: iso,
      weekday,
      dayLabel,
      shortDateLabel,
      isWeekdaySelected,
      isSkipped,
      isActiveDelivery,
      mealsCount,
      costBdt,
    });
  }

  const endDate =
    calendarDays[calendarDays.length - 1]?.date ?? formatUtcIsoDate(startUtc);
  const totalActiveDays = customDates.length;
  const totalSkippedCount = normalizedSkippedInWindow.length;
  const totalMeals = totalActiveDays * mealsPerActiveDay;
  const estimatedTotalBdt = totalMeals * safePricePerMeal;

  return {
    planType: input.planType,
    mealSlot: input.mealSlot,
    startDate: formatUtcIsoDate(startUtc),
    endDate,
    totalWindowDays,
    mealsPerActiveDay,
    calendarDays,
    customDates,
    skippedDates: normalizedSkippedInWindow,
    totalActiveDays,
    totalSkippedCount,
    totalMeals,
    pricePerMealBdt: safePricePerMeal,
    estimatedTotalBdt,
    directPaymentNote:
      "Pay the kitchen directly via bKash, Nagad, or COD — HealthyKhai charges ৳0 commission and runs zero escrow.",
  };
}
