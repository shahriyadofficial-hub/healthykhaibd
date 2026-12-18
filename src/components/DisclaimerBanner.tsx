/**
 * Explicit Phase 1 Direct Kitchen Order disclaimer banner.
 * Enforces the zero-commission, zero-delivery, direct-payment boundary from AGENTS.md (§1.1) and docs/01-BRANDING-DESIGN.md (§2.2 #15).
 */
import { ShieldCheck } from "lucide-react";

export interface DisclaimerBannerProps {
  /** Visual density: `default` for full sections/pages, `compact` inside bottom sheets. */
  variant?: "default" | "compact";
  /** Optional extra container classes. */
  className?: string;
}

/**
 * Transparent Phase 1 operational notice displayed above WhatsApp reveal CTAs,
 * on kitchen detail pages, and on `/list-your-kitchen`.
 */
export function DisclaimerBanner({
  variant = "default",
  className = "",
}: DisclaimerBannerProps) {
  const isCompact = variant === "compact";

  return (
    <aside
      aria-label="Direct Kitchen Order Disclaimer"
      className={`rounded-[20px] border border-[rgba(234,88,12,0.18)] bg-apricot-soft ${
        isCompact ? "px-3.5 py-3" : "px-4 py-4 sm:px-5"
      } ${className}`}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface text-terracotta border border-[rgba(234,88,12,0.16)]"
        >
          <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
        </span>

        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-bold tracking-tight text-terracotta-ink">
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
        </div>
      </div>
    </aside>
  );
}
