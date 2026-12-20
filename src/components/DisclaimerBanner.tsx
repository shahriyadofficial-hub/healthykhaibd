/**
 * Explicit Phase 1 Direct Kitchen Order disclaimer banner with soft organic shape.
 */
import Link from "next/link";

import { ShieldIcon } from "@/components/icons";

export interface DisclaimerBannerProps {
  variant?: "default" | "compact";
  className?: string;
}

export function DisclaimerBanner({
  variant = "default",
  className = "",
}: DisclaimerBannerProps) {
  const isCompact = variant === "compact";

  return (
    <aside
      aria-label="Direct Kitchen Order Disclaimer"
      className={`rounded-3xl bg-apricot-soft ${
        isCompact ? "px-4 py-3.5" : "px-5 py-5 sm:px-6"
      } ${className}`}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface text-terracotta"
        >
          <ShieldIcon size={17} />
        </span>

        <div className="min-w-0 flex-1">
          <p className="font-phunky text-sm font-semibold text-terracotta-ink">
            Direct Kitchen Order · ৳0 Commission
          </p>
          <p
            className={`mt-1 bangla-safe text-terracotta-ink/90 ${
              isCompact ? "text-xs leading-relaxed" : "text-sm leading-relaxed"
            }`}
          >
            Pay kitchens directly via bKash, Nagad, or COD. HealthyKhai charges
            ৳0 commission and runs zero delivery or escrow. Cooking, packaging,
            and delivery are handled directly by the kitchen.
          </p>
          {!isCompact ? (
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-terracotta-ink">
              <Link
                href="/privacy"
                className="underline decoration-terracotta/40 underline-offset-2 hover:decoration-terracotta"
              >
                Privacy Policy
              </Link>
              <Link
                href="/list-your-kitchen"
                className="underline decoration-terracotta/40 underline-offset-2 hover:decoration-terracotta"
              >
                List your kitchen
              </Link>
            </div>
          ) : null}
        </div>
      </div>
    </aside>
  );
}
