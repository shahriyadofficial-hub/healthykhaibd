/**
 * Dynamic 1200x630 Facebook/WhatsApp Open Graph preview card for `/dhaka/[area]`.
 * Implements docs/03-TRD.md (§5.4) and AGENTS.md (§3 palette: Warm Alabaster, Forest Ink,
 * Botanical Emerald, Roasted Terracotta — zero banned indigo/purple).
 * Uses Latin/ASCII copy because Next.js's bundled `@vercel/og` font (`Geist-Regular.ttf`)
 * covers Latin glyphs without needing external network font fetches during CI/ISR builds.
 */
import { ImageResponse } from "next/og";

import { getBrandSymbolDataUri } from "@/lib/brand-og";
import { listActiveAreas, listPublicKitchens } from "@/modules/kitchens/service";

export const alt = "HealthyKhai (by Ojon) — Zero Commission Dhaka Homemade Meals";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";
export const revalidate = 300;

const CLUSTER_LABELS: Readonly<Record<string, string>> = {
  cluster_dhanmondi: "Dhanmondi Cluster",
  cluster_mirpur: "Mirpur Cluster",
  cluster_gulshan: "Gulshan-Banani Cluster",
  cluster_uttara: "Uttara Cluster",
  cluster_central: "Central Dhaka Cluster",
};

interface AreaOgProps {
  params: Promise<{ area: string }>;
}

/**
 * Formats a cluster slug into a clean display pill label for the OG card.
 */
function formatClusterBadge(clusterId: string): string {
  const mapped = CLUSTER_LABELS[clusterId];
  if (mapped) return mapped;
  return "Dhaka Cluster";
}

/**
 * Generates an edge-cacheable 1200x630 PNG social preview card for a Dhaka neighborhood.
 * Awaits `params` per Next.js 16 dynamic route contract and displays live tasted kitchen
 * counts (plus lowest Demo Meal BDT price) or a "Vote for your area" expansion callout.
 */
export default async function DhakaAreaOpenGraphImage({ params }: AreaOgProps) {
  const { area: areaSlug } = await params;

  const [areas, areaKitchens, symbolDataUri] = await Promise.all([
    listActiveAreas(),
    listPublicKitchens({ areaSlug }),
    getBrandSymbolDataUri(),
  ]);

  const currentArea = areas.find((item) => item.slug === areaSlug);
  const areaTitle = currentArea ? currentArea.name_en : "Dhaka";
  const clusterBadge = currentArea
    ? formatClusterBadge(currentArea.cluster_id)
    : "Dhaka Homemade Meals";

  const activeCount = areaKitchens.length;
  const lowestDemoPrice = areaKitchens.reduce<number | null>((acc, kitchen) => {
    if (kitchen.demo_price === null) return acc;
    if (acc === null || kitchen.demo_price < acc) return kitchen.demo_price;
    return acc;
  }, null);
  const lowestMealPrice = areaKitchens.reduce<number | null>((acc, kitchen) => {
    if (acc === null || kitchen.min_meal_price < acc) return kitchen.min_meal_price;
    return acc;
  }, null);

  const primaryBadgeText =
    activeCount > 0
      ? `${activeCount} Tasted ${activeCount === 1 ? "Kitchen" : "Kitchens"} Live`
      : "Vote for your area";

  const secondaryBadgeText =
    activeCount > 0
      ? lowestDemoPrice !== null
        ? `Demo Meals from BDT ${lowestDemoPrice}`
        : lowestMealPrice !== null
          ? `Meals from BDT ${lowestMealPrice}`
          : "Direct bKash, Nagad & COD"
      : "10 requests unlocks neighborhood launch";

  const subtitleText =
    activeCount > 0
      ? `Clean, low-oil homemade meal boxes delivered in ${areaTitle}. Order directly from neighborhood home kitchens.`
      : `Bringing taste-checked, low-oil homemade kitchens to ${areaTitle}. Request your neighborhood in one tap.`;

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
        {/* Subtle daylight organic botanical glows (strictly Emerald + Terracotta, zero indigo/purple) */}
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
          {/* Top Brand & Cluster Row */}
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
                border: "1.5px solid rgba(15, 118, 110, 0.22)",
                color: "#065F46",
                padding: "10px 22px",
                fontSize: "20px",
                fontWeight: 600,
              }}
            >
              {clusterBadge}
            </div>
          </div>

          {/* Center Neighborhood Hero */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "16px",
              marginTop: "8px",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px",
                fontSize: "22px",
                fontWeight: 600,
                color: "#0F766E",
              }}
            >
              <span>Dhaka Neighborhood Guide</span>
            </div>

            <div
              style={{
                display: "flex",
                fontSize: "72px",
                fontWeight: 800,
                color: "#111815",
                letterSpacing: "-0.03em",
                lineHeight: 1.05,
              }}
            >
              {areaTitle}
            </div>

            <div
              style={{
                display: "flex",
                fontSize: "26px",
                color: "#4B5953",
                lineHeight: 1.4,
                maxWidth: "940px",
              }}
            >
              {subtitleText}
            </div>

            {/* Status & Pricing Pills */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "16px",
                marginTop: "10px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  borderRadius: "9999px",
                  backgroundColor: activeCount > 0 ? "#0F766E" : "#EA580C",
                  color: "#FFFFFF",
                  padding: "14px 28px",
                  fontSize: "24px",
                  fontWeight: 700,
                }}
              >
                {primaryBadgeText}
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  borderRadius: "9999px",
                  backgroundColor: "#FFF7ED",
                  border: "1.5px solid rgba(234, 88, 12, 0.28)",
                  color: "#9A3412",
                  padding: "14px 26px",
                  fontSize: "22px",
                  fontWeight: 700,
                }}
              >
                {secondaryBadgeText}
              </div>
            </div>
          </div>

          {/* Bottom Brand Footer Bar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderTop: "1.5px solid rgba(17, 24, 21, 0.08)",
              paddingTop: "22px",
            }}
          >
            <span
              style={{
                fontSize: "21px",
                fontWeight: 600,
                color: "#111815",
              }}
            >
              HealthyKhai (by Ojon) · Zero Commission Homemade Meals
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
