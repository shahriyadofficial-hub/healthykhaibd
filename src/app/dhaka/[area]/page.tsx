/**
 * Hyper-local Dhaka neighborhood SEO & Co-Op Meta Ad landing page (`/dhaka/[area]`).
 * Implements docs/02-PRD.md (Story 2.1), docs/03-TRD.md (§2, §5), and AGENTS.md (§3, §4.1).
 * Pre-renders all active Dhaka neighborhoods with 5-minute ISR, Bangla + English metadata,
 * zero-PII JSON-LD (`CollectionPage` + `BreadcrumbList`), and a pre-filtered `KitchenExplorer`.
 */
import { ArrowRight, ChevronRight, MapPin, ShieldCheck, Utensils } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import type { PublicKitchenDTO } from "@/lib/supabase/types";
import { KitchenExplorer } from "@/modules/kitchens/components/KitchenExplorer";
import {
  listActiveAreas,
  listPublicKitchens,
  type PublicAreaDTO,
} from "@/modules/kitchens/service";

export const revalidate = 300;

const SITE_URL = "https://healthykhaibd.com";

const CLUSTER_LABELS: Readonly<Record<string, string>> = {
  cluster_dhanmondi: "Dhanmondi Cluster",
  cluster_mirpur: "Mirpur Cluster",
  cluster_gulshan: "Gulshan–Banani Cluster",
  cluster_uttara: "Uttara Cluster",
  cluster_central: "Central Dhaka Cluster",
};

interface DhakaAreaPageProps {
  params: Promise<{ area: string }>;
}

/**
 * Formats a canonical Co-Op Meta Ad cluster identifier (e.g. `cluster_mirpur`) into a
 * readable Dhaka neighborhood cluster badge label.
 *
 * @param clusterId - Cluster identifier from `public.areas.cluster_id`.
 * @returns Human-readable cluster label.
 */
function formatClusterLabel(clusterId: string): string {
  const mapped = CLUSTER_LABELS[clusterId];
  if (mapped) return mapped;
  return clusterId
    .replace(/^cluster_/, "")
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * Computes the lowest starting meal price and lowest demo price across an area's active kitchens.
 * Returns `null` values when the neighborhood currently has zero active kitchens.
 */
function summarizeAreaPricing(areaKitchens: readonly PublicKitchenDTO[]): {
  lowestMealPrice: number | null;
  lowestDemoPrice: number | null;
  tastedCount: number;
} {
  if (areaKitchens.length === 0) {
    return { lowestMealPrice: null, lowestDemoPrice: null, tastedCount: 0 };
  }

  let lowestMealPrice: number | null = null;
  let lowestDemoPrice: number | null = null;
  let tastedCount = 0;

  for (const kitchen of areaKitchens) {
    if (lowestMealPrice === null || kitchen.min_meal_price < lowestMealPrice) {
      lowestMealPrice = kitchen.min_meal_price;
    }
    if (
      kitchen.demo_price !== null &&
      (lowestDemoPrice === null || kitchen.demo_price < lowestDemoPrice)
    ) {
      lowestDemoPrice = kitchen.demo_price;
    }
    if (
      kitchen.verification_tier === "tasted" ||
      kitchen.verification_tier === "verified_partner"
    ) {
      tastedCount += 1;
    }
  }

  return { lowestMealPrice, lowestDemoPrice, tastedCount };
}

/**
 * Builds Bangla + English hyper-local SEO title and description for a Dhaka neighborhood.
 */
function buildAreaSeoCopy(
  area: PublicAreaDTO,
  areaKitchens: readonly PublicKitchenDTO[]
): { title: string; description: string } {
  const { lowestMealPrice } = summarizeAreaPricing(areaKitchens);
  const title = `${area.name_en} (${area.name_bn}) Healthy Homemade Meals`;

  if (areaKitchens.length > 0 && lowestMealPrice !== null) {
    const kitchenLabel = areaKitchens.length === 1 ? "home kitchen" : "home kitchens";
    return {
      title,
      description: `Order zero-commission homemade healthy meals in ${area.name_en} (${area.name_bn}), Dhaka from ৳${lowestMealPrice}/meal. ${areaKitchens.length} ${kitchenLabel}, direct bKash, Nagad & COD.`,
    };
  }

  return {
    title,
    description: `Healthy homemade meals coming to ${area.name_en} (${area.name_bn}), Dhaka. Vote to bring zero-commission home kitchens to your neighborhood with direct bKash, Nagad & COD.`,
  };
}

/**
 * Pre-generates static params for all active Dhaka neighborhoods from `listActiveAreas()`
 * so every Co-Op Meta Ad landing URL serves directly from the CDN edge with 5-minute ISR.
 */
export async function generateStaticParams(): Promise<Array<{ area: string }>> {
  const areas = await listActiveAreas();
  return areas.map((area) => ({ area: area.slug }));
}

/**
 * Generates Bangla + English hyper-local SEO metadata, canonical URL, and Open Graph tags.
 * Awaits `params` per Next.js 16 dynamic route contract and returns 404 for unknown area slugs.
 */
export async function generateMetadata({
  params,
}: DhakaAreaPageProps): Promise<Metadata> {
  const { area: areaSlug } = await params;
  const [areas, areaKitchens] = await Promise.all([
    listActiveAreas(),
    listPublicKitchens({ areaSlug }),
  ]);

  const area = areas.find((item) => item.slug === areaSlug);
  if (!area) {
    notFound();
  }

  const canonicalUrl = `${SITE_URL}/dhaka/${area.slug}`;
  const { title, description } = buildAreaSeoCopy(area, areaKitchens);
  const fullOgTitle = `${title} | HealthyKhai (by Ojon)`;

  return {
    // Explicit metadataBase ensures auto-wired `opengraph-image.tsx` resolves to healthykhaibd.com.
    metadataBase: new URL(SITE_URL),
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: "website",
      locale: "en_BD",
      siteName: "HealthyKhai (by Ojon)",
      url: canonicalUrl,
      title: fullOgTitle,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title: fullOgTitle,
      description,
    },
  };
}

/**
 * Builds schema.org `@graph` JSON-LD (`CollectionPage` + `BreadcrumbList`) for the neighborhood.
 * Uses strictly public kitchen names and public `/kitchen/[slug]` URLs — never phone numbers or PII.
 */
function buildAreaJsonLd(
  area: PublicAreaDTO,
  areaKitchens: readonly PublicKitchenDTO[],
  seo: { title: string; description: string }
): Record<string, unknown> {
  const canonicalUrl = `${SITE_URL}/dhaka/${area.slug}`;

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: `${seo.title}, HealthyKhai`,
        description: seo.description,
        inLanguage: ["en", "bn"],
        about: {
          "@type": "Place",
          name: `${area.name_en}, Dhaka, Bangladesh`,
          alternateName: area.name_bn,
        },
        isPartOf: {
          "@type": "WebSite",
          "@id": `${SITE_URL}/#website`,
          name: "HealthyKhai (by Ojon)",
          url: SITE_URL,
        },
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: areaKitchens.length,
          itemListElement: areaKitchens.map((kitchen, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: kitchen.name,
            url: `${SITE_URL}/kitchen/${kitchen.slug}`,
          })),
        },
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${canonicalUrl}#breadcrumb`,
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
            name: "Dhaka Kitchens",
            item: `${SITE_URL}/#kitchen-directory`,
          },
          {
            "@type": "ListItem",
            position: 3,
            name: `${area.name_en} (${area.name_bn})`,
            item: canonicalUrl,
          },
        ],
      },
    ],
  };
}

export default async function DhakaAreaPage({ params }: DhakaAreaPageProps) {
  const { area: areaSlug } = await params;

  const [kitchens, areas] = await Promise.all([
    listPublicKitchens(),
    listActiveAreas(),
  ]);

  const currentArea = areas.find((item) => item.slug === areaSlug);
  if (!currentArea) {
    notFound();
  }

  const areaKitchens = kitchens.filter((kitchen) =>
    kitchen.area_slugs.includes(currentArea.slug)
  );
  const clusterAreas = areas.filter(
    (item) => item.cluster_id === currentArea.cluster_id
  );
  const clusterLabel = formatClusterLabel(currentArea.cluster_id);
  const pricing = summarizeAreaPricing(areaKitchens);
  const seo = buildAreaSeoCopy(currentArea, areaKitchens);
  const jsonLd = buildAreaJsonLd(currentArea, areaKitchens, seo);

  // Escape `<` when embedding JSON-LD inside `<script>` to prevent HTML breakout injection.
  const serializedJsonLd = JSON.stringify(jsonLd).replace(/</g, "\\u003c");

  return (
    <main id="main-content" className="min-h-dvh bg-canvas">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializedJsonLd }}
      />

      {/* Editorial Co-Op Meta Ad Neighborhood Landing Header */}
      <section
        aria-labelledby="area-hero-heading"
        style={{ backgroundImage: "var(--grad-hero-mesh)" }}
        className="border-b border-[rgba(17,24,21,0.08)]"
      >
        <div className="mx-auto w-full max-w-6xl px-4 pb-8 pt-4 sm:px-6 sm:pb-10 sm:pt-6">
          {/* Semantic Breadcrumb (>= 44px touch targets) */}
          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center gap-1 text-xs font-medium text-ink-secondary"
          >
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center rounded-full px-2.5 text-ink-secondary transition-colors duration-150 hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
            >
              Home
            </Link>
            <ChevronRight
              className="h-3.5 w-3.5 shrink-0 text-ink-secondary"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <Link
              href="/#kitchen-directory"
              className="inline-flex min-h-[44px] items-center rounded-full px-2.5 text-ink-secondary transition-colors duration-150 hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
            >
              Dhaka Kitchens
            </Link>
            <ChevronRight
              className="h-3.5 w-3.5 shrink-0 text-ink-secondary"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span
              aria-current="page"
              className="inline-flex min-h-[44px] items-center px-2 font-semibold text-ink"
            >
              {currentArea.name_en}
            </span>
          </nav>

          {/* Editorial Two-Column Hero Summary */}
          <div className="mt-3 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-8">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(15,118,110,0.2)] bg-mint-soft px-3 py-1 text-xs font-semibold text-[#065F46]">
                  <MapPin
                    className="h-3.5 w-3.5 text-emerald-brand"
                    strokeWidth={1.85}
                    aria-hidden="true"
                  />
                  <span>{clusterLabel}</span>
                </span>

                <span className="tnum inline-flex items-center gap-1.5 rounded-full border border-[rgba(17,24,21,0.08)] bg-surface/90 px-3 py-1 text-xs font-semibold text-ink-secondary">
                  <ShieldCheck
                    className="h-3.5 w-3.5 text-emerald-brand"
                    strokeWidth={1.85}
                    aria-hidden="true"
                  />
                  <span>৳0 Commission · Direct Kitchen Order</span>
                </span>
              </div>

              <h1
                id="area-hero-heading"
                className="mt-4 font-display text-3xl font-extrabold tracking-tight text-ink sm:text-5xl"
              >
                <span className="text-ojon-gradient">{currentArea.name_en}</span>{" "}
                <span
                  lang="bn"
                  className="bangla-safe inline-block text-2xl font-bold text-ink-secondary sm:text-4xl"
                >
                  ({currentArea.name_bn})
                </span>
                <span className="mt-1 block text-xl font-bold text-ink sm:text-2xl">
                  Healthy Homemade Meals
                </span>
              </h1>

              <p className="mt-3 max-w-2xl bangla-safe text-sm text-ink-secondary sm:text-base">
                {areaKitchens.length > 0 ? (
                  <>
                    {currentArea.name_en} e barir ranna healthy meal box, balanced
                    portion ar protein rich menu, direct neighborhood home kitchen
                    theke order korun. Pay kitchens directly via bKash, Nagad, or
                    COD.
                  </>
                ) : (
                  <>
                    {currentArea.name_en} (
                    <span lang="bn" className="bangla-safe">
                      {currentArea.name_bn}
                    </span>
                    ) e ekhono verified home kitchen launch hoyni. Niche 1 tap
                    vote korun, 10 jon request korlei amra ei elakay kitchen
                    onboard korbo.
                  </>
                )}
              </p>
            </div>

            {/* Right Porcelain Area Snapshot Card */}
            <div className="lg:col-span-4">
              <div className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-ink-muted">
                      {areaKitchens.length > 0
                        ? "Live Neighborhood Coverage"
                        : "Neighborhood Expansion"}
                    </p>
                    <p className="tnum mt-1 font-display text-3xl font-extrabold tracking-tight text-ink">
                      {areaKitchens.length > 0 ? (
                        <>
                          {areaKitchens.length}{" "}
                          <span className="text-base font-bold text-ink-secondary">
                            {areaKitchens.length === 1
                              ? "active kitchen"
                              : "active kitchens"}
                          </span>
                        </>
                      ) : (
                        <>
                          0{" "}
                          <span className="text-base font-bold text-ink-secondary">
                            kitchens yet
                          </span>
                        </>
                      )}
                    </p>
                  </div>

                  <span
                    aria-hidden="true"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-mint-soft text-emerald-brand"
                  >
                    <Utensils className="h-5 w-5" strokeWidth={1.8} />
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
                  {pricing.lowestMealPrice !== null ? (
                    <span className="tnum inline-flex items-center rounded-full border border-[rgba(17,24,21,0.08)] bg-canvas px-3 py-1 text-ink">
                      From ৳{pricing.lowestMealPrice}/meal
                    </span>
                  ) : (
                    <span className="tnum inline-flex items-center rounded-full border border-[rgba(234,88,12,0.22)] bg-apricot-soft px-3 py-1 text-[#9A3412]">
                      10 votes unlocks launch
                    </span>
                  )}

                  {pricing.lowestDemoPrice !== null ? (
                    <span className="tnum inline-flex items-center rounded-full border border-[rgba(234,88,12,0.22)] bg-apricot-soft px-3 py-1 text-[#9A3412]">
                      Demo from ৳{pricing.lowestDemoPrice}
                    </span>
                  ) : null}

                  {pricing.tastedCount > 0 ? (
                    <span className="tnum inline-flex items-center rounded-full bg-mint-soft px-3 py-1 text-emerald-deep">
                      {pricing.tastedCount} HealthyKhai Tasted
                    </span>
                  ) : null}
                </div>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-[rgba(17,24,21,0.08)] pt-4">
                  <Link
                    href="/#main-content"
                    className="inline-flex min-h-[44px] min-w-[44px] flex-1 items-center justify-center gap-1.5 rounded-full bg-emerald-brand px-4 py-2 text-xs font-semibold text-surface transition-colors duration-150 hover:bg-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                  >
                    <span>Match My Ojon Target</span>
                    <ArrowRight
                      className="h-3.5 w-3.5"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* Nearby Cluster Neighborhood Quick-Switch Links (>= 44px touch targets) */}
          <nav
            aria-label={`Nearby neighborhoods in ${clusterLabel}`}
            className="mt-6 border-t border-[rgba(17,24,21,0.08)] pt-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold tracking-tight text-ink-secondary">
                Nearby in {clusterLabel}
              </p>
              <Link
                href="/#kitchen-directory"
                className="inline-flex min-h-[44px] items-center rounded-full px-3 text-xs font-semibold text-emerald-brand transition-colors duration-150 hover:bg-mint-soft hover:text-emerald-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
              >
                Explore all 19 Dhaka areas
              </Link>
            </div>

            <div className="mt-2 flex flex-wrap gap-2">
              {clusterAreas.map((nearby) => {
                const isCurrent = nearby.slug === currentArea.slug;
                return (
                  <Link
                    key={nearby.slug}
                    href={`/dhaka/${nearby.slug}`}
                    prefetch={false}
                    aria-current={isCurrent ? "page" : undefined}
                    className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${
                      isCurrent
                        ? "border-emerald-brand bg-emerald-brand text-surface"
                        : "border-[rgba(17,24,21,0.08)] bg-surface text-ink hover:border-[rgba(15,118,110,0.28)] hover:bg-mint-soft hover:text-emerald-deep"
                    }`}
                  >
                    <span>{nearby.name_en}</span>
                    <span
                      lang="bn"
                      className={`bangla-safe text-[11px] font-medium ${
                        isCurrent ? "text-surface/85" : "text-ink-muted"
                      }`}
                    >
                      {nearby.name_bn}
                    </span>
                  </Link>
                );
              })}
            </div>
          </nav>
        </div>
      </section>

      {/* Pre-filtered Neighborhood Kitchen Directory (or EmptyAreaVoteCard when empty) */}
      <KitchenExplorer
        key={currentArea.slug}
        initialKitchens={kitchens}
        areas={areas}
        initialAreaSlug={currentArea.slug}
      />

      {/* Explicit Phase 1 Direct Kitchen Order Disclaimer */}
      <section
        aria-label="Direct Kitchen Order Policy"
        className="mx-auto w-full max-w-6xl px-4 pt-8 sm:px-6"
      >
        <DisclaimerBanner />
      </section>
    </main>
  );
}
