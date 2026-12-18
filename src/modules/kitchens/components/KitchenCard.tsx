/**
 * Editorial 16:10 Dhaka homemade kitchen discovery card on Porcelain (`#FFFFFF`).
 * Implements docs/01-BRANDING-DESIGN.md (§3, §5.2 #3, §6) and docs/02-PRD.md (Story 2.1).
 * Accepts strictly `PublicKitchenDTO` — never touches or renders private kitchen contacts.
 */
"use client";

import { m } from "framer-motion";
import {
  ArrowUpRight,
  BadgeCheck,
  Clock,
  MapPin,
  ShieldCheck,
  Star,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { EASE_OUT_APPLE, SPRING_SNAPPY } from "@/lib/motion";
import type { PublicKitchenDTO } from "@/lib/supabase/types";
import { getDhakaAreaBySlug } from "@/modules/ojon-profile/calculations";

const DIET_TAG_LABELS: Readonly<Record<string, string>> = {
  high_protein: "High Protein",
  low_oil: "Low Oil",
  budget_student: "Budget Clean",
  balanced_deshi: "Balanced Deshi",
  keto_friendly: "Low Carb",
  diabetic_friendly: "Diabetic Friendly",
};

const SLOT_LABELS: Readonly<Record<string, string>> = {
  lunch: "Lunch",
  dinner: "Dinner",
  breakfast: "Breakfast",
};

function formatDietTag(tag: string): string {
  const mapped = DIET_TAG_LABELS[tag];
  if (mapped) return mapped;
  return tag
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatAreaSummary(areaSlugs: readonly string[]): string {
  if (areaSlugs.length === 0) return "Dhaka";
  const names = areaSlugs.map((slug) => getDhakaAreaBySlug(slug)?.nameEn ?? slug);
  if (names.length <= 2) return names.join(", ");
  return `${names.slice(0, 2).join(", ")} +${names.length - 2} more`;
}

function formatDeliverySlots(slots: readonly string[]): string {
  if (slots.length === 0) return "Daily Meals";
  return slots.map((slot) => SLOT_LABELS[slot] ?? slot).join(" & ");
}

/**
 * Resolves a safe image source; returns `null` for blank or unprovisioned sample `.webp`
 * placeholders so the browser never triggers a 404 network error before falling back.
 */
function resolveSafeImageUrl(url: string | null | undefined): string | null {
  const trimmed = url?.trim() ?? "";
  if (!trimmed || trimmed === "/images/sample-meal-1.webp") {
    return null;
  }
  return trimmed;
}

/**
 * Editorial Warm Alabaster + Botanical Emerald inline SVG fallback rendered when a kitchen
 * photo is missing or fails to load on slow Dhaka 4G networks (zero 404s, zero CLS).
 */
function EditorialMealPlaceholder({ kitchenName }: { kitchenName: string }) {
  return (
    <div
      role="img"
      aria-label={`${kitchenName} homemade meal preview`}
      className="relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br from-[#FAF9F6] via-[#ECFDF5] to-[#FFF7ED]"
    >
      <svg
        viewBox="0 0 320 200"
        className="h-full w-full"
        aria-hidden="true"
      >
        <circle
          cx="160"
          cy="102"
          r="66"
          fill="#FFFFFF"
          fillOpacity="0.82"
          stroke="#111815"
          strokeOpacity="0.08"
          strokeWidth="1.25"
        />
        <circle
          cx="160"
          cy="102"
          r="52"
          fill="#FAF9F6"
          stroke="#0F766E"
          strokeOpacity="0.22"
          strokeWidth="1.25"
        />
        <path d="M114 102 A46 46 0 0 1 160 56 L160 102 Z" fill="#ECFDF5" />
        <path d="M160 56 A46 46 0 0 1 206 102 L160 102 Z" fill="#FFF7ED" />
        <path d="M206 102 A46 46 0 0 1 114 102 Z" fill="#F2F1EC" />
        <rect
          x="168"
          y="70"
          width="24"
          height="7"
          rx="3.5"
          fill="#EA580C"
          fillOpacity="0.85"
          transform="rotate(-14 180 73)"
        />
        <rect
          x="172"
          y="81"
          width="24"
          height="7"
          rx="3.5"
          fill="#D97706"
          fillOpacity="0.85"
          transform="rotate(-14 184 84)"
        />
        <circle cx="138" cy="80" r="10" fill="#10B981" fillOpacity="0.82" />
        <circle cx="150" cy="73" r="8" fill="#0F766E" fillOpacity="0.86" />
        <ellipse
          cx="146"
          cy="122"
          rx="20"
          ry="11"
          fill="#FFFFFF"
          stroke="#111815"
          strokeOpacity="0.08"
        />
        <ellipse
          cx="178"
          cy="120"
          rx="11"
          ry="9"
          fill="#FFFFFF"
          stroke="#111815"
          strokeOpacity="0.1"
        />
        <circle cx="178" cy="120" r="4.5" fill="#D97706" />
      </svg>
    </div>
  );
}

export interface KitchenCardProps {
  /** Strictly public kitchen record (never includes private WhatsApp or contact links). */
  kitchen: PublicKitchenDTO;
  /** Optional highlight badge when this kitchen matches the user's current Ojon goal. */
  matchesOjonGoal?: boolean;
  /** Optional grid position for smooth, capped GPU-composited entrance stagger. */
  index?: number;
}

/**
 * Editorial 16:10 Kitchen Discovery Card with tasting verification badge, Demo Offer pill,
 * macro tags, rating/review readout, and >= 44px CTA linking to `/kitchen/[slug]`.
 */
export function KitchenCard({
  kitchen,
  matchesOjonGoal = false,
  index = 0,
}: KitchenCardProps) {
  const [imageError, setImageError] = useState(false);

  const imageSrc = resolveSafeImageUrl(kitchen.hero_image_url);
  const showImage = Boolean(imageSrc) && !imageError;

  const isVerifiedPartner = kitchen.verification_tier === "verified_partner";
  const isTasted = kitchen.verification_tier === "tasted";
  const visibleTags = kitchen.diet_tags.slice(0, 3);
  const hasDemoOffer = Boolean(kitchen.demo_offer_text || kitchen.demo_price !== null);
  const demoLabel =
    kitchen.demo_offer_text ??
    (kitchen.demo_price !== null ? `Demo ৳${kitchen.demo_price}` : null);
  const staggerDelay = Math.min(Math.max(index, 0), 5) * 0.04;

  return (
    <m.article
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.08 }}
      whileHover={{ y: -3 }}
      whileTap={{ scale: 0.985 }}
      transition={{
        ...SPRING_SNAPPY,
        opacity: { duration: 0.28, ease: EASE_OUT_APPLE, delay: staggerDelay },
        y: { duration: 0.32, ease: EASE_OUT_APPLE, delay: staggerDelay },
      }}
      data-testid={`kitchen-card-${kitchen.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded-3xl border border-[rgba(17,24,21,0.08)] bg-surface transition-colors duration-200 hover:border-[rgba(15,118,110,0.24)]"
    >
      {/* Top 16:10 food photography container — fixed aspect prevents CLS on Dhaka 4G */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#EFECE6]">
        {showImage && imageSrc ? (
          // Standard img handles both local SVG placeholders and remote Supabase/Cloudinary WebP cleanly.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageSrc}
            alt={`${kitchen.name}, healthy homemade meal box`}
            loading="lazy"
            decoding="async"
            onError={() => setImageError(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <EditorialMealPlaceholder kitchenName={kitchen.name} />
        )}

        {/* Top-left frosted verification badge */}
        <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
          {isVerifiedPartner ? (
            <span className="surface-glass inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-emerald-badge">
              <ShieldCheck
                className="h-3.5 w-3.5 text-emerald-brand"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <span>Verified Partner</span>
            </span>
          ) : isTasted ? (
            <span className="surface-glass inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-emerald-badge">
              <BadgeCheck
                className="h-3.5 w-3.5 text-emerald-brand"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <span>Kitchen Checked</span>
            </span>
          ) : (
            <span className="surface-glass inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold text-ink">
              Dhaka Home Kitchen
            </span>
          )}
        </div>

        {/* Bottom-left Demo Offer pill (Warm Apricot / Terracotta AA) */}
        {hasDemoOffer && demoLabel ? (
          <div className="pointer-events-none absolute bottom-3 left-3 max-w-[calc(100%-1.5rem)]">
            <span className="tnum inline-flex items-center truncate rounded-full border border-[rgba(234,88,12,0.24)] bg-apricot-soft/95 px-3 py-1 text-xs font-bold text-terracotta-ink backdrop-blur-sm">
              {demoLabel}
            </span>
          </div>
        ) : null}
      </div>

      {/* Editorial card body */}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-display text-lg font-bold leading-snug tracking-tight text-ink">
            {kitchen.name}
          </h3>

          {kitchen.review_count > 0 ? (
            <span
              className="tnum inline-flex shrink-0 items-center gap-1 rounded-full bg-subtle px-2.5 py-1 text-xs font-bold text-ink"
              aria-label={`Rated ${kitchen.avg_rating.toFixed(1)} out of 5 from ${kitchen.review_count} reviews`}
            >
              <Star
                className="h-3.5 w-3.5 fill-turmeric text-turmeric"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{kitchen.avg_rating.toFixed(1)}</span>
              <span className="font-medium text-ink-secondary">
                ({kitchen.review_count})
              </span>
            </span>
          ) : (
            <span className="inline-flex shrink-0 items-center rounded-full bg-mint-soft px-2.5 py-1 text-xs font-semibold text-[#065F46]">
              New
            </span>
          )}
        </div>

        <p className="mt-1.5 line-clamp-2 bangla-safe text-sm text-ink-secondary">
          {kitchen.tagline}
        </p>

        {/* Neighborhood & meal slots metadata */}
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-medium text-ink-muted">
          <span className="inline-flex items-center gap-1 text-ink-secondary">
            <MapPin
              className="h-3.5 w-3.5 shrink-0 text-emerald-brand"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{formatAreaSummary(kitchen.area_slugs)}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock
              className="h-3.5 w-3.5 shrink-0 text-ink-muted"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{formatDeliverySlots(kitchen.delivery_slots)}</span>
          </span>
        </div>

        {/* Max 3 diet tags per docs/01-BRANDING-DESIGN.md §5.2 #3 */}
        <div className="mt-3.5 flex flex-wrap gap-1.5">
          {visibleTags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center rounded-full border border-[rgba(17,24,21,0.08)] bg-canvas px-2.5 py-1 text-xs font-semibold text-ink-secondary"
            >
              {formatDietTag(tag)}
            </span>
          ))}
          {matchesOjonGoal ? (
            <span className="inline-flex items-center rounded-full bg-mint-soft px-2.5 py-1 text-xs font-semibold text-[#065F46]">
              Goal Match
            </span>
          ) : null}
        </div>

        {/* Price anchor + >= 44px CTA footer */}
        <div className="mt-auto pt-4">
          <div className="flex items-center justify-between gap-3 border-t border-[rgba(17,24,21,0.08)] pt-4">
            <div>
              <p className="text-[11px] font-medium text-ink-muted">
                Starting from
              </p>
              <p className="tnum font-display text-lg font-extrabold tracking-tight text-ink">
                ৳{kitchen.min_meal_price}
                <span className="text-xs font-medium text-ink-muted">
                  /meal
                </span>
              </p>
            </div>

            {/* Disable eager prefetch on directory cards to conserve Dhaka 4G mobile data. */}
            <Link
              href={`/kitchen/${kitchen.slug}`}
              prefetch={false}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full bg-emerald-brand px-4 py-2 text-sm font-semibold text-surface transition-colors duration-150 hover:bg-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              <span>View Menu</span>
              <ArrowUpRight
                className="h-4 w-4"
                strokeWidth={1.9}
                aria-hidden="true"
              />
            </Link>
          </div>
        </div>
      </div>
    </m.article>
  );
}
