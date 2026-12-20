/**
 * Reusable translucent "Soon" / "Coming soon" badge driven strictly by
 * `UPCOMING_FEATURE_FLAGS` (`src/lib/feature-flags.ts`). Renders `null`
 * automatically if a feature flag is turned on.
 */
import { Lock } from "lucide-react";

import {
  UPCOMING_FEATURE_FLAGS,
  type UpcomingFeatureKey,
} from "@/lib/feature-flags";

export interface LockedBadgeProps {
  /** Key in `UPCOMING_FEATURE_FLAGS` controlling badge visibility. */
  readonly featureKey: UpcomingFeatureKey;
  /** Optional custom short label (defaults to "Soon" for corner/inline, "Coming soon" for chip). */
  readonly label?: string;
  /** Visual layout variant matching nav tabs, drawer cards, or inline headers. */
  readonly variant?: "corner" | "chip" | "inline";
  /** Optional extra Tailwind classes for positioning overrides. */
  readonly className?: string;
}

/**
 * Renders a small translucent lock badge while `UPCOMING_FEATURE_FLAGS[featureKey]` is `false`.
 */
export function LockedBadge({
  featureKey,
  label,
  variant = "chip",
  className = "",
}: LockedBadgeProps) {
  if (UPCOMING_FEATURE_FLAGS[featureKey]) {
    return null;
  }

  const displayLabel =
    label ?? (variant === "chip" ? "Coming soon" : "Soon");

  if (variant === "corner") {
    return (
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -right-0.5 -top-2 z-20 inline-flex items-center gap-0.5 rounded-full border border-hairline bg-surface/90 px-1.5 py-[2px] text-[8px] font-bold leading-none text-ink-secondary shadow-xs backdrop-blur-md ${className}`}
      >
        <Lock className="h-2 w-2 opacity-75" />
        <span>{displayLabel}</span>
      </span>
    );
  }

  if (variant === "inline") {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border border-hairline bg-subtle/85 px-2 py-0.5 text-[10px] font-bold leading-none text-ink-secondary ${className}`}
      >
        <Lock className="h-2.5 w-2.5 opacity-75" aria-hidden="true" />
        <span>{displayLabel}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border border-[rgba(234,88,12,0.24)] bg-apricot-soft/85 px-2.5 py-0.5 text-[11px] font-bold leading-none text-terracotta-ink ${className}`}
    >
      <Lock className="h-3 w-3 opacity-80" aria-hidden="true" />
      <span>{displayLabel}</span>
    </span>
  );
}
