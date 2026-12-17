/**
 * Zero-wall `/ojon` interactive client workspace:
 * combines the 5-card Banglish `HabitQuiz`, live Apple Health `<MacroRing />`,
 * `next/dynamic({ ssr: false })` `ShareableScoreCard` (`9:16` 1080x1920 PNG export),
 * `localStorage` persistence (`useSyncExternalStore`), and optional WhatsApp cloud sync
 * (`GET`/`PUT /api/ojon-profile`) with zero forced login wall.
 *
 * Implements docs/02-PRD.md (Story 1.2), docs/01-BRANDING-DESIGN.md (§5.2, §6), and AGENTS.md (§1.2, §3).
 */
"use client";

import {
  Check,
  Cloud,
  HardDrive,
  Loader2,
  MessageCircle,
  Minus,
  Plus,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";

import { MacroRing } from "@/components/MacroRing";
import { identifyAnonymousUser, trackEvent } from "@/lib/analytics";
import type { Json, OjonGoalType, PublicUserDTO } from "@/lib/supabase/types";
import {
  DHAKA_AREAS,
  OJON_GOALS,
  toMacroRingProps,
} from "../calculations";
import {
  CHA_CUPS_VALUES,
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
import { useOjonProfile } from "../store";
import { HabitQuiz } from "./HabitQuiz";

// Load html-to-image story exporter purely client-side to keep SSR clean & 4G bundles tiny.
const ShareableScoreCard = dynamic(
  () =>
    import("./ShareableScoreCard").then((mod) => mod.ShareableScoreCard),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-6">
        <div className="h-5 w-48 animate-pulse rounded-full bg-subtle" />
        <div className="mx-auto mt-5 h-[576px] w-[324px] animate-pulse rounded-[24px] bg-subtle" />
      </div>
    ),
  }
);

const HABITS_STORAGE_KEY = "hk_ojon_habits_v1";
const EMPTY_HABITS: PartialHabitAnswers = Object.freeze({});

const habitListeners = new Set<() => void>();
let cachedHabits: PartialHabitAnswers = EMPTY_HABITS;
let hasInitializedHabits = false;

function sanitizeStoredHabits(raw: unknown): PartialHabitAnswers {
  if (!raw || typeof raw !== "object") {
    return EMPTY_HABITS;
  }

  const record = raw as Record<string, unknown>;
  const next: Record<string, string> = {};

  if (
    typeof record.screenTime === "string" &&
    (SCREEN_TIME_VALUES as readonly string[]).includes(record.screenTime)
  ) {
    next.screenTime = record.screenTime;
  }
  if (
    typeof record.pushups === "string" &&
    (PUSHUPS_VALUES as readonly string[]).includes(record.pushups)
  ) {
    next.pushups = record.pushups;
  }
  if (
    typeof record.chaCups === "string" &&
    (CHA_CUPS_VALUES as readonly string[]).includes(record.chaCups)
  ) {
    next.chaCups = record.chaCups;
  }
  if (
    typeof record.sleepHours === "string" &&
    (SLEEP_HOURS_VALUES as readonly string[]).includes(record.sleepHours)
  ) {
    next.sleepHours = record.sleepHours;
  }
  if (
    typeof record.waterGlasses === "string" &&
    (WATER_GLASSES_VALUES as readonly string[]).includes(record.waterGlasses)
  ) {
    next.waterGlasses = record.waterGlasses;
  }

  return Object.keys(next).length > 0 ? (next as PartialHabitAnswers) : EMPTY_HABITS;
}

function isSameHabits(a: PartialHabitAnswers, b: PartialHabitAnswers): boolean {
  return (
    a.screenTime === b.screenTime &&
    a.pushups === b.pushups &&
    a.chaCups === b.chaCups &&
    a.sleepHours === b.sleepHours &&
    a.waterGlasses === b.waterGlasses
  );
}

function readStoredHabits(): PartialHabitAnswers {
  if (typeof window === "undefined") {
    return EMPTY_HABITS;
  }
  try {
    const raw = window.localStorage.getItem(HABITS_STORAGE_KEY);
    if (!raw) return EMPTY_HABITS;
    return sanitizeStoredHabits(JSON.parse(raw));
  } catch {
    return EMPTY_HABITS;
  }
}

function syncHabitsFromStorage(): PartialHabitAnswers {
  const next = readStoredHabits();
  if (!isSameHabits(cachedHabits, next)) {
    cachedHabits = next;
  }
  hasInitializedHabits = true;
  return cachedHabits;
}

function emitHabitsChange(): void {
  for (const listener of habitListeners) {
    listener();
  }
}

function subscribeHabits(onChange: () => void): () => void {
  habitListeners.add(onChange);
  if (typeof window === "undefined") {
    return () => {
      habitListeners.delete(onChange);
    };
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === HABITS_STORAGE_KEY) {
      syncHabitsFromStorage();
      emitHabitsChange();
    }
  };

  window.addEventListener("storage", handleStorage);
  return () => {
    habitListeners.delete(onChange);
    window.removeEventListener("storage", handleStorage);
  };
}

function getClientHabitsSnapshot(): PartialHabitAnswers {
  if (!hasInitializedHabits && typeof window !== "undefined") {
    return syncHabitsFromStorage();
  }
  return cachedHabits;
}

function getServerHabitsSnapshot(): PartialHabitAnswers {
  return EMPTY_HABITS;
}

function persistHabits(next: PartialHabitAnswers): PartialHabitAnswers {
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
      // Blocked storage in strict Facebook/Instagram WebViews must never break quiz state.
    }
  }

  emitHabitsChange();
  return sanitized;
}

interface CloudOjonProfile {
  readonly weight_kg: number | null;
  readonly goal_type: OjonGoalType | null;
  readonly habits_json: Json;
  readonly ojon_score: number | null;
}

interface PendingInboundAuth {
  readonly verificationId: string;
  readonly nonce: string;
  readonly waVerifyUrl: string | null;
}

/**
 * Interactive `/ojon` page workspace combining HabitQuiz, MacroRing, ShareableScoreCard,
 * and optional WhatsApp cloud sync.
 */
export function OjonProfilePageClient() {
  const { profile, targets, setWeightKg, setGoal, setAreaSlug, updateProfile } =
    useOjonProfile();

  const habits = useSyncExternalStore(
    subscribeHabits,
    getClientHabitsSnapshot,
    getServerHabitsSnapshot
  );

  const [authUser, setAuthUser] = useState<PublicUserDTO | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  // Calm optional WhatsApp sign-in mini drawer (never blocks guest flow).
  const [showSignInForm, setShowSignInForm] = useState(false);
  const [phoneInput, setPhoneInput] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [honeypotInput, setHoneypotInput] = useState("");
  const [authPending, setAuthPending] = useState<PendingInboundAuth | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const scoreResult = useMemo(() => {
    if (!isCompleteHabitAnswers(habits)) {
      return null;
    }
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
          setSyncNotice("Synced to your HealthyKhai WhatsApp profile.");
        }
      } catch {
        // Offline or slow Dhaka 4G gracefully keeps localStorage state.
      } finally {
        setIsSyncing(false);
      }
    },
    []
  );

  // Hydrate auth status & cloud Ojon profile on mount (guests remain uninterrupted).
  useEffect(() => {
    let cancelled = false;

    async function hydrateCloudProfile() {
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
        identifyAnonymousUser(user.id);

        const profRes = await fetch("/api/ojon-profile", { cache: "no-store" });
        if (!profRes.ok || cancelled) return;

        const profJson = (await profRes.json()) as {
          ok?: boolean;
          data?: { profile?: CloudOjonProfile | null };
        };
        const cloud = profJson.data?.profile ?? null;
        if (!cloud || cancelled) return;

        const localHabits = getClientHabitsSnapshot();
        const cloudHabits = sanitizeStoredHabits(cloud.habits_json);

        // Prefer already-entered local habits if user completed the quiz before signing in,
        // otherwise restore their saved cloud habits seamlessly.
        if (Object.keys(localHabits).length === 0 && Object.keys(cloudHabits).length > 0) {
          persistHabits(cloudHabits);
        }

        const cloudRecord =
          cloud.habits_json && typeof cloud.habits_json === "object"
            ? (cloud.habits_json as Record<string, unknown>)
            : null;
        const cloudArea =
          cloudRecord && typeof cloudRecord.areaSlug === "string"
            ? cloudRecord.areaSlug
            : undefined;

        if (cloud.weight_kg !== null || cloud.goal_type !== null || cloudArea) {
          updateProfile({
            ...(cloud.weight_kg !== null ? { weightKg: cloud.weight_kg } : {}),
            ...(cloud.goal_type !== null ? { goal: cloud.goal_type } : {}),
            ...(cloudArea ? { areaSlug: cloudArea } : {}),
          });
        }
      } catch {
        // Silent offline fallback.
      }
    }

    void hydrateCloudProfile();
    return () => {
      cancelled = true;
    };
  }, [updateProfile]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
      }
    };
  }, []);

  const handleSelectAnswer = useCallback(
    <K extends HabitQuestionId>(questionId: K, value: HabitAnswers[K]) => {
      const next = persistHabits({
        ...getClientHabitsSnapshot(),
        [questionId]: value,
      });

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

  const handleQuizCompleted = useCallback(
    (completedAnswers: HabitAnswers) => {
      trackEvent("ojon_dial_interacted", {
        weight_kg: profile.weightKg,
        goal_type: profile.goal,
        area_slug: profile.areaSlug,
      });

      if (authUser) {
        void syncProfileToCloud(
          completedAnswers,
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
            payload.error?.message ?? "Valid Bangladeshi WhatsApp number দিন (01XXXXXXXXX)."
          );
          return;
        }

        if (payload.data.verified && payload.data.user) {
          const verifiedUser = payload.data.user;
          setAuthUser(verifiedUser);
          identifyAnonymousUser(verifiedUser.id);
          setShowSignInForm(false);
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

          if (pollTimerRef.current) {
            clearInterval(pollTimerRef.current);
          }

          pollTimerRef.current = setInterval(async () => {
            try {
              const statusRes = await fetch(
                `/api/auth/whatsapp/status?verificationId=${encodeURIComponent(
                  verificationId
                )}`,
                { cache: "no-store" }
              );
              if (!statusRes.ok) return;

              const statusJson = (await statusRes.json()) as {
                ok?: boolean;
                data?: { status?: string; user?: PublicUserDTO | null };
              };
              if (statusJson.data?.status === "verified" && statusJson.data.user) {
                if (pollTimerRef.current) {
                  clearInterval(pollTimerRef.current);
                }
                const verifiedUser = statusJson.data.user;
                setAuthUser(verifiedUser);
                identifyAnonymousUser(verifiedUser.id);
                setShowSignInForm(false);
                setAuthPending(null);
                await syncProfileToCloud(
                  getClientHabitsSnapshot(),
                  profile.weightKg,
                  profile.goal,
                  targets.kcalTarget,
                  targets.proteinTargetG,
                  profile.areaSlug
                );
              }
            } catch {
              // Keep polling gently.
            }
          }, 2500);
        }
      } catch {
        setAuthError("Network issue — please try again.");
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

  const macroRingProps = useMemo(
    () => toMacroRingProps(targets, { previewOneMeal: true }),
    [targets]
  );

  return (
    <div className="w-full overflow-x-clip">
      {/* Editorial Daylight Header */}
      <section
        style={{ backgroundImage: "var(--grad-hero-mesh)" }}
        className="border-b border-[rgba(17,24,21,0.08)] pb-6 pt-6 sm:pb-8 sm:pt-10"
      >
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <h1 className="font-display text-3xl font-extrabold leading-[1.1] tracking-[-0.03em] text-ink sm:text-4xl">
                <span className="text-ojon-gradient">Apnar Ojon</span> Habit Check
              </h1>
              <p className="mt-2.5 bangla-safe text-sm text-ink-secondary sm:text-base">
                5 ta quick Dhaka lifestyle question-er answer din — zero judgment,
                instant 0–100 Ojon Score ar IG/FB Story-ready 9:16 card paben.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[rgba(17,24,21,0.08)] bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:border-emerald-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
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
                    : "border-[rgba(17,24,21,0.08)] bg-subtle text-ink-secondary"
                }`}
              >
                {authUser ? (
                  <>
                    <Cloud className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>
                      {isSyncing
                        ? "Syncing..."
                        : `Cloud synced · ${authUser.display_name}`}
                    </span>
                  </>
                ) : (
                  <>
                    <HardDrive
                      className="h-3.5 w-3.5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>Saved on device · Zero login</span>
                  </>
                )}
              </span>
            </div>
          </div>

          {syncNotice ? (
            <p
              role="status"
              className="mt-3 bangla-safe text-xs font-medium text-emerald-deep"
            >
              {syncNotice}
            </p>
          ) : null}
        </div>
      </section>

      {/* Main Content */}
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pt-6 sm:px-6 sm:pt-8">
        {/* Compact Ojon Baseline Bar (lets direct /ojon visitors tweak weight/goal/area cleanly) */}
        <section
          aria-label="Ojon Weight and Goal Baseline"
          className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-4 sm:p-5"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-semibold text-ink-muted">
                Weight baseline:
              </span>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(17,24,21,0.08)] bg-canvas p-1">
                <button
                  type="button"
                  aria-label="Decrease weight by 1 kg"
                  onClick={() => setWeightKg(profile.weightKg - 1)}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-ink transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                >
                  <Minus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                </button>
                <span className="tnum min-w-[64px] text-center font-display text-base font-extrabold text-ink">
                  {profile.weightKg} kg
                </span>
                <button
                  type="button"
                  aria-label="Increase weight by 1 kg"
                  onClick={() => setWeightKg(profile.weightKg + 1)}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-ink transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                >
                  <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {OJON_GOALS.map((goalItem) => {
                const active = profile.goal === goalItem.id;
                return (
                  <button
                    key={goalItem.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setGoal(goalItem.id)}
                    className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand ${
                      active
                        ? "border-emerald-brand bg-mint-soft text-emerald-deep"
                        : "border-[rgba(17,24,21,0.08)] bg-canvas text-ink-secondary hover:text-ink"
                    }`}
                  >
                    {active ? (
                      <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                    ) : null}
                    <span>{goalItem.shortLabel}</span>
                  </button>
                );
              })}

              <label htmlFor="ojon-area-select" className="sr-only">
                Dhaka Area
              </label>
              <select
                id="ojon-area-select"
                value={profile.areaSlug}
                onChange={(e) => setAreaSlug(e.target.value)}
                className="min-h-[44px] rounded-full border border-[rgba(17,24,21,0.08)] bg-canvas px-3.5 text-xs font-semibold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                <option value="all">All Dhaka Areas</option>
                {DHAKA_AREAS.map((area) => (
                  <option key={area.slug} value={area.slug}>
                    {area.nameEn}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Main 2-Column Workspace: Left = Quiz & Rings, Right = 9:16 Story Card */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          <div className="flex min-w-0 flex-col gap-6 lg:col-span-7">
            <HabitQuiz
              answers={habits}
              scoreResult={scoreResult}
              onSelectAnswer={handleSelectAnswer}
              onResetQuiz={handleResetQuiz}
              onQuizCompleted={handleQuizCompleted}
            />

            <MacroRing
              kcal={macroRingProps.kcal}
              kcalTarget={macroRingProps.kcalTarget}
              protein={macroRingProps.protein}
              proteinTarget={macroRingProps.proteinTarget}
              carbs={macroRingProps.carbs}
              carbsTarget={macroRingProps.carbsTarget}
              fat={macroRingProps.fat}
              fatTarget={macroRingProps.fatTarget}
              title={macroRingProps.title}
              subtitle={macroRingProps.subtitle}
            />

            {/* Calm Optional WhatsApp Cloud-Sync Hint (Zero Wall) */}
            {!authUser ? (
              <aside
                aria-label="Optional WhatsApp Cloud Sync"
                className="rounded-[24px] border border-[rgba(15,118,110,0.16)] bg-mint-soft/60 p-4 sm:p-5"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-display text-sm font-bold text-emerald-deep">
                      Sign in with WhatsApp to save your Ojon across devices
                    </p>
                    <p className="mt-0.5 bangla-safe text-xs text-ink-secondary">
                      Completely optional — guest hishebeo quiz, score ar PNG card 100%
                      free-te use kora jay.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowSignInForm((prev) => !prev)}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full bg-emerald-brand px-4 py-2 text-xs font-semibold text-surface transition-colors hover:bg-emerald-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                  >
                    <MessageCircle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    <span>{showSignInForm ? "Close" : "Sync via WhatsApp"}</span>
                  </button>
                </div>

                {showSignInForm ? (
                  <form
                    onSubmit={handleWhatsAppSignIn}
                    className="mt-4 flex flex-col gap-3 border-t border-[rgba(15,118,110,0.14)] pt-4"
                  >
                    {/* Hidden anti-bot honeypot field */}
                    <input
                      type="text"
                      name="company_website"
                      tabIndex={-1}
                      autoComplete="off"
                      aria-hidden="true"
                      value={honeypotInput}
                      onChange={(e) => setHoneypotInput(e.target.value)}
                      className="sr-only"
                    />

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="ojon-sync-name"
                          className="block text-xs font-semibold text-ink"
                        >
                          Name (optional)
                        </label>
                        <input
                          id="ojon-sync-name"
                          type="text"
                          value={nameInput}
                          onChange={(e) => setNameInput(e.target.value)}
                          placeholder="e.g. Tanvir"
                          className="mt-1 min-h-[44px] w-full rounded-2xl border border-[rgba(17,24,21,0.12)] bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="ojon-sync-phone"
                          className="block text-xs font-semibold text-ink"
                        >
                          Bangladeshi WhatsApp Number
                        </label>
                        <input
                          id="ojon-sync-phone"
                          type="tel"
                          required
                          value={phoneInput}
                          onChange={(e) => setPhoneInput(e.target.value)}
                          placeholder="017XXXXXXXX"
                          className="tnum mt-1 min-h-[44px] w-full rounded-2xl border border-[rgba(17,24,21,0.12)] bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                        />
                      </div>
                    </div>

                    {authPending ? (
                      <div className="rounded-2xl border border-[rgba(15,118,110,0.2)] bg-surface p-3 text-xs text-ink">
                        <p className="font-semibold">
                          Send code <span className="tnum font-bold">{authPending.nonce}</span>{" "}
                          to verify:
                        </p>
                        {authPending.waVerifyUrl ? (
                          <a
                            href={authPending.waVerifyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-emerald-brand px-4 text-xs font-semibold text-surface"
                          >
                            Open WhatsApp Verification
                          </a>
                        ) : null}
                      </div>
                    ) : null}

                    {authError ? (
                      <p role="alert" className="text-xs font-semibold text-danger">
                        {authError}
                      </p>
                    ) : null}

                    <div className="flex items-center justify-end">
                      <button
                        type="submit"
                        disabled={authSubmitting}
                        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-ink px-5 text-xs font-semibold text-surface transition-colors hover:bg-emerald-deep disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                      >
                        {authSubmitting ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : null}
                        <span>Save &amp; Sync Profile</span>
                      </button>
                    </div>
                  </form>
                ) : null}
              </aside>
            ) : null}
          </div>

          {/* Right Column: 9:16 Shareable Story Card */}
          <div className="min-w-0 lg:col-span-5">
            {scoreResult ? (
              <ShareableScoreCard scoreResult={scoreResult} targets={targets} />
            ) : (
              <section
                aria-label="Story Card Preview Placeholder"
                className="rounded-[24px] border border-dashed border-[rgba(17,24,21,0.14)] bg-surface p-6 text-center"
              >
                <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-mint-soft text-emerald-brand">
                  <Sparkles className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <h2 className="mt-3 font-display text-lg font-bold tracking-tight text-ink">
                  Your 9:16 Story Card Awaits
                </h2>
                <p className="mt-1.5 bangla-safe text-sm text-ink-secondary">
                  Bamer 5 ta simple habit card tap korlei ekhane apnar Dhaka Health Score
                  ar 1080×1920 shareable PNG ready hoye jabe!
                </p>
                <div className="mx-auto mt-5 flex aspect-[9/16] max-w-[240px] flex-col items-center justify-center rounded-[22px] border border-[rgba(17,24,21,0.08)] bg-canvas px-4 text-xs font-medium text-ink-secondary">
                  <span className="tnum font-display text-3xl font-extrabold text-ink-secondary/50">
                    -- / 100
                  </span>
                  <span className="mt-2">Complete the 5 habit taps to unlock</span>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
