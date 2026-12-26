/**
 * SSR-safe `localStorage` persistence and React 19 `useSyncExternalStore` hooks for
 * Ojon Streaks (`hk_streaks_v1`), Weight Journey history (`hk_weight_log_v1`), and
 * daily nudge read receipts (`hk_nudges_seen_v1`).
 */
"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

import { compressImageForUpload } from "@/lib/image-compress";
import { getDhakaDateString } from "@/modules/calories/insights-data";
import { clampWeightKg } from "@/modules/ojon-profile/calculations";
import {
  STREAK_TYPES,
  applyStreakCheckIn,
  createEmptyStreaksState,
  getTopActiveStreak,
  type SingleStreakRecord,
  type StreakPhotoThumb,
  type StreakType,
  type StreaksState,
} from "@/modules/ojon-profile/streaks";

export const STREAKS_STORAGE_KEY = "hk_streaks_v1";
export const WEIGHT_LOG_STORAGE_KEY = "hk_weight_log_v1";
export const NUDGES_SEEN_STORAGE_KEY = "hk_nudges_seen_v1";

export interface WeightLogPoint {
  readonly date: string;
  readonly weightKg: number;
}

const SERVER_STREAKS: StreaksState = Object.freeze(createEmptyStreaksState());
const EMPTY_WEIGHT_LOG: readonly WeightLogPoint[] = Object.freeze([]);

const listeners = new Set<() => void>();
let cachedStreaks: StreaksState = SERVER_STREAKS;
let streaksLoaded = false;

let cachedWeightLog: readonly WeightLogPoint[] = EMPTY_WEIGHT_LOG;
let weightLogLoaded = false;

let cachedSeenDate: string | null = null;
let seenLoaded = false;

function emitAll(): void {
  for (const listener of listeners) {
    listener();
  }
}

function sanitizeRecord(raw: unknown): SingleStreakRecord {
  if (!raw || typeof raw !== "object") {
    return SERVER_STREAKS.items.plate_drop;
  }
  const r = raw as Record<string, unknown>;
  const photos: StreakPhotoThumb[] = Array.isArray(r.photos)
    ? r.photos
        .filter(
          (p): p is StreakPhotoThumb =>
            Boolean(p) &&
            typeof p === "object" &&
            typeof (p as StreakPhotoThumb).date === "string" &&
            typeof (p as StreakPhotoThumb).dataUrl === "string"
        )
        .slice(0, 7)
    : [];

  return {
    current:
      typeof r.current === "number" && Number.isFinite(r.current) && r.current >= 0
        ? Math.floor(r.current)
        : 0,
    best:
      typeof r.best === "number" && Number.isFinite(r.best) && r.best >= 0
        ? Math.floor(r.best)
        : 0,
    lastDate: typeof r.lastDate === "string" ? r.lastDate : null,
    lastFreezeWeekStart:
      typeof r.lastFreezeWeekStart === "string" ? r.lastFreezeWeekStart : null,
    photos,
  };
}

function readStreaksFromStorage(): StreaksState {
  if (typeof window === "undefined") return SERVER_STREAKS;
  try {
    const raw = window.localStorage.getItem(STREAKS_STORAGE_KEY);
    if (!raw) return SERVER_STREAKS;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const rawItems =
      parsed.items && typeof parsed.items === "object"
        ? (parsed.items as Record<string, unknown>)
        : {};
    const items = {
      plate_drop: sanitizeRecord(rawItems.plate_drop),
      gym_receipt: sanitizeRecord(rawItems.gym_receipt),
      protein_era: sanitizeRecord(rawItems.protein_era),
      log_lock_in: sanitizeRecord(rawItems.log_lock_in),
      scale_check: sanitizeRecord(rawItems.scale_check),
    };
    for (const k of STREAK_TYPES) {
      if (!items[k]) items[k] = SERVER_STREAKS.items[k];
    }
    const auraPoints =
      typeof parsed.auraPoints === "number" && Number.isFinite(parsed.auraPoints)
        ? Math.max(0, Math.floor(parsed.auraPoints))
        : 0;
    return {
      items,
      auraPoints,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : null,
    };
  } catch {
    return SERVER_STREAKS;
  }
}

function readWeightLogFromStorage(): readonly WeightLogPoint[] {
  if (typeof window === "undefined") return EMPTY_WEIGHT_LOG;
  try {
    const raw = window.localStorage.getItem(WEIGHT_LOG_STORAGE_KEY);
    if (!raw) return EMPTY_WEIGHT_LOG;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY_WEIGHT_LOG;
    const valid: WeightLogPoint[] = [];
    for (const item of parsed) {
      if (
        item &&
        typeof item === "object" &&
        typeof (item as WeightLogPoint).date === "string" &&
        typeof (item as WeightLogPoint).weightKg === "number"
      ) {
        valid.push({
          date: (item as WeightLogPoint).date,
          weightKg: clampWeightKg((item as WeightLogPoint).weightKg),
        });
      }
    }
    return valid.length > 0 ? valid.slice(-30) : EMPTY_WEIGHT_LOG;
  } catch {
    return EMPTY_WEIGHT_LOG;
  }
}

function readSeenDateFromStorage(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(NUDGES_SEEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function subscribeStore(onChange: () => void): () => void {
  listeners.add(onChange);
  if (typeof window === "undefined") {
    return () => {
      listeners.delete(onChange);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (
      event.key === null ||
      event.key === STREAKS_STORAGE_KEY ||
      event.key === WEIGHT_LOG_STORAGE_KEY ||
      event.key === NUDGES_SEEN_STORAGE_KEY
    ) {
      streaksLoaded = false;
      weightLogLoaded = false;
      seenLoaded = false;
      emitAll();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function getStreaksClientSnapshot(): StreaksState {
  if (!streaksLoaded && typeof window !== "undefined") {
    cachedStreaks = readStreaksFromStorage();
    streaksLoaded = true;
  }
  return cachedStreaks;
}

function getWeightLogClientSnapshot(): readonly WeightLogPoint[] {
  if (!weightLogLoaded && typeof window !== "undefined") {
    cachedWeightLog = readWeightLogFromStorage();
    weightLogLoaded = true;
  }
  return cachedWeightLog;
}

function getSeenClientSnapshot(): string | null {
  if (!seenLoaded && typeof window !== "undefined") {
    cachedSeenDate = readSeenDateFromStorage();
    seenLoaded = true;
  }
  return cachedSeenDate;
}

export function checkInStreak(
  type: StreakType,
  photoDataUrl?: string,
  dateDhaka: string = getDhakaDateString()
): { incremented: boolean; auraEarned: number } {
  const current = getStreaksClientSnapshot();
  const res = applyStreakCheckIn(
    current,
    type,
    dateDhaka,
    photoDataUrl ? { photoDataUrl } : undefined
  );
  cachedStreaks = res.nextState;
  streaksLoaded = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STREAKS_STORAGE_KEY, JSON.stringify(cachedStreaks));
    } catch {
      // Ignore storage quota blocks.
    }
  }
  emitAll();
  return { incremented: res.incremented, auraEarned: res.auraEarned };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Invalid FileReader output"));
    };
    reader.onerror = () => reject(new Error("Failed to read compressed thumbnail"));
    reader.readAsDataURL(blob);
  });
}

/**
 * Compresses a local camera/gallery photo to a tiny `<=160px` EXIF-stripped thumbnail
 * and saves it strictly in `localStorage` (`hk_streaks_v1`) with zero server upload.
 */
export async function checkInPhotoStreak(
  type: "plate_drop" | "gym_receipt",
  file: File
): Promise<{ incremented: boolean; auraEarned: number; dataUrl: string }> {
  const compressed = await compressImageForUpload(file, {
    maxDimension: 160,
    targetBytes: 18 * 1024,
    maxBytes: 45 * 1024,
    initialQuality: 0.72,
  });
  const dataUrl = await blobToDataUrl(compressed.blob);
  const outcome = checkInStreak(type, dataUrl);
  return { ...outcome, dataUrl };
}

/**
 * Appends or updates today's Dhaka weight entry in `hk_weight_log_v1` (max 30 entries)
 * and checks in the weekly `scale_check` streak.
 */
export function recordWeightLog(
  rawWeightKg: number,
  dateDhaka: string = getDhakaDateString()
): void {
  const weightKg = clampWeightKg(rawWeightKg);
  const current = getWeightLogClientSnapshot();
  const withoutToday = current.filter((pt) => pt.date !== dateDhaka);
  const next = [...withoutToday, { date: dateDhaka, weightKg }]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-30);

  cachedWeightLog = next;
  weightLogLoaded = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(WEIGHT_LOG_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Non-fatal.
    }
  }
  checkInStreak("scale_check", undefined, dateDhaka);
}

export function markNudgesSeenToday(dateDhaka: string = getDhakaDateString()): void {
  cachedSeenDate = dateDhaka;
  seenLoaded = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(NUDGES_SEEN_STORAGE_KEY, dateDhaka);
    } catch {
      // Non-fatal.
    }
  }
  emitAll();
}

export function useOjonStreaks() {
  const streaks = useSyncExternalStore(
    subscribeStore,
    getStreaksClientSnapshot,
    () => SERVER_STREAKS
  );
  const weightLog = useSyncExternalStore(
    subscribeStore,
    getWeightLogClientSnapshot,
    () => EMPTY_WEIGHT_LOG
  );
  const seenDate = useSyncExternalStore(
    subscribeStore,
    getSeenClientSnapshot,
    () => null
  );

  const todayDhaka = getDhakaDateString();
  const topStreak = useMemo(
    () => getTopActiveStreak(streaks, todayDhaka),
    [streaks, todayDhaka]
  );

  const checkIn = useCallback((type: StreakType) => checkInStreak(type), []);
  const checkInPhoto = useCallback(
    (type: "plate_drop" | "gym_receipt", file: File) => checkInPhotoStreak(type, file),
    []
  );
  const logWeight = useCallback((kg: number) => recordWeightLog(kg), []);
  const markSeen = useCallback(() => markNudgesSeenToday(todayDhaka), [todayDhaka]);

  return {
    streaks,
    topStreak,
    auraPoints: streaks.auraPoints,
    weightLog,
    hasUnreadNudges: streaks.updatedAt !== null && seenDate !== todayDhaka,
    checkIn,
    checkInPhoto,
    logWeight,
    markSeen,
  };
}
