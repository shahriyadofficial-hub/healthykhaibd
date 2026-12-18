/**
 * Reusable 60fps tactile Ojon weight ruler (`38–130 kg`) with 6-zone Banglish
 * reactions and `+/-` stepper buttons. Shared between `IntroExperience` and `OjonProfile`.
 */
"use client";

import { AnimatePresence, m, useMotionValue, useSpring, useTransform } from "framer-motion";
import { Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";

import { trackEvent } from "@/lib/analytics";
import { EASE_OUT_APPLE, SPRING_SNAPPY } from "@/lib/motion";
import {
  MAX_WEIGHT_KG,
  MIN_WEIGHT_KG,
  clampWeightKg,
  type WeightZoneTone,
} from "@/modules/ojon-profile/calculations";
import { useOjonProfile } from "@/modules/ojon-profile/store";
import { recordWeightLog } from "@/modules/ojon-profile/streak-store";

const REACTION_VARIANTS = {
  initial: { opacity: 0, y: 6 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.2, ease: EASE_OUT_APPLE },
  },
  exit: {
    opacity: 0,
    y: -6,
    transition: { duration: 0.14, ease: EASE_OUT_APPLE },
  },
};

const ZONE_TONE_CLASSES: Record<WeightZoneTone, string> = {
  mint: "border-[rgba(15,118,110,0.18)] bg-mint-soft text-[#065F46]",
  emerald: "border-[rgba(15,118,110,0.18)] bg-mint-soft text-[#065F46]",
  terracotta: "border-[rgba(234,88,12,0.20)] bg-apricot-soft text-[#9A3412]",
  amber: "border-[rgba(234,88,12,0.22)] bg-apricot-soft text-[#9A3412]",
};

const RULER_TICKS = Array.from(
  { length: MAX_WEIGHT_KG - MIN_WEIGHT_KG + 1 },
  (_, index) => {
    const kg = MIN_WEIGHT_KG + index;
    return {
      kg,
      isMajor: kg % 10 === 0,
      isMid: kg % 5 === 0 && kg % 10 !== 0,
    };
  }
);

const RULER_SCALE_LABELS = [
  { kg: 60, label: "60" },
  { kg: 80, label: "80" },
  { kg: 100, label: "100" },
  { kg: 120, label: "120" },
] as const;

function toDialProgress(weightKg: number): number {
  return (clampWeightKg(weightKg) - MIN_WEIGHT_KG) / (MAX_WEIGHT_KG - MIN_WEIGHT_KG);
}

function triggerHapticTick(): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") {
    return;
  }
  try {
    navigator.vibrate(6);
  } catch {
    // Ignore restricted WebViews.
  }
}

export interface WeightRulerProps {
  /** Optional callback fired when weight changes (used for streak check-ins in T-30). */
  readonly onWeightCommitted?: (weightKg: number) => void;
  readonly sliderId?: string;
}

export function WeightRuler({
  onWeightCommitted,
  sliderId = "ojon-weight-slider",
}: WeightRulerProps) {
  const { profile, targets, setWeightKg } = useOjonProfile();

  const dialAnalyticsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastVibratedKgRef = useRef<number>(profile.weightKg);

  const progressMv = useMotionValue(toDialProgress(profile.weightKg));
  const smoothProgress = useSpring(progressMv, SPRING_SNAPPY);
  const thumbOffsetX = useTransform(smoothProgress, (ratio) => `${ratio * 100}%`);

  useEffect(() => {
    progressMv.set(toDialProgress(profile.weightKg));
  }, [profile.weightKg, progressMv]);

  useEffect(() => {
    return () => {
      if (dialAnalyticsTimerRef.current) {
        clearTimeout(dialAnalyticsTimerRef.current);
      }
    };
  }, []);

  const handleWeightUpdate = useCallback(
    (nextRawWeight: number, committed = false) => {
      const nextWeight = clampWeightKg(nextRawWeight);
      progressMv.set(toDialProgress(nextWeight));

      if (nextWeight !== lastVibratedKgRef.current) {
        lastVibratedKgRef.current = nextWeight;
        triggerHapticTick();
      }

      setWeightKg(nextWeight);

      if (committed) {
        if (dialAnalyticsTimerRef.current) {
          clearTimeout(dialAnalyticsTimerRef.current);
        }
        trackEvent("ojon_dial_interacted", {
          weight_kg: nextWeight,
          goal_type: profile.goal,
          area_slug: profile.areaSlug,
        });
        recordWeightLog(nextWeight);
        onWeightCommitted?.(nextWeight);
      } else {
        if (dialAnalyticsTimerRef.current) {
          clearTimeout(dialAnalyticsTimerRef.current);
        }
        dialAnalyticsTimerRef.current = setTimeout(() => {
          trackEvent("ojon_dial_interacted", {
            weight_kg: nextWeight,
            goal_type: profile.goal,
            area_slug: profile.areaSlug,
          });
        }, 350);
      }
    },
    [onWeightCommitted, profile.areaSlug, profile.goal, progressMv, setWeightKg]
  );

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => handleWeightUpdate(profile.weightKg - 1, true)}
          disabled={profile.weightKg <= MIN_WEIGHT_KG}
          aria-label="Decrease weight by 1 kg"
          className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-[rgba(17,24,21,0.08)] bg-subtle text-ink transition-colors hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-40 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
        >
          <Minus className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        </button>

        <div className="flex min-w-0 flex-1 flex-col items-center text-center">
          <div className="flex w-full items-baseline justify-center gap-1.5">
            <output
              htmlFor={sliderId}
              data-testid="ojon-weight-readout"
              className="tnum w-[3.1ch] text-center font-display text-[52px] font-extrabold leading-none tracking-[-0.04em] text-ojon-gradient sm:text-[64px]"
            >
              {profile.weightKg}
            </output>
            <span className="font-display text-xl font-bold text-ink-secondary">
              kg
            </span>
          </div>
          <span className="tnum mt-1 w-full text-center text-xs font-semibold text-ink-muted">
            {targets.zone.rangeLabel} · {targets.zone.badge}
          </span>
        </div>

        <button
          type="button"
          onClick={() => handleWeightUpdate(profile.weightKg + 1, true)}
          disabled={profile.weightKg >= MAX_WEIGHT_KG}
          aria-label="Increase weight by 1 kg"
          className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-[rgba(17,24,21,0.08)] bg-subtle text-ink transition-colors hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-40 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
        >
          <Plus className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4">
        <label htmlFor={sliderId} className="sr-only">
          Your weight in kg from 38 to 130
        </label>

        <div className="relative flex min-h-[56px] w-full items-center">
          <div
            aria-hidden="true"
            className="pointer-events-none relative h-11 w-full overflow-hidden rounded-2xl border border-[rgba(17,24,21,0.08)] bg-subtle"
          >
            <m.div
              className="absolute inset-y-0 left-0 w-full origin-left bg-mint-soft"
              style={{ scaleX: smoothProgress }}
            />
            <div className="relative z-10 flex h-full w-full items-end justify-between px-[21px] pb-2">
              {RULER_TICKS.map((tick) => (
                <span
                  key={tick.kg}
                  className={
                    tick.isMajor
                      ? "h-4 w-[1.5px] rounded-full bg-ink/45"
                      : tick.isMid
                        ? "h-3 w-px rounded-full bg-ink/30"
                        : "h-1.5 w-px rounded-full bg-ink/15"
                  }
                />
              ))}
            </div>
          </div>

          <input
            id={sliderId}
            data-testid="ojon-weight-slider"
            type="range"
            min={MIN_WEIGHT_KG}
            max={MAX_WEIGHT_KG}
            step={1}
            value={profile.weightKg}
            aria-label="Weight in kg"
            aria-valuemin={MIN_WEIGHT_KG}
            aria-valuemax={MAX_WEIGHT_KG}
            aria-valuenow={profile.weightKg}
            aria-valuetext={`${profile.weightKg} kg — ${targets.zone.badge}`}
            onChange={(event) =>
              handleWeightUpdate(Number(event.currentTarget.value), false)
            }
            onPointerUp={(event) =>
              handleWeightUpdate(Number(event.currentTarget.value), true)
            }
            onKeyUp={(event) =>
              handleWeightUpdate(Number(event.currentTarget.value), true)
            }
            className="peer absolute inset-0 z-20 h-full w-full cursor-grab opacity-0 touch-pan-y active:cursor-grabbing"
          />

          <m.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 right-[44px] z-10 flex items-center peer-focus-visible:[&>div]:ring-2 peer-focus-visible:[&>div]:ring-emerald-brand peer-focus-visible:[&>div]:ring-offset-2"
            style={{ x: thumbOffsetX }}
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[rgba(15,118,110,0.28)] bg-surface shadow-[0_2px_10px_rgba(17,24,21,0.12)]">
              <span className="h-4 w-1 rounded-full bg-emerald-brand" />
            </div>
          </m.div>
        </div>

        <div
          aria-hidden="true"
          className="tnum relative mt-1.5 h-4 text-[11px] font-semibold text-ink-muted"
        >
          <span className="absolute left-0 top-0">38 kg</span>
          <div className="relative mx-[22px] h-full">
            {RULER_SCALE_LABELS.map((item) => (
              <span
                key={item.kg}
                className="absolute top-0 -translate-x-1/2"
                style={{ left: `${toDialProgress(item.kg) * 100}%` }}
              >
                {item.label}
              </span>
            ))}
          </div>
          <span className="absolute right-0 top-0">130 kg</span>
        </div>
      </div>

      <div aria-live="polite" className="mt-4 flex min-h-[72px] items-center">
        <AnimatePresence mode="wait" initial={false}>
          <m.div
            key={targets.zone.id}
            data-testid="ojon-zone-reaction"
            variants={REACTION_VARIANTS}
            initial="initial"
            animate="animate"
            exit="exit"
            className={`w-full rounded-2xl border px-4 py-2.5 bangla-safe text-sm font-medium ${ZONE_TONE_CLASSES[targets.zone.tone]}`}
          >
            {targets.zone.reaction}
          </m.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
