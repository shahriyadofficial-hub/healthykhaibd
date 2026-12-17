/**
 * Public Co-Op Meta Ad Pool Transparency Page (`/partners/ads`).
 * Displays weekly Dhaka cluster Meta Ad spend, per-kitchen budget split,
 * WhatsApp reveals generated, and cost-per-lead from `ad_pool_cycles` with 5-minute ISR.
 *
 * Implements T-21 (`docs/01-MARKET-RESEARCH-AND-GROWTH-STRATEGY.md` §3.3,
 * `docs/04-DATABASE-RLS.md` §3, `docs/05-MVP-SPRINT.md`, and `AGENTS.md` §1.4, §3, §4.1).
 */
import { ChevronRight, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { AdPoolLedger } from "@/modules/kitchens/components/AdPoolLedger";
import {
  listPublishedAdPoolCycles,
  type PublicAdPoolCycleDTO,
} from "@/modules/kitchens/service";

export const revalidate = 300;

const SITE_URL = "https://healthykhaibd.com";
const CANONICAL_URL = `${SITE_URL}/partners/ads`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Transparent Co-Op Meta Ad Pool Ledger — Dhaka Kitchens",
  description:
    "Public weekly ledger of Dhaka cluster Co-Op Meta Ad spend, per-kitchen budget splits, WhatsApp leads generated, and cost-per-lead on HealthyKhai.",
  alternates: {
    canonical: CANONICAL_URL,
  },
  openGraph: {
    type: "website",
    locale: "en_BD",
    siteName: "HealthyKhai (by Ojon)",
    url: CANONICAL_URL,
    title: "Transparent Co-Op Meta Ad Pool Ledger | HealthyKhai (by Ojon)",
    description:
      "Kitchens optionally pool weekly Meta Ad budgets per Dhaka cluster. Inspect weekly spend, WhatsApp reveals, and verified Meta Ads proof links transparently.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Transparent Co-Op Meta Ad Pool Ledger | HealthyKhai",
    description:
      "Verify weekly Dhaka cluster Meta Ad spend, per-kitchen splits, and WhatsApp lead outcomes openly.",
  },
};

const COOP_PRINCIPLES: ReadonlyArray<{
  readonly label: string;
  readonly value: string;
  readonly detail: string;
}> = [
  {
    label: "Hyper-Local Targeting",
    value: "5 Dhaka Clusters",
    detail:
      "3–5 km neighborhood pools (Mirpur, Dhanmondi, Gulshan/Banani, Uttara, Central) so ads reach buyers within actual delivery range.",
  },
  {
    label: "Zero Guesswork Split",
    value: "100% Optional",
    detail:
      "Kitchens opt in per weekly cycle; free marketplace listings never require paid ad participation.",
  },
  {
    label: "Verified Attribution",
    value: "WhatsApp Reveals",
    detail:
      "Every cycle pairs Meta Ads Manager proof with verified buyer WhatsApp reveal counts and exact cost-per-lead.",
  },
];

/**
 * Builds zero-PII schema.org JSON-LD (`WebPage` + `BreadcrumbList`) for `/partners/ads`.
 */
function buildAdPoolJsonLd(
  cycles: readonly PublicAdPoolCycleDTO[]
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${CANONICAL_URL}#webpage`,
        url: CANONICAL_URL,
        name: "Transparent Co-Op Meta Ad Pool Ledger — HealthyKhai (by Ojon)",
        description:
          "Kitchens optionally pool weekly Meta Ad budgets per Dhaka cluster; per-kitchen contribution is published transparently here once a cluster cycle goes live.",
        inLanguage: ["en", "bn"],
        isPartOf: {
          "@type": "WebSite",
          "@id": `${SITE_URL}/#website`,
          name: "HealthyKhai (by Ojon)",
          url: SITE_URL,
        },
        mainEntity: {
          "@type": "Dataset",
          name: "HealthyKhai Dhaka Co-Op Meta Ad Pool Cycles",
          description:
            "Published weekly cluster ad spend, participating kitchen splits, and WhatsApp lead counts.",
          variableMeasured: [
            "total_spend_bdt",
            "leads_generated",
            "cost_per_lead_bdt",
          ],
          size: cycles.length,
        },
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${CANONICAL_URL}#breadcrumb`,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Home",
            item: SITE_URL,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: "Partner Kitchens",
            item: `${SITE_URL}/list-your-kitchen`,
          },
          {
            "@type": "ListItem",
            position: 3,
            name: "Co-Op Ad Ledger",
            item: CANONICAL_URL,
          },
        ],
      },
    ],
  };
}

export default async function PartnersAdPoolPage() {
  const cycles = await listPublishedAdPoolCycles();
  const jsonLd = buildAdPoolJsonLd(cycles);

  // Escape `<` inside inline JSON-LD script to prevent HTML breakout injection.
  const serializedJsonLd = JSON.stringify(jsonLd).replace(/</g, "\\u003c");

  return (
    <main
      id="main-content"
      className="min-h-dvh bg-canvas text-ink"
      style={{ backgroundImage: "var(--grad-hero-mesh)" }}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializedJsonLd }}
      />

      <div className="mx-auto w-full max-w-6xl px-4 pb-12 pt-4 sm:px-6 sm:pt-7">
        {/* Semantic Breadcrumb (>= 44px touch targets) */}
        <nav
          aria-label="Breadcrumb"
          className="mb-4 flex flex-wrap items-center gap-1 text-xs font-medium text-ink-muted"
        >
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center rounded-full px-2.5 text-ink-secondary transition-colors hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            Home
          </Link>
          <ChevronRight
            className="h-3.5 w-3.5 shrink-0 text-ink-muted"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <Link
            href="/list-your-kitchen"
            className="inline-flex min-h-[44px] items-center rounded-full px-2.5 text-ink-secondary transition-colors hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            List Kitchen
          </Link>
          <ChevronRight
            className="h-3.5 w-3.5 shrink-0 text-ink-muted"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span
            aria-current="page"
            className="inline-flex min-h-[44px] items-center px-2 font-semibold text-ink"
          >
            Co-Op Ad Ledger
          </span>
        </nav>

        {/* Editorial Hero Header */}
        <header className="mb-6 rounded-[28px] border border-[rgba(17,24,21,0.08)] bg-surface p-6 shadow-[0_8px_32px_rgba(17,24,21,0.04)] sm:p-8 lg:p-10">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-[rgba(15,118,110,0.18)] bg-mint-soft px-3.5 py-1.5 text-xs font-semibold text-emerald-deep sm:text-sm">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-brand" />
              <span>Open Dhaka Cluster Ad Ledger</span>
            </p>

            <h1 className="mt-4 font-display text-3xl font-extrabold leading-[1.12] tracking-tight text-ink sm:text-4xl lg:text-[2.75rem]">
              Transparent Co-Op{" "}
              <span className="text-ojon-gradient">Meta Ad Pool</span>
            </h1>

            <p className="mt-3 text-base leading-relaxed text-ink-secondary sm:text-lg">
              Kitchens optionally pool weekly Meta Ad budgets per Dhaka cluster;
              per-kitchen contribution is published transparently here once a
              cluster cycle goes live.
            </p>

            <p className="mt-2 bangla-safe text-sm leading-relaxed text-ink-muted sm:text-base">
              প্রতিটি ক্লাস্টারে কত টাকা বিজ্ঞাপনে খরচ হয়েছে, কোন কিচেনের
              শেয়ার কত, আর কতজন ক্রেতা WhatsApp নাম্বার unlock করেছে — সব হিসাব
              এখানে সবার জন্য উন্মুক্ত।
            </p>
          </div>

          {/* Editorial 3-Cell Operational Ledger Summary */}
          <dl className="mt-7 grid grid-cols-1 gap-3.5 border-t border-[rgba(17,24,21,0.08)] pt-6 sm:grid-cols-3">
            {COOP_PRINCIPLES.map((item) => (
              <div
                key={item.label}
                className="rounded-2xl border border-[rgba(17,24,21,0.07)] bg-canvas px-4 py-4"
              >
                <dt className="flex flex-col gap-0.5">
                  <span className="font-display text-lg font-extrabold tracking-tight text-emerald-brand">
                    {item.value}
                  </span>
                  <span className="text-xs font-bold text-ink">
                    {item.label}
                  </span>
                </dt>
                <dd className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                  {item.detail}
                </dd>
              </div>
            ))}
          </dl>
        </header>

        {/* Interactive Cluster Filter, KPI Cards, Cycle Breakdown & Disclaimer */}
        <AdPoolLedger cycles={cycles} />
      </div>
    </main>
  );
}
