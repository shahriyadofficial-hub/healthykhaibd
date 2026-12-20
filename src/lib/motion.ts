/**
 * Organic spring & curve motion tokens for HealthyKhai (by Ojon).
 * Tuned for smooth, responsive page and navigation transitions on Dhaka 4G devices.
 */
import type { Transition, Variants } from "framer-motion";

/**
 * Standard organic deceleration curve.
 */
export const EASE_OUT_APPLE = [0.22, 1, 0.36, 1] as const;

/**
 * Smooth organic spring for card reveals and page section entrances.
 */
export const SPRING_APPLE: Transition = {
  type: "spring",
  stiffness: 290,
  damping: 28,
  mass: 0.85,
};

/**
 * Responsive spring for floating BottomNav pill indicator, TopNav tabs, and icon lifts.
 */
export const SPRING_SNAPPY: Transition = {
  type: "spring",
  stiffness: 420,
  damping: 32,
};

/**
 * Damped spring for drag-to-dismiss mobile bottom sheets and dialogs.
 */
export const SPRING_SHEET: Transition = {
  type: "spring",
  stiffness: 330,
  damping: 34,
  mass: 0.9,
};

export const APPLE_SPRING = SPRING_APPLE;
export const SNAPPY_PILL = SPRING_SNAPPY;
export const SHEET_SPRING = SPRING_SHEET;

/**
 * Stagger-safe entrance variant animating only compositor properties (opacity, transform).
 */
export const FADE_UP_ITEM: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.32, ease: EASE_OUT_APPLE },
  },
};

/**
 * Sheet backdrop opacity fade variant.
 */
export const BACKDROP_FADE: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: 0.2, ease: EASE_OUT_APPLE },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.16, ease: EASE_OUT_APPLE },
  },
};

/**
 * Subtle tactile press micro-interaction.
 */
export const TAP_SCALE = {
  scale: 0.96,
} as const;
