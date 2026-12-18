/**
 * Personal `Ojon Profile` hub (`/ojon`, `T-31`).
 * Organizes optional progressive single-topic bottom sheets (About Ojon, Body Basics,
 * Goals, Food Preferences, 5-Tap Lifestyle Habits, Streaks & Photo Check-ins, Weight
 * Journey SVG Sparkline, Story Card 9:16 PNG, Install App, and WhatsApp Cloud Sync)
 * with a live completeness ring and zero forced login walls.
 */
"use client";

import {
  Camera,
  CheckCircle2,
  ChefHat,
  ChevronRight,
  Cloud,
  Download,
  ExternalLink,
  Flame,
  HeartHandshake,
  Info,
  Loader2,
  MessageCircle,
  Play,
  Scale,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  Utensils,
  Volume2,
  VolumeX,
  Wallet,
  Zap,
} from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type FormEvent,
} from "react";

import { GlassSheet } from "@/components/GlassSheet";
import { InstallAppCard } from "@/components/InstallAppCard";
import { identifyAnonymousUser } from "@/lib/analytics";
import { isSoundMuted, playSonicLogo, setSoundMuted } from "@/lib/sonic-logo";
import type { Json, OjonGoalType, PublicUserDTO } from "@/lib/supabase/types";
import { getDhakaDateString } from "@/modules/calories/insights-data";
import {
  CHA_CUPS_VALUES,
  HABIT_QUESTIONS,
  PUSHUPS_VALUES,
  SCREEN_TIME_VALUES,
  SLEEP_HOURS_VALUES,
  WATER_GLASSES_VALUES,
  calculateOjonScore,
  isCompleteHabitAnswers,
  type HabitAnswers,
  type HabitQuestionId,
  type PartialHabitAnswers,
} from "../score";
import {
  DHAKA_AREAS,
  OJON_GOALS,
  type OjonActivityLevel,
  type OjonDietPreference,
  type OjonSex,
  type OjonSpiceLevel,
} from "../calculations";
import { useOjonProfile } from "../store";
import { useOjonStreaks } from "../streak-store";
import { STREAK_METADATA, getEffectiveStreakCount } from "../streaks";
import { HabitQuiz } from "./HabitQuiz";
import { ShareableScoreCard } from "./ShareableScoreCard";
import { WeightRuler } from "./WeightRuler";

const HABITS_STORAGE_KEY = "hk_ojon_habits_v1";
const EMPTY_HABITS: PartialHabitAnswers = Object.freeze({});

const SCREEN_SET = new Set<string>(SCREEN_TIME_VALUES);
const PUSHUPS_SET = new Set<string>(PUSHUPS_VALUES);
const CHA_SET = new Set<string>(CHA_CUPS_VALUES);
const SLEEP_SET = new Set<string>(SLEEP_HOURS_VALUES);
const WATER_SET = new Set<string>(WATER_GLASSES_VALUES);

const ALLERGY_OPTIONS = ["Nuts", "Dairy", "Prawn / Shellfish", "Egg", "Gluten", "Soy"] as const;

function sanitizeStoredHabits(raw: unknown): PartialHabitAnswers {
  if (!raw || typeof raw !== "object") return EMPTY_HABITS;
  const c = raw as Record<string, unknown>;
  const next: {
    -readonly [K in keyof PartialHabitAnswers]: PartialHabitAnswers[K];
  } = {};

  if (typeof c.screenTime === "string" && SCREEN_SET.has(c.screenTime)) {
    next.screenTime = c.screenTime as HabitAnswers["screenTime"];
  }
  if (typeof c.pushups === "string" && PUSHUPS_SET.has(c.pushups)) {
    next.pushups = c.pushups as HabitAnswers["pushups"];
  }
  if (typeof c.chaCups === "string" && CHA_SET.has(c.chaCups)) {
    next.chaCups = c.chaCups as HabitAnswers["chaCups"];
  }
  if (typeof c.sleepHours === "string" && SLEEP_SET.has(c.sleepHours)) {
    next.sleepHours = c.sleepHours as HabitAnswers["sleepHours"];
  }
  if (typeof c.waterGlasses === "string" && WATER_SET.has(c.waterGlasses)) {
    next.waterGlasses = c.waterGlasses as HabitAnswers["waterGlasses"];
  }
  return Object.keys(next).length > 0 ? next : EMPTY_HABITS;
}

const habitListeners = new Set<() => void>();
let cachedHabits: PartialHabitAnswers = EMPTY_HABITS;
let hasInitializedHabits = false;

function readStoredHabits(): PartialHabitAnswers {
  if (typeof window === "undefined") return EMPTY_HABITS;
  try {
    const raw = window.localStorage.getItem(HABITS_STORAGE_KEY);
    if (!raw) return EMPTY_HABITS;
    return sanitizeStoredHabits(JSON.parse(raw));
  } catch {
    return EMPTY_HABITS;
  }
}

function subscribeHabits(onChange: () => void): () => void {
  habitListeners.add(onChange);
  if (typeof window === "undefined") {
    return () => {
      habitListeners.delete(onChange);
    };
  }
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === HABITS_STORAGE_KEY) {
      cachedHabits = readStoredHabits();
      hasInitializedHabits = true;
      for (const fn of habitListeners) fn();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    habitListeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function getClientHabitsSnapshot(): PartialHabitAnswers {
  if (!hasInitializedHabits && typeof window !== "undefined") {
    cachedHabits = readStoredHabits();
    hasInitializedHabits = true;
  }
  return cachedHabits;
}

function persistHabits(next: unknown): PartialHabitAnswers {
  const sanitized = sanitizeStoredHabits(next);
  cachedHabits = sanitized;
  hasInitializedHabits = true;
  if (typeof window !== "undefined") {
    try {
      if (Object.keys(sanitized).length === 0) {
        window.localStorage.removeItem(HABITS_STORAGE_KEY);
      } else {
        window.localStorage.setItem(HABITS_STORAGE_KEY, JSON.stringify(sanitized));
      }
    } catch {
      // Non-fatal.
    }
  }
  for (const fn of habitListeners) fn();
  return sanitized;
}

interface CloudOjonProfile {
  readonly weight_kg: number | null;
  readonly goal_type: OjonGoalType | null;
  readonly habits_json: Json;
}

interface PendingInboundAuth {
  readonly verificationId: string;
  readonly nonce: string;
  readonly waVerifyUrl: string | null;
}

type ActiveSheetId =
  | null
  | "about"
  | "body"
  | "goals"
  | "food"
  | "habits"
  | "streaks"
  | "journey"
  | "story"
  | "install"
  | "sync";

export function OjonProfilePageClient() {
  const { profile, targets, setGoal, setAreaSlug, updateProfile } = useOjonProfile();
  const { streaks, topStreak, auraPoints, weightLog, checkInPhoto, logWeight } =
    useOjonStreaks();

  const habits = useSyncExternalStore(
    subscribeHabits,
    getClientHabitsSnapshot,
    () => EMPTY_HABITS
  );

  const [activeSheet, setActiveSheet] = useState<ActiveSheetId>(null);
  const [soundMuted, setSoundMutedState] = useState(false);

  const [authUser, setAuthUser] = useState<PublicUserDTO | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [phoneInput, setPhoneInput] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [honeypotInput, setHoneypotInput] = useState("");
  const [authPending, setAuthPending] = useState<PendingInboundAuth | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [photoBusyType, setPhotoBusyType] = useState<"plate_drop" | "gym_receipt" | null>(
    null
  );
  const [streakToast, setStreakToast] = useState<string | null>(null);

  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      setSoundMutedState(isSoundMuted());
    });
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, []);

  const scoreResult = useMemo(() => {
    if (!isCompleteHabitAnswers(habits)) return null;
    return calculateOjonScore(habits, {
      weightKg: profile.weightKg,
      goal: profile.goal,
    });
  }, [habits, profile.goal, profile.weightKg]);

  const syncProfileToCloud = useCallback(
    async (
      nextHabits: PartialHabitAnswers,
      nextWeightKg: number,
      nextGoal: OjonGoalType,
      nextKcalTarget: number,
      nextProteinG: number,
      nextAreaSlug: string
    ) => {
      setIsSyncing(true);
      try {
        const computedScore = isCompleteHabitAnswers(nextHabits)
          ? calculateOjonScore(nextHabits, {
              weightKg: nextWeightKg,
              goal: nextGoal,
            }).score
          : null;

        const res = await fetch("/api/ojon-profile", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            weight_kg: nextWeightKg,
            goal_type: nextGoal,
            daily_calorie_target: nextKcalTarget,
            daily_protein_g: nextProteinG,
            habits_json: {
              ...nextHabits,
              ...(nextAreaSlug !== "all" ? { areaSlug: nextAreaSlug } : {}),
            },
            ojon_score: computedScore,
          }),
        });
        if (res.ok) {
          setSyncNotice("Synced to your WhatsApp cloud profile.");
        }
      } catch {
        // Keep local state on slow 4G.
      } finally {
        setIsSyncing(false);
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    const loadSession = async () => {
      try {
        const meRes = await fetch("/api/auth/me", { cache: "no-store" });
        if (!active || !meRes.ok) return;
        const meJson = (await meRes.json()) as {
          ok?: boolean;
          data?: { authenticated?: boolean; user?: PublicUserDTO | null };
        };
        const user =
          meJson.ok && meJson.data?.authenticated && meJson.data.user
            ? meJson.data.user
            : null;
        if (!active || !user) return;
        setAuthUser(user);

        const profRes = await fetch("/api/ojon-profile", { cache: "no-store" });
        if (!active || !profRes.ok) return;
        const profJson = (await profRes.json()) as {
          ok?: boolean;
          data?: { profile?: CloudOjonProfile | null };
        };
        const cloud = profJson.data?.profile;
        if (!cloud) return;

        if (Object.keys(getClientHabitsSnapshot()).length === 0 && cloud.habits_json) {
          persistHabits(cloud.habits_json);
        }
        if (cloud.weight_kg || cloud.goal_type) {
          updateProfile({
            ...(typeof cloud.weight_kg === "number" ? { weightKg: cloud.weight_kg } : {}),
            ...(cloud.goal_type ? { goal: cloud.goal_type } : {}),
          });
        }
      } catch {
        // Guest fallback.
      }
    };
    void loadSession();
    return () => {
      active = false;
    };
  }, [updateProfile]);

  const handleSelectAnswer = useCallback(
    <K extends HabitQuestionId>(questionId: K, value: HabitAnswers[K]) => {
      const next = persistHabits({ ...getClientHabitsSnapshot(), [questionId]: value });
      if (authUser && isCompleteHabitAnswers(next)) {
        void syncProfileToCloud(
          next,
          profile.weightKg,
          profile.goal,
          targets.kcalTarget,
          targets.proteinTargetG,
          profile.areaSlug
        );
      }
    },
    [
      authUser,
      profile.areaSlug,
      profile.goal,
      profile.weightKg,
      syncProfileToCloud,
      targets.kcalTarget,
      targets.proteinTargetG,
    ]
  );

  const handleResetQuiz = useCallback(() => {
    persistHabits(EMPTY_HABITS);
    setSyncNotice(null);
  }, []);

  const handleWhatsAppSignIn = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (authSubmitting) return;
      setAuthSubmitting(true);
      setAuthError(null);

      try {
        const res = await fetch("/api/auth/whatsapp/init", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            phone: phoneInput,
            fullName: nameInput.trim() || undefined,
            areaSlug: profile.areaSlug !== "all" ? profile.areaSlug : undefined,
            company_website: honeypotInput,
          }),
        });
        const payload = (await res.json()) as {
          ok?: boolean;
          data?: {
            verified?: boolean;
            verificationId?: string | null;
            nonce?: string | null;
            waVerifyUrl?: string | null;
            user?: PublicUserDTO | null;
          };
          error?: { message?: string };
        };
        if (!res.ok || !payload.ok || !payload.data) {
          setAuthError(
            payload.error?.message ?? "Valid Bangladeshi WhatsApp number din (01XXXXXXXXX)."
          );
          return;
        }
        if (payload.data.verified && payload.data.user) {
          const verifiedUser = payload.data.user;
          setAuthUser(verifiedUser);
          identifyAnonymousUser(verifiedUser.id);
          window.dispatchEvent(new Event("hk-auth-changed"));
          setAuthPending(null);
          await syncProfileToCloud(
            getClientHabitsSnapshot(),
            profile.weightKg,
            profile.goal,
            targets.kcalTarget,
            targets.proteinTargetG,
            profile.areaSlug
          );
          return;
        }
        if (payload.data.verificationId && payload.data.nonce) {
          const verificationId = payload.data.verificationId;
          setAuthPending({
            verificationId,
            nonce: payload.data.nonce,
            waVerifyUrl: payload.data.waVerifyUrl ?? null,
          });
          if (pollTimerRef.current) clearInterval(pollTimerRef.current);
          pollTimerRef.current = setInterval(async () => {
            try {
              const sRes = await fetch(
                `/api/auth/whatsapp/status?verificationId=${encodeURIComponent(verificationId)}`,
                { cache: "no-store" }
              );
              if (!sRes.ok) return;
              const sJson = (await sRes.json()) as {
                data?: { status?: string; user?: PublicUserDTO | null };
              };
              if (sJson.data?.status === "verified" && sJson.data.user) {
                if (pollTimerRef.current) clearInterval(pollTimerRef.current);
                setAuthUser(sJson.data.user);
                identifyAnonymousUser(sJson.data.user.id);
                window.dispatchEvent(new Event("hk-auth-changed"));
                setAuthPending(null);
              }
            } catch {
              // Ignore polling hiccups.
            }
          }, 2200);
        }
      } catch {
        setAuthError("Network slow lagche — try again.");
      } finally {
        setAuthSubmitting(false);
      }
    },
    [
      authSubmitting,
      honeypotInput,
      nameInput,
      phoneInput,
      profile.areaSlug,
      profile.goal,
      profile.weightKg,
      syncProfileToCloud,
      targets.kcalTarget,
      targets.proteinTargetG,
    ]
  );

  const handlePhotoUpload = useCallback(
    async (type: "plate_drop" | "gym_receipt", e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      setPhotoBusyType(type);
      setStreakToast(null);
      try {
        const res = await checkInPhoto(type, file);
        setStreakToast(
          res.incremented
            ? `Streak W! +${res.auraEarned} Aura locked in.`
            : "Today's photo updated on this device."
        );
      } catch {
        setStreakToast("Could not process photo — pick a clearer image.");
      } finally {
        setPhotoBusyType(null);
      }
    },
    [checkInPhoto]
  );

  // Profile completeness percentage across 8 optional dimensions
  const completenessPct = useMemo(() => {
    let done = 2; // weight + goal always have active baseline
    if (profile.areaSlug !== "all") done += 1;
    if (profile.heightCm && profile.ageYears && profile.sex) done += 1;
    if (profile.targetWeightKg || profile.activityLevel) done += 1;
    if (profile.dietPreference || profile.budgetPerMealBdt || profile.spiceLevel) done += 1;
    if (scoreResult) done += 1;
    if (topStreak > 0) done += 1;
    return Math.round((done / 8) * 100);
  }, [profile, scoreResult, topStreak]);

  const resolvedName = profile.displayName || authUser?.display_name || "Guest";
  const avatarInitial = resolvedName.charAt(0).toUpperCase();
  const todayDhaka = getDhakaDateString();
  const answeredHabitCount = HABIT_QUESTIONS.filter((q) => Boolean(habits[q.id])).length;

  // Weight Journey SVG sparkline coordinates
  const sparkline = useMemo(() => {
    const pts =
      weightLog.length > 0
        ? weightLog
        : [{ date: todayDhaka, weightKg: profile.weightKg }];
    if (pts.length === 1) {
      return {
        pointsAttr: "12,36 288,36",
        minKg: pts[0]!.weightKg,
        maxKg: pts[0]!.weightKg,
        count: 1,
      };
    }
    const weights = pts.map((p) => p.weightKg);
    const minKg = Math.min(...weights);
    const maxKg = Math.max(...weights);
    const span = Math.max(1, maxKg - minKg);
    const coords = pts.map((pt, idx) => {
      const x = Math.round(12 + (idx / (pts.length - 1)) * 276);
      const y = Math.round(58 - ((pt.weightKg - minKg) / span) * 44);
      return `${x},${y}`;
    });
    return {
      pointsAttr: coords.join(" "),
      minKg,
      maxKg,
      count: pts.length,
    };
  }, [profile.weightKg, todayDhaka, weightLog]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
      {/* 1. Profile Hero Card + Completeness Ring */}
      <section
        aria-label="Ojon Profile Summary"
        style={{ backgroundImage: "var(--grad-hero-mesh)" }}
        className="rounded-[28px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 shadow-[0_8px_28px_rgba(17,24,21,0.04)] sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-brand font-display text-xl font-extrabold text-surface">
              {avatarInitial}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate font-display text-2xl font-extrabold tracking-tight text-ink">
                  Ojon Profile
                </h1>
                <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-xs font-bold text-[#065F46]">
                  {resolvedName}
                </span>
              </div>
              <p className="mt-1 bangla-safe text-xs font-medium text-ink-secondary sm:text-sm">
                {scoreResult ? (
                  <>
                    <strong
                      data-testid="ojon-archetype-name"
                      className="font-bold text-[#065F46]"
                    >
                      {scoreResult.archetype}
                    </strong>{" "}
                    · Score{" "}
                    <strong
                      data-testid="ojon-score-value"
                      className="tnum font-extrabold text-ink"
                    >
                      {scoreResult.score}
                    </strong>
                    /100
                  </>
                ) : (
                  "Personalize at your own pace — every answer sharpens your Dhaka meal picks."
                )}
              </p>
            </div>
          </div>

          {/* Completeness SVG Ring */}
          <div className="flex shrink-0 flex-col items-center">
            <div className="relative flex h-14 w-14 items-center justify-center">
              <svg viewBox="0 0 44 44" className="h-14 w-14" aria-hidden="true">
                <circle
                  cx="22"
                  cy="22"
                  r="18"
                  fill="none"
                  stroke="rgba(17,24,21,0.08)"
                  strokeWidth="4"
                />
                <circle
                  cx="22"
                  cy="22"
                  r="18"
                  fill="none"
                  stroke="#0F766E"
                  strokeWidth="4"
                  strokeLinecap="round"
                  transform="rotate(-90 22 22)"
                  pathLength={100}
                  strokeDasharray={`${completenessPct} 100`}
                />
              </svg>
              <span className="tnum absolute text-xs font-extrabold text-ink">
                {completenessPct}%
              </span>
            </div>
          </div>
        </div>

        <p className="mt-3 text-xs font-semibold text-ink-secondary">
          <span className="tnum font-bold text-[#065F46]">{completenessPct}% done</span> —
          finish optional cards below for sharper macro &amp; dish picks.
        </p>

        {/* Aura & Streak pills */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="tnum inline-flex items-center gap-1.5 rounded-full border border-[rgba(234,88,12,0.2)] bg-apricot-soft px-3 py-1 text-xs font-bold text-[#9A3412]">
            <Flame className="h-3.5 w-3.5 text-terracotta" aria-hidden="true" />
            <span>{topStreak}d top streak</span>
          </span>
          <span className="tnum inline-flex items-center gap-1.5 rounded-full border border-[rgba(15,118,110,0.2)] bg-mint-soft px-3 py-1 text-xs font-bold text-[#065F46]">
            <Zap className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
            <span>{auraPoints} Aura</span>
          </span>
        </div>

        {/* 2. 4-Column Stat Bar (.tnum) */}
        <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-2xl border border-[rgba(17,24,21,0.08)] bg-canvas px-3.5 py-2.5">
            <dt className="text-[11px] font-semibold text-ink-muted">Weight</dt>
            <dd className="tnum mt-0.5 font-display text-lg font-extrabold text-ink">
              {profile.weightKg} kg
            </dd>
          </div>
          <div className="rounded-2xl border border-[rgba(17,24,21,0.08)] bg-canvas px-3.5 py-2.5">
            <dt className="text-[11px] font-semibold text-ink-muted">Goal</dt>
            <dd className="mt-0.5 truncate font-display text-sm font-extrabold text-ink">
              {targets.goalMeta.shortLabel}
            </dd>
          </div>
          <div className="rounded-2xl border border-[rgba(17,24,21,0.08)] bg-canvas px-3.5 py-2.5">
            <dt className="text-[11px] font-semibold text-ink-muted">Daily Target</dt>
            <dd className="tnum mt-0.5 font-display text-lg font-extrabold text-ink">
              {targets.kcalTarget} <span className="text-xs font-semibold">kcal</span>
            </dd>
          </div>
          <div className="rounded-2xl border border-[rgba(17,24,21,0.08)] bg-canvas px-3.5 py-2.5">
            <dt className="text-[11px] font-semibold text-ink-muted">Protein</dt>
            <dd className="tnum mt-0.5 font-display text-lg font-extrabold text-[#065F46]">
              {targets.proteinTargetG}g
            </dd>
          </div>
        </dl>
      </section>

      {/* 3. Progressive Single-Topic Profile List Rows */}
      <div className="mt-6 space-y-5">
        <section aria-label="Personalize Your Ojon">
          <h2 className="px-1 font-display text-xs font-extrabold tracking-tight text-ink-secondary">
            Personalize Ojon (All Optional)
          </h2>
          <div className="mt-2 divide-y divide-[rgba(17,24,21,0.06)] overflow-hidden rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface">
            <button
              type="button"
              onClick={() => setActiveSheet("about")}
              data-testid="profile-row-about"
              className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
            >
              <span className="flex items-center gap-3">
                <Info className="h-5 w-5 shrink-0 text-emerald-brand" aria-hidden="true" />
                <span>
                  <span className="block font-display text-sm font-bold text-ink">
                    About Ojon
                  </span>
                  <span className="block bangla-safe text-xs text-ink-secondary">
                    How Ojon calculates macros &amp; keeps your data private
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setActiveSheet("body")}
              data-testid="profile-row-body"
              className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
            >
              <span className="flex items-center gap-3">
                <Scale className="h-5 w-5 shrink-0 text-emerald-brand" aria-hidden="true" />
                <span>
                  <span className="block font-display text-sm font-bold text-ink">
                    Body Basics
                  </span>
                  <span className="tnum block text-xs text-ink-secondary">
                    {profile.weightKg} kg
                    {profile.heightCm ? ` · ${profile.heightCm} cm` : ""}
                    {profile.ageYears ? ` · ${profile.ageYears} yrs` : " · Add height & age"}
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setActiveSheet("goals")}
              data-testid="profile-row-goals"
              className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
            >
              <span className="flex items-center gap-3">
                <SlidersHorizontal
                  className="h-5 w-5 shrink-0 text-emerald-brand"
                  aria-hidden="true"
                />
                <span>
                  <span className="block font-display text-sm font-bold text-ink">
                    Goals &amp; Neighborhood
                  </span>
                  <span className="tnum block text-xs text-ink-secondary">
                    {targets.goalMeta.shortLabel} ·{" "}
                    {targets.area ? targets.area.nameEn : "All Dhaka"}
                    {profile.targetWeightKg ? ` · Target ${profile.targetWeightKg} kg` : ""}
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setActiveSheet("food")}
              data-testid="profile-row-food"
              className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
            >
              <span className="flex items-center gap-3">
                <Utensils className="h-5 w-5 shrink-0 text-emerald-brand" aria-hidden="true" />
                <span>
                  <span className="block font-display text-sm font-bold text-ink">
                    Food Preferences
                  </span>
                  <span className="tnum block text-xs text-ink-secondary">
                    {profile.dietPreference ? profile.dietPreference.toUpperCase() : "Any style"}
                    {profile.budgetPerMealBdt ? ` · ৳${profile.budgetPerMealBdt}/meal` : ""}
                    {profile.spiceLevel ? ` · ${profile.spiceLevel} spice` : ""}
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setActiveSheet("habits")}
              data-testid="profile-row-habits"
              className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
            >
              <span className="flex items-center gap-3">
                <Sparkles className="h-5 w-5 shrink-0 text-terracotta" aria-hidden="true" />
                <span>
                  <span className="block font-display text-sm font-bold text-ink">
                    Lifestyle Habits (5-Tap Check)
                  </span>
                  <span className="tnum block text-xs text-ink-secondary">
                    {scoreResult
                      ? `Score ${scoreResult.score}/100 · ${scoreResult.archetype}`
                      : `${answeredHabitCount}/5 habits answered — tap to unlock Ojon Score`}
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            </button>
          </div>
        </section>

        {/* Progress, Rewards & Sharing */}
        <section aria-label="Progress and Rewards">
          <h2 className="px-1 font-display text-xs font-extrabold tracking-tight text-ink-secondary">
            Streaks, Progress &amp; Rewards
          </h2>
          <div className="mt-2 divide-y divide-[rgba(17,24,21,0.06)] overflow-hidden rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface">
            <button
              type="button"
              onClick={() => setActiveSheet("streaks")}
              data-testid="profile-row-streaks"
              className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
            >
              <span className="flex items-center gap-3">
                <Flame className="h-5 w-5 shrink-0 text-terracotta" aria-hidden="true" />
                <span>
                  <span className="block font-display text-sm font-bold text-ink">
                    Streaks &amp; Photo Drops
                  </span>
                  <span className="tnum block text-xs text-ink-secondary">
                    {topStreak}d active streak · {auraPoints} Aura · Plate Drop &amp; Gym Receipt
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setActiveSheet("journey")}
              data-testid="profile-row-journey"
              className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
            >
              <span className="flex items-center gap-3">
                <TrendingUp className="h-5 w-5 shrink-0 text-emerald-brand" aria-hidden="true" />
                <span>
                  <span className="block font-display text-sm font-bold text-ink">
                    Weight Journey
                  </span>
                  <span className="tnum block text-xs text-ink-secondary">
                    {sparkline.count} check-in{sparkline.count === 1 ? "" : "s"} logged on device
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            </button>

            <Link
              href="/wallet"
              data-testid="profile-row-wallet"
              className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
            >
              <span className="flex items-center gap-3">
                <Wallet className="h-5 w-5 shrink-0 text-emerald-brand" aria-hidden="true" />
                <span>
                  <span className="block font-display text-sm font-bold text-ink">
                    HealthyWallet
                  </span>
                  <span className="block bangla-safe text-xs text-ink-secondary">
                    ৳10 verified photo review credits, vouchers &amp; bKash/Nagad payout
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            </Link>

            <button
              type="button"
              onClick={() => setActiveSheet(scoreResult ? "story" : "habits")}
              data-testid="profile-row-story"
              className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
            >
              <span className="flex items-center gap-3">
                <HeartHandshake
                  className="h-5 w-5 shrink-0 text-terracotta"
                  aria-hidden="true"
                />
                <span>
                  <span className="block font-display text-sm font-bold text-ink">
                    Story Card (9:16 PNG)
                  </span>
                  <span className="block text-xs text-ink-secondary">
                    {scoreResult
                      ? "Download zero-PII 1080×1920 Dhaka Health Score card"
                      : "Complete 5-tap habit check first to generate card"}
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            </button>
          </div>
        </section>

        {/* App, Cloud & Kitchen Partner Settings */}
        <section aria-label="App Settings and Cloud Sync">
          <h2 className="px-1 font-display text-xs font-extrabold tracking-tight text-ink-secondary">
            App, Cloud &amp; Kitchens
          </h2>
          <div className="mt-2 divide-y divide-[rgba(17,24,21,0.06)] overflow-hidden rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface">
            <button
              type="button"
              onClick={() => setActiveSheet("install")}
              data-testid="profile-row-install"
              className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
            >
              <span className="flex items-center gap-3">
                <Download className="h-5 w-5 shrink-0 text-emerald-brand" aria-hidden="true" />
                <span>
                  <span className="block font-display text-sm font-bold text-ink">
                    Install App
                  </span>
                  <span className="block text-xs text-ink-secondary">
                    Pin HealthyKhai to your home screen for 1-tap launch
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setActiveSheet("sync")}
              data-testid="profile-row-sync"
              className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
            >
              <span className="flex items-center gap-3">
                <Cloud className="h-5 w-5 shrink-0 text-emerald-brand" aria-hidden="true" />
                <span>
                  <span className="block font-display text-sm font-bold text-ink">
                    Cloud Sync
                  </span>
                  <span className="block text-xs text-ink-secondary">
                    {authUser
                      ? `Connected as ${authUser.display_name || "Verified Eater"}`
                      : "Optional WhatsApp backup across devices"}
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                const next = !soundMuted;
                setSoundMutedState(next);
                setSoundMuted(next);
                if (!next) playSonicLogo();
              }}
              data-testid="profile-row-sound"
              className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
            >
              <span className="flex items-center gap-3">
                {soundMuted ? (
                  <VolumeX className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-5 w-5 shrink-0 text-emerald-brand" aria-hidden="true" />
                )}
                <span>
                  <span className="block font-display text-sm font-bold text-ink">
                    Sound Effects
                  </span>
                  <span className="block text-xs text-ink-secondary">
                    Intro chime is currently {soundMuted ? "Muted" : "On"}
                  </span>
                </span>
              </span>
              <span className="rounded-full bg-subtle px-3 py-1 text-xs font-bold text-ink">
                {soundMuted ? "Off" : "On"}
              </span>
            </button>

            <Link
              href="/?intro=1"
              data-testid="profile-row-replay-intro"
              className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
            >
              <span className="flex items-center gap-3">
                <Play className="h-5 w-5 shrink-0 text-emerald-brand" aria-hidden="true" />
                <span>
                  <span className="block font-display text-sm font-bold text-ink">
                    Replay Intro
                  </span>
                  <span className="block text-xs text-ink-secondary">
                    Launch the sonic intro &amp; quick weight walkthrough
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            </Link>

            <Link
              href="/list-your-kitchen"
              data-testid="profile-row-kitchen"
              className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
            >
              <span className="flex items-center gap-3">
                <ChefHat className="h-5 w-5 shrink-0 text-[#9A3412]" aria-hidden="true" />
                <span>
                  <span className="block font-display text-sm font-bold text-ink">
                    Open a Home Kitchen
                  </span>
                  <span className="block bangla-safe text-xs text-ink-secondary">
                    ৳0 commission — sell healthy homemade meals in your Dhaka neighborhood
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>

      {/* ================= SINGLE-TOPIC PROGRESSIVE SHEETS ================= */}

      {/* Sheet 1: About Ojon */}
      <GlassSheet
        isOpen={activeSheet === "about"}
        onClose={() => setActiveSheet(null)}
        title="About Ojon"
        description="Apnar personal Dhaka nutrition & habit companion."
      >
        <div className="space-y-3 bangla-safe text-sm leading-relaxed text-ink-secondary">
          <p>
            <strong className="text-ink">Ojon (ওজন)</strong> holo HealthyKhai-er calm,
            zero-body-shaming health engine. Konokichu force na kore apnar ojon, height,
            habits, ar Dhaka food preference theke real homemade plates ar macro targets tune kore.
          </p>
          <p>
            Shob extra biometrics (height, age, allergies, streak photos) strictly apnar
            device-er <code className="rounded bg-subtle px-1.5 py-0.5 text-xs">localStorage</code>-e
            save thake — zero data selling, zero guilt.
          </p>
        </div>
      </GlassSheet>

      {/* Sheet 2: Body Basics */}
      <GlassSheet
        isOpen={activeSheet === "body"}
        onClose={() => setActiveSheet(null)}
        title="Body Basics"
        description="Height, age, ar sex dile Mifflin-St Jeor formula aro sharp hoy."
      >
        <div className="space-y-4">
          <WeightRuler
            sliderId="profile-weight-slider"
            onWeightCommitted={(kg) => logWeight(kg)}
          />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ojon-height-cm" className="block text-xs font-bold text-ink-secondary">
                Height (cm)
              </label>
              <input
                id="ojon-height-cm"
                type="number"
                min={110}
                max={230}
                placeholder="e.g. 168…"
                value={profile.heightCm ?? ""}
                onChange={(e) =>
                  updateProfile({
                    heightCm: e.target.value ? Number(e.target.value) : null,
                  })
                }
                className="mt-1 min-h-[44px] w-full rounded-2xl border border-[rgba(17,24,21,0.12)] bg-canvas px-3.5 text-base font-semibold text-ink"
              />
            </div>

            <div>
              <label htmlFor="ojon-age-yrs" className="block text-xs font-bold text-ink-secondary">
                Age (years)
              </label>
              <input
                id="ojon-age-yrs"
                type="number"
                min={13}
                max={100}
                placeholder="e.g. 25…"
                value={profile.ageYears ?? ""}
                onChange={(e) =>
                  updateProfile({
                    ageYears: e.target.value ? Number(e.target.value) : null,
                  })
                }
                className="mt-1 min-h-[44px] w-full rounded-2xl border border-[rgba(17,24,21,0.12)] bg-canvas px-3.5 text-base font-semibold text-ink"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-bold text-ink-secondary">Sex (for BMR math)</span>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {(["male", "female", "other"] as readonly OjonSex[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => updateProfile({ sex: s })}
                  className={`min-h-[44px] rounded-full border text-xs font-bold capitalize touch-manipulation ${
                    profile.sex === s
                      ? "border-emerald-brand bg-mint-soft text-[#065F46]"
                      : "border-[rgba(17,24,21,0.1)] bg-canvas text-ink"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="ojon-nickname" className="block text-xs font-bold text-ink-secondary">
              Display Nickname
            </label>
            <input
              id="ojon-nickname"
              type="text"
              maxLength={40}
              placeholder="e.g. Ariyan…"
              value={profile.displayName ?? ""}
              onChange={(e) =>
                updateProfile({
                  displayName: e.target.value.trim() ? e.target.value : null,
                })
              }
              className="mt-1 min-h-[44px] w-full rounded-2xl border border-[rgba(17,24,21,0.12)] bg-canvas px-3.5 text-base font-semibold text-ink"
            />
          </div>
        </div>
      </GlassSheet>

      {/* Sheet 3: Goals & Neighborhood */}
      <GlassSheet
        isOpen={activeSheet === "goals"}
        onClose={() => setActiveSheet(null)}
        title="Goals & Neighborhood"
        description="Tune your goal, target weight, daily movement, and Dhaka area."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-2">
            {OJON_GOALS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setGoal(g.id)}
                className={`flex min-h-[48px] items-center justify-between rounded-2xl border px-4 py-2.5 text-left text-sm font-bold touch-manipulation ${
                  profile.goal === g.id
                    ? "border-emerald-brand bg-mint-soft text-[#065F46]"
                    : "border-[rgba(17,24,21,0.1)] bg-canvas text-ink"
                }`}
              >
                <span>{g.label}</span>
                <span className="tnum text-xs text-ink-secondary">{g.budgetLabel}</span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ojon-target-kg" className="block text-xs font-bold text-ink-secondary">
                Target Weight (kg)
              </label>
              <input
                id="ojon-target-kg"
                type="number"
                min={38}
                max={130}
                placeholder="e.g. 64…"
                value={profile.targetWeightKg ?? ""}
                onChange={(e) =>
                  updateProfile({
                    targetWeightKg: e.target.value ? Number(e.target.value) : null,
                  })
                }
                className="mt-1 min-h-[44px] w-full rounded-2xl border border-[rgba(17,24,21,0.12)] bg-canvas px-3.5 text-base font-semibold text-ink"
              />
            </div>

            <div>
              <label htmlFor="ojon-activity" className="block text-xs font-bold text-ink-secondary">
                Activity Level
              </label>
              <select
                id="ojon-activity"
                value={profile.activityLevel ?? "light"}
                onChange={(e) =>
                  updateProfile({ activityLevel: e.target.value as OjonActivityLevel })
                }
                className="mt-1 min-h-[44px] w-full rounded-2xl border border-[rgba(17,24,21,0.12)] bg-canvas px-3 text-base font-semibold text-ink"
              >
                <option value="sedentary">Desk / Sedentary</option>
                <option value="light">Light Walk (1-2x/wk)</option>
                <option value="moderate">Gym / Active (3-4x/wk)</option>
                <option value="active">Daily Athlete (5x+/wk)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="ojon-profile-area" className="block text-xs font-bold text-ink-secondary">
              Dhaka Neighborhood
            </label>
            <select
              id="ojon-profile-area"
              value={profile.areaSlug}
              onChange={(e) => setAreaSlug(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-2xl border border-[rgba(17,24,21,0.12)] bg-canvas px-3.5 text-base font-semibold text-ink"
            >
              <option value="all">All Dhaka</option>
              {DHAKA_AREAS.map((a) => (
                <option key={a.slug} value={a.slug}>
                  {a.nameEn} ({a.nameBn})
                </option>
              ))}
            </select>
          </div>
        </div>
      </GlassSheet>

      {/* Sheet 4: Food Preferences */}
      <GlassSheet
        isOpen={activeSheet === "food"}
        onClose={() => setActiveSheet(null)}
        title="Food Preferences"
        description="Apnar plate style, budget, spice tolerance, ar allergies lock in korun."
      >
        <div className="space-y-4">
          <div>
            <span className="block text-xs font-bold text-ink-secondary">Preferred Protein</span>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {(
                [
                  { id: "everything", label: "Everything" },
                  { id: "chicken", label: "Chicken & Egg" },
                  { id: "fish", label: "Deshi Fish & Veg" },
                  { id: "veg", label: "Pure Vegetarian" },
                ] as ReadonlyArray<{ id: OjonDietPreference; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateProfile({ dietPreference: opt.id })}
                  className={`min-h-[44px] rounded-2xl border px-3 text-xs font-bold touch-manipulation ${
                    profile.dietPreference === opt.id
                      ? "border-emerald-brand bg-mint-soft text-[#065F46]"
                      : "border-[rgba(17,24,21,0.1)] bg-canvas text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ojon-meal-budget" className="block text-xs font-bold text-ink-secondary">
                Budget / Meal (৳)
              </label>
              <input
                id="ojon-meal-budget"
                type="number"
                min={60}
                max={1500}
                step={10}
                placeholder="e.g. 180…"
                value={profile.budgetPerMealBdt ?? ""}
                onChange={(e) =>
                  updateProfile({
                    budgetPerMealBdt: e.target.value ? Number(e.target.value) : null,
                  })
                }
                className="mt-1 min-h-[44px] w-full rounded-2xl border border-[rgba(17,24,21,0.12)] bg-canvas px-3.5 text-base font-semibold text-ink"
              />
            </div>

            <div>
              <span className="block text-xs font-bold text-ink-secondary">Spice Level</span>
              <div className="mt-1 grid grid-cols-3 gap-1.5">
                {(["mild", "medium", "spicy"] as readonly OjonSpiceLevel[]).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => updateProfile({ spiceLevel: sp })}
                    className={`min-h-[44px] rounded-xl border text-xs font-bold capitalize touch-manipulation ${
                      profile.spiceLevel === sp
                        ? "border-emerald-brand bg-mint-soft text-[#065F46]"
                        : "border-[rgba(17,24,21,0.1)] bg-canvas text-ink"
                    }`}
                  >
                    {sp}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <span className="block text-xs font-bold text-ink-secondary">Allergies (Tap to toggle)</span>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {ALLERGY_OPTIONS.map((item) => {
                const current = profile.allergies ?? [];
                const active = current.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => {
                      const next = active
                        ? current.filter((x) => x !== item)
                        : [...current, item];
                      updateProfile({ allergies: next });
                    }}
                    className={`min-h-[44px] rounded-full border px-3.5 text-xs font-bold touch-manipulation ${
                      active
                        ? "border-terracotta bg-apricot-soft text-[#9A3412]"
                        : "border-[rgba(17,24,21,0.1)] bg-canvas text-ink-secondary"
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </GlassSheet>

      {/* Sheet 5: Lifestyle Habits (HabitQuiz) */}
      <GlassSheet
        isOpen={activeSheet === "habits"}
        onClose={() => setActiveSheet(null)}
        title="5-Tap Lifestyle Check"
        description="Screen time, push-ups, cha, ghum, ar pani — unlock your 0-100 Ojon Score."
        maxWidthClassName="max-w-xl"
      >
        <div className="space-y-4">
          <HabitQuiz
            answers={habits}
            scoreResult={scoreResult}
            onSelectAnswer={handleSelectAnswer}
            onResetQuiz={handleResetQuiz}
          />
          {scoreResult ? (
            <button
              type="button"
              onClick={() => setActiveSheet("story")}
              data-testid="open-story-card-from-quiz-btn"
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-bold text-surface hover:bg-emerald-deep"
            >
              <span>Open 9:16 Story Card</span>
            </button>
          ) : null}
        </div>
      </GlassSheet>

      {/* Sheet 6: Streaks & Photo Check-ins */}
      <GlassSheet
        isOpen={activeSheet === "streaks"}
        onClose={() => setActiveSheet(null)}
        title="Streaks & Aura"
        description="+10 Aura per check-in, +50 bonus every 7-day milestone. Photos stay private on this device."
        maxWidthClassName="max-w-xl"
      >
        <div className="space-y-3">
          {streakToast ? (
            <p
              role="status"
              className="rounded-2xl border border-[rgba(15,118,110,0.2)] bg-mint-soft px-3.5 py-2 text-xs font-bold text-[#065F46]"
            >
              {streakToast}
            </p>
          ) : null}

          {STREAK_METADATA.map((meta) => {
            const rec = streaks.items[meta.id];
            const activeCount = getEffectiveStreakCount(rec, meta.id, todayDhaka);
            const isPhoto = meta.id === "plate_drop" || meta.id === "gym_receipt";

            return (
              <div
                key={meta.id}
                className="rounded-[20px] border border-[rgba(17,24,21,0.08)] bg-canvas p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-sm font-bold text-ink">
                        {meta.title}
                      </h3>
                      <span className="rounded-full bg-subtle px-2 py-0.5 text-[10px] font-bold text-ink-secondary">
                        {meta.cadenceLabel}
                      </span>
                    </div>
                    <p className="mt-1 bangla-safe text-xs text-ink-secondary">
                      {meta.descriptionBn}
                    </p>
                  </div>

                  <div className="tnum shrink-0 text-right">
                    <p className="font-display text-lg font-extrabold text-terracotta">
                      {activeCount}d
                    </p>
                    <p className="text-[10px] font-semibold text-ink-muted">
                      Best {rec.best}d
                    </p>
                  </div>
                </div>

                {isPhoto ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-emerald-brand px-4 py-2 text-xs font-bold text-surface hover:bg-emerald-deep">
                      {photoBusyType === meta.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Drop Photo (+10 Aura)</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        disabled={photoBusyType !== null}
                        onChange={(e) =>
                          void handlePhotoUpload(
                            meta.id as "plate_drop" | "gym_receipt",
                            e
                          )
                        }
                        className="sr-only"
                      />
                    </label>

                    {rec.photos.length > 0 ? (
                      <div className="flex items-center gap-1.5">
                        {rec.photos.slice(0, 4).map((thumb) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            key={thumb.date}
                            src={thumb.dataUrl}
                            alt={`${meta.title} ${thumb.date}`}
                            width={36}
                            height={36}
                            className="h-9 w-9 rounded-xl border border-[rgba(17,24,21,0.1)] object-cover"
                          />
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </GlassSheet>

      {/* Sheet 7: Weight Journey SVG Sparkline */}
      <GlassSheet
        isOpen={activeSheet === "journey"}
        onClose={() => setActiveSheet(null)}
        title="Weight Journey"
        description="Steady weekly trend beats overnight crash diets."
      >
        <div className="space-y-4">
          <div className="rounded-[22px] border border-[rgba(17,24,21,0.08)] bg-canvas p-4">
            <div className="flex items-center justify-between text-xs font-bold text-ink-secondary">
              <span className="tnum">Min {sparkline.minKg} kg</span>
              <span className="tnum text-[#065F46]">Current {profile.weightKg} kg</span>
              <span className="tnum">Max {sparkline.maxKg} kg</span>
            </div>

            <svg
              viewBox="0 0 300 72"
              role="img"
              aria-label={`Weight trend across ${sparkline.count} check-ins`}
              className="mt-3 h-24 w-full"
            >
              <polyline
                fill="none"
                stroke="#0F766E"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={sparkline.pointsAttr}
              />
            </svg>
          </div>

          <button
            type="button"
            onClick={() => setActiveSheet("body")}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-bold text-surface hover:bg-emerald-deep"
          >
            Log Today&rsquo;s Weight
          </button>
        </div>
      </GlassSheet>

      {/* Sheet 8: 9:16 Story Card PNG */}
      <GlassSheet
        isOpen={activeSheet === "story"}
        onClose={() => setActiveSheet(null)}
        title="9:16 Dhaka Story Card"
        description="Zero PII — download your 1080×1920 PNG for Stories."
        maxWidthClassName="max-w-xl"
      >
        {scoreResult ? (
          <ShareableScoreCard scoreResult={scoreResult} targets={targets} />
        ) : (
          <p className="text-sm text-ink-secondary">
            Complete the 5-tap Lifestyle Habits check first to unlock your Story Card.
          </p>
        )}
      </GlassSheet>

      {/* Sheet 9: Install App */}
      <GlassSheet
        isOpen={activeSheet === "install"}
        onClose={() => setActiveSheet(null)}
        title="Install HealthyKhai"
        description="Fast standalone home-screen launch — zero app store bloat."
      >
        <InstallAppCard />
      </GlassSheet>

      {/* Sheet 10: Cloud Sync */}
      <GlassSheet
        isOpen={activeSheet === "sync"}
        onClose={() => setActiveSheet(null)}
        title="WhatsApp Cloud Sync"
        description="Back up your core weight, goal, and Ojon Score across devices."
      >
        {authUser ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-2xl bg-mint-soft p-3.5 text-xs font-bold text-[#065F46]">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Connected as {authUser.display_name || "WhatsApp User"}
                {isSyncing ? " · Syncing…" : ""}
              </span>
            </div>
            {syncNotice ? (
              <p className="text-xs font-semibold text-ink-secondary">{syncNotice}</p>
            ) : null}
            <button
              type="button"
              disabled={isSyncing}
              onClick={() =>
                void syncProfileToCloud(
                  habits,
                  profile.weightKg,
                  profile.goal,
                  targets.kcalTarget,
                  targets.proteinTargetG,
                  profile.areaSlug
                )
              }
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-bold text-surface hover:bg-emerald-deep disabled:opacity-60"
            >
              Sync Profile Now
            </button>
          </div>
        ) : (
          <form onSubmit={handleWhatsAppSignIn} className="space-y-3">
            <div>
              <label htmlFor="sync-wa-phone" className="block text-xs font-bold text-ink-secondary">
                WhatsApp Number (BD)
              </label>
              <input
                id="sync-wa-phone"
                type="tel"
                inputMode="tel"
                required
                placeholder="017XXXXXXXX…"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-2xl border border-[rgba(17,24,21,0.12)] bg-canvas px-3.5 text-base font-medium text-ink"
              />
            </div>
            <div>
              <label htmlFor="sync-wa-name" className="block text-xs font-bold text-ink-secondary">
                Nickname (Optional)
              </label>
              <input
                id="sync-wa-name"
                type="text"
                placeholder="e.g. Nusrat…"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-2xl border border-[rgba(17,24,21,0.12)] bg-canvas px-3.5 text-base font-medium text-ink"
              />
            </div>
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              value={honeypotInput}
              onChange={(e) => setHoneypotInput(e.target.value)}
              className="hidden"
            />
            {authError ? (
              <p role="alert" className="rounded-xl bg-[#FEF2F2] p-2.5 text-xs font-bold text-danger">
                {authError}
              </p>
            ) : null}
            {authPending?.waVerifyUrl ? (
              <a
                href={authPending.waVerifyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-4 py-2 text-xs font-bold text-surface"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                <span>Send {authPending.nonce} on WhatsApp</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            ) : null}
            <button
              type="submit"
              disabled={authSubmitting}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-bold text-surface hover:bg-emerald-deep disabled:opacity-60"
            >
              {authSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Verify &amp; Sync</span>
            </button>
          </form>
        )}
      </GlassSheet>
    </div>
  );
}
