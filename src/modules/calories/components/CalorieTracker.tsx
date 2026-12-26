/**
 * Interactive Zero-Wall Deshi Calorie Lookup, Apple Health Macro Rings, and
 * Swipeable Dhaka Health Insights client workspace for `/calories`.
 * Persists daily logs in `localStorage` for guests and automatically syncs with
 * `GET`/`POST`/`DELETE /api/calories/log` when a verified WhatsApp session is active.
 * Implements docs/02-PRD.md (Story 5.4), docs/01-BRANDING-DESIGN.md (§3, §5.1–§5.2, §6),
 * and AGENTS.md (§1.2, §3).
 */
"use client";

import { AnimatePresence, m } from "framer-motion";
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Coffee,
  Droplets,
  Dumbbell,
  Egg,
  Flame,
  HardDrive,
  Loader2,
  Minus,
  Moon,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Sunrise,
  Trash2,
  Utensils,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
} from "react";

import { MacroRing } from "@/components/MacroRing";
import { trackEvent } from "@/lib/analytics";
import { EASE_OUT_APPLE, SPRING_SNAPPY, TAP_SCALE } from "@/lib/motion";
import type { PublicUserDTO } from "@/lib/supabase/types";
import deshiFoodsRaw from "@/modules/calories/deshi-foods.json";
import {
  DESHI_FOOD_CATEGORIES,
  HEALTH_INSIGHTS,
  filterDeshiFoods,
  scaleFoodMacros,
  type CalorieHealthInsight,
  type DeshiFoodCategory,
  type DeshiFoodItem,
  type InsightIconKey,
  type InsightTone,
} from "@/modules/calories/insights-data";
import {
  generateLocalCalorieLogId as generateLocalId,
  getClientLogsSnapshot,
  getServerLogsSnapshot,
  subscribeToStoredLogs,
  updateStoredLogs,
  type CalorieMealSlot,
  type LoggedCalorieEntry,
} from "@/modules/calories/local-log-store";
import { parseNaturalMealText } from "@/modules/calories/meal-parser";
import { AskOjonBar } from "@/modules/ojon-profile/components/AskOjonBar";
import { useOjonProfile } from "@/modules/ojon-profile/store";
import { checkInPhotoStreak } from "@/modules/ojon-profile/streak-store";

export type { LoggedCalorieEntry };

const DESHI_FOODS = deshiFoodsRaw as readonly DeshiFoodItem[];

const SERVING_OPTIONS = [0.5, 1, 2] as const;
type ServingMultiplier = (typeof SERVING_OPTIONS)[number];

/** Quick-start popular Dhaka foods shown inside the empty plate card for 1-tap onboarding. */
const QUICK_STARTER_IDS = ["bhat-sada", "dim-shiddho-pair", "dudh-cha"] as const;

const INITIAL_VISIBLE_FOODS = 18;

export interface CalorieTrackerProps {
  /** Dhaka calendar date (`YYYY-MM-DD`) computed on the server for hydration parity. */
  readonly initialDate: string;
}

const INSIGHT_ICONS: Record<InsightIconKey, LucideIcon> = {
  droplets: Droplets,
  coffee: Coffee,
  egg: Egg,
  moon: Moon,
  utensils: Utensils,
  sun: Sun,
  flame: Flame,
  sunrise: Sunrise,
  dumbbell: Dumbbell,
};

const INSIGHT_TONE_STYLES: Record<
  InsightTone,
  { badge: string; iconWrap: string; swap: string }
> = {
  emerald: {
    badge: "bg-mint-soft text-emerald-badge",
    iconWrap: "bg-mint-soft text-emerald-badge",
    swap: "border-[rgba(15,118,110,0.16)] bg-mint-soft/70 text-emerald-badge",
  },
  terracotta: {
    badge: "bg-apricot-soft text-terracotta-ink",
    iconWrap: "bg-apricot-soft text-terracotta-ink",
    swap: "border-[rgba(234,88,12,0.18)] bg-apricot-soft/80 text-terracotta-ink",
  },
  mint: {
    badge: "bg-mint-soft text-emerald-badge",
    iconWrap: "bg-mint-soft text-emerald-badge",
    swap: "border-[rgba(16,185,129,0.2)] bg-mint-soft/70 text-emerald-badge",
  },
  turmeric: {
    badge: "bg-warn-soft text-warn-ink",
    iconWrap: "bg-warn-soft text-turmeric",
    swap: "border-[rgba(217,119,6,0.2)] bg-warn-soft/60 text-warn-ink",
  },
};

function formatReadableDate(dateStr: string): string {
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return dateStr;
  }
  const utcDate = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(utcDate);
}

/**
 * Formats serving multiplier labels cleanly (`0.5x`, `1x`, `2x`).
 */
function formatServingBadge(servings: number): string {
  return Number.isInteger(servings) ? `${servings}x` : `${servings}x`;
}

const MEAL_SLOTS: ReadonlyArray<{ id: CalorieMealSlot; label: string }> = [
  { id: "breakfast", label: "Breakfast" },
  { id: "lunch", label: "Lunch" },
  { id: "snacks", label: "Snacks" },
  { id: "dinner", label: "Dinner" },
];

const WATER_STORAGE_PREFIX = "hk_water_v1:";

function buildLast7DhakaDates(anchorDateStr: string): string[] {
  const parts = anchorDateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return [anchorDateStr];
  }
  const baseMs = Date.UTC(parts[0]!, parts[1]! - 1, parts[2]!);
  const days: string[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const dt = new Date(baseMs - offset * 24 * 60 * 60 * 1000);
    days.push(dt.toISOString().slice(0, 10));
  }
  return days;
}

function readWaterGlasses(dateStr: string): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(`${WATER_STORAGE_PREFIX}${dateStr}`);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed >= 0 ? Math.min(20, Math.round(parsed)) : 0;
  } catch {
    return 0;
  }
}

/**
 * Zero-wall Deshi calorie lookup and daily macro ring workspace.
 */
export function CalorieTracker({ initialDate }: CalorieTrackerProps) {
  const { profile, targets } = useOjonProfile();

  const [dateKey, setDateKey] = useState<string>(initialDate);
  const [activeMealSlot, setActiveMealSlot] = useState<CalorieMealSlot>("lunch");
  const [quickTypeInput, setQuickTypeInput] = useState("");
  const [waterGlasses, setWaterGlasses] = useState(0);
  const [snapBusy, setSnapBusy] = useState(false);

  const weekDates = useMemo(() => buildLast7DhakaDates(initialDate), [initialDate]);
  const subscribeLogs = useCallback(
    (onStoreChange: () => void) => subscribeToStoredLogs(dateKey, onStoreChange),
    [dateKey]
  );
  const getSnapshot = useCallback(() => getClientLogsSnapshot(dateKey), [dateKey]);
  const loggedItems = useSyncExternalStore(
    subscribeLogs,
    getSnapshot,
    getServerLogsSnapshot
  );

  const [authUser, setAuthUser] = useState<PublicUserDTO | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<DeshiFoodCategory | "all">("all");
  const [selectedServing, setSelectedServing] = useState<ServingMultiplier>(1);
  const [showAllFoods, setShowAllFoods] = useState(false);
  const [expandedTipId, setExpandedTipId] = useState<string | null>(null);
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const insightsScrollRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const feedbackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const foodById = useMemo(() => {
    const map = new Map<string, DeshiFoodItem>();
    for (const food of DESHI_FOODS) {
      map.set(food.id, food);
    }
    return map;
  }, []);

  const quickStarterFoods = useMemo(
    () =>
      QUICK_STARTER_IDS.map((id) => foodById.get(id)).filter(
        (item): item is DeshiFoodItem => Boolean(item)
      ),
    [foodById]
  );

  // Check `/api/auth/me` on mount so authenticated users automatically sync their
  // cloud `calorie_logs` for today while guests continue seamlessly via `localStorage`.
  useEffect(() => {
    let cancelled = false;

    async function hydrateAuthAndCloudLogs() {
      try {
        const meRes = await fetch("/api/auth/me", { cache: "no-store" });
        if (!meRes.ok || cancelled) return;

        const meJson = (await meRes.json()) as {
          ok?: boolean;
          data?: { user?: PublicUserDTO | null };
        };
        const user = meJson.data?.user ?? null;
        if (!user || cancelled) return;

        setAuthUser(user);

        const logsRes = await fetch(
          `/api/calories/log?date=${encodeURIComponent(dateKey)}`,
          { cache: "no-store" }
        );
        if (!logsRes.ok || cancelled) return;

        const logsJson = (await logsRes.json()) as {
          ok?: boolean;
          data?: {
            logs?: Array<{
              id: string;
              foodId: string;
              foodName: string;
              servings: number;
              caloriesKcal: number;
              proteinG: number;
              carbsG: number;
              fatG: number;
              createdAt: string;
            }>;
          };
        };

        const serverRows = logsJson.data?.logs ?? [];
        if (cancelled) return;

        const mappedServer: LoggedCalorieEntry[] = serverRows.map((row) => {
          const catalogItem = foodById.get(row.foodId);
          return {
            localId: row.id,
            serverId: row.id,
            foodId: row.foodId,
            foodName: row.foodName,
            foodNameBn: catalogItem?.nameBn ?? "",
            servingLabel: catalogItem?.servingLabel ?? "1 serving",
            servings: row.servings,
            caloriesKcal: row.caloriesKcal,
            proteinG: row.proteinG,
            carbsG: row.carbsG,
            fatG: row.fatG,
            createdAt: row.createdAt,
          };
        });

        updateStoredLogs(dateKey, (prev) => {
          // Keep any local unsynced items alongside canonical server rows without duplicates.
          const serverIdSet = new Set(mappedServer.map((item) => item.serverId));
          const localUnsynced = prev.filter(
            (item) => item.serverId === null || !serverIdSet.has(item.serverId)
          );
          return mappedServer.length > 0
            ? [...mappedServer, ...localUnsynced.filter((item) => item.serverId === null)]
            : prev;
        });
      } catch {
        // Offline or slow Dhaka 4G gracefully continues using localStorage state.
      }
    }

    void hydrateAuthAndCloudLogs();

    return () => {
      cancelled = true;
    };
  }, [dateKey, foodById]);

  useEffect(() => {
    queueMicrotask(() => {
      setWaterGlasses(readWaterGlasses(dateKey));
      if (typeof window !== "undefined") {
        const foodParam = new URLSearchParams(window.location.search).get("food");
        if (foodParam) {
          const found = foodById.get(foodParam);
          if (found) {
            setSearchQuery(found.nameEn);
          }
        }
      }
    });
  }, [dateKey, foodById]);

  useEffect(() => {
    return () => {
      if (feedbackTimeoutRef.current) {
        clearTimeout(feedbackTimeoutRef.current);
      }
    };
  }, []);

  const showTransientFeedback = useCallback((message: string, addedFoodId?: string) => {
    setStatusFeedback(message);
    if (addedFoodId) {
      setRecentlyAddedId(addedFoodId);
    }
    if (feedbackTimeoutRef.current) {
      clearTimeout(feedbackTimeoutRef.current);
    }
    feedbackTimeoutRef.current = setTimeout(() => {
      setStatusFeedback(null);
      setRecentlyAddedId(null);
    }, 1800);
  }, []);

  const handleLogFood = useCallback(
    (food: DeshiFoodItem, servingOverride?: number, slotOverride?: CalorieMealSlot) => {
      const servings = servingOverride ?? selectedServing;
      const slotToSave = slotOverride ?? activeMealSlot;
      const scaled = scaleFoodMacros(food, servings);
      const localId = generateLocalId();

      const nextEntry: LoggedCalorieEntry = {
        localId,
        serverId: null,
        foodId: food.id,
        foodName: food.nameEn,
        foodNameBn: food.nameBn,
        servingLabel: food.servingLabel,
        servings,
        caloriesKcal: scaled.caloriesKcal,
        proteinG: scaled.proteinG,
        carbsG: scaled.carbsG,
        fatG: scaled.fatG,
        createdAt: new Date().toISOString(),
        mealSlot: slotToSave,
      };

      updateStoredLogs(dateKey, (prev) => [...prev, nextEntry]);

      // Subtle tactile feedback on supported Android devices (docs/01-BRANDING-DESIGN.md §5.2).
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(6);
      }

      trackEvent("calorie_food_logged", {
        food_slug: food.id,
        calories_est: scaled.caloriesKcal,
        protein_g_est: scaled.proteinG,
      });

      showTransientFeedback(
        `Added ${food.nameEn} (${formatServingBadge(servings)}) · +${scaled.caloriesKcal} kcal`,
        food.id
      );

      // Sync asynchronously to `calorie_logs` when signed in without blocking UI responsiveness.
      if (authUser) {
        void (async () => {
          try {
            const response = await fetch("/api/calories/log", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                foodId: food.id,
                foodName: food.nameEn,
                servings,
                caloriesKcal: scaled.caloriesKcal,
                proteinG: scaled.proteinG,
                carbsG: scaled.carbsG,
                fatG: scaled.fatG,
                loggedDate: dateKey,
              }),
            });

            if (!response.ok) {
              setSyncNotice("Saved on device, cloud sync will retry next visit.");
              return;
            }

            const payload = (await response.json()) as {
              ok?: boolean;
              data?: { log?: { id: string } };
            };
            const serverId = payload.data?.log?.id ?? null;
            if (!serverId) return;

            setSyncNotice(null);
            updateStoredLogs(dateKey, (prev) =>
              prev.map((entry) =>
                entry.localId === localId ? { ...entry, serverId } : entry
              )
            );
          } catch {
            setSyncNotice("Saved on device, network ektu slow lagche.");
          }
        })();
      }
    },
    [activeMealSlot, authUser, dateKey, selectedServing, showTransientFeedback]
  );

  const quickParsedMatches = useMemo(
    () => parseNaturalMealText(quickTypeInput, DESHI_FOODS),
    [quickTypeInput]
  );

  const handleConfirmQuickType = useCallback(() => {
    if (quickParsedMatches.length === 0) return;
    for (const match of quickParsedMatches) {
      handleLogFood(match.food, match.servings, activeMealSlot);
    }
    setQuickTypeInput("");
  }, [activeMealSlot, handleLogFood, quickParsedMatches]);

  const handleWaterUpdate = useCallback(
    (nextVal: number) => {
      const clamped = Math.max(0, Math.min(20, nextVal));
      setWaterGlasses(clamped);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(
            `${WATER_STORAGE_PREFIX}${dateKey}`,
            String(clamped)
          );
        } catch {
          // Non-fatal.
        }
      }
    },
    [dateKey]
  );

  const handleSnapPlate = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      setSnapBusy(true);
      try {
        const res = await checkInPhotoStreak("plate_drop", file);
        showTransientFeedback(
          res.incremented
            ? `Plate Drop logged (+${res.auraEarned} Aura)! Now tap the foods on your plate.`
            : "Plate photo updated! Pick your foods below."
        );
        searchInputRef.current?.focus();
      } catch {
        showTransientFeedback("Photo saved skipped, pick your foods below.");
      } finally {
        setSnapBusy(false);
      }
    },
    [showTransientFeedback]
  );

  const handleRemoveEntry = useCallback(
    (entry: LoggedCalorieEntry) => {
      updateStoredLogs(dateKey, (prev) =>
        prev.filter((item) => item.localId !== entry.localId)
      );

      showTransientFeedback(`Removed ${entry.foodName}`);

      if (authUser && entry.serverId) {
        void fetch(`/api/calories/log?id=${encodeURIComponent(entry.serverId)}`, {
          method: "DELETE",
        }).catch(() => {
          // Local deletion already persisted; transient network errors never block UX.
        });
      }
    },
    [authUser, dateKey, showTransientFeedback]
  );

  const totals = useMemo(() => {
    let kcal = 0;
    let protein = 0;
    let carbs = 0;
    let fat = 0;

    for (const item of loggedItems) {
      kcal += item.caloriesKcal;
      protein += item.proteinG;
      carbs += item.carbsG;
      fat += item.fatG;
    }

    return {
      kcal: Math.round(kcal),
      protein: Math.round(protein * 10) / 10,
      carbs: Math.round(carbs * 10) / 10,
      fat: Math.round(fat * 10) / 10,
    };
  }, [loggedItems]);

  const filteredFoods = useMemo(
    () => filterDeshiFoods(DESHI_FOODS, searchQuery, selectedCategory),
    [searchQuery, selectedCategory]
  );

  const isFiltering = searchQuery.trim().length > 0 || selectedCategory !== "all";
  const visibleFoods = useMemo(() => {
    if (isFiltering || showAllFoods) {
      return filteredFoods;
    }
    return filteredFoods.slice(0, INITIAL_VISIBLE_FOODS);
  }, [filteredFoods, isFiltering, showAllFoods]);

  const scrollInsightsBy = useCallback((direction: "prev" | "next") => {
    const container = insightsScrollRef.current;
    if (!container) return;
    const step = Math.min(340, Math.max(260, Math.round(container.clientWidth * 0.85)));
    container.scrollBy({
      left: direction === "next" ? step : -step,
      behavior: "smooth",
    });
  }, []);

  const readableDate = useMemo(() => formatReadableDate(dateKey), [dateKey]);

  return (
    <div className="w-full overflow-x-clip">
      {/* Editorial Daylight Header */}
      <section
        style={{ backgroundImage: "var(--grad-hero-mesh)" }}
        className="border-b border-hairline pb-6 pt-6 sm:pb-8 sm:pt-10"
      >
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="flex max-w-2xl items-start gap-3.5">
              <Image
                src="/images/mindmap/calorie-dumbbell.webp"
                alt="Matte emerald dumbbell with teal ring for Calorie Check"
                width={52}
                height={52}
                className="mt-0.5 hidden h-[52px] w-[52px] shrink-0 rounded-2xl border border-hairline bg-surface object-cover sm:block"
              />
              <div>
                <h1 className="font-display text-3xl font-extrabold leading-[1.1] tracking-[-0.03em] text-ink sm:text-4xl">
                  <span className="text-ojon-gradient">Calorie</span> Check
                </h1>
                <p className="mt-2 bangla-safe text-sm text-ink-secondary sm:text-base">
                  Log everyday Deshi meals in one tap and see how your day adds up against your
                  Ojon target.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-hairline bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:border-emerald-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                <SlidersHorizontal
                  className="h-3.5 w-3.5 text-emerald-brand"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="tnum">
                  {profile.weightKg} kg · {targets.goalMeta.shortLabel}
                </span>
              </Link>

              <span
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold ${
                  authUser
                    ? "border-[rgba(15,118,110,0.2)] bg-mint-soft text-emerald-deep"
                    : "border-hairline bg-subtle text-ink-secondary"
                }`}
              >
                {authUser ? (
                  <>
                    <Cloud className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Cloud synced · {authUser.display_name}</span>
                  </>
                ) : (
                  <>
                    <HardDrive className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Saved on device · No login needed</span>
                  </>
                )}
              </span>
            </div>
          </div>

          {syncNotice && (
            <p
              role="status"
              className="mt-3 bangla-safe text-xs font-medium text-ink-secondary"
            >
              {syncNotice}
            </p>
          )}

          <div className="mt-4">
            <AskOjonBar compact />
          </div>
        </div>
      </section>

      {/* Main Content Container */}
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pt-6 sm:px-6 sm:pt-8">
        {/* 7-Day Dhaka Week Strip with Mini Rings */}
        <section
          aria-label="7-day calorie history strip"
          data-testid="calorie-week-strip"
          className="flex items-center justify-between gap-1.5 overflow-x-auto rounded-[22px] border border-hairline bg-surface p-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {weekDates.map((dStr) => {
            const dayLogs = dStr === dateKey ? loggedItems : getClientLogsSnapshot(dStr);
            const dayKcal = dayLogs.reduce((acc, it) => acc + it.caloriesKcal, 0);
            const ratio =
              targets.kcalTarget > 0
                ? Math.max(0, Math.min(1, dayKcal / targets.kcalTarget))
                : 0;
            const isSelected = dStr === dateKey;
            const shortLabel = formatReadableDate(dStr);

            return (
              <button
                key={dStr}
                type="button"
                onClick={() => setDateKey(dStr)}
                aria-pressed={isSelected}
                className={`flex min-h-[56px] min-w-[48px] flex-1 flex-col items-center justify-center gap-1 rounded-2xl border px-2 py-1.5 text-center transition-colors touch-manipulation ${
                  isSelected
                    ? "border-emerald-brand bg-mint-soft text-emerald-badge"
                    : "border-transparent bg-canvas text-ink-secondary hover:bg-subtle"
                }`}
              >
                <span className="text-[10px] font-bold">{shortLabel}</span>
                <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
                  <circle
                    cx="12"
                    cy="12"
                    r="9"
                    fill="none"
                    stroke="var(--border-hairline)"
                    strokeWidth="2.6"
                  />
                  {ratio > 0 ? (
                    <circle
                      cx="12"
                      cy="12"
                      r="9"
                      fill="none"
                      stroke="#0F766E"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      transform="rotate(-90 12 12)"
                      pathLength={100}
                      strokeDasharray={`${Math.round(ratio * 100)} 100`}
                    />
                  ) : null}
                </svg>
              </button>
            );
          })}
        </section>

        {/* Live Macro Rings + Today's Logged Plate (Calm initial state; macro breakdown unfolds after first log) */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="flex min-w-0 flex-col gap-4 lg:col-span-7">
            <MacroRing
              kcal={totals.kcal}
              kcalTarget={targets.kcalTarget}
              protein={totals.protein}
              proteinTarget={targets.proteinTargetG}
              carbs={totals.carbs}
              carbsTarget={targets.carbsTargetG}
              fat={totals.fat}
              fatTarget={targets.fatTargetG}
              title={`Today's Rings (${readableDate})`}
              subtitle={`${targets.goalMeta.label} · Target ${targets.kcalTarget} kcal & ${targets.proteinTargetG}g protein`}
              className="h-full"
            />
          </div>

          {/* Today's Logged Plate */}
          <section
            aria-label="Today's Logged Meals"
            className="flex min-w-0 flex-col rounded-[24px] border border-hairline bg-surface p-5 sm:p-6 lg:col-span-5"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold tracking-tight text-ink">
                  Ajker Plate
                </h2>
                <p className="tnum text-xs font-medium text-ink-muted">
                  {loggedItems.length}{" "}
                  {loggedItems.length === 1 ? "item logged" : "items logged"} · {totals.kcal}{" "}
                  kcal
                </p>
              </div>

              <span className="tnum rounded-full bg-subtle px-3 py-1 text-xs font-semibold text-ink-secondary">
                P {totals.protein}g · C {totals.carbs}g · F {totals.fat}g
              </span>
            </div>

            {loggedItems.length === 0 ? (
              <div className="mt-4 flex flex-1 flex-col justify-between rounded-2xl border border-dashed border-hairline bg-canvas p-4">
                <div>
                  <p className="bangla-safe text-sm font-medium text-ink">
                    Ajk ekhono kono khabar log koren ni.
                  </p>
                  <p className="mt-1 bangla-safe text-xs text-ink-secondary">
                    Niche theke search kore 1-tap-e add korun, ba ekhan theke shuru korun:
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  {quickStarterFoods.map((food) => (
                    <button
                      key={food.id}
                      type="button"
                      onClick={() => handleLogFood(food, 1)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-hairline bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:border-emerald-brand hover:bg-mint-soft hover:text-emerald-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                    >
                      <Plus
                        className="h-3.5 w-3.5 text-emerald-brand"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      <span>{food.nameBn}</span>
                      <span className="tnum text-ink-muted">({food.kcal})</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <ul className="mt-4 flex max-h-[260px] flex-1 flex-col gap-2 overflow-y-auto pr-0.5">
                <AnimatePresence initial={false}>
                  {loggedItems.map((entry) => (
                    <m.li
                      key={entry.localId}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.2, ease: EASE_OUT_APPLE }}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-hairline bg-canvas px-3.5 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-ink">
                            {entry.foodName}
                          </span>
                          <span className="tnum rounded-full bg-mint-soft px-2 py-0.5 text-[11px] font-bold text-emerald-badge">
                            {formatServingBadge(entry.servings)}
                          </span>
                        </div>
                        <p className="tnum mt-0.5 text-xs text-ink-secondary">
                          <span className="font-bold text-ink">{entry.caloriesKcal} kcal</span> ·
                          P {entry.proteinG}g · C {entry.carbsG}g · F {entry.fatG}g
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveEntry(entry)}
                        aria-label={`Remove ${entry.foodName}`}
                        className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full text-ink-secondary transition-colors hover:bg-surface hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </m.li>
                  ))}
                </AnimatePresence>
              </ul>
            )}

            {/* Live screen-reader & visual feedback strip */}
            <div aria-live="polite" className="mt-3 min-h-[24px]">
              {statusFeedback && (
                <p className="inline-flex items-center gap-1.5 rounded-full bg-mint-soft px-3 py-1 text-xs font-semibold text-emerald-deep">
                  <Check className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
                  <span className="tnum">{statusFeedback}</span>
                </p>
              )}
            </div>
          </section>
        </div>

        {/* Progressive Expansion: Macro Breakdown & Gentle Feedback (unfolds after first logged meal) */}
        <AnimatePresence initial={false}>
          {loggedItems.length > 0 && (
            <m.div
              key="calorie-macro-expansion"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={SPRING_SNAPPY}
              data-testid="calorie-macro-breakdown"
            >
              <div aria-hidden="true" className="flex justify-center pb-1">
                <svg
                  width="64"
                  height="26"
                  viewBox="0 0 64 26"
                  fill="none"
                  className="overflow-visible text-emerald-brand/45"
                >
                  <m.path
                    d="M32 2 C32 10, 20 12, 32 24"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeDasharray="4 4"
                    strokeLinecap="round"
                    initial={{ pathLength: 0, opacity: 0.2 }}
                    animate={{ pathLength: 1, opacity: 1 }}
                    transition={{ duration: 0.5, ease: EASE_OUT_APPLE }}
                  />
                </svg>
              </div>

              <section
                aria-label="Macro Breakdown and Feedback"
                className="rounded-[24px] border border-[rgba(15,118,110,0.2)] bg-surface p-5 sm:p-6"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs font-bold text-ink-secondary">Remaining Today</p>
                    <p
                      data-testid="calorie-kcal-left"
                      className="tnum font-display text-2xl font-extrabold text-ink sm:text-3xl"
                    >
                      {Math.max(0, targets.kcalTarget - totals.kcal)} kcal left
                    </p>
                  </div>

                  <p className="max-w-md rounded-2xl border border-hairline bg-mint-soft/55 px-4 py-2.5 text-xs font-semibold leading-relaxed text-emerald-badge">
                    {totals.kcal > targets.kcalTarget
                      ? "Slightly over today's target. No stress, just balance it with lighter dinner or a short walk."
                      : targets.proteinTargetG > 0 && totals.protein >= targets.proteinTargetG * 0.5
                        ? "Strong protein pace today. Keep sipping water through the evening."
                        : "Nice start! Adding dal, boiled egg, or grilled chicken next will lift your protein."}
                  </p>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {(
                    [
                      {
                        label: "Protein",
                        val: totals.protein,
                        max: targets.proteinTargetG,
                        bar: "bg-emerald-brand",
                      },
                      {
                        label: "Carbs",
                        val: totals.carbs,
                        max: targets.carbsTargetG,
                        bar: "bg-mint-brand",
                      },
                      {
                        label: "Fat",
                        val: totals.fat,
                        max: targets.fatTargetG,
                        bar: "bg-turmeric",
                      },
                    ] as const
                  ).map((mItem) => {
                    const pct =
                      mItem.max > 0
                        ? Math.min(100, Math.round((mItem.val / mItem.max) * 100))
                        : 0;
                    return (
                      <div
                        key={mItem.label}
                        className="rounded-2xl border border-hairline bg-canvas px-4 py-3"
                      >
                        <div className="tnum flex items-baseline justify-between text-xs font-bold text-ink-secondary">
                          <span>{mItem.label}</span>
                          <span className="text-ink">
                            {Math.round(mItem.val)}g{" "}
                            <span className="font-medium text-ink-muted">/ {mItem.max}g</span>
                          </span>
                        </div>
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-subtle">
                          <m.div
                            className={`h-full rounded-full ${mItem.bar}`}
                            initial={{ width: 0 }}
                            animate={{ width: `${pct}%` }}
                            transition={{ duration: 0.4, ease: EASE_OUT_APPLE }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </m.div>
          )}
        </AnimatePresence>

        {/* Meal Slots (Breakfast / Lunch / Snacks / Dinner) + Water Glasses Tracker */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <section
            aria-label="Meal slots"
            className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:col-span-8"
          >
            {MEAL_SLOTS.map((slot) => {
              const slotKcal = loggedItems
                .filter((it) => (it.mealSlot ?? "lunch") === slot.id)
                .reduce((acc, it) => acc + it.caloriesKcal, 0);
              const isActiveSlot = activeMealSlot === slot.id;
              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => {
                    setActiveMealSlot(slot.id);
                    searchInputRef.current?.focus();
                  }}
                  aria-pressed={isActiveSlot}
                  data-testid={`meal-slot-${slot.id}`}
                  className={`flex min-h-[64px] items-center justify-between gap-2 rounded-[20px] border px-3.5 py-2.5 text-left transition-colors touch-manipulation ${
                    isActiveSlot
                      ? "border-emerald-brand bg-mint-soft/75 text-emerald-badge"
                      : "border-hairline bg-surface text-ink hover:bg-subtle"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block font-display text-xs font-bold">
                      {slot.label}
                    </span>
                    <span className="tnum block text-xs font-semibold text-ink-secondary">
                      {slotKcal} kcal
                    </span>
                  </span>
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface text-emerald-brand shadow-2xs">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </span>
                </button>
              );
            })}
          </section>

          {/* Water Glasses Tracker */}
          <section
            aria-label="Daily water tracker"
            data-testid="water-tracker-card"
            className="flex items-center justify-between gap-3 rounded-[20px] border border-hairline bg-surface px-4 py-3 lg:col-span-4"
          >
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-mint-soft text-emerald-badge">
                <Droplets className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="font-display text-xs font-bold text-ink">Water Intake</h3>
                <p className="tnum text-sm font-extrabold text-emerald-badge">
                  {waterGlasses} / 8 glasses
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Decrease water by 1 glass"
                onClick={() => handleWaterUpdate(waterGlasses - 1)}
                className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-hairline bg-canvas text-ink touch-manipulation"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Add 1 glass of water"
                data-testid="water-add-btn"
                onClick={() => handleWaterUpdate(waterGlasses + 1)}
                className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-emerald-brand text-white touch-manipulation"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </section>
        </div>

        {/* Quick-Type Natural Meal Parser + Snap Plate Drop */}
        <section
          aria-label="Quick type or snap meal logger"
          className="rounded-[24px] border border-[rgba(15,118,110,0.18)] bg-surface p-4 sm:p-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-ink">
                Type or Snap Your Plate ({MEAL_SLOTS.find((s) => s.id === activeMealSlot)?.label})
              </h2>
              <p className="bangla-safe text-xs text-ink-secondary">
                Write naturally like &ldquo;2 atta ruti, 1 dim bhaji, half dudh cha&rdquo;, Ojon matches every item.
              </p>
            </div>

            <label className="inline-flex min-h-[44px] w-fit shrink-0 cursor-pointer items-center gap-2 rounded-full border border-[rgba(234,88,12,0.24)] bg-apricot-soft px-4 py-2 text-xs font-bold text-terracotta-ink transition-colors hover:bg-apricot-soft/80">
              {snapBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Camera className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Snap Plate (+10 Aura)</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                disabled={snapBusy}
                onChange={(e) => void handleSnapPlate(e)}
                className="sr-only"
              />
            </label>
          </div>

          <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
            <label htmlFor="quick-type-meal-input" className="sr-only">
              Type your meal items
            </label>
            <input
              id="quick-type-meal-input"
              data-testid="quick-type-meal-input"
              type="text"
              value={quickTypeInput}
              onChange={(e) => setQuickTypeInput(e.target.value)}
              placeholder="e.g. 2 atta ruti, 1 dim bhaji, dudh cha…"
              className="min-h-[44px] min-w-0 flex-1 rounded-full border border-hairline bg-canvas px-4 text-base font-medium text-ink placeholder:text-ink-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
            />
            <button
              type="button"
              disabled={quickParsedMatches.length === 0}
              onClick={handleConfirmQuickType}
              data-testid="quick-type-log-btn"
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-emerald-brand px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-emerald-deep disabled:opacity-45 touch-manipulation sm:text-sm"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>
                Log {quickParsedMatches.length > 0 ? `${quickParsedMatches.length} Matched` : "Items"}
              </span>
            </button>
          </div>

          {quickParsedMatches.length > 0 ? (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {quickParsedMatches.map((mItem, idx) => (
                <span
                  key={`${mItem.food.id}-${idx}`}
                  className="tnum inline-flex items-center gap-1.5 rounded-full border border-[rgba(15,118,110,0.2)] bg-mint-soft px-3 py-1 text-xs font-bold text-emerald-badge"
                >
                  <span>
                    {mItem.servings}x {mItem.food.nameEn}
                  </span>
                  <span>· {mItem.caloriesKcal} kcal</span>
                </span>
              ))}
            </div>
          ) : quickTypeInput.trim().length >= 3 ? (
            <p
              role="status"
              data-testid="quick-type-no-match"
              className="mt-2.5 text-xs font-medium text-ink-secondary"
            >
              No matching food found. Try something like &ldquo;2 atta ruti, 1 dim bhaji&rdquo; (max 20 servings per item).
            </p>
          ) : null}
        </section>

        {/* Deshi 85+ Food Lookup & 1-Tap Logger */}
        <section
          aria-label="Deshi Food Calorie Lookup"
          className="rounded-[24px] border border-hairline bg-surface p-4 sm:p-6"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-ink">
                Deshi Food Directory{" "}
                <span className="tnum font-semibold text-ink-muted">
                  ({DESHI_FOODS.length} items)
                </span>
              </h2>
              <p className="mt-1 bangla-safe text-sm text-ink-secondary">
                English, Bangla (ভাত, ডিম, চা) ba Banglish-e khujun, portion select kore + Add
                tap korun.
              </p>
            </div>

            {/* Serving Multiplier Segmented Toggle (`0.5x` / `1x` / `2x`) */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-ink-secondary">Portion:</span>
              <div
                role="group"
                aria-label="Serving size multiplier"
                className="inline-flex items-center gap-1 rounded-full border border-hairline bg-subtle p-1"
              >
                {SERVING_OPTIONS.map((multiplier) => {
                  const isActive = selectedServing === multiplier;
                  return (
                    <button
                      key={multiplier}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setSelectedServing(multiplier)}
                      className={`tnum relative inline-flex min-h-[44px] min-w-[48px] items-center justify-center rounded-full px-3 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand ${
                        isActive ? "text-white" : "text-ink-secondary hover:text-ink"
                      }`}
                    >
                      {isActive && (
                        <m.span
                          layoutId="calorie-serving-pill"
                          transition={SPRING_SNAPPY}
                          className="absolute inset-0 rounded-full bg-emerald-brand"
                        />
                      )}
                      <span className="relative z-10">{formatServingBadge(multiplier)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Search Input */}
          <div className="mt-4">
            <label htmlFor="deshi-food-search" className="sr-only">
              Search Deshi foods in English, Bangla, or Banglish
            </label>
            <div className="relative flex items-center">
              <Search
                className="pointer-events-none absolute left-4 h-5 w-5 text-ink-muted"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                id="deshi-food-search"
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search bhat, singara, dim, cha, oats, ভাত, ডিম..."
                autoComplete="off"
                className="min-h-[48px] w-full rounded-2xl border border-hairline bg-canvas py-3 pl-11 pr-12 text-base text-ink placeholder:text-ink-muted focus:border-emerald-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-emerald-brand/25"
              />
              {searchQuery.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear food search"
                  className="absolute right-1.5 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                >
                  <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Contained Horizontal Category Filter Bar */}
          <div className="mt-3.5 w-full overflow-hidden">
            <div
              role="tablist"
              aria-label="Food categories"
              className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategory === "all"}
                onClick={() => setSelectedCategory("all")}
                className={`tnum inline-flex min-h-[44px] shrink-0 items-center rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand ${
                    selectedCategory === "all"
                      ? "border-emerald-brand bg-emerald-brand text-white"
                      : "border-hairline bg-canvas text-ink-secondary hover:border-emerald-brand/40 hover:text-ink"
                }`}
              >
                All ({DESHI_FOODS.length})
              </button>

              {DESHI_FOOD_CATEGORIES.map((category) => {
                const isSelected = selectedCategory === category.id;
                return (
                  <button
                    key={category.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setSelectedCategory(category.id)}
                    className={`inline-flex min-h-[44px] shrink-0 items-center rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand ${
                      isSelected
                        ? "border-emerald-brand bg-emerald-brand text-white"
                        : "border-hairline bg-canvas text-ink-secondary hover:border-emerald-brand/40 hover:text-ink"
                    }`}
                  >
                    {category.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Result Count & Food Cards Grid */}
          <div className="mt-4 flex items-center justify-between gap-2 text-xs font-medium text-ink-muted">
            <span className="tnum">
              Showing {visibleFoods.length} of {filteredFoods.length} matching foods (
              {formatServingBadge(selectedServing)} serving)
            </span>
            {isFiltering && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSelectedCategory("all");
                }}
                className="inline-flex min-h-[44px] items-center rounded-full px-3 text-xs font-semibold text-emerald-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                Reset filters
              </button>
            )}
          </div>

          {visibleFoods.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-hairline bg-canvas p-6 text-center">
              <p className="bangla-safe text-sm font-semibold text-ink">
                &ldquo;{searchQuery}&rdquo; diye kono deshi food khuje pawa jayni.
              </p>
              <p className="mt-1 bangla-safe text-xs text-ink-secondary">
                Try korun: <span className="font-semibold text-ink">bhat</span>,{" "}
                <span className="font-semibold text-ink">dim</span>,{" "}
                <span className="font-semibold text-ink">singara</span>,{" "}
                <span className="font-semibold text-ink">cha</span>,{" "}
                <span className="font-semibold text-ink">khichuri</span>, ba{" "}
                <span className="font-semibold text-ink">oats</span>.
              </p>
            </div>
          ) : (
            <>
              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                {visibleFoods.map((food) => {
                  const scaled = scaleFoodMacros(food, selectedServing);
                  const isTipOpen = expandedTipId === food.id;
                  const isJustAdded = recentlyAddedId === food.id;

                  return (
                    <article
                      key={food.id}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-hairline bg-canvas p-4 transition-colors hover:border-[rgba(15,118,110,0.22)]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <h3 className="font-display text-base font-bold leading-snug text-ink">
                              {food.nameEn}
                            </h3>
                            <span
                              lang="bn"
                              className="bangla-safe text-sm font-medium text-ink-secondary"
                            >
                              {food.nameBn}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            {food.servingLabel}
                            {selectedServing !== 1 && (
                              <span className="tnum ml-1.5 font-semibold text-emerald-brand">
                                × {selectedServing}
                              </span>
                            )}
                          </p>
                        </div>

                        <m.button
                          type="button"
                          whileTap={TAP_SCALE}
                          onClick={() => handleLogFood(food)}
                          aria-label={`Add ${food.nameEn} (${formatServingBadge(selectedServing)})`}
                          className={`inline-flex min-h-[44px] min-w-[84px] shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand ${
                            isJustAdded
                              ? "bg-emerald-deep text-white"
                              : "bg-emerald-brand text-white hover:bg-emerald-deep"
                          }`}
                        >
                          {isJustAdded ? (
                            <>
                              <Check className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
                              <span>Added</span>
                            </>
                          ) : (
                            <>
                              <Plus className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
                              <span>Add</span>
                            </>
                          )}
                        </m.button>
                      </div>

                      {/* Macro Strip */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="tnum flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="rounded-full bg-apricot-soft px-2.5 py-1 font-bold text-terracotta-ink">
                            {scaled.caloriesKcal} kcal
                          </span>
                          <span className="rounded-full bg-mint-soft px-2.5 py-1 font-semibold text-emerald-deep">
                            P {scaled.proteinG}g
                          </span>
                          <span className="rounded-full bg-surface px-2.5 py-1 font-medium text-ink-secondary">
                            C {scaled.carbsG}g
                          </span>
                          <span className="rounded-full bg-surface px-2.5 py-1 font-medium text-ink-secondary">
                            F {scaled.fatG}g
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTipId((current) =>
                              current === food.id ? null : food.id
                            )
                          }
                          aria-expanded={isTipOpen}
                          className="inline-flex min-h-[44px] items-center rounded-full px-2.5 text-xs font-semibold text-emerald-badge hover:bg-mint-soft/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                        >
                          {isTipOpen ? "Hide tip" : "Dhaka tip"}
                        </button>
                      </div>

                      {isTipOpen && (
                        <p className="bangla-safe rounded-xl border border-[rgba(15,118,110,0.14)] bg-surface px-3 py-2 text-xs text-ink-secondary">
                          {food.healthTipBn}
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>

              {!isFiltering && filteredFoods.length > INITIAL_VISIBLE_FOODS && (
                <div className="mt-5 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setShowAllFoods((prev) => !prev)}
                    className="tnum inline-flex min-h-[44px] items-center justify-center rounded-full border border-hairline bg-canvas px-6 text-sm font-semibold text-ink transition-colors hover:border-emerald-brand hover:bg-mint-soft hover:text-emerald-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                  >
                    {showAllFoods
                      ? "Show fewer foods"
                      : `Show all ${filteredFoods.length} Deshi foods`}
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {/* Swipeable Bangla/Banglish Health Insights Carousel */}
        <section aria-label="Dhaka Health Insights" className="min-w-0">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
                Dhaka Health Insights
              </h2>
              <p className="mt-1 bangla-safe text-sm text-ink-secondary">
                Practical Dhaka food swaps you can actually use every day.
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => scrollInsightsBy("prev")}
                aria-label="Previous health insight"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-hairline bg-surface text-ink transition-colors hover:border-emerald-brand hover:text-emerald-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                <ChevronLeft className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => scrollInsightsBy("next")}
                aria-label="Next health insight"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-hairline bg-surface text-ink transition-colors hover:border-emerald-brand hover:text-emerald-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                <ChevronRight className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Contained horizontal snap-scroll carousel — guarantees zero page-level overflow */}
          <div className="mt-4 w-full overflow-hidden">
            <div
              ref={insightsScrollRef}
              className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {HEALTH_INSIGHTS.map((insight: CalorieHealthInsight) => {
                const Icon = INSIGHT_ICONS[insight.iconKey];
                const styles = INSIGHT_TONE_STYLES[insight.tone];

                return (
                  <article
                    key={insight.id}
                    className="flex w-[82vw] max-w-[330px] shrink-0 snap-start flex-col justify-between rounded-[24px] border border-hairline bg-surface p-5 sm:w-[330px]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${styles.badge}`}
                        >
                          <Icon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>{insight.tag}</span>
                        </span>
                        <span className="tnum text-xs font-bold text-ink-muted">
                          {insight.kcalImpactLabel}
                        </span>
                      </div>

                      <h3
                        lang="bn"
                        className="mt-3.5 bangla-safe font-display text-base font-bold text-ink"
                      >
                        {insight.titleBn}
                      </h3>
                      <p className="mt-2 bangla-safe text-sm text-ink-secondary">
                        {insight.bodyBn}
                      </p>
                    </div>

                    <div
                      className={`mt-4 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold ${styles.swap}`}
                    >
                      {insight.swapHighlight}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Contextual CTA bridging daily tracking to Dhaka homemade kitchens */}
        <section className="flex flex-col items-start justify-between gap-4 rounded-[24px] border border-[rgba(15,118,110,0.16)] bg-mint-soft/60 p-5 sm:flex-row sm:items-center sm:p-6">
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight text-emerald-badge">
              Everyday home style meal box khujchen?
            </h2>
            <p className="mt-1 bangla-safe text-sm text-ink-secondary">
              Apnar {targets.kcalTarget} kcal &amp; {targets.proteinTargetG}g protein target er
              shathe matched Dhaka home kitchens dekhun.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-emerald-brand px-5 text-sm font-bold text-white transition-colors hover:bg-emerald-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-deep"
            >
              Explore Kitchens
            </Link>
            <Link
              href="/diet"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-hairline bg-surface px-5 text-sm font-semibold text-ink transition-colors hover:border-emerald-brand hover:text-emerald-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
            >
              Build Free Diet Plan
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
