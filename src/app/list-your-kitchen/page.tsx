/**
 * Public Dhaka kitchen self-onboarding pitch & application page (`/list-your-kitchen`).
 * Presents the ৳0 commission, direct WhatsApp order, and sample taste-check partner model
 * alongside `<DisclaimerBanner />` and the interactive `<KitchenApplyForm />`.
 *
 * Implements docs/02-PRD.md (Story 6.1), docs/01-MARKET-RESEARCH-AND-GROWTH-STRATEGY.md (§2),
 * docs/01-BRANDING-DESIGN.md (§3–§5), and AGENTS.md (§1.1, §1.4, §3).
 */
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Lock, UtensilsCrossed } from "lucide-react";

import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { KitchenApplyForm } from "@/modules/kitchens/components/KitchenApplyForm";

export const metadata: Metadata = {
  title: "List Your Kitchen · ৳0 Commission Dhaka Partner Onboarding",
  description:
    "List your Dhaka healthy homemade kitchen on HealthyKhai for ৳0 commission. Keep 100% of direct bKash, Nagad, or COD orders and earn the Kitchen Checked badge.",
  openGraph: {
    title: "List Your Dhaka Kitchen on HealthyKhai · Free to list",
    description:
      "Free listing, direct WhatsApp orders, zero delivery markup, and pre-listing sample quality check for Dhaka homemade healthy kitchens.",
  },
};

const PARTNER_PROMISES: ReadonlyArray<{
  readonly stat: string;
  readonly title: string;
  readonly detail: string;
}> = [
  {
    stat: "৳0",
    title: "Free to list, no commission",
    detail:
      "Listing is free until the end of February 2027. You set your own menu prices and keep what customers pay you by bKash, Nagad or cash.",
  },
  {
    stat: "1-on-1",
    title: "Direct WhatsApp orders",
    detail:
      "Verified Dhaka buyers unlock your WhatsApp with a Demo Code and confirm delivery slots directly with your kitchen.",
  },
  {
    stat: "1 meal",
    title: "HealthyKhai Tasted badge",
    detail:
      "Before publishing, our team purchases and tastes 1 sample box so busy office workers and students order with real trust.",
  },
  {
    stat: "Optional",
    title: "Shared Co-Op Meta Ad pool",
    detail:
      "Join neighborhood cluster ads with free HealthyKhai creatives. Exact weekly split is announced before launch.",
  },
];

const ONBOARDING_STEPS: ReadonlyArray<{
  readonly step: string;
  readonly title: string;
  readonly body: string;
}> = [
  {
    step: "01",
    title: "Submit your draft menu & Dhaka areas",
    body: "Takes under 3 minutes. Your listing stays private until we complete the taste-check together.",
  },
  {
    step: "02",
    title: "1-meal sample taste-check",
    body: "We message your owner WhatsApp to order 1 sample box, verify low-oil quality and packaging, and capture clean food details.",
  },
  {
    step: "03",
    title: "Go live in your Dhaka cluster",
    body: "Receive WhatsApp leads from verified buyers in your delivery zones, plus weekly lead summaries.",
  },
];

export default function ListYourKitchenPage() {
  return (
    <main
      id="main-content"
      className="min-h-dvh bg-canvas text-ink"
      style={{ backgroundImage: "var(--grad-hero-mesh)" }}
    >
      <div className="mx-auto w-full max-w-6xl px-4 pb-12 pt-5 sm:px-6 sm:pt-8">
        {/* Back link (`>= 44px` touch target) */}
        <div className="mb-5">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[rgba(17,24,21,0.1)] bg-surface/90 px-4 text-sm font-semibold text-ink-secondary transition-colors hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
            Back to Dhaka Kitchens
          </Link>
        </div>

        {/* Editorial Bilingual Hero Header */}
        <header className="rounded-[28px] border border-[rgba(17,24,21,0.08)] bg-surface p-6 shadow-[0_8px_32px_rgba(17,24,21,0.04)] sm:p-8 lg:p-10">
          <div className="max-w-3xl">
            <p className="bangla-safe inline-flex flex-wrap items-center gap-2 rounded-full border border-[rgba(15,118,110,0.18)] bg-mint-soft px-3.5 py-1.5 text-xs font-semibold text-emerald-deep sm:text-sm">
              <UtensilsCrossed className="h-4 w-4 shrink-0 text-emerald-brand" />
              <span>
                ৳0 Commission · Direct WhatsApp Orders · Kitchen Checked Badge
              </span>
            </p>

            <h1 className="mt-4 font-display text-3xl font-extrabold leading-[1.12] tracking-tight text-ink sm:text-4xl lg:text-[2.75rem]">
              Bring your Dhaka home kitchen to{" "}
              <span className="text-ojon-gradient">health-conscious buyers</span>
            </h1>

            <p className="mt-3 bangla-safe text-base leading-relaxed text-ink-secondary sm:text-lg">
              আপনার ঘরের তৈরি স্বাস্থ্যকর, তেল-কম খাবার পৌঁছে দিন ঢাকার অফিসগামী,
              জিম-মেম্বার ও শিক্ষার্থীদের কাছে। কোনো কমিশন নেই, bKash, Nagad বা
              ক্যাশ অন ডেলিভারিতে সরাসরি পেমেন্ট নিন, আর নিজের মতো First-Time
              Demo Offer সেট করুন।
            </p>
          </div>

          {/* Editorial 4-Column Partner Terms Ledger (hairline borders, zero generic icon-box cards) */}
          <dl className="mt-7 grid grid-cols-1 gap-4 border-t border-[rgba(17,24,21,0.08)] pt-6 sm:grid-cols-2 lg:grid-cols-4">
            {PARTNER_PROMISES.map((item) => (
              <div
                key={item.title}
                className="rounded-2xl border border-[rgba(17,24,21,0.07)] bg-canvas px-4 py-4"
              >
                <dt className="flex flex-col gap-0.5">
                  <span className="tnum whitespace-nowrap font-display text-2xl font-extrabold tracking-tight text-emerald-brand">
                    {item.stat}
                  </span>
                  <span className="font-display text-sm font-bold text-ink">
                    {item.title}
                  </span>
                </dt>
                <dd className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                  {item.detail}
                </dd>
              </div>
            ))}
          </dl>

          {/* Explicit Phase 1 Zero-Delivery / Zero-Escrow Boundary */}
          <div className="mt-6">
            <DisclaimerBanner />
          </div>
        </header>

        {/* Main Content Grid: Form (7 cols) + Sticky Partner Guide (5 cols) */}
        <div className="mt-7 grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
          <div className="min-w-0 lg:col-span-7">
            <KitchenApplyForm />
          </div>

          <aside
            aria-label="Partner onboarding guide"
            className="space-y-5 lg:sticky lg:top-24 lg:col-span-5"
          >
            {/* Sequential Taste-Check Timeline */}
            <section className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6">
              <h2 className="font-display text-lg font-bold tracking-tight text-ink">
                How onboarding works
              </h2>
              <p className="mt-1 bangla-safe text-sm text-ink-secondary">
                Listing er age amra 1 ta sample meal check kori jeno Dhaka buyer
                ra apnar kitchen e first order ei bishwash pay.
              </p>

              <ol className="mt-5 space-y-4">
                {ONBOARDING_STEPS.map((item) => (
                  <li key={item.step} className="flex items-start gap-3.5">
                    <span className="tnum mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[rgba(15,118,110,0.2)] bg-mint-soft font-display text-xs font-bold text-emerald-brand">
                      {item.step}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-ink">{item.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
                        {item.body}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            {/* Privacy & Demo Offer Note */}
            <section className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-apricot-soft text-terracotta">
                  <Lock className="h-4 w-4" strokeWidth={1.75} />
                </span>
                <h2 className="font-display text-base font-bold text-ink">
                  Privacy & Demo Offer control
                </h2>
              </div>

              <div className="mt-3 space-y-2.5 text-xs leading-relaxed text-ink-secondary">
                <p>
                  <strong className="font-semibold text-ink">
                    Zero public phone scraping:
                  </strong>{" "}
                  Your WhatsApp number is stored in a locked contact table and
                  revealed only after a Dhaka buyer verifies their own WhatsApp.
                </p>
                <p>
                  <strong className="font-semibold text-ink">
                    First-time Demo Offer set by you:
                  </strong>{" "}
                  You decide whether to offer a smaller introductory price on a
                  buyer&apos;s first meal box so they try your food before
                  subscribing weekly.
                </p>
                <p>
                  <strong className="font-semibold text-ink">
                    Optional Co-Op Meta Ads:
                  </strong>{" "}
                  Joining neighborhood ad pools is always optional, exact
                  weekly pool split is announced transparently before launch.
                </p>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </main>
  );
}
