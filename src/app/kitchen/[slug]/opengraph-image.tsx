/**
 * Dynamic 1200x630 Facebook/WhatsApp Open Graph preview card for `/kitchen/[slug]`.
 * Implements docs/03-TRD.md (§5.4) and AGENTS.md (§3 palette: Warm Alabaster `#FAF9F6`,
 * Forest Ink `#111815`, Botanical Emerald `#0F766E`, Roasted Terracotta `#EA580C`).
 * Strictly zero phone numbers or private kitchen contacts ever appear in the rendered PNG.
 * Uses Latin/ASCII text so Next.js's bundled `@vercel/og` font renders cleanly offline/in CI.
 */
import { ImageResponse } from "next/og";

import { getBrandSymbolDataUri } from "@/lib/brand-og";
import {
  getPublicKitchenDetailBySlug,
  listActiveAreas,
} from "@/modules/kitchens/service";

export const alt = "HealthyKhai (by Ojon) — Tasted Dhaka Home Kitchen";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";
export const revalidate = 300;

interface KitchenOgProps {
  params: Promise<{ slug: string }>;
}

/**
 * Generates an edge-cacheable 1200x630 PNG social preview card for a kitchen profile.
 * Awaits `params` per Next.js 16 dynamic route contract and displays kitchen name,
 * Demo/starting BDT price, Dhaka area tags, and verification tier — never phone numbers.
 */
export default async function KitchenOpenGraphImage({
  params,
}: KitchenOgProps) {
  const { slug } = await params;

  const [detail, areas, symbolDataUri] = await Promise.all([
    getPublicKitchenDetailBySlug(slug),
    listActiveAreas(),
    getBrandSymbolDataUri(),
  ]);

  const kitchen = detail?.kitchen ?? null;
  const areaNameBySlug = new Map(areas.map((area) => [area.slug, area.name_en]));

  const kitchenTitle = kitchen?.name ?? "Dhaka Homemade Healthy Kitchen";
  const kitchenTagline =
    kitchen?.tagline ??
    "Taste-checked low-oil homemade meal boxes in Dhaka with zero commission.";

  const verificationLabel =
    kitchen?.verification_tier === "verified_partner"
      ? "Verified Partner"
      : kitchen?.verification_tier === "tasted"
        ? "HealthyKhai Tasted"
        : "Dhaka Home Kitchen";

  const priceBadgeText = kitchen
    ? kitchen.demo_price !== null
      ? `First Demo: BDT ${kitchen.demo_price}`
      : `Meals from BDT ${kitchen.min_meal_price}`
    : "Zero Commission Homemade Meals";

  const secondaryBadgeText =
    kitchen && kitchen.review_count > 0 && kitchen.avg_rating > 0
      ? `Rated ${kitchen.avg_rating.toFixed(1)} / 5 (${kitchen.review_count} reviews)`
      : "Direct bKash, Nagad & COD";

  const resolvedAreaNames = (kitchen?.area_slugs ?? []).map(
    (areaSlug) => areaNameBySlug.get(areaSlug) ?? areaSlug
  );
  const visibleAreaTags = resolvedAreaNames.slice(0, 3);
  const overflowAreaCount = Math.max(
    0,
    resolvedAreaNames.length - visibleAreaTags.length
  );

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          backgroundColor: "#FAF9F6",
          color: "#111815",
          padding: "44px",
          fontFamily: "sans-serif",
          overflow: "hidden",
        }}
      >
        {/* Subtle daylight organic glows (Emerald + Terracotta only — zero indigo/purple) */}
        <div
          style={{
            position: "absolute",
            top: "-110px",
            left: "-80px",
            width: "440px",
            height: "440px",
            borderRadius: "9999px",
            backgroundColor: "rgba(16, 185, 129, 0.13)",
            display: "flex",
          }}
        />
        <div
          style={{
            position: "absolute",
            bottom: "-140px",
            right: "-90px",
            width: "460px",
            height: "460px",
            borderRadius: "9999px",
            backgroundColor: "rgba(234, 88, 12, 0.11)",
            display: "flex",
          }}
        />

        {/* Editorial Porcelain Card Container */}
        <div
          style={{
            position: "relative",
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            backgroundColor: "#FFFFFF",
            border: "2px solid rgba(17, 24, 21, 0.08)",
            borderRadius: "32px",
            padding: "46px 52px",
          }}
        >
          {/* Top Brand & Verification Row */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
              {/* Official HealthyKhai pin+bowl mark */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={symbolDataUri}
                width={52}
                height={52}
                alt="HealthyKhai"
                style={{
                  width: "52px",
                  height: "52px",
                  objectFit: "contain",
                }}
              />
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span
                  style={{
                    fontSize: "26px",
                    fontWeight: 700,
                    color: "#111815",
                    letterSpacing: "-0.02em",
                  }}
                >
                  HealthyKhai
                </span>
                <span
                  style={{
                    fontSize: "16px",
                    color: "#065F46",
                    fontWeight: 600,
                  }}
                >
                  by Ojon
                </span>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                borderRadius: "9999px",
                backgroundColor: "#ECFDF5",
                border: "1.5px solid rgba(15, 118, 110, 0.24)",
                color: "#065F46",
                padding: "10px 22px",
                fontSize: "20px",
                fontWeight: 700,
              }}
            >
              {verificationLabel}
            </div>
          </div>

          {/* Center Kitchen Hero */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "16px",
              marginTop: "6px",
            }}
          >
            <div
              style={{
                display: "flex",
                fontSize: kitchenTitle.length > 28 ? "56px" : "64px",
                fontWeight: 800,
                color: "#111815",
                letterSpacing: "-0.03em",
                lineHeight: 1.08,
              }}
            >
              {kitchenTitle}
            </div>

            <div
              style={{
                display: "flex",
                fontSize: "25px",
                color: "#4B5953",
                lineHeight: 1.38,
                maxWidth: "960px",
              }}
            >
              {kitchenTagline}
            </div>

            {/* Pricing & Rating Pills */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "14px",
                marginTop: "6px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  borderRadius: "9999px",
                  backgroundColor: "#EA580C",
                  color: "#FFFFFF",
                  padding: "14px 28px",
                  fontSize: "24px",
                  fontWeight: 700,
                }}
              >
                {priceBadgeText}
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  borderRadius: "9999px",
                  backgroundColor: "#ECFDF5",
                  border: "1.5px solid rgba(15, 118, 110, 0.24)",
                  color: "#065F46",
                  padding: "14px 24px",
                  fontSize: "22px",
                  fontWeight: 700,
                }}
              >
                {secondaryBadgeText}
              </div>
            </div>

            {/* Dhaka Delivery Area Tags */}
            {visibleAreaTags.length > 0 ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  marginTop: "4px",
                }}
              >
                <span
                  style={{
                    fontSize: "18px",
                    fontWeight: 700,
                    color: "#6B7872",
                    marginRight: "4px",
                  }}
                >
                  Delivers to:
                </span>
                {visibleAreaTags.map((areaName) => (
                  <div
                    key={areaName}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      borderRadius: "9999px",
                      backgroundColor: "#FAF9F6",
                      border: "1.5px solid rgba(17, 24, 21, 0.1)",
                      color: "#111815",
                      padding: "8px 18px",
                      fontSize: "18px",
                      fontWeight: 600,
                    }}
                  >
                    {areaName}
                  </div>
                ))}
                {overflowAreaCount > 0 ? (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      borderRadius: "9999px",
                      backgroundColor: "#F2F1EC",
                      color: "#4B5953",
                      padding: "8px 16px",
                      fontSize: "18px",
                      fontWeight: 600,
                    }}
                  >
                    +{overflowAreaCount} more
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Bottom Brand Footer Bar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderTop: "1.5px solid rgba(17, 24, 21, 0.08)",
              paddingTop: "20px",
            }}
          >
            <span
              style={{
                fontSize: "21px",
                fontWeight: 600,
                color: "#111815",
              }}
            >
              HealthyKhai (by Ojon) · Direct Kitchen Order · Zero Commission
            </span>

            <span
              style={{
                fontSize: "20px",
                fontWeight: 700,
                color: "#0F766E",
              }}
            >
              healthykhaibd.com
            </span>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
