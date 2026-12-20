/**
 * Custom bespoke inline SVG navigation glyphs for HealthyKhai (`T-27`).
 * Every glyph uses compositor-only transforms/opacity (`y`, `rotate`, `scale`, `opacity`)
 * inside `LazyMotion strict` so mobile navigation stays 60fps on Dhaka 4G devices.
 */
"use client";

import { m } from "framer-motion";

import { SPRING_SNAPPY } from "@/lib/motion";

export interface NavGlyphProps {
  readonly active?: boolean;
  readonly className?: string;
}

export interface CalorieGlyphProps extends NavGlyphProps {
  /** Normalized `0..1` daily calorie progress toward target. */
  readonly progress?: number;
}

/**
 * Khujo (Explore): Bengali handi pot whose lid lifts and subtle steam wisps appear when active.
 */
export function KhujoGlyph({ active = false, className = "h-5 w-5" }: NavGlyphProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {/* Steam wisps */}
      <m.g
        initial={false}
        animate={{ opacity: active ? 1 : 0, y: active ? -1.5 : 1 }}
        transition={SPRING_SNAPPY}
      >
        <path d="M9.5 4.2c0-1 .7-1.4.7-2.2" />
        <path d="M14.5 4.2c0-1 .7-1.4.7-2.2" />
      </m.g>
      {/* Handi lid */}
      <m.g
        initial={false}
        animate={{ y: active ? -2 : 0 }}
        transition={SPRING_SNAPPY}
      >
        <path d="M10.5 6.5h3" />
        <path d="M6.5 9.2h11c-.4-1.6-2.4-2.7-5.5-2.7s-5.1 1.1-5.5 2.7Z" />
      </m.g>
      {/* Handi body */}
      <path d="M7 10.5c-1.8 1.3-2.5 3.4-2 5.7.6 2.6 3.1 4.3 7 4.3s6.4-1.7 7-4.3c.5-2.3-.2-4.4-2-5.7" />
      <path d="M6 12h12" />
    </svg>
  );
}

/**
 * Diet Plan: 3-tier Deshi tiffin carrier whose tiers stack into alignment when active.
 */
export function DietGlyph({ active = false, className = "h-5 w-5" }: NavGlyphProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {/* Carrier handle */}
      <path d="M8.5 7V5.2a3.5 3.5 0 0 1 7 0V7" />
      <path d="M6.5 7.5v11.5" />
      <path d="M17.5 7.5v11.5" />
      {/* Top tier */}
      <m.rect
        x="8"
        y="7.5"
        width="8"
        height="3.2"
        rx="1"
        initial={false}
        animate={{ y: active ? -0.8 : 0 }}
        transition={SPRING_SNAPPY}
      />
      {/* Middle tier */}
      <m.rect
        x="8"
        y="11.7"
        width="8"
        height="3.2"
        rx="1"
        initial={false}
        animate={{ opacity: active ? 1 : 0.85 }}
        transition={SPRING_SNAPPY}
      />
      {/* Bottom tier */}
      <m.rect
        x="8"
        y="15.9"
        width="8"
        height="3.5"
        rx="1.2"
        initial={false}
        animate={{ y: active ? 0.6 : 0 }}
        transition={SPRING_SNAPPY}
      />
    </svg>
  );
}

/**
 * Calorie: Plate progress ring that draws today's calorie progress around a central flame.
 */
export function CalorieGlyph({
  active = false,
  progress = 0,
  className = "h-5 w-5",
}: CalorieGlyphProps) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const arcLength = clamped > 0 ? Math.max(0.08, clamped) : 0;

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {/* Subtle plate track */}
      <circle cx="12" cy="12" r="9.25" strokeOpacity={0.2} />
      {/* Daily calorie progress arc */}
      {arcLength > 0 ? (
        <m.circle
          cx="12"
          cy="12"
          r="9.25"
          transform="rotate(-90 12 12)"
          pathLength={1}
          initial={false}
          animate={{ pathLength: arcLength }}
          transition={SPRING_SNAPPY}
        />
      ) : null}
      {/* Central flame */}
      <m.path
        d="M12.4 7.2c.2 1.8-1.1 2.7-1.7 3.8-.5.9-.5 2.1.3 3 .9.9 2.5.9 3.4-.1 1-1.1.8-2.9-.2-4.2-.4-.5-.9-1.2-1.8-2.5Z"
        initial={false}
        animate={{ scale: active ? 1.08 : 1, y: active ? -0.5 : 0 }}
        style={{ transformOrigin: "12px 12px" }}
        transition={SPRING_SNAPPY}
      />
    </svg>
  );
}

/**
 * My Ojon: Precision weight dial with a needle that swings cleanly when active.
 */
export function OjonGlyph({ active = false, className = "h-5 w-5" }: NavGlyphProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="3.5" y="4.5" width="17" height="15" rx="4.5" />
      <path d="M7.5 11.5a4.8 4.8 0 0 1 9 0" />
      <m.g
        initial={false}
        animate={{ rotate: active ? 28 : -18 }}
        style={{ transformOrigin: "12px 14px" }}
        transition={SPRING_SNAPPY}
      >
        <path d="M12 14V8.5" />
      </m.g>
      <circle cx="12" cy="14.2" r="1.1" fill="currentColor" />
    </svg>
  );
}

/**
 * Adda: Two cozy cha/chat bubbles that tilt subtly toward each other when active.
 */
export function AddaGlyph({ active = false, className = "h-5 w-5" }: NavGlyphProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <m.g
        initial={false}
        animate={{ y: active ? -1 : 0, rotate: active ? -4 : 0 }}
        style={{ transformOrigin: "9px 10px" }}
        transition={SPRING_SNAPPY}
      >
        <path d="M4.5 9.5c0-2.5 2.4-4.5 5.4-4.5s5.4 2 5.4 4.5-2.4 4.5-5.4 4.5c-.8 0-1.6-.15-2.3-.4L4.8 15l.7-2.6c-.65-.8-1-1.8-1-2.9Z" />
      </m.g>
      <m.g
        initial={false}
        animate={{ y: active ? 1 : 0, rotate: active ? 4 : 0 }}
        style={{ transformOrigin: "15.5px 15px" }}
        transition={SPRING_SNAPPY}
      >
        <path d="M19.5 14c0 2-1.8 3.6-4.1 3.6-.65 0-1.25-.12-1.8-.34l-2.1 1.04.5-1.95c-.55-.6-.85-1.4-.85-2.35 0-2 1.8-3.6 4.1-3.6 2.3 0 4.25 1.6 4.25 3.6Z" />
      </m.g>
    </svg>
  );
}

/**
 * Join / Account: Stamped pass ticket that tilts subtly when active.
 */
export function JoinGlyph({ active = false, className = "h-5 w-5" }: NavGlyphProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <m.g
        initial={false}
        animate={{ rotate: active ? -6 : 0, scale: active ? 1.04 : 1 }}
        style={{ transformOrigin: "12px 12px" }}
        transition={SPRING_SNAPPY}
      >
        <path d="M4 8.5a1.5 1.5 0 0 1 1.5-1.5h13A1.5 1.5 0 0 1 20 8.5v2a1.5 1.5 0 0 0 0 3v2a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 15.5v-2a1.5 1.5 0 0 0 0-3v-2Z" />
        <path d="M9.5 12.2 11.2 14l3.5-3.8" />
      </m.g>
    </svg>
  );
}
