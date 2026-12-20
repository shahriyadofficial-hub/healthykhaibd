/**
 * Motion physics tokens and GPU-composited animation variants for HealthyKhai.
 * Tuned for calm, tactile transitions on Dhaka 4G Android devices with zero bounce.
 */
import type { Transition, Variants } from "framer-motion";

/**
 * Standard deceleration curve used across fades, reveals, and control states.
 */
export const EASE_OUT_APPLE = [0.22, 1, 0.36, 1] as const;

/**
 * Calm damped transition for card reveals and active indicators.
 */
export const SPRING_APPLE: Transition = {
  duration: 0.24,
  ease: EASE_OUT_APPLE,
};

/**
 * Crisp transition for active nav pills and segmented controls.
 */
export const SPRING_SNAPPY: Transition = {
  duration: 0.2,
  ease: EASE_OUT_APPLE,
};

/**
 * Damped spring reserved strictly for drag-to-dismiss mobile bottom sheets.
 */
export const SPRING_SHEET: Transition = {
  type: "spring",
  stiffness: 320,
  damping: 36,
  mass: 0.9,
};

export const APPLE_SPRING = SPRING_APPLE;
export const SNAPPY_PILL = SPRING_SNAPPY;
export const SHEET_SPRING = SPRING_SHEET;

/**
 * Compositor-only entrance variant (opacity + transform).
 */
export const FADE_UP_ITEM: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.28, ease: EASE_OUT_APPLE },
  },
};

/**
 * Sheet backdrop opacity fade variant.
 */
export const BACKDROP_FADE: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: 0.18, ease: EASE_OUT_APPLE },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.16, ease: EASE_OUT_APPLE },
  },
};

/**
 * Subtle tactile press feedback.
 */
export const TAP_SCALE = {
  scale: 0.98,
} as const;
