/**
 * Pure Dhaka-date streak & Aura calculation engine (`T-30`).
 * Tracks 5 habit streaks (`plate_drop`, `gym_receipt` with 1 weekly freeze,
 * `protein_era`, `log_lock_in`, and weekly `scale_check`) + Aura milestones.
 */

export const STREAK_TYPES = [
  "plate_drop",
  "gym_receipt",
  "protein_era",
  "log_lock_in",
  "scale_check",
] as const;

export type StreakType = (typeof STREAK_TYPES)[number];

export interface StreakPhotoThumb {
  readonly date: string;
  readonly dataUrl: string;
}

export interface SingleStreakRecord {
  readonly current: number;
  readonly best: number;
  readonly lastDate: string | null;
  /** Tracks the Monday YYYY-MM-DD of the most recently consumed 1-day weekly freeze (`gym_receipt`). */
  readonly lastFreezeWeekStart: string | null;
  readonly photos: readonly StreakPhotoThumb[];
}

export interface StreaksState {
  readonly items: Readonly<Record<StreakType, SingleStreakRecord>>;
  readonly auraPoints: number;
  readonly updatedAt: string | null;
}

export interface StreakMeta {
  readonly id: StreakType;
  readonly title: string;
  readonly cadenceLabel: "Daily" | "Weekly";
  readonly descriptionBn: string;
  readonly mode: "photo" | "auto" | "weight";
}

export const STREAK_METADATA: readonly StreakMeta[] = [
  {
    id: "plate_drop",
    title: "Plate Drop",
    cadenceLabel: "Daily",
    descriptionBn: "Daily homemade meal photo drop korun — instant +10 aura.",
    mode: "photo",
  },
  {
    id: "gym_receipt",
    title: "Gym Receipt",
    cadenceLabel: "Daily",
    descriptionBn: "Workout ba walk snap (includes 1 rest-day freeze every week).",
    mode: "photo",
  },
  {
    id: "protein_era",
    title: "Protein Era",
    cadenceLabel: "Daily",
    descriptionBn: "Auto-locks when your logged meals hit 85%+ of your daily protein target.",
    mode: "auto",
  },
  {
    id: "log_lock_in",
    title: "Log Lock-In",
    cadenceLabel: "Daily",
    descriptionBn: "Auto-locks whenever you log at least 1 meal on Calorie.",
    mode: "auto",
  },
  {
    id: "scale_check",
    title: "Scale Check",
    cadenceLabel: "Weekly",
    descriptionBn: "Weekly ojon update — steady progress beats delulu crash diets.",
    mode: "weight",
  },
] as const;

const EMPTY_RECORD: SingleStreakRecord = Object.freeze({
  current: 0,
  best: 0,
  lastDate: null,
  lastFreezeWeekStart: null,
  photos: [],
});

export function createEmptyStreaksState(): StreaksState {
  return {
    items: {
      plate_drop: EMPTY_RECORD,
      gym_receipt: EMPTY_RECORD,
      protein_era: EMPTY_RECORD,
      log_lock_in: EMPTY_RECORD,
      scale_check: EMPTY_RECORD,
    },
    auraPoints: 0,
    updatedAt: null,
  };
}

function parseIsoDayUtc(dateStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return null;
  return Date.UTC(y, m - 1, d);
}

/**
 * Computes integer calendar day difference (`b - a`) between two `YYYY-MM-DD` strings.
 */
export function diffCalendarDays(aDateStr: string, bDateStr: string): number {
  const aMs = parseIsoDayUtc(aDateStr);
  const bMs = parseIsoDayUtc(bDateStr);
  if (aMs === null || bMs === null) return 999;
  return Math.round((bMs - aMs) / (24 * 60 * 60 * 1000));
}

/**
 * Returns the Monday (`YYYY-MM-DD`) of the ISO week containing `dateStr`.
 */
export function getIsoWeekMonday(dateStr: string): string {
  const ms = parseIsoDayUtc(dateStr);
  if (ms === null) return dateStr;
  const dt = new Date(ms);
  const day = dt.getUTCDay(); // 0 = Sun, 1 = Mon...
  const diffToMon = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diffToMon);
  return dt.toISOString().slice(0, 10);
}

export interface CheckInOptions {
  readonly photoDataUrl?: string;
}

/**
 * Pure state reducer recording a streak check-in on `dateDhaka` (`YYYY-MM-DD`).
 * Idempotent when already checked in on the same calendar day (or same ISO week for `scale_check`
 * unless updating thumbnail). Awards `+10` Aura per new check-in and `+50` bonus on 7-day multiples.
 */
export function applyStreakCheckIn(
  state: StreaksState,
  type: StreakType,
  dateDhaka: string,
  options?: CheckInOptions
): { nextState: StreaksState; incremented: boolean; auraEarned: number } {
  const prev = state.items[type] ?? EMPTY_RECORD;
  const nextPhotos = options?.photoDataUrl
    ? [
        { date: dateDhaka, dataUrl: options.photoDataUrl },
        ...prev.photos.filter((p) => p.date !== dateDhaka),
      ].slice(0, 7)
    : prev.photos;

  // Same-day check-in: idempotent count, only refresh photo thumb if supplied.
  if (prev.lastDate === dateDhaka) {
    if (nextPhotos === prev.photos) {
      return { nextState: state, incremented: false, auraEarned: 0 };
    }
    return {
      nextState: {
        ...state,
        items: {
          ...state.items,
          [type]: { ...prev, photos: nextPhotos },
        },
        updatedAt: new Date().toISOString(),
      },
      incremented: false,
      auraEarned: 0,
    };
  }

  let nextCurrent = 1;
  let nextFreezeWeek = prev.lastFreezeWeekStart;

  if (prev.lastDate) {
    const gap = diffCalendarDays(prev.lastDate, dateDhaka);

    if (gap < 0) {
      // Out-of-order clock skew guard: leave count untouched.
      return { nextState: state, incremented: false, auraEarned: 0 };
    }

    if (type === "scale_check") {
      // Same ISO week check-in updates lastDate without double-counting weekly streak.
      if (getIsoWeekMonday(prev.lastDate) === getIsoWeekMonday(dateDhaka)) {
        return {
          nextState: {
            ...state,
            items: {
              ...state.items,
              [type]: { ...prev, lastDate: dateDhaka },
            },
            updatedAt: new Date().toISOString(),
          },
          incremented: false,
          auraEarned: 0,
        };
      }
      // Continuous weekly check-in if within 14 days (previous week -> current week).
      nextCurrent = gap <= 14 ? prev.current + 1 : 1;
    } else if (gap === 1) {
      nextCurrent = prev.current + 1;
    } else if (gap === 2 && type === "gym_receipt") {
      // 1 rest-day freeze allowed per ISO week on Gym Receipt!
      const currentWeek = getIsoWeekMonday(dateDhaka);
      if (prev.lastFreezeWeekStart !== currentWeek) {
        nextCurrent = prev.current + 1;
        nextFreezeWeek = currentWeek;
      } else {
        nextCurrent = 1;
      }
    } else {
      nextCurrent = 1;
    }
  }

  const nextBest = Math.max(prev.best, nextCurrent);
  const milestoneBonus = nextCurrent > 0 && nextCurrent % 7 === 0 ? 50 : 0;
  const auraEarned = 10 + milestoneBonus;

  const updatedRecord: SingleStreakRecord = {
    current: nextCurrent,
    best: nextBest,
    lastDate: dateDhaka,
    lastFreezeWeekStart: nextFreezeWeek,
    photos: nextPhotos,
  };

  return {
    nextState: {
      items: {
        ...state.items,
        [type]: updatedRecord,
      },
      auraPoints: state.auraPoints + auraEarned,
      updatedAt: new Date().toISOString(),
    },
    incremented: true,
    auraEarned,
  };
}

/**
 * Computes the effective active streak count for a single streak on `dateDhaka`
 * (returns `0` if a daily streak missed more than its allowed grace window).
 */
export function getEffectiveStreakCount(
  record: SingleStreakRecord,
  type: StreakType,
  dateDhaka: string
): number {
  if (!record.lastDate || record.current <= 0) return 0;
  const gap = diffCalendarDays(record.lastDate, dateDhaka);
  if (gap < 0) return record.current;
  if (type === "scale_check") {
    return gap <= 14 ? record.current : 0;
  }
  if (type === "gym_receipt") {
    const canFreeze = record.lastFreezeWeekStart !== getIsoWeekMonday(dateDhaka);
    return gap <= (canFreeze ? 2 : 1) ? record.current : 0;
  }
  return gap <= 1 ? record.current : 0;
}

/**
 * Returns the highest currently active streak across all 5 habit categories.
 */
export function getTopActiveStreak(state: StreaksState, dateDhaka: string): number {
  let max = 0;
  for (const type of STREAK_TYPES) {
    const effective = getEffectiveStreakCount(state.items[type], type, dateDhaka);
    if (effective > max) {
      max = effective;
    }
  }
  return max;
}
