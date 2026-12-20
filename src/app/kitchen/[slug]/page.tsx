/**
 * Editorial kitchen detail page (`/kitchen/[slug]`) with categorized menus, verified photo
 * reviews, explicit Direct Kitchen Order disclaimer, and zero-leak Masked WhatsApp CTA.
 * Implements docs/02-PRD.md (Story 2.2), docs/03-TRD.md (§5), docs/06-SECURITY-ANTIFRAUD.md (§2.1),
 * and AGENTS.md (§3, §4.1). Strictly zero `kitchen_contacts` or phone numbers ever touch SSR/RSC.
 */
import {
  BadgeCheck,
  ChevronRight,
  Clock,
  MapPin,
  ShieldCheck,
  Star,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import type {
  PublicKitchenDTO,
  PublicMenuItemDTO,
} from "@/lib/supabase/types";
import {
  KitchenHeroMedia,
  MaskedWhatsAppCta,
  MenuSection,
  ReportKitchenButton,
} from "@/modules/kitchens/components/MenuSection";
import { ReviewFeed } from "@/modules/kitchens/components/ReviewFeed";
import {
  formatCheckedBadge,
  getKitchenUnlockCount,
  getPublicKitchenDetailBySlug,
  listActiveAreas,
  listPublicKitchenSlugs,
  type PublicAreaDTO,
} from "@/modules/kitchens/service";

export const revalidate = 300;

const SITE_URL = "https://healthykhaibd.com";

const DIET_TAG_LABELS: Readonly<Record<string, string>> = {
  high_protein: "High Protein",
  low_oil: "Low Oil",
  budget_student: "Budget Clean",
  balanced_deshi: "Balanced Deshi",
  keto_friendly: "Low Carb",
};

const SLOT_LABELS: Readonly<Record<string, string>> = {
  lunch: "Lunch",
  dinner: "Dinner",
  breakfast: "Breakfast",
};

interface KitchenDetailPageProps {
  params: Promise<{ slug: string }>;
}

function formatDietTag(tag: string): string {
  const mapped = DIET_TAG_LABELS[tag];
  if (mapped) return mapped;
  return tag
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatDeliverySlots(slots: readonly string[]): string {
  if (slots.length === 0) return "Daily Meals";
  return slots.map((slot) => SLOT_LABELS[slot] ?? slot).join(" & ");
}

function resolveKitchenAreas(
  areaSlugs: readonly string[],
  areas: readonly PublicAreaDTO[]
): PublicAreaDTO[] {
  const areaBySlug = new Map(areas.map((area) => [area.slug, area]));
  const resolved: PublicAreaDTO[] = [];

  for (const slug of areaSlugs) {
    const match = areaBySlug.get(slug);
    if (match) {
      resolved.push(match);
    } else {
      const label = slug
        .split("-")
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ");
      resolved.push({
        slug,
        name_en: label || slug,
        name_bn: "",
        cluster_id: "cluster_dhaka",
      });
    }
  }

  return resolved;
}

function resolveAbsoluteImageUrl(url: string): string {
  if (url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }
  const normalized = url.startsWith("/") ? url : `/${url}`;
  return `${SITE_URL}${normalized}`;
}

/**
 * Pre-generates static params for active kitchens from `listPublicKitchenSlugs()`
 * so kitchen detail pages serve directly from CDN edge with 5-minute ISR.
 */
export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
  const slugs = await listPublicKitchenSlugs();
  return slugs.map((slug) => ({ slug }));
}

/**
 * Generates SEO + Facebook/WhatsApp Open Graph metadata for `/kitchen/[slug]`.
 * Awaits `params` per Next.js 16 dynamic route contract and calls `notFound()` for unknown slugs.
 * Strictly excludes any phone numbers or private kitchen contacts.
 */
export async function generateMetadata({
  params,
}: KitchenDetailPageProps): Promise<Metadata> {
  const { slug } = await params;

  const [detail, areas] = await Promise.all([
    getPublicKitchenDetailBySlug(slug),
    listActiveAreas(),
  ]);

  if (!detail) {
    notFound();
  }

  const { kitchen } = detail;
  const resolvedAreas = resolveKitchenAreas(kitchen.area_slugs, areas);
  const primaryAreaName = resolvedAreas[0]?.name_en ?? "Dhaka";
  const areaNamesPreview = resolvedAreas
    .slice(0, 3)
    .map((area) => area.name_en)
    .join(", ");

  const priceSummary =
    kitchen.demo_price !== null
      ? `First Demo meal ৳${kitchen.demo_price}, regular meals from ৳${kitchen.min_meal_price}.`
      : `Homemade meals from ৳${kitchen.min_meal_price}/meal.`;

  const title = `${kitchen.name}, Healthy Homemade Meals in ${primaryAreaName}`;
  const description = `${kitchen.tagline} ${priceSummary} Delivering to ${areaNamesPreview || "Dhaka"} with ৳0 commission (direct bKash, Nagad & COD).`;
  const canonicalUrl = `${SITE_URL}/kitchen/${kitchen.slug}`;
  const fullOgTitle = `${kitchen.name} | HealthyKhai (by Ojon)`;

  return {
    // Explicit metadataBase ensures auto-wired `opengraph-image.tsx` resolves cleanly to healthykhaibd.com.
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
 * Builds Zero-PII schema.org `@graph` JSON-LD (`FoodEstablishment` + `BreadcrumbList`).
 * Intentionally omits `telephone` and private social inbox links to preserve the
 * WhatsApp reveal gate (`docs/06-SECURITY-ANTIFRAUD.md` §2.1).
 */
function buildKitchenJsonLd(
  kitchen: PublicKitchenDTO,
  menuItems: readonly PublicMenuItemDTO[],
  resolvedAreas: readonly PublicAreaDTO[]
): Record<string, unknown> {
  const canonicalUrl = `${SITE_URL}/kitchen/${kitchen.slug}`;
  const primaryArea = resolvedAreas[0];

  const foodEstablishment: Record<string, unknown> = {
    "@type": "FoodEstablishment",
    "@id": `${canonicalUrl}#kitchen`,
    name: kitchen.name,
    description: kitchen.description || kitchen.tagline,
    url: canonicalUrl,
    image: resolveAbsoluteImageUrl(kitchen.hero_image_url),
    servesCuisine: ["Bangladeshi", "Healthy Homemade"],
    priceRange: `৳${kitchen.min_meal_price}`,
    address: {
      "@type": "PostalAddress",
      addressLocality: primaryArea?.name_en ?? "Dhaka",
      addressRegion: "Dhaka",
      addressCountry: "BD",
    },
    areaServed: resolvedAreas.map((area) => ({
      "@type": "Place",
      name: `${area.name_en}, Dhaka, Bangladesh`,
    })),
  };

  if (kitchen.review_count > 0 && kitchen.avg_rating > 0) {
    foodEstablishment.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: Number(kitchen.avg_rating.toFixed(1)),
      reviewCount: kitchen.review_count,
      bestRating: 5,
      worstRating: 1,
    };
  }

  if (menuItems.length > 0) {
    foodEstablishment.hasMenu = {
      "@type": "Menu",
      name: `${kitchen.name} Menu`,
      hasMenuItem: menuItems.map((item) => ({
        "@type": "MenuItem",
        name: item.name,
        description: item.description ?? undefined,
        offers: {
          "@type": "Offer",
          price: item.price_bdt,
          priceCurrency: "BDT",
        },
        ...(item.calories_est !== null || item.protein_g_est !== null
          ? {
              nutrition: {
                "@type": "NutritionInformation",
                ...(item.calories_est !== null
                  ? { calories: `${item.calories_est} calories` }
                  : {}),
                ...(item.protein_g_est !== null
                  ? { proteinContent: `${item.protein_g_est} g` }
                  : {}),
              },
            }
          : {}),
      })),
    };
  }

  const breadcrumbItems: Array<Record<string, unknown>> = [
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
  ];

  if (primaryArea) {
    breadcrumbItems.push({
      "@type": "ListItem",
      position: 3,
      name: primaryArea.name_en,
      item: `${SITE_URL}/dhaka/${primaryArea.slug}`,
    });
    breadcrumbItems.push({
      "@type": "ListItem",
      position: 4,
      name: kitchen.name,
      item: canonicalUrl,
    });
  } else {
    breadcrumbItems.push({
      "@type": "ListItem",
      position: 3,
      name: kitchen.name,
      item: canonicalUrl,
    });
  }

  return {
    "@context": "https://schema.org",
    "@graph": [
      foodEstablishment,
      {
        "@type": "BreadcrumbList",
        "@id": `${canonicalUrl}#breadcrumb`,
        itemListElement: breadcrumbItems,
      },
    ],
  };
}

export default async function KitchenDetailPage({
  params,
}: KitchenDetailPageProps) {
  const { slug } = await params;

  const [detail, areas] = await Promise.all([
    getPublicKitchenDetailBySlug(slug),
    listActiveAreas(),
  ]);

  if (!detail) {
    notFound();
  }

  const { kitchen, menuItems, reviews } = detail;
  const unlockCount = await getKitchenUnlockCount(kitchen.id);
  const checkedBadgeLabel = formatCheckedBadge(kitchen.verification_tier);
  const resolvedAreas = resolveKitchenAreas(kitchen.area_slugs, areas);
  const primaryArea = resolvedAreas[0];
  const demoOfferLabel =
    kitchen.demo_offer_text ??
    (kitchen.demo_price !== null ? `First Demo: ৳${kitchen.demo_price}` : null);

  const isVerifiedPartner = kitchen.verification_tier === "verified_partner";
  const isTasted = kitchen.verification_tier === "tasted";

  const jsonLd = buildKitchenJsonLd(kitchen, menuItems, resolvedAreas);
  // Escape `<` before injecting JSON-LD inside `<script>` to prevent HTML breakout XSS.
  const serializedJsonLd = JSON.stringify(jsonLd).replace(/</g, "\\u003c");

  return (
    <main
      id="main-content"
      className="min-h-dvh bg-canvas pb-24 md:pb-8"
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializedJsonLd }}
      />

      {/* Daylight Editorial Top Band */}
      <section
        aria-labelledby="kitchen-title-heading"
        style={{ backgroundImage: "var(--grad-hero-mesh)" }}
        className="border-b border-hairline"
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
            {primaryArea ? (
              <>
                <Link
                  href={`/dhaka/${primaryArea.slug}`}
                  prefetch={false}
                  className="inline-flex min-h-[44px] items-center rounded-full px-2.5 text-ink-secondary transition-colors duration-150 hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
                >
                  {primaryArea.name_en}
                </Link>
                <ChevronRight
                  className="h-3.5 w-3.5 shrink-0 text-ink-secondary"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </>
            ) : null}
            <span
              aria-current="page"
              className="inline-flex min-h-[44px] items-center px-2 font-semibold text-ink"
            >
              {kitchen.name}
            </span>
          </nav>

          {/* Editorial Hero Split: 16:10 Food Photography + Kitchen Identity */}
          <div className="mt-3 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7">
              <KitchenHeroMedia
                heroImageUrl={kitchen.hero_image_url}
                kitchenName={kitchen.name}
                verificationTier={kitchen.verification_tier}
                demoOfferLabel={demoOfferLabel}
              />
            </div>

            <div className="lg:col-span-5">
              {/* Verification & Rating Badges */}
              <div className="flex flex-wrap items-center gap-2">
                {isVerifiedPartner ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(15,118,110,0.2)] bg-mint-soft px-3 py-1 text-xs font-semibold text-emerald-badge">
                    <ShieldCheck
                      className="h-3.5 w-3.5 text-emerald-brand"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                    <span>Verified Partner</span>
                  </span>
                ) : isTasted ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(15,118,110,0.2)] bg-mint-soft px-3 py-1 text-xs font-semibold text-emerald-badge">
                    <BadgeCheck
                      className="h-3.5 w-3.5 text-emerald-brand"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                    <span>HealthyKhai Tasted</span>
                  </span>
                ) : null}

                {kitchen.review_count > 0 && kitchen.avg_rating > 0 ? (
                  <span
                    className="tnum inline-flex items-center gap-1 rounded-full border border-hairline bg-surface px-3 py-1 text-xs font-bold text-ink"
                    aria-label={`Rated ${kitchen.avg_rating.toFixed(1)} out of 5 from ${kitchen.review_count} reviews`}
                  >
                    <Star
                      className="h-3.5 w-3.5 fill-turmeric text-turmeric"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{kitchen.avg_rating.toFixed(1)}</span>
                    <span className="font-medium text-ink-secondary">
                      ({kitchen.review_count} reviews)
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full bg-mint-soft px-3 py-1 text-xs font-semibold text-emerald-badge">
                    New Kitchen
                  </span>
                )}
              </div>

              <h1
                id="kitchen-title-heading"
                className="mt-3 font-display text-3xl font-extrabold tracking-tight text-ink sm:text-4xl"
              >
                {kitchen.name}
              </h1>

              <p className="mt-2 bangla-safe text-base text-ink-secondary">
                {kitchen.tagline}
              </p>

              {/* Key Pricing & Delivery Slots Strip */}
              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className="tnum inline-flex items-center rounded-full border border-hairline bg-surface px-3 py-1.5 text-ink">
                  From ৳{kitchen.min_meal_price}/meal
                </span>

                {kitchen.demo_price !== null ? (
                  <span className="tnum inline-flex items-center rounded-full border border-[rgba(234,88,12,0.24)] bg-apricot-soft px-3 py-1.5 text-terracotta-ink">
                    Demo Box ৳{kitchen.demo_price}
                  </span>
                ) : null}

                <span className="inline-flex items-center gap-1 rounded-full border border-hairline bg-surface px-3 py-1.5 text-ink-secondary">
                  <Clock
                    className="h-3.5 w-3.5 text-emerald-brand"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>{formatDeliverySlots(kitchen.delivery_slots)}</span>
                </span>
                {checkedBadgeLabel ? (
                  <span
                    data-testid="kitchen-checked-badge"
                    className="inline-flex items-center gap-1 rounded-full bg-mint-soft px-2.5 py-0.5 text-xs font-bold text-emerald-badge"
                  >
                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{checkedBadgeLabel}</span>
                  </span>
                ) : null}
                {unlockCount > 0 ? (
                  <span
                    data-testid="kitchen-unlock-count"
                    className="tnum inline-flex items-center gap-1 rounded-full border border-hairline bg-surface/90 px-2.5 py-0.5 text-xs font-semibold text-ink-secondary"
                  >
                    {unlockCount} {unlockCount === 1 ? "unlock" : "unlocks"}
                  </span>
                ) : null}
              </div>

              {/* Diet Tags */}
              {kitchen.diet_tags.length > 0 ? (
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {kitchen.diet_tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center rounded-full border border-hairline bg-surface/90 px-3 py-1 text-xs font-semibold text-ink-secondary"
                    >
                      {formatDietTag(tag)}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* Main Two-Column Editorial Content & Sticky Masked WhatsApp Sidebar */}
      <div className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6 sm:pt-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
          {/* Primary Content Column */}
          <div className="space-y-6 lg:col-span-8">
            {/* About & Covered Dhaka Areas */}
            <section
              aria-labelledby="kitchen-about-heading"
              className="rounded-[24px] border border-hairline bg-surface p-5 sm:p-6"
            >
              <h2
                id="kitchen-about-heading"
                className="font-display text-xl font-bold tracking-tight text-ink"
              >
                About This Home Kitchen
              </h2>
              <p className="mt-2 bangla-safe text-sm leading-relaxed text-ink-secondary sm:text-base">
                {kitchen.description}
              </p>

              {/* Clickable Dhaka Delivery Areas -> /dhaka/[area] (>= 44px touch targets) */}
              {resolvedAreas.length > 0 ? (
                <div className="mt-5 border-t border-hairline pt-4">
                  <p className="flex items-center gap-1.5 text-xs font-bold tracking-tight text-ink-secondary">
                    <MapPin
                      className="h-3.5 w-3.5 text-emerald-brand"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                    <span>Dhaka Delivery Areas</span>
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {resolvedAreas.map((area) => (
                      <Link
                        key={area.slug}
                        href={`/dhaka/${area.slug}`}
                        prefetch={false}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border border-hairline bg-canvas px-4 py-2 text-xs font-semibold text-ink transition-colors duration-150 hover:border-[rgba(15,118,110,0.28)] hover:bg-mint-soft hover:text-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                      >
                        <span>{area.name_en}</span>
                        {area.name_bn ? (
                          <span
                            lang="bn"
                            className="bangla-safe text-[11px] font-medium text-ink-secondary"
                          >
                            {area.name_bn}
                          </span>
                        ) : null}
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>

            {/* Categorized Menu & Meal Plans */}
            <MenuSection
              kitchenId={kitchen.id}
              kitchenName={kitchen.name}
              menuItems={menuItems}
            />

            {/* Approved Buyer Photo Reviews (or Honest +৳10 First-Reviewer Empty State) */}
            <ReviewFeed
              kitchenId={kitchen.id}
              kitchenSlug={kitchen.slug}
              kitchenName={kitchen.name}
              avgRating={kitchen.avg_rating}
              reviewCount={kitchen.review_count}
              reviews={reviews}
            />

            {/* Mandatory Phase 1 Direct Kitchen Order Disclaimer */}
            <DisclaimerBanner />

            {/* Consumer trust report action (U11) */}
            <ReportKitchenButton
              kitchenId={kitchen.id}
              kitchenName={kitchen.name}
            />
          </div>

          {/* Right Sticky Column (T-10 Handoff Slot: Masked WhatsApp CTA) */}
          <div className="lg:sticky lg:top-24 lg:col-span-4">
            <MaskedWhatsAppCta
              kitchenId={kitchen.id}
              kitchenName={kitchen.name}
              primaryAreaSlug={primaryArea?.slug ?? "dhaka"}
              minMealPrice={kitchen.min_meal_price}
              demoPrice={kitchen.demo_price}
              demoOfferText={kitchen.demo_offer_text}
              deliverySlots={kitchen.delivery_slots}
            />
          </div>
        </div>
      </div>
    </main>
  );
}
