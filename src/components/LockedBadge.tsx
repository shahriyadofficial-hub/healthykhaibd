/**
 * Reusable opaque "Soon" / "Coming soon" badge driven strictly by
 * `UPCOMING_FEATURE_FLAGS` (`src/lib/feature-flags.ts`). Renders `null`
 * automatically if a feature flag is turned on.
 */
import { LockIcon } from "@/components/icons";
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
        className={`pointer-events-none absolute -right-0.5 -top-2 z-20 inline-flex items-center gap-0.5 rounded-[5px] border border-hairline bg-surface px-1.5 py-[2px] text-[9px] font-semibold leading-none text-ink-secondary ${className}`}
      >
        <LockIcon size={8} className="opacity-75" />
        <span>{displayLabel}</span>
      </span>
    );
  }

  if (variant === "inline") {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-[6px] border border-hairline bg-subtle px-2 py-0.5 text-[11px] font-medium leading-none text-ink-secondary ${className}`}
      >
        <LockIcon size={10} className="opacity-75" />
        <span>{displayLabel}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[6px] border border-hairline bg-apricot-soft px-2.5 py-1 text-[11px] font-semibold leading-none text-terracotta-ink ${className}`}
    >
      <LockIcon size={11} className="opacity-80" />
      <span>{displayLabel}</span>
    </span>
  );
}
