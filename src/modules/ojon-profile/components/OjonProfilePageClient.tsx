/**
 * Personal `My Ojon` hub (`/ojon`).
 * Progressive branching card experience: opens calmly with `Weight & Goal`, smoothly
 * unfolds `Daily Check-In & Streaks` -> `HealthyBuddy` -> collapsed `More & Settings`
 * (with locked `Diet Plan` and `Wallet` preview chips).
 */
"use client";

import { AnimatePresence, m } from "framer-motion";
import {
  Camera,
  Check,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ChevronRight,
  Cloud,
  ExternalLink,
  Flame,
  HeartHandshake,
  Info,
  Loader2,
  Lock,
  MessageCircle,
  Play,
  Scale,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  Users,
  Utensils,
  Volume2,
  VolumeX,
  Wallet,
  Zap,
} from "lucide-react";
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
  type FormEvent,
} from "react";

import { GlassSheet } from "@/components/GlassSheet";
import { InstallAppCard } from "@/components/InstallAppCard";
import { LockedBadge } from "@/components/LockedBadge";
import { identifyAnonymousUser } from "@/lib/analytics";
import { UPCOMING_FEATURE_FLAGS } from "@/lib/feature-flags";
import { EASE_OUT_APPLE, SPRING_SNAPPY, TAP_SCALE } from "@/lib/motion";
import { isSoundMuted, playSonicLogo, setSoundMuted } from "@/lib/sonic-logo";
import type { Json, OjonGoalType, PublicUserDTO } from "@/lib/supabase/types";
import { HealthyBuddySheet } from "@/modules/buddy/components/HealthyBuddySheet";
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
const STAGE_STORAGE_KEY = "hk_ojon_branch_stage_v1";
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

/**
 * Subtle curved dashed connector linking one progressive branch card to the next.
 * Animates `pathLength` from 0 -> 1 on mount for smooth visual hierarchy.
 */
function BranchConnector() {
  return (
    <div aria-hidden="true" className="flex justify-center py-1">
      <svg
        width="64"
        height="34"
        viewBox="0 0 64 34"
        fill="none"
        className="overflow-visible text-emerald-brand/45"
      >
        <m.path
          d="M32 2 C32 14, 18 14, 32 32"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeDasharray="4 4"
          strokeLinecap="round"
          initial={{ pathLength: 0, opacity: 0.2 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.55, ease: EASE_OUT_APPLE }}
        />
        <m.circle
          cx="32"
          cy="32"
          r="2.5"
          fill="currentColor"
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.35, ...SPRING_SNAPPY }}
        />
      </svg>
    </div>
  );
}

export function OjonProfilePageClient() {
  const { profile, targets, setGoal, setAreaSlug, updateProfile } = useOjonProfile();
  const {
    streaks,
    topStreak,
    auraPoints,
    weightLog,
    checkIn,
    checkInPhoto,
    logWeight,
  } = useOjonStreaks();

  const habits = useSyncExternalStore(
    subscribeHabits,
    getClientHabitsSnapshot,
    () => EMPTY_HABITS
  );

  const [activeSheet, setActiveSheet] = useState<ActiveSheetId>(null);
  const [buddySheetOpen, setBuddySheetOpen] = useState(false);
  const [soundMuted, setSoundMutedState] = useState(false);
  const [unlockedStage, setUnlockedStage] = useState<1 | 2 | 3>(1);
  const [weightEditOpen, setWeightEditOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [cleanCheckToast, setCleanCheckToast] = useState<string | null>(null);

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
      try {
        const storedStage = window.localStorage.getItem(STAGE_STORAGE_KEY);
        if (storedStage === "2") setUnlockedStage(2);
        else if (storedStage === "3") setUnlockedStage(3);
      } catch {
        // Non-fatal.
      }
    });
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, []);

  const advanceStage = useCallback((nextStage: 1 | 2 | 3) => {
    setUnlockedStage((prev) => {
      const target = Math.max(prev, nextStage) as 1 | 2 | 3;
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(STAGE_STORAGE_KEY, String(target));
        } catch {
          // Non-fatal.
        }
      }
      return target;
    });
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
        setAuthError("Network slow lagche, try again.");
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
            ? `Nice! +${res.auraEarned} Aura added.`
            : "Today's photo updated on this device."
        );
      } catch {
        setStreakToast("Could not process photo, pick a clearer image.");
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
  const ateCleanToday = streaks.items.plate_drop.lastDate === todayDhaka;
  const isReturningUser =
    weightLog.length > 0 ||
    topStreak > 0 ||
    Boolean(scoreResult) ||
    profile.areaSlug !== "all" ||
    Boolean(authUser);
  const effectiveStage: 1 | 2 | 3 = isReturningUser
    ? Math.max(unlockedStage, 3) as 1 | 2 | 3
    : unlockedStage;

  const handleAteCleanToday = useCallback(() => {
    const res = checkIn("plate_drop");
    if (res.incremented) {
      setCleanCheckToast(`Nice work! +${res.auraEarned} Aura added for today.`);
    } else {
      setCleanCheckToast("Already checked in for today.");
    }
    advanceStage(3);
  }, [advanceStage, checkIn]);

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
      {/* Compact Header Hero + Completeness Ring */}
      <section
        aria-label="Ojon Profile Summary"
        style={{ backgroundImage: "var(--grad-hero-mesh)" }}
        className="rounded-[28px] border border-hairline bg-surface p-5 shadow-[0_8px_28px_rgba(17,24,21,0.04)] sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-brand font-display text-lg font-extrabold text-white">
              {avatarInitial}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate font-display text-2xl font-extrabold tracking-tight text-ink">
                  My Ojon
                </h1>
                <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-xs font-bold text-emerald-badge">
                  {resolvedName}
                </span>
              </div>
              <p className="mt-1 bangla-safe text-xs font-medium text-ink-secondary sm:text-sm">
                {scoreResult ? (
                  <>
                    <strong
                      data-testid="ojon-archetype-name"
                      className="font-bold text-emerald-badge"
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
                  "Start with your weight and goal, then unfold the next step when ready."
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
                  stroke="var(--border-hairline)"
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

        {/* Aura & Streak pills */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="tnum inline-flex items-center gap-1.5 rounded-full border border-[rgba(234,88,12,0.2)] bg-apricot-soft px-3 py-1 text-xs font-bold text-terracotta-ink">
            <Flame className="h-3.5 w-3.5 text-terracotta" aria-hidden="true" />
            <span>{topStreak}d top streak</span>
          </span>
          <span className="tnum inline-flex items-center gap-1.5 rounded-full border border-[rgba(15,118,110,0.2)] bg-mint-soft px-3 py-1 text-xs font-bold text-emerald-badge">
            <Zap className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
            <span>{auraPoints} Aura</span>
          </span>
        </div>
      </section>

      {/* ================= PROGRESSIVE BRANCHING CARDS ================= */}
      <div className="mt-5">
        {/* Branch 1: Weight & Goal (Calm starting card) */}
        <section
          aria-label="Weight and Goal"
          data-testid="ojon-branch-weight-goal"
          className="rounded-[26px] border border-hairline bg-surface p-5 shadow-[0_8px_24px_rgba(17,24,21,0.03)] sm:p-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3.5">
              <Image
                src="/images/mindmap/ojon-bowl.webp"
                alt="Ceramic emerald-rimmed bowl for Weight and Goal"
                width={52}
                height={52}
                className="h-[52px] w-[52px] shrink-0 rounded-2xl border border-hairline bg-canvas object-cover"
              />
              <div className="min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-badge">
                  Step 1
                </span>
                <h2 className="font-display text-lg font-extrabold tracking-tight text-ink">
                  Weight &amp; Goal
                </h2>
                <p className="tnum text-xs text-ink-secondary">
                  {profile.weightKg} kg · {targets.goalMeta.shortLabel} ·{" "}
                  {targets.kcalTarget} kcal/day
                </p>
              </div>
            </div>

            {isReturningUser && (
              <button
                type="button"
                onClick={() => setWeightEditOpen((v) => !v)}
                aria-expanded={weightEditOpen}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-full border border-hairline bg-canvas px-3.5 text-xs font-bold text-ink transition-colors hover:bg-subtle touch-manipulation"
              >
                <span>{weightEditOpen ? "Done" : "Edit"}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    weightEditOpen ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>
            )}
          </div>

          {/* 4-Column Stat Summary (.tnum) */}
          <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-2xl border border-hairline bg-canvas px-3.5 py-2.5">
              <dt className="text-[11px] font-semibold text-ink-muted">Weight</dt>
              <dd className="tnum mt-0.5 font-display text-lg font-extrabold text-ink">
                {profile.weightKg} kg
              </dd>
            </div>
            <div className="rounded-2xl border border-hairline bg-canvas px-3.5 py-2.5">
              <dt className="text-[11px] font-semibold text-ink-muted">Goal</dt>
              <dd className="mt-0.5 truncate font-display text-sm font-extrabold text-ink">
                {targets.goalMeta.shortLabel}
              </dd>
            </div>
            <div className="rounded-2xl border border-hairline bg-canvas px-3.5 py-2.5">
              <dt className="text-[11px] font-semibold text-ink-muted">Daily Target</dt>
              <dd className="tnum mt-0.5 font-display text-lg font-extrabold text-ink">
                {targets.kcalTarget} <span className="text-xs font-semibold">kcal</span>
              </dd>
            </div>
            <div className="rounded-2xl border border-hairline bg-canvas px-3.5 py-2.5">
              <dt className="text-[11px] font-semibold text-ink-muted">Protein</dt>
              <dd className="tnum mt-0.5 font-display text-lg font-extrabold text-emerald-badge">
                {targets.proteinTargetG}g
              </dd>
            </div>
          </dl>

          <AnimatePresence initial={false}>
            {(!isReturningUser || weightEditOpen) && (
              <m.div
                key="weight-goal-controls"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={SPRING_SNAPPY}
                className="mt-4 space-y-3"
              >
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveSheet("body")}
                    data-testid="profile-row-body"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-hairline bg-canvas px-4 text-xs font-bold text-ink transition-colors hover:bg-subtle touch-manipulation"
                  >
                    <Scale className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
                    <span>Adjust Weight</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSheet("goals")}
                    data-testid="profile-row-goals"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-hairline bg-canvas px-4 text-xs font-bold text-ink transition-colors hover:bg-subtle touch-manipulation"
                  >
                    <SlidersHorizontal
                      className="h-4 w-4 text-emerald-brand"
                      aria-hidden="true"
                    />
                    <span>Goal &amp; Area</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSheet("habits")}
                    data-testid="profile-row-habits"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[rgba(234,88,12,0.22)] bg-apricot-soft px-4 text-xs font-bold text-terracotta-ink transition-colors hover:bg-apricot-soft/80 touch-manipulation"
                  >
                    <Sparkles className="h-4 w-4 text-terracotta" aria-hidden="true" />
                    <span>
                      {scoreResult
                        ? `Habits · ${scoreResult.score}/100`
                        : `5-Tap Habit Check (${answeredHabitCount}/5)`}
                    </span>
                  </button>
                </div>

                {effectiveStage < 2 && (
                  <m.button
                    type="button"
                    whileTap={TAP_SCALE}
                    onClick={() => advanceStage(2)}
                    data-testid="ojon-continue-checkin-btn"
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 text-sm font-bold text-white transition-colors hover:bg-emerald-deep touch-manipulation"
                  >
                    <span>Continue to Daily Check-In</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </m.button>
                )}
              </m.div>
            )}
          </AnimatePresence>

          {/* Keep 5-Tap Habit Check accessible even when returning summary is folded */}
          {isReturningUser && !weightEditOpen && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setActiveSheet("habits")}
                data-testid="profile-row-habits"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-hairline bg-canvas px-3.5 text-xs font-bold text-ink-secondary transition-colors hover:bg-subtle hover:text-ink touch-manipulation"
              >
                <Sparkles className="h-3.5 w-3.5 text-terracotta" aria-hidden="true" />
                <span>
                  {scoreResult
                    ? `Habit Score ${scoreResult.score}/100`
                    : "5-Tap Habit Check"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveSheet("journey")}
                data-testid="profile-row-journey"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-hairline bg-canvas px-3.5 text-xs font-bold text-ink-secondary transition-colors hover:bg-subtle hover:text-ink touch-manipulation"
              >
                <TrendingUp className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
                <span>Weight Journey ({sparkline.count})</span>
              </button>
            </div>
          )}
        </section>

        {/* Branch 2: Daily Check-In & Streaks */}
        <AnimatePresence initial={false}>
          {effectiveStage >= 2 && (
            <m.div
              key="branch-daily-checkin"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={SPRING_SNAPPY}
            >
              <BranchConnector />
              <section
                aria-label="Daily Check-In and Streaks"
                data-testid="ojon-branch-checkin"
                className="rounded-[26px] border border-hairline bg-surface p-5 shadow-[0_8px_24px_rgba(17,24,21,0.03)] sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-terracotta-ink">
                      Step 2
                    </span>
                    <h2 className="font-display text-lg font-extrabold tracking-tight text-ink">
                      Daily Check-In &amp; Streaks
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-secondary">
                      One honest check-in keeps your momentum alive. One rest day freeze per week.
                    </p>
                  </div>
                  <span className="tnum inline-flex items-center gap-1 rounded-full bg-apricot-soft px-3 py-1 text-xs font-bold text-terracotta-ink">
                    <Flame className="h-3.5 w-3.5 text-terracotta" aria-hidden="true" />
                    {topStreak}d
                  </span>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  <m.button
                    type="button"
                    whileTap={TAP_SCALE}
                    onClick={handleAteCleanToday}
                    data-testid="ate-clean-today-btn"
                    className={`inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full px-5 text-sm font-bold transition-colors touch-manipulation ${
                      ateCleanToday
                        ? "border border-[rgba(15,118,110,0.24)] bg-mint-soft text-emerald-badge"
                        : "bg-emerald-brand text-white hover:bg-emerald-deep"
                    }`}
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>{ateCleanToday ? "Ate clean today ✓" : "Ate clean today (+10 Aura)"}</span>
                  </m.button>

                  <button
                    type="button"
                    onClick={() => setActiveSheet("streaks")}
                    data-testid="profile-row-streaks"
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-hairline bg-canvas px-4 text-xs font-bold text-ink transition-colors hover:bg-subtle touch-manipulation"
                  >
                    <Camera className="h-3.5 w-3.5 text-terracotta" aria-hidden="true" />
                    <span>Photo Drops</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSheet(scoreResult ? "story" : "habits")}
                    data-testid="profile-row-story"
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-hairline bg-canvas px-4 text-xs font-bold text-ink transition-colors hover:bg-subtle touch-manipulation"
                  >
                    <HeartHandshake className="h-3.5 w-3.5 text-terracotta" aria-hidden="true" />
                    <span>Story Card</span>
                  </button>
                </div>

                {cleanCheckToast && (
                  <p
                    role="status"
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-mint-soft px-3 py-1 text-xs font-semibold text-emerald-badge"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{cleanCheckToast}</span>
                  </p>
                )}

                {effectiveStage < 3 && (
                  <div className="mt-4">
                    <button
                      type="button"
                      onClick={() => advanceStage(3)}
                      data-testid="ojon-continue-buddy-btn"
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-xs font-bold text-emerald-badge hover:bg-mint-soft/70 touch-manipulation"
                    >
                      <span>Meet HealthyBuddy</span>
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </section>
            </m.div>
          )}
        </AnimatePresence>

        {/* Branch 3: HealthyBuddy */}
        <AnimatePresence initial={false}>
          {effectiveStage >= 3 && (
            <m.div
              key="branch-healthy-buddy"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={SPRING_SNAPPY}
            >
              <BranchConnector />
              <section
                aria-label="HealthyBuddy"
                data-testid="ojon-branch-buddy"
                className="rounded-[26px] border border-hairline bg-surface p-5 shadow-[0_8px_24px_rgba(17,24,21,0.03)] sm:p-6"
              >
                <div className="flex items-start gap-3.5">
                  <Image
                    src="/images/mindmap/healthy-buddy.webp"
                    alt="Two friendly ceramic bowls representing HealthyBuddy"
                    width={52}
                    height={52}
                    className="h-[52px] w-[52px] shrink-0 rounded-2xl border border-hairline bg-canvas object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-badge">
                        Step 3
                      </span>
                      <LockedBadge featureKey="healthyBuddy" variant="inline" label="Coming soon" />
                    </div>
                    <h2 className="font-display text-lg font-extrabold tracking-tight text-ink">
                      HealthyBuddy
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                      {UPCOMING_FEATURE_FLAGS.healthyBuddy
                        ? "Match with people in Dhaka who share your goal. Pick a nickname, share quick cheers, and keep your phone number private."
                        : "Accountability matching opens after live WhatsApp verification rolls out in Dhaka."}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2.5">
                  {UPCOMING_FEATURE_FLAGS.healthyBuddy ? (
                    <m.button
                      type="button"
                      whileTap={TAP_SCALE}
                      onClick={() => setBuddySheetOpen(true)}
                      data-testid="open-healthy-buddy-btn"
                      className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 text-sm font-bold text-white transition-colors hover:bg-emerald-deep touch-manipulation"
                    >
                      <Users className="h-4 w-4" aria-hidden="true" />
                      <span>Open HealthyBuddy</span>
                    </m.button>
                  ) : (
                    <span
                      data-testid="healthy-buddy-locked-pill"
                      className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full border border-hairline bg-subtle px-5 text-sm font-bold text-ink-secondary opacity-85"
                    >
                      <Lock className="h-4 w-4" aria-hidden="true" />
                      <span>HealthyBuddy Coming Soon</span>
                    </span>
                  )}
                  <Link
                    href="/calories"
                    className="inline-flex min-h-[46px] items-center gap-2 rounded-full border border-hairline bg-canvas px-4 text-xs font-bold text-ink transition-colors hover:bg-subtle touch-manipulation"
                  >
                    <Image
                      src="/images/mindmap/calorie-dumbbell.webp"
                      alt=""
                      width={20}
                      height={20}
                      className="h-5 w-5 rounded-md object-cover"
                    />
                    <span>Calorie Check</span>
                  </Link>
                </div>
              </section>
            </m.div>
          )}
        </AnimatePresence>

        {/* Branch 4: Locked Preview Chips (Diet Plan & Wallet) + Collapsed More & Settings Drawer */}
        <div className="mt-5 space-y-3">
          <div className="grid grid-cols-2 gap-3" aria-label="Upcoming features">
            <Link
              href="/diet"
              title="Coming soon"
              aria-label="Diet Plan, Coming Soon"
              data-testid="locked-preview-diet"
              className="relative flex min-h-[68px] flex-col justify-between overflow-hidden rounded-[22px] border border-hairline bg-surface/70 p-3.5 opacity-85 backdrop-blur-sm transition-opacity hover:opacity-100 touch-manipulation"
            >
              <LockedBadge featureKey="dietPlan" variant="inline" label="Coming soon" className="w-fit" />
              <span className="mt-2 flex items-center gap-2 font-display text-sm font-bold text-ink">
                <Utensils className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
                <span>Diet Plan</span>
              </span>
            </Link>

            <Link
              href="/wallet"
              title="Coming soon"
              aria-label="Wallet, Coming Soon"
              data-testid="locked-preview-wallet"
              className="relative flex min-h-[68px] flex-col justify-between overflow-hidden rounded-[22px] border border-hairline bg-surface/70 p-3.5 opacity-85 backdrop-blur-sm transition-opacity hover:opacity-100 touch-manipulation"
            >
              <LockedBadge featureKey="walletRewards" variant="inline" label="Coming soon" className="w-fit" />
              <span className="mt-2 flex items-center gap-2 font-display text-sm font-bold text-ink">
                <Wallet className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
                <span>Wallet</span>
              </span>
            </Link>
          </div>

          {/* Collapsed More & Settings Drawer */}
          <section
            aria-label="More and Settings"
            className="overflow-hidden rounded-[24px] border border-hairline bg-surface"
          >
            <button
              type="button"
              onClick={() => setMoreOpen((open) => !open)}
              aria-expanded={moreOpen}
              data-testid="ojon-more-settings-toggle"
              className="flex min-h-[56px] w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
            >
              <span className="font-display text-sm font-bold text-ink">
                More &amp; Settings
              </span>
              <ChevronDown
                className={`h-4 w-4 text-ink-muted transition-transform ${
                  moreOpen ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </button>

            <AnimatePresence initial={false}>
              {moreOpen && (
                <m.div
                  key="more-settings-body"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={SPRING_SNAPPY}
                  className="border-t border-hairline"
                >
                  <div className="divide-y divide-hairline">
                    <button
                      type="button"
                      onClick={() => setActiveSheet("about")}
                      data-testid="profile-row-about"
                      className="flex min-h-[54px] w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
                    >
                      <span className="flex items-center gap-3">
                        <Info className="h-4 w-4 shrink-0 text-emerald-brand" aria-hidden="true" />
                        <span>
                          <span className="block text-sm font-bold text-ink">About Ojon</span>
                          <span className="block text-xs text-ink-secondary">
                            How targets and device privacy work
                          </span>
                        </span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveSheet("food")}
                      data-testid="profile-row-food"
                      className="flex min-h-[54px] w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
                    >
                      <span className="flex items-center gap-3">
                        <Utensils
                          className="h-4 w-4 shrink-0 text-emerald-brand"
                          aria-hidden="true"
                        />
                        <span>
                          <span className="block text-sm font-bold text-ink">
                            Food Preferences
                          </span>
                          <span className="tnum block text-xs text-ink-secondary">
                            {profile.dietPreference
                              ? profile.dietPreference.toUpperCase()
                              : "Any style"}
                            {profile.budgetPerMealBdt ? ` · ৳${profile.budgetPerMealBdt}/meal` : ""}
                          </span>
                        </span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveSheet("journey")}
                      data-testid="more-row-journey"
                      className="flex min-h-[54px] w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
                    >
                      <span className="flex items-center gap-3">
                        <TrendingUp
                          className="h-4 w-4 shrink-0 text-emerald-brand"
                          aria-hidden="true"
                        />
                        <span>
                          <span className="block text-sm font-bold text-ink">
                            Weight Journey
                          </span>
                          <span className="tnum block text-xs text-ink-secondary">
                            {sparkline.count} check-in{sparkline.count === 1 ? "" : "s"} logged
                          </span>
                        </span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveSheet("sync")}
                      data-testid="profile-row-sync"
                      className="flex min-h-[54px] w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
                    >
                      <span className="flex items-center gap-3">
                        <Cloud className="h-4 w-4 shrink-0 text-emerald-brand" aria-hidden="true" />
                        <span>
                          <span className="block text-sm font-bold text-ink">Cloud Sync</span>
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
                      className="flex min-h-[54px] w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
                    >
                      <span className="flex items-center gap-3">
                        {soundMuted ? (
                          <VolumeX className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                        ) : (
                          <Volume2
                            className="h-4 w-4 shrink-0 text-emerald-brand"
                            aria-hidden="true"
                          />
                        )}
                        <span className="block text-sm font-bold text-ink">Sound Effects</span>
                      </span>
                      <span className="rounded-full bg-subtle px-3 py-1 text-xs font-bold text-ink">
                        {soundMuted ? "Off" : "On"}
                      </span>
                    </button>

                    <Link
                      href="/?intro=1"
                      data-testid="profile-row-replay-intro"
                      className="flex min-h-[54px] w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
                    >
                      <span className="flex items-center gap-3">
                        <Play className="h-4 w-4 shrink-0 text-emerald-brand" aria-hidden="true" />
                        <span className="block text-sm font-bold text-ink">Replay Intro</span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                    </Link>

                    <Link
                      href="/list-your-kitchen"
                      data-testid="profile-row-kitchen"
                      className="flex min-h-[54px] w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-subtle/60 touch-manipulation"
                    >
                      <span className="flex items-center gap-3">
                        <ChefHat
                          className="h-4 w-4 shrink-0 text-terracotta-ink"
                          aria-hidden="true"
                        />
                        <span>
                          <span className="block text-sm font-bold text-ink">
                            Open a Home Kitchen
                          </span>
                          <span className="block text-xs text-ink-secondary">
                            Sell healthy homemade meals in your Dhaka neighborhood
                          </span>
                        </span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                    </Link>
                  </div>

                  {/* Right-time PWA Install Hint inside More & Settings */}
                  <div className="border-t border-hairline p-4">
                    <InstallAppCard />
                  </div>
                </m.div>
              )}
            </AnimatePresence>
          </section>
        </div>
      </div>

      {/* HealthyBuddy Sheet */}
      <HealthyBuddySheet
        isOpen={buddySheetOpen}
        onClose={() => setBuddySheetOpen(false)}
        isAuthenticated={Boolean(authUser)}
        onRequireAuth={() => {
          setBuddySheetOpen(false);
          setActiveSheet("sync");
        }}
        defaultGoalType={profile.goal}
        defaultWeightKg={profile.weightKg}
        defaultAreaSlug={profile.areaSlug !== "all" ? profile.areaSlug : null}
        defaultStreakCount={topStreak}
        defaultOjonScore={scoreResult?.score ?? null}
      />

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
            <strong className="text-ink">Ojon (ওজন)</strong> is the calm nutrition engine inside
            HealthyKhai. It takes your weight, height, habits, and Dhaka food preferences to tune
            practical homemade meal ideas and daily macro targets.
          </p>
          <p>
            Extra biometrics (height, age, allergies, and streak photos) stay in your browser&rsquo;s{" "}
            <code className="rounded bg-subtle px-1.5 py-0.5 text-xs">localStorage</code>. We do
            not sell your data or judge your choices.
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
                className="mt-1 min-h-[44px] w-full rounded-2xl border border-hairline bg-canvas px-3.5 text-base font-semibold text-ink"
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
                className="mt-1 min-h-[44px] w-full rounded-2xl border border-hairline bg-canvas px-3.5 text-base font-semibold text-ink"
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
                      ? "border-emerald-brand bg-mint-soft text-emerald-badge"
                      : "border-hairline bg-canvas text-ink"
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
              className="mt-1 min-h-[44px] w-full rounded-2xl border border-hairline bg-canvas px-3.5 text-base font-semibold text-ink"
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
                    ? "border-emerald-brand bg-mint-soft text-emerald-badge"
                    : "border-hairline bg-canvas text-ink"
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
                className="mt-1 min-h-[44px] w-full rounded-2xl border border-hairline bg-canvas px-3.5 text-base font-semibold text-ink"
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
                className="mt-1 min-h-[44px] w-full rounded-2xl border border-hairline bg-canvas px-3 text-base font-semibold text-ink"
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
              className="mt-1 min-h-[44px] w-full rounded-2xl border border-hairline bg-canvas px-3.5 text-base font-semibold text-ink"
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
        description="Choose your plate style, budget, spice level, and allergies."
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
                      ? "border-emerald-brand bg-mint-soft text-emerald-badge"
                      : "border-hairline bg-canvas text-ink"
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
                className="mt-1 min-h-[44px] w-full rounded-2xl border border-hairline bg-canvas px-3.5 text-base font-semibold text-ink"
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
                        ? "border-emerald-brand bg-mint-soft text-emerald-badge"
                        : "border-hairline bg-canvas text-ink"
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
                        ? "border-terracotta bg-apricot-soft text-terracotta-ink"
                        : "border-hairline bg-canvas text-ink-secondary"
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
        description="Screen time, push-ups, cha, ghum, ar pani, unlock your 0-100 Ojon Score."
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
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-deep"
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
              className="rounded-2xl border border-[rgba(15,118,110,0.2)] bg-mint-soft px-3.5 py-2 text-xs font-bold text-emerald-badge"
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
                className="rounded-[20px] border border-hairline bg-canvas p-4"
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
                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-emerald-brand px-4 py-2 text-xs font-bold text-white hover:bg-emerald-deep">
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
                            className="h-9 w-9 rounded-xl border border-hairline object-cover"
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
          <div className="rounded-[22px] border border-hairline bg-canvas p-4">
            <div className="flex items-center justify-between text-xs font-bold text-ink-secondary">
              <span className="tnum">Min {sparkline.minKg} kg</span>
              <span className="tnum text-emerald-badge">Current {profile.weightKg} kg</span>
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
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-deep"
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
        description="No phone number or name included. Ready for Stories."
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
        description="Add to your home screen for quick launch without an app store download."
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
            <div className="flex items-center gap-2 rounded-2xl bg-mint-soft p-3.5 text-xs font-bold text-emerald-badge">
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
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-deep disabled:opacity-60"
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
                className="mt-1 min-h-[44px] w-full rounded-2xl border border-hairline bg-canvas px-3.5 text-base font-medium text-ink"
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
                className="mt-1 min-h-[44px] w-full rounded-2xl border border-hairline bg-canvas px-3.5 text-base font-medium text-ink"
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
              <p role="alert" className="rounded-xl bg-danger-soft p-2.5 text-xs font-bold text-danger">
                {authError}
              </p>
            ) : null}
            {authPending?.waVerifyUrl ? (
              <a
                href={authPending.waVerifyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-4 py-2 text-xs font-bold text-white"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                <span>Send {authPending.nonce} on WhatsApp</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            ) : null}
            <button
              type="submit"
              disabled={authSubmitting}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-deep disabled:opacity-60"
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
