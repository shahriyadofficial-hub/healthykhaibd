/**
 * Diet Plan Tab — Option 2: Zero-Wall Smart Deshi Diet Blueprint Builder.
 * Pre-hydrates weight, goal, and Dhaka area from `useOjonProfile()`, generates an instant
 * zero-API-cost 4-meal Bangladeshi plan, provides a 1-tap zero-PII Master AI Prompt copy tool,
 * offers optional rate-limited Gemini Flash enhancement with honest graceful fallback, and
 * ranks Top 3 budget-matched Dhaka kitchens via `matchKitchensToDiet()`.
 * Implements docs/01-BRANDING-DESIGN.md (§3, §5.1–§5.2, §6), docs/02-PRD.md (Story 5.2, §4),
 * docs/03-TRD.md (§4–§5), and AGENTS.md (§1.2, §3–§5).
 */
"use client";

import { AnimatePresence, m } from "framer-motion";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Info,
  Loader2,
  MapPin,
  Minus,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Utensils,
  Wallet,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

import { trackEvent } from "@/lib/analytics";
import { EASE_OUT_APPLE } from "@/lib/motion";
import type { PublicKitchenDTO } from "@/lib/supabase/types";
import {
  ACTIVITY_LEVEL_OPTIONS,
  DAILY_BUDGET_PRESETS,
  DEFAULT_DAILY_BUDGET_BDT,
  DIETARY_PREFERENCE_OPTIONS,
  MAX_DAILY_BUDGET_BDT,
  MIN_DAILY_BUDGET_BDT,
  buildMasterAiPrompt,
  generateDeshiDietBlueprint,
  type ActivityLevel,
  type DeshiDietBlueprint,
  type DietaryPreference,
} from "@/modules/diet-engine/deshi-blueprint";
import {
  getDietMealTagLabel,
  matchKitchensToDiet,
} from "@/modules/diet-engine/matcher";
import { KitchenCard } from "@/modules/kitchens/components/KitchenCard";
import type { PublicAreaDTO } from "@/modules/kitchens/service";
import {
  MAX_WEIGHT_KG,
  MIN_WEIGHT_KG,
  OJON_GOALS,
} from "@/modules/ojon-profile/calculations";
import { useOjonProfile } from "@/modules/ojon-profile/store";

export interface SmartDietBuilderProps {
  /** Strictly public active Dhaka kitchens (zero private phone/contact fields). */
  readonly kitchens: readonly PublicKitchenDTO[];
  /** Active Dhaka neighborhoods for area matching. */
  readonly areas: readonly PublicAreaDTO[];
}

interface ServerPlanOverride {
  /** Fingerprint of the 6 builder inputs so editing any field seamlessly restores live local sync. */
  readonly inputKey: string;
  readonly source: "local_blueprint" | "ai_generated";
  readonly fallbackUsed: boolean;
  readonly aiFallbackReason?: string;
  readonly blueprint: DeshiDietBlueprint;
  readonly masterPrompt: string;
  readonly savedPlanId: string | null;
}

interface GenerateApiSuccess {
  readonly ok: true;
  readonly data: {
    readonly source: "local_blueprint" | "ai_generated";
    readonly fallbackUsed: boolean;
    readonly aiFallbackReason?: string;
    readonly blueprint: DeshiDietBlueprint;
    readonly masterPrompt: string;
    readonly matchedKitchenIds: readonly string[];
    readonly savedPlanId: string | null;
  };
}

interface GenerateApiError {
  readonly ok: false;
  readonly error?: {
    readonly code?: string;
    readonly message?: string;
  };
}

const PROMPT_PANEL_VARIANTS = {
  hidden: { opacity: 0, y: 6 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.2, ease: EASE_OUT_APPLE },
  },
  exit: {
    opacity: 0,
    y: -4,
    transition: { duration: 0.14, ease: EASE_OUT_APPLE },
  },
};

/**
 * Copies text safely inside Dhaka mobile browsers and restricted Facebook/Instagram
 * Android in-app WebViews where `navigator.clipboard` can be blocked.
 */
async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea selection copy for restricted FB/IG WebViews.
  }

  try {
    if (typeof document === "undefined") return false;
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Interactive 5-field Smart Deshi Diet Blueprint builder (`Build Free Plan` tab).
 * Zero login wall for instant Deshi plans, 1-tap Master AI Prompt copy, optional
 * weekly AI enhancement with silent fallback, and Top 3 matched Dhaka kitchens.
 */
export function SmartDietBuilder({ kitchens, areas }: SmartDietBuilderProps) {
  const weightRangeId = useId();
  const budgetRangeId = useId();
  const areaSelectId = useId();

  const { profile, setWeightKg, setGoal, setAreaSlug } = useOjonProfile();

  const [dailyBudgetBdt, setDailyBudgetBdt] = useState<number>(DEFAULT_DAILY_BUDGET_BDT);
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>("light");
  const [dietaryPreference, setDietaryPreference] = useState<DietaryPreference>("regular");

  const [serverOverride, setServerOverride] = useState<ServerPlanOverride | null>(null);
  const [isGeneratingLocal, setIsGeneratingLocal] = useState(false);
  const [isEnhancingAi, setIsEnhancingAi] = useState(false);
  const [localGeneratedPulse, setLocalGeneratedPulse] = useState(false);

  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [showPromptPreview, setShowPromptPreview] = useState(false);

  const blueprintSectionRef = useRef<HTMLElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
    };
  }, []);

  const activeAreaSlug = profile.areaSlug || "all";

  const currentInputKey = `${profile.weightKg}|${profile.goal}|${dailyBudgetBdt}|${activityLevel}|${activeAreaSlug}|${dietaryPreference}`;

  // Pure 0ms deterministic local blueprint — always synchronized with the 5 fields + dietary toggle.
  const localBlueprint = useMemo(
    () =>
      generateDeshiDietBlueprint({
        weightKg: profile.weightKg,
        goal: profile.goal,
        dailyBudgetBdt,
        activityLevel,
        areaSlug: activeAreaSlug,
        dietaryPreference,
      }),
    [
      profile.weightKg,
      profile.goal,
      dailyBudgetBdt,
      activityLevel,
      activeAreaSlug,
      dietaryPreference,
    ]
  );

  const localMasterPrompt = useMemo(
    () =>
      buildMasterAiPrompt(
        {
          weightKg: profile.weightKg,
          goal: profile.goal,
          dailyBudgetBdt,
          activityLevel,
          areaSlug: activeAreaSlug,
          dietaryPreference,
        },
        localBlueprint
      ),
    [
      profile.weightKg,
      profile.goal,
      dailyBudgetBdt,
      activityLevel,
      activeAreaSlug,
      dietaryPreference,
      localBlueprint,
    ]
  );

  // Only keep server override while the user hasn't altered the inputs (derived state, zero useEffect).
  const activeOverride =
    serverOverride && serverOverride.inputKey === currentInputKey
      ? serverOverride
      : null;

  const activeBlueprint = activeOverride?.blueprint ?? localBlueprint;
  const activeMasterPrompt = activeOverride?.masterPrompt ?? localMasterPrompt;
  const activeSource = activeOverride?.source ?? "local_blueprint";
  const activeFallbackNote = activeOverride?.aiFallbackReason ?? null;

  // Top 3 budget-matched Dhaka public kitchens (`PublicKitchenDTO`, zero private contacts).
  const matchedKitchens = useMemo(
    () =>
      matchKitchensToDiet({
        kitchens,
        areaSlug: activeAreaSlug,
        mealTags: activeBlueprint.recommendedMealTags,
        maxPriceBdt: activeBlueprint.perMealKitchenBudgetBdt,
        limit: 3,
      }),
    [kitchens, activeAreaSlug, activeBlueprint]
  );

  const activeAreaLabel = useMemo(() => {
    if (!activeAreaSlug || activeAreaSlug === "all") return "All Dhaka";
    const found = areas.find((item) => item.slug === activeAreaSlug);
    return found ? found.name_en : activeAreaSlug;
  }, [activeAreaSlug, areas]);

  const budgetSavingsBdt = Math.max(
    0,
    activeBlueprint.input.dailyBudgetBdt - activeBlueprint.totals.estimatedCostBdt
  );

  const requestServerPlan = useCallback(
    async (mode: "local" | "ai_enhanced") => {
      const requestKey = currentInputKey;
      if (mode === "ai_enhanced") {
        setIsEnhancingAi(true);
      } else {
        setIsGeneratingLocal(true);
      }

      try {
        const response = await fetch("/api/diet/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            weightKg: profile.weightKg,
            goal: profile.goal,
            dailyBudgetBdt,
            activityLevel,
            areaSlug: activeAreaSlug,
            dietaryPreference,
            mode,
          }),
        });

        const payload = (await response.json()) as GenerateApiSuccess | GenerateApiError;

        if (response.ok && payload.ok) {
          setServerOverride({
            inputKey: requestKey,
            source: payload.data.source,
            fallbackUsed: payload.data.fallbackUsed,
            aiFallbackReason: payload.data.aiFallbackReason,
            blueprint: payload.data.blueprint,
            masterPrompt: payload.data.masterPrompt,
            savedPlanId: payload.data.savedPlanId,
          });

          trackEvent("diet_plan_generated", {
            option_type: payload.data.source,
          });
        } else if (mode === "ai_enhanced") {
          // Even if the network/server rejected (e.g., 429 burst), keep the user on a calm local blueprint.
          setServerOverride({
            inputKey: requestKey,
            source: "local_blueprint",
            fallbackUsed: true,
            aiFallbackReason:
              "Showing your instant zero-cost Deshi Blueprint — copy the Master Prompt below for free ChatGPT/Gemini customization.",
            blueprint: localBlueprint,
            masterPrompt: localMasterPrompt,
            savedPlanId: null,
          });
          trackEvent("diet_plan_generated", {
            option_type: "local_blueprint",
          });
        } else {
          trackEvent("diet_plan_generated", {
            option_type: "local_blueprint",
          });
        }
      } catch {
        // Offline Dhaka 4G fallback: deterministic client blueprint is already live and accurate.
        if (mode === "ai_enhanced") {
          setServerOverride({
            inputKey: requestKey,
            source: "local_blueprint",
            fallbackUsed: true,
            aiFallbackReason:
              "Mobile connection hiccup while reaching AI — your instant Dhaka Deshi Blueprint is ready right here.",
            blueprint: localBlueprint,
            masterPrompt: localMasterPrompt,
            savedPlanId: null,
          });
        }
        trackEvent("diet_plan_generated", {
          option_type: "local_blueprint",
        });
      } finally {
        if (mode === "ai_enhanced") {
          setIsEnhancingAi(false);
        } else {
          setIsGeneratingLocal(false);
          setLocalGeneratedPulse(true);
          if (pulseTimerRef.current !== null) {
            window.clearTimeout(pulseTimerRef.current);
          }
          pulseTimerRef.current = window.setTimeout(
            () => setLocalGeneratedPulse(false),
            2400
          );
        }
      }
    },
    [
      currentInputKey,
      profile.weightKg,
      profile.goal,
      dailyBudgetBdt,
      activityLevel,
      activeAreaSlug,
      dietaryPreference,
      localBlueprint,
      localMasterPrompt,
    ]
  );

  const handleGenerateLocalClick = useCallback(() => {
    void requestServerPlan("local");
    // On mobile viewports, smoothly bring the freshly updated 4-meal plan into view.
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      blueprintSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  }, [requestServerPlan]);

  const handleEnhanceAiClick = useCallback(() => {
    void requestServerPlan("ai_enhanced");
  }, [requestServerPlan]);

  const handleCopyPrompt = useCallback(async () => {
    const ok = await copyTextSafe(activeMasterPrompt);
    if (ok) {
      setCopiedPrompt(true);
      trackEvent("diet_plan_generated", {
        option_type: "prompt_copy",
      });
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopiedPrompt(false), 2600);
    }
  }, [activeMasterPrompt]);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
      {/* Left Column: 5-Field Apple Editorial Diet Builder Form */}
      <section
        aria-labelledby="smart-builder-heading"
        className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6 lg:sticky lg:top-20 lg:col-span-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="smart-builder-heading"
              className="font-display text-lg font-bold tracking-tight text-ink sm:text-xl"
            >
              Build Your Free Dhaka Plan
            </h2>
            <p className="mt-1 bangla-safe text-sm text-ink-secondary">
              5-ti simple info din — instant Deshi meal blueprint + Master AI Prompt,
              login charai.
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center rounded-full bg-mint-soft px-2.5 py-1 text-xs font-semibold text-emerald-deep">
            Zero-Wall Free
          </span>
        </div>

        <div className="mt-5 space-y-5">
          {/* Field 1: Weight (kg) — synced with useOjonProfile */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={weightRangeId}
                className="text-xs font-semibold text-ink-secondary"
              >
                1. Current Weight (kg)
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Decrease weight by 1 kg"
                  onClick={() => setWeightKg(Math.max(MIN_WEIGHT_KG, profile.weightKg - 1))}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[rgba(17,24,21,0.1)] bg-canvas text-ink transition-colors hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <span
                  data-testid="builder-weight-readout"
                  className="tnum min-w-[68px] text-center font-display text-lg font-extrabold text-ink"
                >
                  {profile.weightKg} kg
                </span>
                <button
                  type="button"
                  aria-label="Increase weight by 1 kg"
                  onClick={() => setWeightKg(Math.min(MAX_WEIGHT_KG, profile.weightKg + 1))}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[rgba(17,24,21,0.1)] bg-canvas text-ink transition-colors hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <input
              id={weightRangeId}
              type="range"
              min={MIN_WEIGHT_KG}
              max={MAX_WEIGHT_KG}
              step={1}
              value={profile.weightKg}
              onChange={(e) => setWeightKg(Number(e.target.value))}
              className="mt-2 h-11 w-full cursor-pointer accent-emerald-brand touch-manipulation"
            />
            <div className="tnum flex justify-between text-[11px] font-medium text-ink-muted">
              <span>{MIN_WEIGHT_KG} kg</span>
              <span>Synced with Ojon Dial</span>
              <span>{MAX_WEIGHT_KG} kg</span>
            </div>
          </div>

          {/* Field 2: Goal */}
          <div>
            <span className="block text-xs font-semibold text-ink-secondary">
              2. Your Goal
            </span>
            <div
              role="radiogroup"
              aria-label="Diet goal"
              className="mt-2 grid grid-cols-2 gap-2"
            >
              {OJON_GOALS.map((goalOption) => {
                const selected = profile.goal === goalOption.id;
                return (
                  <button
                    key={goalOption.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-testid={`builder-goal-${goalOption.id}`}
                    onClick={() => setGoal(goalOption.id)}
                    className={`flex min-h-[48px] flex-col items-start justify-center rounded-[14px] border px-3 py-2 text-left transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                      selected
                        ? "border-emerald-brand bg-mint-soft text-emerald-deep"
                        : "border-[rgba(17,24,21,0.08)] bg-canvas text-ink hover:border-emerald-brand/35"
                    }`}
                  >
                    <span className="text-xs font-bold leading-tight">
                      {goalOption.shortLabel}
                    </span>
                    <span className="mt-0.5 text-[11px] font-medium text-ink-muted">
                      {goalOption.banglishHint}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Field 3: Daily Food Budget (৳150–৳1500) */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={budgetRangeId}
                className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary"
              >
                <Wallet
                  className="h-3.5 w-3.5 text-emerald-brand"
                  strokeWidth={1.85}
                  aria-hidden="true"
                />
                <span>3. Daily Food Budget (৳)</span>
              </label>
              <span
                data-testid="builder-budget-readout"
                className="tnum font-display text-lg font-extrabold text-emerald-deep"
              >
                ৳{dailyBudgetBdt}/day
              </span>
            </div>

            <input
              id={budgetRangeId}
              type="range"
              min={MIN_DAILY_BUDGET_BDT}
              max={MAX_DAILY_BUDGET_BDT}
              step={10}
              value={dailyBudgetBdt}
              onChange={(e) => setDailyBudgetBdt(Number(e.target.value))}
              className="mt-1.5 h-11 w-full cursor-pointer accent-emerald-brand touch-manipulation"
            />

            <div className="mt-1.5 grid grid-cols-4 gap-1.5">
              {DAILY_BUDGET_PRESETS.map((preset) => {
                const active = dailyBudgetBdt === preset.amount;
                return (
                  <button
                    key={preset.amount}
                    type="button"
                    aria-pressed={active}
                    data-testid={`builder-budget-${preset.amount}`}
                    onClick={() => setDailyBudgetBdt(preset.amount)}
                    className={`tnum flex min-h-[44px] flex-col items-center justify-center rounded-[12px] border px-1.5 py-1.5 text-center transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand ${
                      active
                        ? "border-emerald-brand bg-emerald-brand text-surface"
                        : "border-[rgba(17,24,21,0.08)] bg-canvas text-ink hover:border-emerald-brand/40"
                    }`}
                  >
                    <span className="text-xs font-bold">{preset.label}</span>
                    <span
                      className={`text-[10px] leading-tight ${
                        active ? "text-mint-soft" : "text-ink-muted"
                      }`}
                    >
                      {preset.subLabel.split(" ")[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Field 4: Activity Level */}
          <div>
            <span className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
              <SlidersHorizontal
                className="h-3.5 w-3.5 text-emerald-brand"
                strokeWidth={1.85}
                aria-hidden="true"
              />
              <span>4. Daily Activity Level</span>
            </span>
            <div
              role="radiogroup"
              aria-label="Activity level"
              className="mt-2 grid grid-cols-2 gap-2"
            >
              {ACTIVITY_LEVEL_OPTIONS.map((option) => {
                const selected = activityLevel === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-testid={`builder-activity-${option.id}`}
                    onClick={() => setActivityLevel(option.id)}
                    className={`flex min-h-[48px] flex-col items-start justify-center rounded-[14px] border px-3 py-2 text-left transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                      selected
                        ? "border-emerald-brand bg-mint-soft text-emerald-deep"
                        : "border-[rgba(17,24,21,0.08)] bg-canvas text-ink hover:border-emerald-brand/35"
                    }`}
                  >
                    <span className="text-xs font-bold leading-tight">
                      {option.label}
                    </span>
                    <span className="mt-0.5 text-[11px] font-medium text-ink-muted">
                      {option.shortHint}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Field 5: Dhaka Neighborhood */}
          <div>
            <label
              htmlFor={areaSelectId}
              className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary"
            >
              <MapPin
                className="h-3.5 w-3.5 text-emerald-brand"
                strokeWidth={1.85}
                aria-hidden="true"
              />
              <span>5. Dhaka Area (for Kitchen Match)</span>
            </label>
            <select
              id={areaSelectId}
              data-testid="builder-area-select"
              value={activeAreaSlug}
              onChange={(e) => setAreaSlug(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-[14px] border border-[rgba(17,24,21,0.12)] bg-canvas px-3.5 py-2.5 text-sm font-medium text-ink transition-colors focus:border-emerald-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-emerald-brand/20"
            >
              <option value="all">All Dhaka Neighborhoods</option>
              {areas.map((area) => (
                <option key={area.slug} value={area.slug}>
                  {area.name_en} ({area.name_bn})
                </option>
              ))}
            </select>
          </div>

          {/* Optional Dietary Preference Toggle */}
          <div>
            <span className="block text-xs font-semibold text-ink-secondary">
              Dietary Preference (Optional)
            </span>
            <div
              role="radiogroup"
              aria-label="Dietary preference"
              className="mt-2 flex flex-wrap gap-2"
            >
              {DIETARY_PREFERENCE_OPTIONS.map((pref) => {
                const selected = dietaryPreference === pref.id;
                return (
                  <button
                    key={pref.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-testid={`builder-pref-${pref.id}`}
                    onClick={() => setDietaryPreference(pref.id)}
                    className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-semibold transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand ${
                      selected
                        ? "border-emerald-brand bg-emerald-brand text-surface"
                        : "border-[rgba(17,24,21,0.1)] bg-canvas text-ink hover:border-emerald-brand/40"
                    }`}
                  >
                    <span>{pref.label}</span>
                    <span
                      className={`bangla-safe text-[11px] font-medium ${
                        selected ? "text-mint-soft" : "text-ink-muted"
                      }`}
                    >
                      {pref.labelBn}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary Instant Generate + Optional Weekly AI Enhance CTAs */}
          <div className="space-y-2.5 border-t border-[rgba(17,24,21,0.08)] pt-4">
            <button
              type="button"
              data-testid="generate-local-plan-btn"
              disabled={isGeneratingLocal || isEnhancingAi}
              onClick={handleGenerateLocalClick}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 py-3 text-sm font-bold text-surface transition-colors duration-150 hover:bg-emerald-deep disabled:opacity-65 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              {isGeneratingLocal ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Updating Blueprint...</span>
                </>
              ) : localGeneratedPulse ? (
                <>
                  <Check className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
                  <span>Deshi Blueprint Ready!</span>
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>Generate Instant Deshi Blueprint</span>
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="enhance-ai-plan-btn"
              disabled={isEnhancingAi || isGeneratingLocal}
              onClick={handleEnhanceAiClick}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[rgba(15,118,110,0.28)] bg-mint-soft/75 px-4 py-2.5 text-xs font-bold text-emerald-deep transition-colors duration-150 hover:bg-mint-soft disabled:opacity-65 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface sm:text-sm"
            >
              {isEnhancingAi ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Personalizing with Gemini Flash...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
                  <span>Enhance with AI (Free 1x/week)</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Right Column: Live Blueprint, 4-Meal Dhaka Timeline, Copyable Master Prompt & Top 3 Kitchens */}
      <div className="space-y-6 lg:col-span-7">
        {/* 1. Daily Macro Targets & 4-Meal Timeline Card */}
        <section
          ref={blueprintSectionRef}
          aria-labelledby="blueprint-results-heading"
          data-testid="diet-blueprint-card"
          className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                data-testid="blueprint-source-badge"
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                  activeSource === "ai_generated"
                    ? "border border-[rgba(15,118,110,0.3)] bg-emerald-brand text-surface"
                    : "bg-mint-soft text-emerald-deep"
                }`}
              >
                {activeSource === "ai_generated" ? (
                  <>
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>AI-Enhanced Plan</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
                    <span>Instant Local Deshi Blueprint</span>
                  </>
                )}
              </span>

              <span className="inline-flex items-center rounded-full border border-[rgba(17,24,21,0.08)] bg-canvas px-3 py-1 text-xs font-semibold text-ink-secondary">
                {activeBlueprint.budgetTierLabel}
              </span>
            </div>

            <span className="tnum inline-flex items-center rounded-full bg-apricot-soft px-3 py-1 text-xs font-bold text-[#9A3412]">
              ~৳{activeBlueprint.totals.estimatedCostBdt} / ৳{activeBlueprint.input.dailyBudgetBdt} day
            </span>
          </div>

          <h2
            id="blueprint-results-heading"
            className="mt-3 font-display text-xl font-bold tracking-tight text-ink sm:text-2xl"
          >
            Your Dhaka Daily Meal Blueprint
          </h2>
          <p className="mt-1 bangla-safe text-sm text-ink-secondary">
            {activeBlueprint.headlineSummary}
          </p>

          {/* Honest Fallback / Status Banner (shown calmly when AI falls back to local blueprint) */}
          {activeFallbackNote ? (
            <div
              role="status"
              data-testid="ai-fallback-banner"
              className="mt-4 flex items-start gap-2.5 rounded-[16px] border border-[rgba(15,118,110,0.18)] bg-mint-soft/65 px-3.5 py-3 text-xs leading-relaxed text-emerald-deep"
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-brand" aria-hidden="true" />
              <p className="bangla-safe">{activeFallbackNote}</p>
            </div>
          ) : null}

          {/* 4-Metric Daily Macro Summary Strip */}
          <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-[16px] border border-[rgba(17,24,21,0.08)] bg-canvas p-3">
              <p className="text-[11px] font-semibold text-ink-muted">Daily Calories</p>
              <p
                data-testid="blueprint-total-kcal"
                className="tnum mt-1 font-display text-xl font-extrabold text-ink"
              >
                {activeBlueprint.totals.kcal}
                <span className="ml-1 text-xs font-semibold text-ink-muted">kcal</span>
              </p>
              <p className="tnum mt-0.5 text-[11px] text-ink-muted">
                Target ~{activeBlueprint.targetMacros.kcalTarget}
              </p>
            </div>

            <div className="rounded-[16px] border border-[rgba(15,118,110,0.16)] bg-mint-soft/55 p-3">
              <p className="text-[11px] font-semibold text-emerald-deep">Protein</p>
              <p
                data-testid="blueprint-total-protein"
                className="tnum mt-1 font-display text-xl font-extrabold text-emerald-deep"
              >
                {activeBlueprint.totals.proteinG}g
              </p>
              <p className="tnum mt-0.5 text-[11px] text-emerald-deep/80">
                Target ~{activeBlueprint.targetMacros.proteinTargetG}g
              </p>
            </div>

            <div className="rounded-[16px] border border-[rgba(17,24,21,0.08)] bg-canvas p-3">
              <p className="text-[11px] font-semibold text-ink-muted">Carbs</p>
              <p className="tnum mt-1 font-display text-xl font-extrabold text-ink">
                {activeBlueprint.totals.carbsG}g
              </p>
              <p className="tnum mt-0.5 text-[11px] text-ink-muted">
                Fat {activeBlueprint.totals.fatG}g
              </p>
            </div>

            <div className="rounded-[16px] border border-[rgba(234,88,12,0.18)] bg-apricot-soft/75 p-3">
              <p className="text-[11px] font-semibold text-[#9A3412]">Est. Daily Cost</p>
              <p
                data-testid="blueprint-total-cost"
                className="tnum mt-1 font-display text-xl font-extrabold text-[#9A3412]"
              >
                ৳{activeBlueprint.totals.estimatedCostBdt}
              </p>
              <p className="tnum mt-0.5 text-[11px] text-[#9A3412]/80">
                {budgetSavingsBdt > 0
                  ? `৳${budgetSavingsBdt} under cap`
                  : "Fits exact cap"}
              </p>
            </div>
          </div>

          {/* 4-Meal Dhaka Daily Timeline */}
          <ol
            aria-label="Daily 4-meal Dhaka blueprint"
            className="mt-6 space-y-3"
          >
            {activeBlueprint.meals.map((meal) => (
              <li
                key={meal.id}
                data-testid={`diet-meal-${meal.id}`}
                className="rounded-[18px] border border-[rgba(17,24,21,0.08)] bg-canvas/85 p-4 transition-colors hover:border-[rgba(15,118,110,0.22)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-emerald-deep">
                        {meal.slotLabel}
                      </span>
                      <span className="bangla-safe text-xs font-medium text-ink-muted">
                        {meal.slotLabelBn}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        <span>{meal.timeWindow}</span>
                      </span>
                    </div>
                    <h3 className="mt-1 font-display text-base font-bold text-ink">
                      {meal.title}
                    </h3>
                  </div>

                  <div className="tnum flex flex-wrap items-center gap-1.5 text-xs font-bold">
                    <span className="rounded-full border border-[rgba(17,24,21,0.08)] bg-surface px-2.5 py-1 text-ink">
                      {meal.kcal} kcal
                    </span>
                    <span className="rounded-full bg-mint-soft px-2.5 py-1 text-emerald-deep">
                      {meal.proteinG}g P
                    </span>
                    <span className="rounded-full bg-apricot-soft px-2.5 py-1 text-[#9A3412]">
                      ৳{meal.estimatedCostBdt}
                    </span>
                  </div>
                </div>

                <ul className="mt-2.5 space-y-1 text-sm text-ink-secondary">
                  {meal.items.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-brand"
                      />
                      <span className="bangla-safe">{item}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(17,24,21,0.06)] pt-2.5 text-xs">
                  <p className="bangla-safe text-ink-muted">
                    <span className="font-semibold text-ink-secondary">Dhaka swap: </span>
                    {meal.swapTip}
                  </p>
                  <span className="tnum shrink-0 text-[11px] font-medium text-ink-muted">
                    C {meal.carbsG}g · F {meal.fatG}g
                  </span>
                </div>
              </li>
            ))}
          </ol>

          {/* Practical Dhaka Tips */}
          <div className="mt-5 rounded-[18px] border border-[rgba(17,24,21,0.08)] bg-subtle/70 p-4">
            <h3 className="text-xs font-bold text-ink">Dhaka Daily Execution Tips</h3>
            <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-ink-secondary">
              {activeBlueprint.dhakaTips.map((tip) => (
                <li key={tip} className="bangla-safe flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-terracotta"
                  />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* 2. 1-Tap Copy Master AI Prompt Card */}
        <section
          aria-labelledby="master-prompt-heading"
          className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h3
                id="master-prompt-heading"
                className="font-display text-lg font-bold tracking-tight text-ink"
              >
                Master AI Prompt (Free 7-Day Rotation)
              </h3>
              <p className="mt-1 bangla-safe text-sm text-ink-secondary">
                ChatGPT, Gemini, ba Claude-e 1-tap paste korun — apnar weight, macros ar{" "}
                <span className="tnum font-semibold text-ink">
                  ৳{activeBlueprint.input.dailyBudgetBdt}/day
                </span>{" "}
                budget onujayi full 7-day Dhaka bazar list paben. Zero phone or personal data included.
              </p>
            </div>
            <span className="inline-flex w-fit shrink-0 items-center rounded-full bg-subtle px-2.5 py-1 text-[11px] font-semibold text-ink-secondary">
              Zero PII
            </span>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              data-testid="copy-master-prompt-btn"
              onClick={handleCopyPrompt}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-surface transition-colors duration-150 hover:bg-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              {copiedPrompt ? (
                <>
                  <Check className="h-4 w-4 text-mint-brand" strokeWidth={2.25} aria-hidden="true" />
                  <span>Copied! Paste in ChatGPT / Gemini</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  <span>1-Tap Copy Master AI Prompt</span>
                </>
              )}
            </button>

            <button
              type="button"
              aria-expanded={showPromptPreview}
              data-testid="toggle-prompt-preview-btn"
              onClick={() => setShowPromptPreview((prev) => !prev)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[rgba(17,24,21,0.12)] bg-canvas px-4 py-2.5 text-xs font-semibold text-ink transition-colors hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand sm:text-sm"
            >
              <span>{showPromptPreview ? "Hide Prompt Preview" : "Preview Prompt"}</span>
              {showPromptPreview ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          <AnimatePresence initial={false}>
            {copiedPrompt ? (
              <m.div
                key="copied-toast"
                role="status"
                aria-live="polite"
                data-testid="prompt-copied-toast"
                variants={PROMPT_PANEL_VARIANTS}
                initial="hidden"
                animate="visible"
                exit="exit"
                className="mt-3 inline-flex items-center gap-2 rounded-full border border-[rgba(15,118,110,0.22)] bg-mint-soft px-3.5 py-1.5 text-xs font-semibold text-emerald-deep"
              >
                <Check className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
                <span>Master AI Prompt copied — ready to paste into ChatGPT, Gemini, or Claude.</span>
              </m.div>
            ) : null}
          </AnimatePresence>

          <AnimatePresence initial={false}>
            {showPromptPreview ? (
              <m.div
                key="prompt-preview"
                variants={PROMPT_PANEL_VARIANTS}
                initial="hidden"
                animate="visible"
                exit="exit"
                className="mt-4 overflow-hidden rounded-[16px] border border-[rgba(17,24,21,0.08)] bg-canvas p-4"
              >
                <pre
                  data-testid="master-prompt-preview"
                  className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-ink-secondary"
                >
                  {activeMasterPrompt}
                </pre>
              </m.div>
            ) : null}
          </AnimatePresence>
        </section>

        {/* 3. Top 3 Budget-Matched Dhaka Kitchens */}
        <section
          aria-labelledby="builder-matched-kitchens-heading"
          data-testid="builder-matched-kitchens"
          className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3
                id="builder-matched-kitchens-heading"
                className="flex items-center gap-2 font-display text-lg font-bold tracking-tight text-ink sm:text-xl"
              >
                <Utensils
                  className="h-5 w-5 text-emerald-brand"
                  strokeWidth={1.85}
                  aria-hidden="true"
                />
                <span>Top 3 Budget-Matched Dhaka Kitchens</span>
              </h3>
              <p className="mt-1 bangla-safe text-sm text-ink-secondary">
                Ranna korar time na thakle {activeAreaLabel}-e apnar plan-er shathe match kora
                homemade boxes (target{" "}
                <span className="tnum font-semibold text-ink">
                  &le; ৳{activeBlueprint.perMealKitchenBudgetBdt}/meal
                </span>
                ).
              </p>
            </div>
          </div>

          {/* Recommended Meal Tags Derived from Blueprint */}
          <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
            {activeBlueprint.recommendedMealTags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center rounded-full bg-mint-soft px-3 py-1 text-xs font-semibold text-emerald-deep"
              >
                {getDietMealTagLabel(tag)}
              </span>
            ))}
          </div>

          {matchedKitchens.length > 0 ? (
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {matchedKitchens.map((match) => (
                <div key={match.kitchen.id} className="flex flex-col gap-2">
                  {match.matchReasons.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {match.matchReasons.slice(0, 2).map((reason) => (
                        <span
                          key={reason}
                          className="tnum inline-flex items-center rounded-full border border-[rgba(15,118,110,0.2)] bg-mint-soft/75 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-deep"
                        >
                          {reason}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <KitchenCard
                    kitchen={match.kitchen}
                    matchesOjonGoal={match.matchedTags.length > 0}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-5 rounded-[18px] border border-[rgba(17,24,21,0.08)] bg-canvas p-5 text-sm text-ink-secondary">
              <p className="bangla-safe">
                No active kitchens listed for this neighborhood yet. Switch to all Dhaka
                neighborhoods to preview verified home kitchens.
              </p>
              <button
                type="button"
                onClick={() => setAreaSlug("all")}
                className="mt-3 inline-flex min-h-[44px] items-center rounded-full border border-[rgba(15,118,110,0.28)] bg-mint-soft px-4 py-2 text-xs font-semibold text-emerald-deep transition-colors hover:bg-emerald-brand hover:text-surface touch-manipulation"
              >
                Show All Dhaka Neighborhoods
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
