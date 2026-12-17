/**
 * Diet Plan Tab — Option 3: Vetted Bangladeshi Online Coach Directory.
 * Displays active online fitness/nutrition coaches (`PublicCoachDTO` — strictly zero
 * contact fields in props or markup), specialty filter pills, zero-commission policy
 * transparency, and 1-tap WhatsApp connect reusing `<RevealWhatsAppSheet targetType="coach" />`.
 * Implements docs/01-BRANDING-DESIGN.md (§3, §5.2, §6), docs/02-PRD.md (Story 5.3, §4),
 * docs/04-DATABASE-RLS.md (§4), and AGENTS.md (§1.1–§1.2, §3, §4.1).
 */
"use client";

import {
  BadgeCheck,
  MessageCircle,
  RotateCcw,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { useCallback, useMemo, useState } from "react";

import { trackEvent } from "@/lib/analytics";
import type { PublicCoachDTO } from "@/lib/supabase/types";
import { RevealWhatsAppSheet } from "@/modules/kitchens/components/RevealWhatsAppSheet";
import { useOjonProfile } from "@/modules/ojon-profile/store";

export interface CoachDirectoryProps {
  /** Strictly public active coaches loaded via ISR on `/diet` (zero phone numbers). */
  readonly coaches: readonly PublicCoachDTO[];
}

type CoachSpecialtyFilter = "all" | "fat_loss" | "muscle_gain" | "budget_hostel";

interface SpecialtyFilterDefinition {
  readonly id: CoachSpecialtyFilter;
  readonly label: string;
  readonly pattern: RegExp | null;
}

const SPECIALTY_FILTERS: readonly SpecialtyFilterDefinition[] = [
  { id: "all", label: "All", pattern: null },
  {
    id: "fat_loss",
    label: "Fat Loss",
    pattern: /fat\s*loss|weight\s*loss|cut|lean|tel\s*kom|shred/i,
  },
  {
    id: "muscle_gain",
    label: "Muscle Gain",
    pattern: /muscle|bulk|hypertrophy|strength|gym|gain/i,
  },
  {
    id: "budget_hostel",
    label: "Budget / Hostel",
    pattern: /hostel|budget|student|mess|deshi|affordable/i,
  },
] as const;

/**
 * Formats an integer BDT amount with comma separators deterministically across
 * Node SSR and browser environments so hydration text never diverges.
 */
function formatBdtAmount(amount: number): string {
  const safe = Number.isFinite(amount) && amount >= 0 ? Math.round(amount) : 0;
  return String(safe).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * Derives a clean 2-letter monogram for coaches without an uploaded avatar photo,
 * ignoring bracketed tags like `[SAMPLE]` so dev seed entries stay tidy (`CA`).
 */
function getCoachMonogram(name: string): string {
  const cleaned = name
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .trim();

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) return "HK";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] ?? ""}${words[words.length - 1][0] ?? ""}`.toUpperCase();
}

function matchesSpecialtyFilter(
  coach: PublicCoachDTO,
  filterId: CoachSpecialtyFilter
): boolean {
  if (filterId === "all") return true;
  const def = SPECIALTY_FILTERS.find((item) => item.id === filterId);
  if (!def || !def.pattern) return true;
  return def.pattern.test(`${coach.specialty} ${coach.bio}`);
}

interface CoachAvatarProps {
  readonly name: string;
  readonly avatarUrl: string | null;
}

/**
 * Renders a coach portrait with graceful fallback to a botanical monogram squircle
 * if no avatar is uploaded or if a remote image fails on slow Dhaka 4G.
 */
function CoachAvatar({ name, avatarUrl }: CoachAvatarProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const monogram = getCoachMonogram(name);

  if (avatarUrl && !imageFailed) {
    return (
      <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-[18px] border border-[rgba(17,24,21,0.08)] bg-subtle">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={avatarUrl}
          alt={name}
          width={56}
          height={56}
          loading="lazy"
          onError={() => setImageFailed(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px] border border-[rgba(15,118,110,0.18)] bg-mint-soft font-display text-base font-extrabold tracking-tight text-emerald-deep"
    >
      {monogram}
    </div>
  );
}

/**
 * Editorial directory of vetted Bangladeshi online fitness & nutrition coaches.
 * Connects users directly via the existing WhatsApp-gated `<RevealWhatsAppSheet targetType="coach" />`.
 */
export function CoachDirectory({ coaches }: CoachDirectoryProps) {
  const { profile } = useOjonProfile();
  const [selectedFilter, setSelectedFilter] = useState<CoachSpecialtyFilter>("all");
  const [activeCoach, setActiveCoach] = useState<PublicCoachDTO | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const filteredCoaches = useMemo(
    () => coaches.filter((coach) => matchesSpecialtyFilter(coach, selectedFilter)),
    [coaches, selectedFilter]
  );

  const userAreaSlug =
    profile.areaSlug && profile.areaSlug !== "all" ? profile.areaSlug : "dhaka";

  const handleOpenCoachReveal = useCallback((coach: PublicCoachDTO) => {
    setActiveCoach(coach);
    setSheetOpen(true);

    // PRD §4 telemetry: track coach WhatsApp reveal initiation without PII.
    trackEvent("whatsapp_reveal_started", {
      kitchen_id: coach.id,
      target_type: "coach",
      is_returning_user: false,
    });
  }, []);

  const handleCoachRevealed = useCallback(() => {
    // PRD §4 telemetry: record Option 3 coach funnel completion.
    trackEvent("diet_plan_generated", {
      option_type: "coach",
    });
  }, []);

  const handleCloseSheet = useCallback(() => {
    setSheetOpen(false);
  }, []);

  return (
    <div className="space-y-6" data-testid="coach-directory">
      {/* Editorial Intro + Zero-Commission Transparency Strip */}
      <section className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <h2 className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
              Vetted Bangladeshi Online Coaches
            </h2>
            <p className="mt-1.5 bangla-safe text-sm leading-relaxed text-ink-secondary">
              Hostel meal, bashar khabar ar busy Dhaka routine bujhe personal diet &amp;
              workout check-in — coach-er shathe direct WhatsApp-e kotha bolun.
            </p>
          </div>

          <div className="inline-flex w-fit items-center gap-2 rounded-[16px] border border-[rgba(15,118,110,0.2)] bg-mint-soft px-3.5 py-2 text-xs font-semibold text-emerald-deep sm:rounded-full">
            <ShieldCheck
              className="h-4 w-4 shrink-0 text-emerald-brand"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <span>Direct WhatsApp coaching — HealthyKhai charges ৳0 commission</span>
          </div>
        </div>

        {/* Specialty Filter Pills (each >= 44px touch target) */}
        <div
          role="group"
          aria-label="Filter coaches by specialty"
          className="mt-5 flex flex-wrap items-center gap-2"
        >
          {SPECIALTY_FILTERS.map((filter) => {
            const isActive = selectedFilter === filter.id;
            return (
              <button
                key={filter.id}
                type="button"
                aria-pressed={isActive}
                data-testid={`coach-filter-${filter.id}`}
                onClick={() => setSelectedFilter(filter.id)}
                className={`inline-flex min-h-[44px] items-center justify-center rounded-full border px-4 py-2 text-xs font-semibold transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface sm:text-sm ${
                  isActive
                    ? "border-emerald-brand bg-emerald-brand text-surface"
                    : "border-[rgba(17,24,21,0.1)] bg-canvas text-ink-secondary hover:border-emerald-brand/35 hover:text-ink"
                }`}
              >
                {filter.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Coach Cards Grid or Empathetic Empty State */}
      {filteredCoaches.length > 0 ? (
        <div
          className="grid grid-cols-1 gap-5 md:grid-cols-2"
          data-testid="coach-list"
        >
          {filteredCoaches.map((coach) => {
            const formattedFee = formatBdtAmount(coach.fee_bdt);

            return (
              <article
                key={coach.id}
                data-testid={`coach-card-${coach.id}`}
                className="flex flex-col justify-between rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6"
              >
                <div>
                  {/* Header: Monogram/Avatar, Identity & Monthly Fee */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3.5">
                      <CoachAvatar name={coach.name} avatarUrl={coach.avatar_url} />

                      <div className="min-w-0">
                        <h3 className="font-display text-lg font-bold leading-snug tracking-tight text-ink">
                          {coach.name}
                        </h3>
                        <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-mint-soft px-2 py-0.5 text-[11px] font-semibold text-emerald-deep">
                          <BadgeCheck
                            className="h-3.5 w-3.5 shrink-0 text-emerald-brand"
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                          <span>Vetted Coach</span>
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p
                        data-testid={`coach-fee-${coach.id}`}
                        className="tnum font-display text-xl font-extrabold leading-tight tracking-tight text-ink"
                      >
                        {coach.fee_bdt > 0 ? `৳${formattedFee}` : "Free"}
                      </p>
                      <p className="tnum text-xs font-medium text-ink-muted">
                        {coach.fee_bdt > 0 ? "/ month" : "intro call"}
                      </p>
                    </div>
                  </div>

                  {/* Full Specialty Chip (never truncated on 390px mobile) */}
                  <div className="mt-3.5">
                    <span className="inline-flex items-center rounded-full border border-[rgba(234,88,12,0.2)] bg-apricot-soft px-3 py-1 text-xs font-semibold text-[#9A3412]">
                      {coach.specialty}
                    </span>
                  </div>

                  {/* Coach Bio */}
                  <p className="mt-3 bangla-safe text-sm leading-relaxed text-ink-secondary">
                    {coach.bio}
                  </p>
                </div>

                {/* Commission-Free Note & WhatsApp Reveal CTA */}
                <div className="mt-5 space-y-3 border-t border-[rgba(17,24,21,0.08)] pt-4">
                  <p className="flex items-start gap-2 rounded-[14px] border border-[rgba(17,24,21,0.06)] bg-canvas px-3 py-2 text-xs font-medium text-ink-secondary">
                    <ShieldCheck
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-brand"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                    <span>
                      Direct WhatsApp coaching — HealthyKhai charges ৳0 commission.
                      Fee &amp; schedule directly coach-er shathe fix korun.
                    </span>
                  </p>

                  <button
                    type="button"
                    data-testid={`coach-connect-btn-${coach.id}`}
                    onClick={() => handleOpenCoachReveal(coach)}
                    style={{ backgroundImage: "var(--grad-vitality)" }}
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-bold text-surface transition-opacity duration-150 hover:opacity-95 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                  >
                    <MessageCircle
                      className="h-4 w-4 shrink-0"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <span>Connect on WhatsApp</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <section
          data-testid="coach-empty-state"
          className="mx-auto max-w-xl rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-6 text-center sm:p-8"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-mint-soft text-emerald-brand">
            <UserCheck className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
          </div>
          <h3 className="mt-3 font-display text-lg font-bold text-ink">
            {coaches.length > 0
              ? "Ei specialty-te ekhono coach add hoyni"
              : "Vetted coaches onboarding cholche"}
          </h3>
          <p className="mt-1.5 bangla-safe text-sm leading-relaxed text-ink-secondary">
            {coaches.length > 0
              ? "Shob vetted Dhaka online coaches dekhte filter reset korun — beshirbhag coach fat loss, muscle gain ar hostel budget dutoi handle koren."
              : "Amra Dhaka lifestyle ar Deshi meals bujhe emon coaches verify korchi. Ekhoni free Deshi plan banate Build Free Plan tab use korun."}
          </p>
          {coaches.length > 0 ? (
            <div className="mt-5">
              <button
                type="button"
                data-testid="coach-reset-filter-btn"
                onClick={() => setSelectedFilter("all")}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-semibold text-surface transition-colors hover:bg-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Show All Coaches</span>
              </button>
            </div>
          ) : null}
        </section>
      )}

      {/*
        Polymorphic WhatsApp-Gated Reveal Sheet (`targetType="coach"`).
        Unlocked coach WhatsApp numbers are NEVER passed in props or serialized in `/diet` HTML;
        they are fetched server-side via `reveal_contact_and_log` RPC only after verification.
      */}
      {activeCoach ? (
        <RevealWhatsAppSheet
          isOpen={sheetOpen}
          onClose={handleCloseSheet}
          targetId={activeCoach.id}
          targetType="coach"
          targetName={activeCoach.name}
          areaSlug={userAreaSlug}
          packageInterest={`${activeCoach.specialty} (৳${formatBdtAmount(activeCoach.fee_bdt)}/month)`}
          highlightPriceBdt={activeCoach.fee_bdt > 0 ? activeCoach.fee_bdt : null}
          onRevealed={handleCoachRevealed}
        />
      ) : null}
    </div>
  );
}
