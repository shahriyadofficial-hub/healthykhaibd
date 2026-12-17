/**
 * Apple-inspired Framer Motion physics tokens and GPU-composited animation variants.
 * Implements bundle-safe motion guidelines from docs/01-BRANDING-DESIGN.md (§5.1).
 */
import type { Transition, Variants } from "framer-motion";

/**
 * Standard iOS deceleration cubic-bezier curve.
 * Used for opacity fades and subtle vertical entrances without overshoot.
 */
export const EASE_OUT_APPLE = [0.22, 1, 0.36, 1] as const;

/**
 * Balanced Apple spring for ring draws, card reveals, and gentle state transitions.
 */
export const SPRING_APPLE: Transition = {
  type: "spring",
  stiffness: 320,
  damping: 30,
  mass: 0.85,
};

/**
 * Snappy spring for tactile pills, BottomNav active indicator, and slider snaps.
 */
export const SPRING_SNAPPY: Transition = {
  type: "spring",
  stiffness: 460,
  damping: 34,
};

/**
 * Damped spring for drag-to-dismiss mobile bottom sheets and desktop dialogs.
 * Tuned to settle cleanly without excessive bounce on budget Android viewports.
 */
export const SPRING_SHEET: Transition = {
  type: "spring",
  stiffness: 340,
  damping: 34,
  mass: 0.9,
};

/**
 * Spec aliases matching docs/01-BRANDING-DESIGN.md (§5.1) naming for downstream modules.
 */
export const APPLE_SPRING = SPRING_APPLE;
export const SNAPPY_PILL = SPRING_SNAPPY;
export const SHEET_SPRING = SPRING_SHEET;

/**
 * Stagger-safe entrance variant animating only compositor properties (opacity, transform).
 */
export const FADE_UP_ITEM: Variants = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.36, ease: EASE_OUT_APPLE },
  },
};

/**
 * Modal and bottom-sheet backdrop opacity fade variant.
 */
export const BACKDROP_FADE: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: 0.2, ease: EASE_OUT_APPLE },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.18, ease: EASE_OUT_APPLE },
  },
};

/**
 * Tactile press micro-interaction (transform-only for 60fps on Dhaka 4G devices).
 */
export const TAP_SCALE = {
  scale: 0.97,
} as const;
