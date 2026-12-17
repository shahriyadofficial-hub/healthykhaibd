/**
 * Apple Health-style concentric SVG macro ring component with tabular-nums readouts.
 * Implements SVG pathLength animation and organic palette rules from docs/01-BRANDING-DESIGN.md (§3.2, §5.2).
 */
"use client";

import { m } from "framer-motion";

import { SPRING_APPLE } from "@/lib/motion";

export interface MacroRingMetric {
  /** Unique metric key (e.g. "kcal", "protein", "carbs", "fat"). */
  id: string;
  /** Human-readable label displayed in the legend and ARIA summary. */
  label: string;
  /** Consumed or logged quantity. */
  current: number;
  /** Daily target quantity (guarded against <= 0). */
  target: number;
  /** Compact unit suffix ("kcal", "g"). */
  unit: string;
  /** Brand stroke hex color. */
  color: string;
}

export interface MacroRingProps {
  /** Logged calories for the day. */
  kcal: number;
  /** Daily calorie budget target. */
  kcalTarget: number;
  /** Logged protein in grams. */
  protein: number;
  /** Daily protein target in grams. */
  proteinTarget: number;
  /** Optional logged carbs in grams (renders a 3rd concentric ring when provided with carbsTarget). */
  carbs?: number;
  /** Optional daily carbs target in grams. */
  carbsTarget?: number;
  /** Optional logged fat in grams (renders an inner 4th concentric ring when provided with fatTarget). */
  fat?: number;
  /** Optional daily fat target in grams. */
  fatTarget?: number;
  /** Optional custom ring definitions overriding the default kcal/protein/carbs/fat stack (max 4 rings). */
  rings?: readonly MacroRingMetric[];
  /** Optional card heading. */
  title?: string;
  /** Optional supporting caption. */
  subtitle?: string;
  /** Additional container classes. */
  className?: string;
}

const VIEWBOX_SIZE = 200;
const CENTER = VIEWBOX_SIZE / 2;
const OUTER_RADIUS = 88;
const RING_STROKE_WIDTH = 10;
const RING_STEP = 14;

/**
 * Clamps a progress ratio safely into [0, 1] without NaN or division-by-zero issues.
 */
function computeRatio(current: number, target: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(target) || target <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(1, current / target));
}

/**
 * Concentric SVG macro progress card featuring smooth viewport-triggered ring strokes.
 */
export function MacroRing({
  kcal,
  kcalTarget,
  protein,
  proteinTarget,
  carbs,
  carbsTarget,
  fat,
  fatTarget,
  rings,
  title = "Daily Nutrition",
  subtitle = "Apnar daily macro target vs logged meal intake",
  className = "",
}: MacroRingProps) {
  const activeRings: MacroRingMetric[] = rings
    ? rings.slice(0, 4)
    : [
        {
          id: "protein",
          label: "Protein",
          current: protein,
          target: proteinTarget,
          unit: "g",
          color: "#0F766E",
        },
        {
          id: "kcal",
          label: "Calories",
          current: kcal,
          target: kcalTarget,
          unit: "kcal",
          color: "#EA580C",
        },
        ...(typeof carbs === "number" && typeof carbsTarget === "number"
          ? [
              {
                id: "carbs",
                label: "Carbs",
                current: carbs,
                target: carbsTarget,
                unit: "g",
                color: "#10B981",
              },
            ]
          : []),
        ...(typeof fat === "number" && typeof fatTarget === "number"
          ? [
              {
                id: "fat",
                label: "Fat",
                current: fat,
                target: fatTarget,
                unit: "g",
                color: "#D97706",
              },
            ]
          : []),
      ];

  const remainingKcal = Math.max(0, Math.round(kcalTarget - kcal));
  const numberFormatter = new Intl.NumberFormat("en-US");

  return (
    <section
      aria-label={title}
      className={`rounded-3xl border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6 ${className}`}
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative mx-auto flex h-44 w-44 shrink-0 items-center justify-center sm:mx-0">
          <svg
            viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
            className="h-full w-full"
            role="img"
            aria-label={activeRings
              .map((ring) => `${ring.label}: ${ring.current} of ${ring.target} ${ring.unit}`)
              .join(", ")}
          >
            {activeRings.map((ring, index) => {
              const radius = OUTER_RADIUS - index * RING_STEP;
              const ratio = computeRatio(ring.current, ring.target);

              return (
                <g key={ring.id}>
                  <circle
                    cx={CENTER}
                    cy={CENTER}
                    r={radius}
                    fill="none"
                    stroke="rgba(17, 24, 21, 0.07)"
                    strokeWidth={RING_STROKE_WIDTH}
                  />
                  <m.circle
                    cx={CENTER}
                    cy={CENTER}
                    r={radius}
                    fill="none"
                    stroke={ring.color}
                    strokeWidth={RING_STROKE_WIDTH}
                    strokeLinecap="round"
                    transform={`rotate(-90 ${CENTER} ${CENTER})`}
                    initial={{ pathLength: 0, opacity: 0.4 }}
                    whileInView={{ pathLength: ratio, opacity: 1 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={SPRING_APPLE}
                  />
                </g>
              );
            })}
          </svg>

          {/* Center readout stays strictly inside the innermost ring */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="tnum font-display text-xl font-extrabold tracking-tight text-ink">
              {numberFormatter.format(Math.round(kcal))}
            </span>
            <span className="text-[11px] font-semibold text-ink-muted">
              kcal
            </span>
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display text-lg font-bold tracking-tight text-ink">
              {title}
            </h3>
            <span className="tnum rounded-full bg-mint-soft px-2.5 py-1 text-xs font-semibold text-[#065F46]">
              {numberFormatter.format(remainingKcal)} kcal left
            </span>
          </div>
          <p className="mt-1 bangla-safe text-sm text-ink-secondary">
            {subtitle}
          </p>

          {/* Two-line metric tiles prevent "Calories"/"Protein" truncation inside narrow 7-col desktop cards */}
          <ul className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {activeRings.map((ring) => {
              const percent = Math.round(computeRatio(ring.current, ring.target) * 100);

              return (
                <li
                  key={ring.id}
                  className="flex min-w-0 flex-col justify-between gap-1 rounded-2xl border border-[rgba(17,24,21,0.08)] bg-canvas px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: ring.color }}
                      />
                      <span className="text-sm font-semibold text-ink">
                        {ring.label}
                      </span>
                    </div>
                    <span className="tnum shrink-0 text-xs font-semibold text-ink-secondary">
                      {percent}%
                    </span>
                  </div>
                  <div className="tnum flex flex-wrap items-baseline gap-x-1 pl-[18px]">
                    <span className="text-sm font-bold text-ink">
                      {numberFormatter.format(Math.round(ring.current))}
                    </span>
                    <span className="text-xs font-medium text-ink-secondary">
                      / {numberFormatter.format(Math.round(ring.target))} {ring.unit}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
