/**
 * Approved community photo review feed for `/kitchen/[slug]`.
 * Implements docs/02-PRD.md (Stories 2.2 & 4.1), docs/01-BRANDING-DESIGN.md (§3, §6), and AGENTS.md (§4.1, §4.4).
 * Accepts strictly `PublicReviewDTO` — zero receipt paths, photo hashes, user IDs, or phone numbers.
 */
"use client";

import { BadgeCheck, Camera, Star, Wallet } from "lucide-react";
import { useState } from "react";

import type { PublicReviewDTO } from "@/lib/supabase/types";
import { ReviewFormModal } from "@/modules/reviews-wallet/components/ReviewFormModal";

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * Formats an ISO timestamp deterministically in UTC (`Dec 17, 2026`) so SSR HTML and client
 * hydration always agree regardless of visitor timezone or locale settings.
 */
function formatReviewDate(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return "Verified order";
  }
  const month = MONTH_NAMES[parsed.getUTCMonth()] ?? "Jan";
  const day = parsed.getUTCDate();
  const year = parsed.getUTCFullYear();
  return `${month} ${day}, ${year}`;
}

interface SubRatingPill {
  readonly label: string;
  readonly value: number;
}

function collectSubRatings(review: PublicReviewDTO): SubRatingPill[] {
  const pills: SubRatingPill[] = [];
  if (review.rating_taste !== null) {
    pills.push({ label: "Taste", value: review.rating_taste });
  }
  if (review.rating_hygiene !== null) {
    pills.push({ label: "Hygiene", value: review.rating_hygiene });
  }
  if (review.rating_portion !== null) {
    pills.push({ label: "Portion", value: review.rating_portion });
  }
  if (review.rating_delivery !== null) {
    pills.push({ label: "Delivery", value: review.rating_delivery });
  }
  return pills;
}

function ReviewPhotoThumbnail({
  photoUrl,
  kitchenName,
}: {
  photoUrl: string;
  kitchenName: string;
}) {
  const [failed, setFailed] = useState(false);
  const trimmed = photoUrl.trim();
  const showPhoto = Boolean(trimmed) && !failed;

  return (
    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[16px] border border-[rgba(17,24,21,0.08)] bg-[#EFECE6] sm:w-44 sm:shrink-0">
      {showPhoto ? (
        // Standard img handles both local placeholders and remote Supabase public-media review photos cleanly.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={trimmed}
          alt={`Verified buyer meal photo from ${kitchenName}`}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          role="img"
          aria-label={`Verified meal photo from ${kitchenName}`}
          className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-[#FAF9F6] via-[#ECFDF5] to-[#FFF7ED] px-3 text-center"
        >
          <Camera
            className="h-5 w-5 text-emerald-brand"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span className="text-[11px] font-semibold text-ink-secondary">
            Meal photo verified
          </span>
        </div>
      )}
    </div>
  );
}

export interface ReviewFeedProps {
  /** Public kitchen UUID submitted to `POST /api/reviews` via the in-page modal. */
  kitchenId: string;
  /** Public kitchen slug used for back links inside the review modal. */
  kitchenSlug: string;
  /** Public kitchen name for accessible alt text and contextual copy. */
  kitchenName: string;
  /** Aggregate average rating from `kitchens.avg_rating`. */
  avgRating: number;
  /** Aggregate approved review count from `kitchens.review_count`. */
  reviewCount: number;
  /** Strictly public approved review rows (`PublicReviewDTO[]`). */
  reviews: readonly PublicReviewDTO[];
}

/**
 * Displays approved buyer meal-photo reviews with sub-ratings (taste, hygiene, portion, delivery)
 * and a zero-fabrication empty state inviting the first verified reviewer to earn `+৳10` credit
 * via the in-page `<ReviewFormModal mode="modal" />` sheet.
 */
export function ReviewFeed({
  kitchenId,
  kitchenSlug,
  kitchenName,
  avgRating,
  reviewCount,
  reviews,
}: ReviewFeedProps) {
  const [reviewModalOpen, setReviewModalOpen] = useState(false);

  return (
    <section
      aria-labelledby="verified-reviews-heading"
      className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              id="verified-reviews-heading"
              className="font-display text-2xl font-bold tracking-tight text-ink"
            >
              Verified Meal Reviews
            </h2>
            {reviewCount > 0 && avgRating > 0 ? (
              <span className="tnum inline-flex items-center gap-1 rounded-full bg-subtle px-3 py-1 text-xs font-bold text-ink">
                <Star
                  className="h-3.5 w-3.5 fill-turmeric text-turmeric"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{avgRating.toFixed(1)}</span>
                <span className="font-medium text-ink-muted">
                  ({reviewCount})
                </span>
              </span>
            ) : null}
          </div>
          <p className="mt-1 bangla-safe text-sm text-ink-secondary">
            Every published review is admin-checked with a real buyer meal photo
            — zero fake ratings.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setReviewModalOpen(true)}
          data-testid="open-review-modal-btn"
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border border-[rgba(15,118,110,0.24)] bg-mint-soft px-4 py-2 text-xs font-bold text-emerald-deep transition-colors duration-150 hover:bg-emerald-brand hover:text-surface touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
        >
          <Camera className="h-4 w-4 shrink-0" strokeWidth={1.85} aria-hidden="true" />
          <span className="tnum">Write a Verified Review (+৳10)</span>
        </button>
      </div>

      {reviews.length > 0 ? (
        <div className="mt-5 space-y-4">
          {reviews.map((review) => {
            const subRatings = collectSubRatings(review);
            const dateLabel = formatReviewDate(review.created_at);

            return (
              <article
                key={review.id}
                className="rounded-[20px] border border-[rgba(17,24,21,0.08)] bg-canvas/70 p-4 sm:p-5"
              >
                <div className="flex flex-col gap-4 sm:flex-row">
                  <ReviewPhotoThumbnail
                    photoUrl={review.meal_photo_url}
                    kitchenName={kitchenName}
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-mint-soft px-2.5 py-0.5 text-xs font-semibold text-emerald-deep">
                          <BadgeCheck
                            className="h-3.5 w-3.5 text-emerald-brand"
                            strokeWidth={1.9}
                            aria-hidden="true"
                          />
                          <span>Verified Review</span>
                        </span>

                        <span
                          className="tnum inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-0.5 text-xs font-bold text-ink border border-[rgba(17,24,21,0.08)]"
                          aria-label={`Overall rating ${review.rating_overall} out of 5`}
                        >
                          <Star
                            className="h-3.5 w-3.5 fill-turmeric text-turmeric"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span>{review.rating_overall.toFixed(1)}</span>
                        </span>
                      </div>

                      <time
                        dateTime={review.created_at}
                        className="text-xs font-medium text-ink-muted"
                      >
                        {dateLabel}
                      </time>
                    </div>

                    <p className="mt-3 bangla-safe text-sm text-ink">
                      {review.comment}
                    </p>

                    {subRatings.length > 0 ? (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {subRatings.map((sub) => (
                          <span
                            key={sub.label}
                            className="tnum inline-flex items-center gap-1 rounded-full border border-[rgba(17,24,21,0.08)] bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary"
                          >
                            <span>{sub.label}</span>
                            <span className="font-bold text-ink">
                              {sub.value}/5
                            </span>
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="mt-5 rounded-[20px] border border-[rgba(15,118,110,0.16)] bg-canvas p-5 sm:p-6">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">
              <span className="tnum inline-flex items-center gap-1.5 rounded-full bg-mint-soft px-3 py-1 text-xs font-bold text-emerald-deep">
                <Wallet
                  className="h-3.5 w-3.5 text-emerald-brand"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                <span>+৳10 HealthyWallet Credit</span>
              </span>

              <h3 className="mt-3 font-display text-lg font-bold tracking-tight text-ink">
                Prothom verified photo review din
              </h3>

              <p className="mt-1 bangla-safe text-sm text-ink-secondary">
                {kitchenName} theke meal order kore thakle khabarer 1ta chobi o
                honest review share korun. Admin approve korlei apnar
                HealthyWallet-e{" "}
                <span className="tnum font-bold text-emerald-deep">+৳10</span>{" "}
                credit add hobe.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setReviewModalOpen(true)}
              data-testid="open-first-review-modal-btn"
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-semibold text-surface transition-colors duration-150 hover:bg-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
            >
              <Camera className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              <span className="tnum">Write a Verified Review (+৳10)</span>
            </button>
          </div>
        </div>
      )}

      {/* In-page verified photo review bottom sheet (zero kitchen contact leakage) */}
      <ReviewFormModal
        mode="modal"
        isOpen={reviewModalOpen}
        onClose={() => setReviewModalOpen(false)}
        kitchenId={kitchenId}
        kitchenSlug={kitchenSlug}
        kitchenName={kitchenName}
      />
    </section>
  );
}
