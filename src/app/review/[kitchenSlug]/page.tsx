/**
 * Dedicated 36-hour WhatsApp knock review landing page (`/review/[kitchenSlug]?code=...`).
 * Server Component loading strictly `PublicKitchenDTO` via `getPublicKitchenDetailBySlug`
 * (zero kitchen contact leakage) and embedding `<ReviewFormModal mode="inline" />`.
 *
 * Implements docs/01-BRANDING-DESIGN.md (§2.2, §3), docs/02-PRD.md (Story 4.1),
 * and AGENTS.md (§3–§5).
 */
import {
  ArrowLeft,
  BadgeCheck,
  ShieldCheck,
  Tag,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { getPublicKitchenDetailBySlug } from "@/modules/kitchens/service";
import { ReviewFormModal } from "@/modules/reviews-wallet/components/ReviewFormModal";

const SITE_URL = "https://healthykhaibd.com";

interface ReviewKitchenPageProps {
  params: Promise<{ kitchenSlug: string }>;
  searchParams: Promise<{ code?: string | string[] }>;
}

/**
 * Sanitizes an incoming `?code=` query parameter into a safe uppercase demo code token
 * matching `reviewSubmissionSchema` (`[A-Za-z0-9-]`, max 32 chars) so untrusted links
 * from WhatsApp or social shares never inject invalid characters into the form.
 */
function sanitizeDemoCodeParam(raw: string | string[] | undefined): string {
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (!first) return "";
  const cleaned = first
    .trim()
    .replace(/[^A-Za-z0-9-]/g, "")
    .slice(0, 32)
    .toUpperCase();
  return cleaned;
}

/**
 * Generates clean WhatsApp/OpenGraph link-preview metadata for `/review/[kitchenSlug]`.
 * Awaits `params` per Next.js 16 dynamic route contract and calls `notFound()` for unknown slugs.
 * Strictly zero private kitchen contacts or phone numbers are included.
 */
export async function generateMetadata({
  params,
}: ReviewKitchenPageProps): Promise<Metadata> {
  const { kitchenSlug } = await params;
  const detail = await getPublicKitchenDetailBySlug(kitchenSlug);

  if (!detail) {
    notFound();
  }

  const { kitchen } = detail;
  const title = `Review ${kitchen.name} & Earn +৳10`;
  const description = `Share an honest meal photo review for ${kitchen.name} on HealthyKhai and earn +৳10 HealthyWallet credit after admin verification.`;

  return {
    metadataBase: new URL(SITE_URL),
    title,
    description,
    robots: {
      index: false,
      follow: true,
    },
    openGraph: {
      type: "website",
      locale: "en_BD",
      siteName: "HealthyKhai (by Ojon)",
      title: `${title} | HealthyKhai (by Ojon)`,
      description,
    },
  };
}

export default async function ReviewKitchenPage({
  params,
  searchParams,
}: ReviewKitchenPageProps) {
  const [{ kitchenSlug }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);

  const detail = await getPublicKitchenDetailBySlug(kitchenSlug);

  if (!detail) {
    notFound();
  }

  const { kitchen } = detail;
  const prefilledDemoCode = sanitizeDemoCodeParam(resolvedSearchParams.code);
  const primaryAreaSlug = kitchen.area_slugs[0] ?? "dhaka";

  const isVerifiedPartner = kitchen.verification_tier === "verified_partner";
  const isTasted = kitchen.verification_tier === "tasted";

  return (
    <main id="main-content" className="min-h-dvh bg-canvas pb-10">
      {/* Daylight Editorial Top Band tailored for 36h WhatsApp knock mobile landing */}
      <section
        aria-labelledby="review-page-heading"
        style={{ backgroundImage: "var(--grad-hero-mesh)" }}
        className="border-b border-[rgba(17,24,21,0.08)]"
      >
        <div className="mx-auto w-full max-w-2xl px-4 pb-7 pt-4 sm:px-6 sm:pb-8 sm:pt-6">
          <Link
            href={`/kitchen/${kitchen.slug}`}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[rgba(17,24,21,0.1)] bg-surface/85 px-3.5 py-2 text-xs font-semibold text-ink-secondary transition-colors duration-150 hover:bg-surface hover:text-ink touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>Back to {kitchen.name}</span>
          </Link>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {isVerifiedPartner ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(15,118,110,0.2)] bg-mint-soft px-3 py-1 text-xs font-semibold text-emerald-deep">
                <ShieldCheck
                  className="h-3.5 w-3.5 text-emerald-brand"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                <span>Verified Partner</span>
              </span>
            ) : isTasted ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(15,118,110,0.2)] bg-mint-soft px-3 py-1 text-xs font-semibold text-emerald-deep">
                <BadgeCheck
                  className="h-3.5 w-3.5 text-emerald-brand"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                <span>HealthyKhai Tasted</span>
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full border border-[rgba(17,24,21,0.08)] bg-surface px-3 py-1 text-xs font-semibold text-ink-secondary">
                Dhaka Home Kitchen
              </span>
            )}

            {prefilledDemoCode ? (
              <span
                translate="no"
                data-testid="review-header-demo-code"
                className="tnum inline-flex items-center gap-1.5 rounded-full border border-[rgba(234,88,12,0.26)] bg-apricot-soft px-3 py-1 text-xs font-extrabold text-[#9A3412]"
              >
                <Tag className="h-3.5 w-3.5 text-terracotta" strokeWidth={2} aria-hidden="true" />
                <span>Demo Code: {prefilledDemoCode}</span>
              </span>
            ) : null}
          </div>

          <h1
            id="review-page-heading"
            className="mt-3 font-display text-2xl font-extrabold tracking-tight text-ink text-balance sm:text-3xl"
          >
            Kemon chilo {kitchen.name}-er meal?
          </h1>

          <p className="mt-1.5 bangla-safe text-sm text-ink-secondary sm:text-base">
            Khabar-er 1ta chobi ar honest review share korun — Dhaka-r onno
            buyers-der help hobe, ar apnar HealthyWallet-e{" "}
            <span className="tnum font-bold text-emerald-deep">+৳10</span> jog
            hobe.
          </p>
        </div>
      </section>

      {/* Main Single-Column Editorial Review Flow */}
      <div className="mx-auto w-full max-w-2xl space-y-5 px-4 pt-5 sm:px-6 sm:pt-6">
        {/* Transparent +৳10 HealthyWallet Reward Rules Callout */}
        <aside
          aria-label="HealthyWallet Review Reward Rules"
          className="rounded-[20px] border border-[rgba(15,118,110,0.2)] bg-mint-soft/75 p-4"
        >
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[rgba(15,118,110,0.2)] bg-surface text-emerald-brand"
            >
              <Wallet className="h-4 w-4" strokeWidth={1.9} />
            </span>

            <div className="min-w-0 flex-1">
              <p className="tnum font-display text-sm font-bold tracking-tight text-emerald-deep">
                +৳10 HealthyWallet Credit · Fair-Use Rules
              </p>
              <p className="mt-1 bangla-safe text-xs leading-relaxed text-ink-secondary">
                Each original meal-photo review earns{" "}
                <strong className="tnum text-ink">+৳10 pending</strong> (unlocked
                after admin check). Max{" "}
                <strong className="tnum text-ink">1 rewarded review/kitchen/7 days</strong>{" "}
                and <strong className="tnum text-ink">3/week</strong> across
                HealthyKhai. Redeem from{" "}
                <strong className="tnum text-ink">৳20</strong> as a voucher or
                withdraw at <strong className="tnum text-ink">৳100</strong> via
                bKash/Nagad.
              </p>
            </div>
          </div>
        </aside>

        {/* Embedded Verified Photo Review Form */}
        <section
          aria-label={`Submit verified meal review for ${kitchen.name}`}
          className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-4 sm:p-6"
        >
          <ReviewFormModal
            mode="inline"
            kitchenId={kitchen.id}
            kitchenSlug={kitchen.slug}
            kitchenName={kitchen.name}
            areaSlug={primaryAreaSlug}
            initialDemoCode={prefilledDemoCode}
          />
        </section>

        {/* Phase 1 Direct Kitchen Order Disclaimer */}
        <DisclaimerBanner variant="compact" />
      </div>
    </main>
  );
}
