/**
 * SSR-safe `localStorage` store and React 19 `useSyncExternalStore` hook for daily
 * Deshi calorie logs (`hk_calorie_logs_v1:<YYYY-MM-DD>`). Shared cleanly across
 * `CalorieTracker`, navigation progress rings, and streak auto check-ins without
 * bundling the full Deshi foods dataset into root chrome.
 */
"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

import { getDhakaDateString } from "@/modules/calories/insights-data";

export const CALORIE_LOG_STORAGE_PREFIX = "hk_calorie_logs_v1:";

export type CalorieMealSlot = "breakfast" | "lunch" | "snacks" | "dinner";

export interface LoggedCalorieEntry {
  /** Client-stable unique identifier for React keys & local removal. */
  readonly localId: string;
  /** Server UUID returned by `POST /api/calories/log` when synced for signed-in users. */
  readonly serverId: string | null;
  readonly foodId: string;
  readonly foodName: string;
  readonly foodNameBn: string;
  readonly servingLabel: string;
  readonly servings: number;
  readonly caloriesKcal: number;
  readonly proteinG: number;
  readonly carbsG: number;
  readonly fatG: number;
  readonly createdAt: string;
  /** Optional meal slot saved locally in T-32+ (ignored during server sync). */
  readonly mealSlot?: CalorieMealSlot;
}

export function getCalorieLogStorageKey(dateStr: string): string {
  return `${CALORIE_LOG_STORAGE_PREFIX}${dateStr}`;
}

export function generateLocalCalorieLogId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `loc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Reads and sanitizes persisted calorie entries for a Dhaka calendar date from `localStorage`.
 * Fails safely to `[]` in SSR or restricted FB/IG Android in-app WebViews.
 */
export function readLocalLogs(dateStr: string): LoggedCalorieEntry[] {
  if (typeof window === "undefined") {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(getCalorieLogStorageKey(dateStr));
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    const valid: LoggedCalorieEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      if (
        typeof rec.localId === "string" &&
        typeof rec.foodId === "string" &&
        typeof rec.foodName === "string" &&
        typeof rec.servings === "number" &&
        typeof rec.caloriesKcal === "number" &&
        typeof rec.proteinG === "number" &&
        typeof rec.carbsG === "number" &&
        typeof rec.fatG === "number"
      ) {
        const mealSlot =
          rec.mealSlot === "breakfast" ||
          rec.mealSlot === "lunch" ||
          rec.mealSlot === "snacks" ||
          rec.mealSlot === "dinner"
            ? rec.mealSlot
            : undefined;
        valid.push({
          localId: rec.localId,
          serverId: typeof rec.serverId === "string" ? rec.serverId : null,
          foodId: rec.foodId,
          foodName: rec.foodName,
          foodNameBn: typeof rec.foodNameBn === "string" ? rec.foodNameBn : "",
          servingLabel:
            typeof rec.servingLabel === "string" ? rec.servingLabel : "1 serving",
          servings: rec.servings,
          caloriesKcal: rec.caloriesKcal,
          proteinG: rec.proteinG,
          carbsG: rec.carbsG,
          fatG: rec.fatG,
          createdAt:
            typeof rec.createdAt === "string"
              ? rec.createdAt
              : new Date().toISOString(),
          ...(mealSlot ? { mealSlot } : {}),
        });
      }
    }
    return valid;
  } catch {
    return [];
  }
}

function writeLocalLogs(dateStr: string, entries: readonly LoggedCalorieEntry[]): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(
      getCalorieLogStorageKey(dateStr),
      JSON.stringify(entries)
    );
  } catch {
    // Storage quota or restricted privacy mode must never break interactive logging.
  }
}

const EMPTY_LOGS: readonly LoggedCalorieEntry[] = Object.freeze([]);
const logCacheByDate = new Map<string, readonly LoggedCalorieEntry[]>();
const logListeners = new Set<() => void>();

function emitLogStoreChange(): void {
  for (const listener of logListeners) {
    listener();
  }
}

export function getClientLogsSnapshot(dateStr: string): readonly LoggedCalorieEntry[] {
  if (typeof window === "undefined") {
    return EMPTY_LOGS;
  }
  const cached = logCacheByDate.get(dateStr);
  if (cached !== undefined) {
    return cached;
  }
  const loaded = readLocalLogs(dateStr);
  const stable = loaded.length > 0 ? loaded : EMPTY_LOGS;
  logCacheByDate.set(dateStr, stable);
  return stable;
}

export function getServerLogsSnapshot(): readonly LoggedCalorieEntry[] {
  return EMPTY_LOGS;
}

export function updateStoredLogs(
  dateStr: string,
  updater: (prev: readonly LoggedCalorieEntry[]) => readonly LoggedCalorieEntry[]
): void {
  const current = getClientLogsSnapshot(dateStr);
  const next = updater(current);
  const stable = next.length > 0 ? [...next] : EMPTY_LOGS;
  logCacheByDate.set(dateStr, stable);
  writeLocalLogs(dateStr, stable);
  emitLogStoreChange();
}

export function subscribeToStoredLogs(
  dateStr: string,
  onChange: () => void
): () => void {
  logListeners.add(onChange);
  if (typeof window === "undefined") {
    return () => {
      logListeners.delete(onChange);
    };
  }

  const key = getCalorieLogStorageKey(dateStr);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === key) {
      logCacheByDate.delete(dateStr);
      emitLogStoreChange();
    }
  };

  window.addEventListener("storage", handleStorage);
  return () => {
    logListeners.delete(onChange);
    window.removeEventListener("storage", handleStorage);
  };
}

/**
 * React hook returning today's Dhaka calorie log totals and normalized `0..1` goal progress
 * for live display in the Calorie navigation glyph.
 */
export function useTodayCalorieProgress(kcalTarget: number): {
  kcalLogged: number;
  proteinG: number;
  progress: number;
} {
  const todayDhaka = getDhakaDateString();
  const subscribe = useCallback(
    (onChange: () => void) => subscribeToStoredLogs(todayDhaka, onChange),
    [todayDhaka]
  );
  const getSnapshot = useCallback(
    () => getClientLogsSnapshot(todayDhaka),
    [todayDhaka]
  );

  const entries = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerLogsSnapshot
  );

  return useMemo(() => {
    let kcalLogged = 0;
    let proteinG = 0;
    for (const item of entries) {
      kcalLogged += item.caloriesKcal;
      proteinG += item.proteinG;
    }
    const safeTarget = kcalTarget > 0 ? kcalTarget : 1800;
    const progress = Math.max(0, Math.min(1, kcalLogged / safeTarget));
    return {
      kcalLogged: Math.round(kcalLogged),
      proteinG: Math.round(proteinG * 10) / 10,
      progress,
    };
  }, [entries, kcalTarget]);
}
