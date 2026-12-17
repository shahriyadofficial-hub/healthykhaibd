/**
 * SSR-safe localStorage persistence and cross-component reactive store for the Ojon profile.
 * Keeps OjonHeroDial (T-06), KitchenExplorer (T-07), CalorieTracker (T-19), and /ojon (T-20)
 * synchronized without hydration mismatches using React 19's `useSyncExternalStore`.
 */
"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

import type { OjonGoalType } from "@/lib/supabase/types";
import {
  DEFAULT_AREA_SLUG,
  DEFAULT_OJON_GOAL,
  DEFAULT_WEIGHT_KG,
  calculateOjonTargets,
  clampWeightKg,
  normalizeAreaSlug,
  normalizeOjonGoal,
  type OjonGoalInput,
  type OjonMacroTargets,
} from "./calculations";

export const OJON_PROFILE_STORAGE_KEY = "hk_ojon_profile_v1";

export interface OjonProfileState {
  weightKg: number;
  goal: OjonGoalType;
  areaSlug: string;
  updatedAt: string | null;
}

export interface OjonProfilePatch {
  weightKg?: number;
  goal?: OjonGoalInput;
  areaSlug?: string;
}

const SERVER_SNAPSHOT: OjonProfileState = Object.freeze({
  weightKg: DEFAULT_WEIGHT_KG,
  goal: DEFAULT_OJON_GOAL,
  areaSlug: DEFAULT_AREA_SLUG,
  updatedAt: null,
});

const listeners = new Set<() => void>();
let cachedSnapshot: OjonProfileState = SERVER_SNAPSHOT;
let hasInitializedFromStorage = false;

function isSameState(a: OjonProfileState, b: OjonProfileState): boolean {
  return (
    a.weightKg === b.weightKg &&
    a.goal === b.goal &&
    a.areaSlug === b.areaSlug &&
    a.updatedAt === b.updatedAt
  );
}

function sanitizeStoredState(raw: unknown): OjonProfileState {
  if (!raw || typeof raw !== "object") {
    return SERVER_SNAPSHOT;
  }

  const candidate = raw as Record<string, unknown>;
  const weightKg =
    typeof candidate.weightKg === "number"
      ? clampWeightKg(candidate.weightKg)
      : DEFAULT_WEIGHT_KG;
  const goal =
    typeof candidate.goal === "string"
      ? normalizeOjonGoal(candidate.goal)
      : DEFAULT_OJON_GOAL;
  const areaSlug =
    typeof candidate.areaSlug === "string"
      ? normalizeAreaSlug(candidate.areaSlug)
      : DEFAULT_AREA_SLUG;
  const updatedAt =
    typeof candidate.updatedAt === "string" && candidate.updatedAt.length > 0
      ? candidate.updatedAt
      : null;

  return { weightKg, goal, areaSlug, updatedAt };
}

/**
 * Reads and validates the persisted Ojon profile from `localStorage`.
 * Returns `SERVER_SNAPSHOT` on the server or when storage is unavailable/blocked
 * (e.g., strict Facebook/Instagram Android in-app browsers).
 */
export function readStoredOjonProfile(): OjonProfileState {
  if (typeof window === "undefined") {
    return SERVER_SNAPSHOT;
  }

  try {
    const raw = window.localStorage.getItem(OJON_PROFILE_STORAGE_KEY);
    if (!raw) {
      return SERVER_SNAPSHOT;
    }
    const parsed: unknown = JSON.parse(raw);
    return sanitizeStoredState(parsed);
  } catch {
    return SERVER_SNAPSHOT;
  }
}

function syncCacheFromStorage(): OjonProfileState {
  const next = readStoredOjonProfile();
  if (!isSameState(cachedSnapshot, next)) {
    cachedSnapshot = next;
  }
  hasInitializedFromStorage = true;
  return cachedSnapshot;
}

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);

  if (typeof window === "undefined") {
    return () => {
      listeners.delete(onStoreChange);
    };
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === OJON_PROFILE_STORAGE_KEY) {
      syncCacheFromStorage();
      emitChange();
    }
  };

  window.addEventListener("storage", handleStorage);

  return () => {
    listeners.delete(onStoreChange);
    window.removeEventListener("storage", handleStorage);
  };
}

function getClientSnapshot(): OjonProfileState {
  // Lazily hydrate cache on first client read so reload restores saved weight/goal/area
  // while keeping snapshot identity stable between renders.
  if (!hasInitializedFromStorage && typeof window !== "undefined") {
    return syncCacheFromStorage();
  }
  return cachedSnapshot;
}

function getServerSnapshot(): OjonProfileState {
  return SERVER_SNAPSHOT;
}

const emptySubscribe = () => () => {};

function useIsHydrated(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

/**
 * Updates one or more Ojon profile fields, persists to `localStorage`,
 * and notifies every subscribed component in the current and sibling tabs.
 *
 * @param patch - Partial profile update (`weightKg`, `goal`, `areaSlug`).
 * @returns Normalized next profile state.
 */
export function updateOjonProfile(patch: OjonProfilePatch): OjonProfileState {
  const current =
    typeof window !== "undefined" && !hasInitializedFromStorage
      ? syncCacheFromStorage()
      : cachedSnapshot;

  const next: OjonProfileState = {
    weightKg:
      patch.weightKg !== undefined
        ? clampWeightKg(patch.weightKg)
        : current.weightKg,
    goal:
      patch.goal !== undefined ? normalizeOjonGoal(patch.goal) : current.goal,
    areaSlug:
      patch.areaSlug !== undefined
        ? normalizeAreaSlug(patch.areaSlug)
        : current.areaSlug,
    updatedAt: new Date().toISOString(),
  };

  cachedSnapshot = next;
  hasInitializedFromStorage = true;

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(OJON_PROFILE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage quota or privacy mode must never break interactive UI state.
    }
  }

  emitChange();
  return next;
}

/**
 * Resets the Ojon profile back to default guest values (`68 kg`, `fat_loss`, `all`).
 *
 * @returns Default `OjonProfileState`.
 */
export function resetOjonProfile(): OjonProfileState {
  cachedSnapshot = SERVER_SNAPSHOT;
  hasInitializedFromStorage = true;

  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(OJON_PROFILE_STORAGE_KEY);
    } catch {
      // Safe no-op when storage is blocked.
    }
  }

  emitChange();
  return SERVER_SNAPSHOT;
}

export interface UseOjonProfileReturn {
  profile: OjonProfileState;
  targets: OjonMacroTargets;
  isHydrated: boolean;
  setWeightKg: (weightKg: number) => void;
  setGoal: (goal: OjonGoalInput) => void;
  setAreaSlug: (areaSlug: string) => void;
  updateProfile: (patch: OjonProfilePatch) => OjonProfileState;
  resetProfile: () => OjonProfileState;
}

/**
 * React hook subscribing to the shared Ojon profile & derived daily macro targets.
 * Safe for Next.js SSR/CSR hydration: renders deterministic defaults during SSR
 * and seamlessly reconciles with `localStorage` immediately after mount.
 */
export function useOjonProfile(): UseOjonProfileReturn {
  const profile = useSyncExternalStore(
    subscribe,
    getClientSnapshot,
    getServerSnapshot
  );
  const isHydrated = useIsHydrated();

  const targets = useMemo(
    () =>
      calculateOjonTargets({
        weightKg: profile.weightKg,
        goal: profile.goal,
        areaSlug: profile.areaSlug,
      }),
    [profile.weightKg, profile.goal, profile.areaSlug]
  );

  const setWeightKg = useCallback((weightKg: number) => {
    updateOjonProfile({ weightKg });
  }, []);

  const setGoal = useCallback((goal: OjonGoalInput) => {
    updateOjonProfile({ goal });
  }, []);

  const setAreaSlug = useCallback((areaSlug: string) => {
    updateOjonProfile({ areaSlug });
  }, []);

  return {
    profile,
    targets,
    isHydrated,
    setWeightKg,
    setGoal,
    setAreaSlug,
    updateProfile: updateOjonProfile,
    resetProfile: resetOjonProfile,
  };
}
