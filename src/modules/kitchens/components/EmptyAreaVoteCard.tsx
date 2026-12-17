/**
 * Empty-area hyper-local demand voting card rendered when a selected Dhaka neighborhood
 * currently has zero active tasted kitchens.
 * Implements docs/01-BRANDING-DESIGN.md (§2.2 #18) and docs/02-PRD.md (Story 2.1).
 */
"use client";

import { CheckCircle2, MapPinOff, Send } from "lucide-react";
import { useState, type FormEvent } from "react";

import { trackEvent } from "@/lib/analytics";

export interface EmptyAreaVoteCardProps {
  /** Selected canonical Dhaka area slug (e.g. `uttara`, `gulshan`). */
  areaSlug: string;
  /** Human-readable English neighborhood name (e.g. `Uttara`). */
  areaName: string;
  /** Optional Bangla neighborhood name (e.g. `উত্তরা`). */
  areaNameBn?: string;
  /** Optional callback to reset area selection back to All Dhaka. */
  onViewAllAreas?: () => void;
}

interface VoteApiResponse {
  ok: boolean;
  data?: {
    voteId: string | null;
    areaName: string;
    alreadyVoted: boolean;
    totalVotes: number;
    message: string;
  };
  error?: {
    code: string;
    message: string;
  };
}

/**
 * Turns empty Dhaka neighborhoods into a hyper-local demand-capture card with optional
 * WhatsApp launch notification and honeypot-protected `POST /api/areas/vote` submission.
 */
export function EmptyAreaVoteCard({
  areaSlug,
  areaName,
  areaNameBn,
  onViewAllAreas,
}: EmptyAreaVoteCardProps) {
  const [whatsapp, setWhatsapp] = useState("");
  // Hidden bot honeypot input — never visible or focusable to real visitors.
  const [companyWebsite, setCompanyWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submittedState, setSubmittedState] = useState<{
    message: string;
    totalVotes: number;
    alreadyVoted: boolean;
  } | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/areas/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          areaName,
          areaSlug,
          whatsapp: whatsapp.trim() || undefined,
          company_website: companyWebsite,
        }),
      });

      const payload = (await response.json()) as VoteApiResponse;

      if (!response.ok || !payload.ok || !payload.data) {
        setErrorMessage(
          payload.error?.message ??
            "Vote pathate shomossha hocche — ektu por abar try korun."
        );
        return;
      }

      setSubmittedState({
        message: payload.data.message,
        totalVotes: payload.data.totalVotes,
        alreadyVoted: payload.data.alreadyVoted,
      });

      trackEvent("empty_area_voted", {
        area_slug: areaSlug,
      });
    } catch {
      setErrorMessage(
        "Network ektu slow lagche — connection check kore abar try korun."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="empty-area-vote-card"
      className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-7"
    >
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(234,88,12,0.2)] bg-apricot-soft px-3 py-1 text-xs font-bold text-[#9A3412]">
            <MapPinOff
              className="h-3.5 w-3.5"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>
              {areaName}
              {areaNameBn ? ` (${areaNameBn})` : ""} · 0 Active Kitchens
            </span>
          </span>

          <h3 className="mt-3 font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
            Ei elakay ekhono tasted kitchen launch hoyni — vote korun!
          </h3>

          <p className="mt-2 bangla-safe text-sm text-ink-secondary">
            Apnar area-te ({areaName}) ekhono amader tasted kitchen add hoyni!
            Area-ta vote korun — 10 jon request korlei amra okhane kitchen
            onboard korbo.
          </p>
        </div>

        {onViewAllAreas ? (
          <button
            type="button"
            onClick={onViewAllAreas}
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-[rgba(17,24,21,0.12)] bg-canvas px-4 py-2 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            Browse All Dhaka Areas
          </button>
        ) : null}
      </div>

      {submittedState ? (
        <div
          role="status"
          data-testid="area-vote-success"
          className="mt-5 flex items-start gap-3 rounded-2xl border border-[rgba(15,118,110,0.22)] bg-mint-soft px-4 py-4 text-emerald-deep"
        >
          <CheckCircle2
            className="mt-0.5 h-5 w-5 shrink-0 text-emerald-brand"
            strokeWidth={1.9}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <p className="font-display text-sm font-bold text-emerald-deep">
              {submittedState.alreadyVoted
                ? "Vote already counted!"
                : `Vote received for ${areaName}!`}
            </p>
            <p className="mt-1 bangla-safe text-sm text-emerald-deep/90">
              {submittedState.message}
            </p>
            {submittedState.totalVotes > 0 ? (
              <p className="tnum mt-1.5 text-xs font-semibold text-emerald-brand">
                Total requests recorded for {areaName}: {submittedState.totalVotes} / 10
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end"
        >
          {/* Hidden bot honeypot field */}
          <div className="sr-only" aria-hidden="true">
            <label htmlFor={`vote-company-${areaSlug}`}>Company Website</label>
            <input
              id={`vote-company-${areaSlug}`}
              name="company_website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={companyWebsite}
              onChange={(event) => setCompanyWebsite(event.currentTarget.value)}
            />
          </div>

          <div className="sm:col-span-7">
            <label
              htmlFor={`vote-whatsapp-${areaSlug}`}
              className="block text-xs font-bold tracking-tight text-ink-secondary"
            >
              WhatsApp number (optional — {areaName}-e launch hole janabo)
            </label>
            <input
              id={`vote-whatsapp-${areaSlug}`}
              name="whatsapp"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={whatsapp}
              onChange={(event) => setWhatsapp(event.currentTarget.value)}
              placeholder="017XX-XXXXXX (optional)"
              aria-describedby={
                errorMessage ? `vote-error-${areaSlug}` : undefined
              }
              className="mt-1.5 min-h-[44px] w-full rounded-2xl border border-[rgba(17,24,21,0.12)] bg-canvas px-4 text-sm font-medium text-ink placeholder:text-ink-muted transition-colors duration-150 focus-visible:border-emerald-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            />
          </div>

          <div className="sm:col-span-5">
            <button
              type="submit"
              disabled={submitting}
              data-testid="submit-area-vote-btn"
              className="inline-flex min-h-[44px] min-w-[44px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-semibold text-surface transition-colors duration-150 hover:bg-emerald-deep disabled:cursor-not-allowed disabled:opacity-65 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              <Send className="h-4 w-4" strokeWidth={1.85} aria-hidden="true" />
              <span>
                {submitting ? "Submitting vote..." : `Vote for ${areaName}`}
              </span>
            </button>
          </div>

          {errorMessage ? (
            <p
              id={`vote-error-${areaSlug}`}
              role="alert"
              className="sm:col-span-12 text-xs font-semibold text-danger"
            >
              {errorMessage}
            </p>
          ) : null}
        </form>
      )}
    </div>
  );
}
