/**
 * SSR-safe localStorage persistence and cross-component reactive store for the Ojon profile.
 * Extended in T-31 with optional local-only biometric & food preference fields while
 * remaining 100% backward-compatible with `hk_ojon_profile_v1`.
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
  type OjonActivityLevel,
  type OjonDietPreference,
  type OjonGoalInput,
  type OjonMacroTargets,
  type OjonSex,
  type OjonSpiceLevel,
} from "./calculations";

export const OJON_PROFILE_STORAGE_KEY = "hk_ojon_profile_v1";

export interface OjonProfileState {
  weightKg: number;
  goal: OjonGoalType;
  areaSlug: string;
  updatedAt: string | null;
  heightCm?: number;
  ageYears?: number;
  sex?: OjonSex;
  activityLevel?: OjonActivityLevel;
  targetWeightKg?: number;
  dietPreference?: OjonDietPreference;
  allergies?: readonly string[];
  budgetPerMealBdt?: number;
  spiceLevel?: OjonSpiceLevel;
  displayName?: string;
}

export interface OjonProfilePatch {
  weightKg?: number;
  goal?: OjonGoalInput;
  areaSlug?: string;
  heightCm?: number | null;
  ageYears?: number | null;
  sex?: OjonSex | null;
  activityLevel?: OjonActivityLevel | null;
  targetWeightKg?: number | null;
  dietPreference?: OjonDietPreference | null;
  allergies?: readonly string[] | null;
  budgetPerMealBdt?: number | null;
  spiceLevel?: OjonSpiceLevel | null;
  displayName?: string | null;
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
  return JSON.stringify(a) === JSON.stringify(b);
}

function sanitizeOptionalInt(
  val: unknown,
  min: number,
  max: number
): number | undefined {
  if (typeof val !== "number" || !Number.isFinite(val)) return undefined;
  const rounded = Math.round(val);
  if (rounded < min || rounded > max) return undefined;
  return rounded;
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

  const heightCm = sanitizeOptionalInt(candidate.heightCm, 110, 230);
  const ageYears = sanitizeOptionalInt(candidate.ageYears, 13, 100);
  const sex: OjonSex | undefined =
    candidate.sex === "male" || candidate.sex === "female" || candidate.sex === "other"
      ? candidate.sex
      : undefined;
  const activityLevel: OjonActivityLevel | undefined =
    candidate.activityLevel === "sedentary" ||
    candidate.activityLevel === "light" ||
    candidate.activityLevel === "moderate" ||
    candidate.activityLevel === "active"
      ? candidate.activityLevel
      : undefined;
  const targetWeightKg =
    typeof candidate.targetWeightKg === "number" && Number.isFinite(candidate.targetWeightKg)
      ? clampWeightKg(candidate.targetWeightKg)
      : undefined;
  const dietPreference: OjonDietPreference | undefined =
    candidate.dietPreference === "veg" ||
    candidate.dietPreference === "fish" ||
    candidate.dietPreference === "chicken" ||
    candidate.dietPreference === "everything"
      ? candidate.dietPreference
      : undefined;
  const allergies = Array.isArray(candidate.allergies)
    ? candidate.allergies
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .map((x) => x.trim().slice(0, 32))
        .slice(0, 12)
    : undefined;
  const budgetPerMealBdt = sanitizeOptionalInt(candidate.budgetPerMealBdt, 60, 1500);
  const spiceLevel: OjonSpiceLevel | undefined =
    candidate.spiceLevel === "mild" ||
    candidate.spiceLevel === "medium" ||
    candidate.spiceLevel === "spicy"
      ? candidate.spiceLevel
      : undefined;
  const displayName =
    typeof candidate.displayName === "string" && candidate.displayName.trim().length > 0
      ? candidate.displayName.trim().slice(0, 40)
      : undefined;

  return {
    weightKg,
    goal,
    areaSlug,
    updatedAt,
    ...(heightCm !== undefined ? { heightCm } : {}),
    ...(ageYears !== undefined ? { ageYears } : {}),
    ...(sex !== undefined ? { sex } : {}),
    ...(activityLevel !== undefined ? { activityLevel } : {}),
    ...(targetWeightKg !== undefined ? { targetWeightKg } : {}),
    ...(dietPreference !== undefined ? { dietPreference } : {}),
    ...(allergies && allergies.length > 0 ? { allergies } : {}),
    ...(budgetPerMealBdt !== undefined ? { budgetPerMealBdt } : {}),
    ...(spiceLevel !== undefined ? { spiceLevel } : {}),
    ...(displayName !== undefined ? { displayName } : {}),
  };
}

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

export function updateOjonProfile(patch: OjonProfilePatch): OjonProfileState {
  const current =
    typeof window !== "undefined" && !hasInitializedFromStorage
      ? syncCacheFromStorage()
      : cachedSnapshot;

  const merged: Record<string, unknown> = {
    ...current,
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

  const optionalKeys = [
    "heightCm",
    "ageYears",
    "sex",
    "activityLevel",
    "targetWeightKg",
    "dietPreference",
    "allergies",
    "budgetPerMealBdt",
    "spiceLevel",
    "displayName",
  ] as const;

  for (const key of optionalKeys) {
    if (key in patch) {
      const val = patch[key];
      if (val === null || val === undefined) {
        delete merged[key];
      } else {
        merged[key] = val;
      }
    }
  }

  const next = sanitizeStoredState(merged);
  cachedSnapshot = next;
  hasInitializedFromStorage = true;

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(OJON_PROFILE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Non-fatal.
    }
  }

  emitChange();
  return next;
}

export function resetOjonProfile(): OjonProfileState {
  cachedSnapshot = SERVER_SNAPSHOT;
  hasInitializedFromStorage = true;

  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(OJON_PROFILE_STORAGE_KEY);
    } catch {
      // Safe no-op.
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
        heightCm: profile.heightCm,
        ageYears: profile.ageYears,
        sex: profile.sex,
        activityLevel: profile.activityLevel,
      }),
    [
      profile.weightKg,
      profile.goal,
      profile.areaSlug,
      profile.heightCm,
      profile.ageYears,
      profile.sex,
      profile.activityLevel,
    ]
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
