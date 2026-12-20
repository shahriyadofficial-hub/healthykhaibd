/**
 * Categorized kitchen menu tabs (`Demo`, `Daily`, `Weekly`, `Monthly`), editorial hero media
 * frame, and isolated Masked WhatsApp Reveal CTA for `/kitchen/[slug]`.
 * Implements docs/02-PRD.md (Story 2.2), docs/01-BRANDING-DESIGN.md (§3, §5.2, §6), and AGENTS.md (§4.1).
 * Strictly zero phone numbers or private contacts ever enter this component before T-10 reveal.
 */
"use client";

import { m } from "framer-motion";
import {
  BadgeCheck,
  CalendarDays,
  Check,
  Flame,
  Lock,
  MessageCircle,
  ShieldCheck,
  Utensils,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { trackEvent } from "@/lib/analytics";
import { SPRING_SNAPPY } from "@/lib/motion";
import type {
  KitchenVerificationTier,
  MenuItemCategory,
  PublicMenuItemDTO,
} from "@/lib/supabase/types";
import { RevealWhatsAppSheet } from "./RevealWhatsAppSheet";

type MenuTabKey = "all" | MenuItemCategory;

interface MenuTabConfig {
  readonly key: MenuTabKey;
  readonly label: string;
}

const MENU_TABS: readonly MenuTabConfig[] = [
  { key: "all", label: "All" },
  { key: "demo", label: "Demo" },
  { key: "daily", label: "Daily" },
  { key: "weekly", label: "Weekly" },
  { key: "monthly", label: "Monthly" },
];

const CATEGORY_ORDER: Readonly<Record<MenuItemCategory, number>> = {
  demo: 0,
  daily: 1,
  weekly: 2,
  monthly: 3,
};

const CATEGORY_LABELS: Readonly<Record<MenuItemCategory, string>> = {
  demo: "First-Time Demo",
  daily: "Daily Box",
  weekly: "Weekly Plan",
  monthly: "Monthly Plan",
};

const CATEGORY_PRICE_UNITS: Readonly<Record<MenuItemCategory, string>> = {
  demo: "/demo box",
  daily: "/meal",
  weekly: "/week",
  monthly: "/month",
};

// Strictly masked placeholder — uses letters (`XX`) so it never resembles or leaks a real BD phone number.
const MASKED_WHATSAPP_PLACEHOLDER = "+880 17XX-XXXXXX";

const PACKAGE_SELECT_EVENT = "hk:kitchen-package-select";

interface PackageSelectDetail {
  kitchenId: string;
  category: MenuItemCategory;
  itemName: string;
  priceBdt: number;
}

export interface KitchenHeroMediaProps {
  /** Strictly public hero image URL (already normalized by `toPublicKitchenDTO`). */
  heroImageUrl: string;
  /** Kitchen display name for accessible alt text. */
  kitchenName: string;
  /** Tasting/partner verification tier. */
  verificationTier: KitchenVerificationTier;
  /** Optional demo offer label (e.g. `First Demo: ৳135 · Save ৳20`). */
  demoOfferLabel: string | null;
}

/**
 * Editorial `16:10` hero photography container with an automatic Warm Alabaster + Botanical
 * Emerald inline SVG fallback so slow Dhaka 4G networks never show broken image icons or CLS.
 */
export function KitchenHeroMedia({
  heroImageUrl,
  kitchenName,
  verificationTier,
  demoOfferLabel,
}: KitchenHeroMediaProps) {
  const [imageError, setImageError] = useState(false);

  const safeSrc =
    heroImageUrl && heroImageUrl !== "/images/sample-meal-1.webp"
      ? heroImageUrl
      : "/images/sample-meal-1.svg";

  const isVerifiedPartner = verificationTier === "verified_partner";
  const isTasted = verificationTier === "tasted";

  return (
    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[24px] border border-hairline bg-subtle">
      {!imageError ? (
        // Standard img handles both local SVG editorial placeholders and remote Supabase/Cloudinary WebP cleanly.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={safeSrc}
          alt={`${kitchenName}, healthy homemade meal box`}
          decoding="async"
          onError={() => setImageError(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          role="img"
          aria-label={`${kitchenName} homemade meal preview`}
          className="flex h-full w-full items-center justify-center bg-gradient-to-br from-canvas via-mint-soft to-apricot-soft"
        >
          <svg
            viewBox="0 0 320 200"
            className="h-full w-full"
            aria-hidden="true"
          >
            <circle
              cx="160"
              cy="102"
              r="66"
              fill="#FFFFFF"
              fillOpacity="0.86"
              stroke="#111815"
              strokeOpacity="0.08"
              strokeWidth="1.25"
            />
            <circle
              cx="160"
              cy="102"
              r="52"
              fill="#FAF9F6"
              stroke="#0F766E"
              strokeOpacity="0.22"
              strokeWidth="1.25"
            />
            <path d="M114 102 A46 46 0 0 1 160 56 L160 102 Z" fill="#ECFDF5" />
            <path d="M160 56 A46 46 0 0 1 206 102 L160 102 Z" fill="#FFF7ED" />
            <path d="M206 102 A46 46 0 0 1 114 102 Z" fill="#F2F1EC" />
            <rect
              x="168"
              y="70"
              width="24"
              height="7"
              rx="3.5"
              fill="#EA580C"
              fillOpacity="0.85"
              transform="rotate(-14 180 73)"
            />
            <circle cx="138" cy="80" r="10" fill="#10B981" fillOpacity="0.82" />
            <circle cx="150" cy="73" r="8" fill="#0F766E" fillOpacity="0.86" />
          </svg>
        </div>
      )}

      {/* Top-left frosted verification badge */}
      <div className="pointer-events-none absolute left-3.5 top-3.5 flex flex-wrap items-center gap-2">
        {isVerifiedPartner ? (
          <span className="surface-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-emerald-badge">
            <ShieldCheck
              className="h-4 w-4 text-emerald-brand"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <span>Verified Partner</span>
          </span>
        ) : isTasted ? (
          <span className="surface-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-emerald-badge">
            <BadgeCheck
              className="h-4 w-4 text-emerald-brand"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <span>Kitchen Checked</span>
          </span>
        ) : (
          <span className="surface-glass inline-flex items-center rounded-full px-3.5 py-1.5 text-xs font-semibold text-ink">
            Dhaka Home Kitchen
          </span>
        )}
      </div>

      {/* Bottom-left Demo Offer pill (Warm Apricot / Terracotta) */}
      {demoOfferLabel ? (
        <div className="pointer-events-none absolute bottom-3.5 left-3.5 max-w-[calc(100%-1.75rem)]">
          <span className="tnum inline-flex items-center truncate rounded-full border border-[rgba(234,88,12,0.24)] bg-apricot-soft/95 px-3.5 py-1.5 text-xs font-bold text-terracotta-ink backdrop-blur-sm sm:text-sm">
            {demoOfferLabel}
          </span>
        </div>
      ) : null}
    </div>
  );
}

export interface MenuSectionProps {
  /** Public kitchen UUID used to scope package selection events cleanly. */
  kitchenId: string;
  /** Public kitchen name used in contextual empty-category copy. */
  kitchenName: string;
  /** Strictly public available menu items (`PublicMenuItemDTO[]`). */
  menuItems: readonly PublicMenuItemDTO[];
  /** Optional callback for parent containers (such as T-10 RevealWhatsAppSheet) when a meal plan is selected. */
  onSelectPackage?: (
    category: MenuItemCategory,
    item: PublicMenuItemDTO
  ) => void;
}

/**
 * Interactive categorized kitchen menu with `Demo`, `Daily`, `Weekly`, and `Monthly` filter tabs,
 * tabular `৳` pricing, calorie/protein macro tags, and 1-tap package selection anchored to the
 * masked WhatsApp reveal CTA.
 */
export function MenuSection({
  kitchenId,
  kitchenName,
  menuItems,
  onSelectPackage,
}: MenuSectionProps) {
  const [activeTab, setActiveTab] = useState<MenuTabKey>("all");
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  const sortedItems = useMemo(() => {
    return [...menuItems].sort((a, b) => {
      const catDiff = CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category];
      if (catDiff !== 0) return catDiff;
      return a.price_bdt - b.price_bdt;
    });
  }, [menuItems]);

  const categoryCounts = useMemo(() => {
    const counts: Record<MenuTabKey, number> = {
      all: sortedItems.length,
      demo: 0,
      daily: 0,
      weekly: 0,
      monthly: 0,
    };
    for (const item of sortedItems) {
      counts[item.category] += 1;
    }
    return counts;
  }, [sortedItems]);

  const visibleItems = useMemo(() => {
    if (activeTab === "all") return sortedItems;
    return sortedItems.filter((item) => item.category === activeTab);
  }, [activeTab, sortedItems]);

  const handleSelectItem = (item: PublicMenuItemDTO) => {
    setSelectedItemId(item.id);
    onSelectPackage?.(item.category, item);

    // Notify the isolated MaskedWhatsAppCta (or T-10 RevealWhatsAppSheet) of the chosen package.
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent<PackageSelectDetail>(PACKAGE_SELECT_EVENT, {
          detail: {
            kitchenId,
            category: item.category,
            itemName: item.name,
            priceBdt: item.price_bdt,
          },
        })
      );

      const target = document.getElementById("unlock-whatsapp");
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  };

  return (
    <section
      aria-labelledby="kitchen-menu-heading"
      className="rounded-[24px] border border-hairline bg-surface p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="kitchen-menu-heading"
            className="font-display text-2xl font-bold tracking-tight text-ink"
          >
            Menu &amp; Meal Plans
          </h2>
          <p className="mt-1 bangla-safe text-sm text-ink-secondary">
            Demo box diye start korun, bhalo lagle weekly ba monthly plan-e
            shift korun, zero middleman markup.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/subscriptions"
            prefetch={false}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[rgba(234,88,12,0.22)] bg-apricot-soft/75 px-3.5 py-1.5 text-xs font-semibold text-terracotta-ink transition-colors hover:bg-apricot-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Upcoming: Weekly/Monthly Custom Dates</span>
          </Link>

          <span className="tnum inline-flex items-center rounded-full border border-hairline bg-canvas px-3 py-1 text-xs font-semibold text-ink-secondary">
            {sortedItems.length}{" "}
            {sortedItems.length === 1 ? "meal option" : "meal options"}
          </span>
        </div>
      </div>

      {/* Category Filter Pills (>= 44x44px touch targets, >= 8px gap) */}
      <div
        role="tablist"
        aria-label="Menu categories"
        className="mt-5 flex flex-wrap gap-2"
      >
        {MENU_TABS.filter((tab) => tab.key === "all" || categoryCounts[tab.key] > 0).map((tab) => {
          const isActive = activeTab === tab.key;
          const count = categoryCounts[tab.key];

          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                isActive
                  ? "border-emerald-brand bg-emerald-brand text-white"
                  : "border-hairline bg-canvas text-ink-secondary hover:border-[rgba(15,118,110,0.28)] hover:bg-mint-soft hover:text-emerald-deep"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`tnum rounded-full px-1.5 py-0.5 text-xs font-bold ${
                  isActive
                    ? "bg-white/20 text-white"
                    : "bg-subtle text-ink-secondary"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filtered Menu Cards */}
      {visibleItems.length > 0 ? (
        <div className="mt-5 grid grid-cols-1 gap-4">
          {visibleItems.map((item) => {
            const isDemo = item.category === "demo";
            const isSelected = selectedItemId === item.id;

            return (
              <m.article
                key={item.id}
                id={`menu-${item.id}`}
                whileTap={{ scale: 0.99 }}
                transition={SPRING_SNAPPY}
                className={`scroll-mt-24 rounded-[20px] border p-4 sm:p-5 transition-colors duration-150 ${
                  isSelected
                    ? "border-emerald-brand bg-mint-soft/45"
                    : isDemo
                      ? "border-[rgba(234,88,12,0.22)] bg-apricot-soft/40"
                      : "border-hairline bg-canvas/70"
                }`}
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          isDemo
                            ? "border border-[rgba(234,88,12,0.24)] bg-apricot-soft text-terracotta-ink"
                            : "border border-[rgba(15,118,110,0.18)] bg-mint-soft text-emerald-badge"
                        }`}
                      >
                        {CATEGORY_LABELS[item.category]}
                      </span>

                      {item.calories_est !== null ? (
                        <span className="tnum inline-flex items-center gap-1 rounded-full border border-hairline bg-surface px-2.5 py-0.5 text-xs font-semibold text-ink-secondary">
                          <Flame
                            className="h-3.5 w-3.5 text-terracotta"
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                          <span>~{item.calories_est} kcal</span>
                        </span>
                      ) : null}

                      {item.protein_g_est !== null ? (
                        <span className="tnum inline-flex items-center gap-1 rounded-full border border-[rgba(15,118,110,0.18)] bg-surface px-2.5 py-0.5 text-xs font-semibold text-emerald-badge">
                          <Utensils
                            className="h-3.5 w-3.5 text-emerald-brand"
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                          <span>{item.protein_g_est}g protein</span>
                        </span>
                      ) : null}
                    </div>

                    <h3 className="mt-2.5 font-display text-lg font-bold tracking-tight text-ink">
                      {item.name}
                    </h3>

                    {item.description ? (
                      <p className="mt-1 bangla-safe text-sm text-ink-secondary">
                        {item.description}
                      </p>
                    ) : null}
                  </div>

                  {/* Price Anchor + Package Selection Action (>= 44px touch target) */}
                  <div className="flex flex-row items-center justify-between gap-3 border-t border-hairline pt-3 sm:min-w-[172px] sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
                    <div className="text-left sm:text-right">
                      <p className="tnum font-display text-2xl font-extrabold tracking-tight text-ink">
                        ৳{item.price_bdt}
                      </p>
                      <p className="text-xs font-medium text-ink-muted">
                        {CATEGORY_PRICE_UNITS[item.category]}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSelectItem(item)}
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                        isSelected
                          ? "bg-emerald-deep text-white"
                          : "border border-[rgba(15,118,110,0.28)] bg-surface text-emerald-deep hover:bg-emerald-brand hover:text-white"
                      }`}
                    >
                      {isSelected ? (
                        <>
                          <Check
                            className="h-3.5 w-3.5"
                            strokeWidth={2.2}
                            aria-hidden="true"
                          />
                          <span>Selected</span>
                        </>
                      ) : (
                        <span>
                          {isDemo ? "Pick Demo Box" : "Select Plan"}
                        </span>
                      )}
                    </button>
                  </div>
                </div>
              </m.article>
            );
          })}
        </div>
      ) : (
        <div className="mt-5 rounded-[20px] border border-hairline bg-canvas p-5 text-center">
          <p className="font-display text-base font-bold text-ink">
            No {activeTab} items listed online yet
          </p>
          <p className="mx-auto mt-1 max-w-md bangla-safe text-sm text-ink-secondary">
            {kitchenName}-er custom {activeTab} tiffin rate jante WhatsApp
            unlock kore direct kotha bolun.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("all")}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-hairline bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors duration-150 hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
            >
              Show All Menu Items
            </button>
            <a
              href="#unlock-whatsapp"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-emerald-brand px-4 py-2 text-xs font-semibold text-surface transition-colors duration-150 hover:bg-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
            >
              Ask via WhatsApp
            </a>
          </div>
        </div>
      )}
    </section>
  );
}

export interface MaskedWhatsAppCtaProps {
  /** Public kitchen UUID (used for analytics & T-10 reveal target). */
  kitchenId: string;
  /** Public kitchen display name. */
  kitchenName: string;
  /** Primary Dhaka area slug for analytics segmentation. */
  primaryAreaSlug: string;
  /** Starting meal price in BDT. */
  minMealPrice: number;
  /** Optional demo meal price in BDT. */
  demoPrice: number | null;
  /** Optional demo offer badge copy. */
  demoOfferText: string | null;
  /** Available delivery slots (e.g. `["lunch", "dinner"]`). */
  deliverySlots: readonly string[];
}

/**
 * T-10 handoff slot: isolated Masked WhatsApp Reveal CTA card (desktop sidebar / in-flow)
 * paired with a mobile thumb-zone sticky dock above `BottomNav` and a zero-PII preview sheet.
 * T-10 directly upgrades the button action here to `<RevealWhatsAppSheet />`.
 */
export function MaskedWhatsAppCta({
  kitchenId,
  kitchenName,
  primaryAreaSlug,
  minMealPrice,
  demoPrice,
  demoOfferText,
  deliverySlots,
}: MaskedWhatsAppCtaProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedPackage, setSelectedPackage] =
    useState<PackageSelectDetail | null>(null);

  // PRD §4: fire `kitchen_detail_viewed` once on client mount without breaking ISR static caching.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const utmSource = params.get("utm_source");

    trackEvent("kitchen_detail_viewed", {
      kitchen_id: kitchenId,
      area_slug: primaryAreaSlug,
      demo_price: demoPrice,
      utm_source: utmSource,
    });
  }, [demoPrice, kitchenId, primaryAreaSlug]);

  // Listen for meal selection clicks from `<MenuSection />` on the same page.
  useEffect(() => {
    const handlePackageSelect = (event: Event) => {
      const customEvent = event as CustomEvent<PackageSelectDetail>;
      if (customEvent.detail?.kitchenId === kitchenId) {
        setSelectedPackage(customEvent.detail);
      }
    };

    window.addEventListener(PACKAGE_SELECT_EVENT, handlePackageSelect);
    return () => {
      window.removeEventListener(PACKAGE_SELECT_EVENT, handlePackageSelect);
    };
  }, [kitchenId]);

  const handleOpenRevealPreview = () => {
    trackEvent("whatsapp_reveal_started", {
      kitchen_id: kitchenId,
      target_type: "kitchen",
      is_returning_user: false,
    });
    setSheetOpen(true);
  };

  const highlightPrice =
    selectedPackage?.priceBdt ?? demoPrice ?? minMealPrice;
  const highlightLabel = selectedPackage
    ? CATEGORY_LABELS[selectedPackage.category]
    : demoPrice !== null
      ? "First Demo Meal"
      : "Starting From";

  const slotSummary =
    deliverySlots.length > 0
      ? deliverySlots
          .map((slot) => slot.charAt(0).toUpperCase() + slot.slice(1))
          .join(" & ")
      : "Daily Meals";

  return (
    <>
      {/* In-flow / Sticky Desktop Masked WhatsApp Order Card */}
      <aside
        id="unlock-whatsapp"
        aria-labelledby="unlock-whatsapp-heading"
        className="rounded-[24px] border border-hairline bg-surface p-5 sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-ink-muted">
              {highlightLabel}
            </p>
            <p className="tnum mt-0.5 font-display text-3xl font-extrabold tracking-tight text-ink">
              ৳{highlightPrice}
              {!selectedPackage && demoPrice === null ? (
                <span className="text-sm font-medium text-ink-muted">
                  /meal
                </span>
              ) : null}
            </p>
          </div>

          <span className="inline-flex items-center rounded-full bg-mint-soft px-3 py-1 text-xs font-semibold text-emerald-badge">
            {slotSummary}
          </span>
        </div>

        {demoOfferText ? (
          <div className="mt-3 rounded-[16px] border border-[rgba(234,88,12,0.2)] bg-apricot-soft px-3.5 py-2.5">
            <p className="tnum text-xs font-bold text-terracotta-ink">
              {demoOfferText}
            </p>
            <p className="mt-0.5 bangla-safe text-xs text-terracotta-ink">
              Unlock WhatsApp to get your unique Demo Code for direct order.
            </p>
          </div>
        ) : null}

        {selectedPackage ? (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-[16px] border border-[rgba(15,118,110,0.2)] bg-mint-soft px-3.5 py-2.5 text-xs">
            <div className="min-w-0 flex-1">
              <p className="font-bold text-emerald-badge">Selected plan</p>
              <p className="truncate text-ink-secondary">
                {selectedPackage.itemName}
              </p>
            </div>
            <span className="tnum shrink-0 font-bold text-emerald-badge">
              ৳{selectedPackage.priceBdt}
            </span>
          </div>
        ) : null}

        {/* Masked WhatsApp Number Preview (ZERO real or seeded phone digits) */}
        <div className="mt-4 rounded-[18px] border border-hairline bg-canvas px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
              <Lock
                className="h-3.5 w-3.5 text-emerald-brand"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <span>Kitchen WhatsApp</span>
            </span>
            <span className="rounded-full bg-subtle px-2 py-0.5 text-[11px] font-semibold text-ink-secondary">
              Masked
            </span>
          </div>
          <p
            aria-label="Masked kitchen WhatsApp number, hidden until verified"
            className="tnum mt-1 font-display text-base font-bold tracking-wide text-ink"
          >
            {MASKED_WHATSAPP_PLACEHOLDER}
          </p>
        </div>

        {/* Primary Reveal CTA (>= 44px touch target, Vitality emerald gradient) */}
        <button
          type="button"
          onClick={handleOpenRevealPreview}
          data-testid="unlock-whatsapp-cta"
          style={{ backgroundImage: "var(--grad-vitality)" }}
          className="mt-4 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-bold text-surface transition-opacity duration-150 hover:opacity-95 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
        >
          <MessageCircle className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>Unlock WhatsApp &amp; Demo Code</span>
        </button>

        <p
          id="unlock-whatsapp-heading"
          className="mt-3 text-center bangla-safe text-xs text-ink-muted"
        >
          1-step WhatsApp verify · Includes 1-tap Copy Phone &amp; Demo Message
          fallback for Facebook browser.
        </p>

        <div className="mt-4 border-t border-hairline pt-3.5 text-xs text-ink-secondary">
          <p className="font-semibold text-ink">
            Direct order · Pay via bKash, Nagad, or COD
          </p>
          <p className="mt-0.5 bangla-safe text-ink-muted">
            Zero commission from HealthyKhai. Regular meals start from{" "}
            <span className="tnum font-semibold text-ink">
              ৳{minMealPrice}
            </span>
            .
          </p>
        </div>
      </aside>

      {/* Mobile Sticky Thumb-Zone CTA Bar (sits cleanly 8px above BottomNav with zero overlap) */}
      <div className="pointer-events-none fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 md:hidden">
        <div className="pointer-events-auto surface-glass mx-auto flex max-w-md items-center justify-between gap-3 rounded-[22px] px-3.5 py-2 shadow-[0_8px_24px_rgba(17,24,21,0.08)]">
          <div className="min-w-0">
            <p className="truncate text-[11px] font-semibold text-ink-muted">
              {highlightLabel}
            </p>
            <p className="tnum font-display text-lg font-extrabold leading-tight text-ink">
              ৳{highlightPrice}
            </p>
          </div>

          <button
            type="button"
            onClick={handleOpenRevealPreview}
            data-testid="mobile-unlock-whatsapp-cta"
            style={{ backgroundImage: "var(--grad-vitality)" }}
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-white transition-opacity duration-150 hover:opacity-95 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            <MessageCircle className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>Unlock WhatsApp</span>
          </button>
        </div>
      </div>

      {/* WhatsApp-Gated Reveal Bottom Sheet (Zero contact leakage before verified unlock) */}
      <RevealWhatsAppSheet
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        targetId={kitchenId}
        targetType="kitchen"
        targetName={kitchenName}
        areaSlug={primaryAreaSlug}
        packageInterest={
          selectedPackage
            ? `${selectedPackage.itemName} (৳${selectedPackage.priceBdt})`
            : null
        }
        demoOfferText={demoOfferText}
        highlightPriceBdt={highlightPrice}
      />
    </>
  );
}

const REPORT_REASON_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "wrong_price", label: "Wrong price or offer" },
  { value: "unreachable", label: "Kitchen unreachable" },
  { value: "hygiene_concern", label: "Hygiene or food concern" },
  { value: "misleading_menu", label: "Misleading menu info" },
  { value: "spam_or_fake", label: "Spam or fake listing" },
  { value: "other", label: "Other issue" },
];

export interface ReportKitchenButtonProps {
  readonly kitchenId: string;
  readonly kitchenName: string;
}

/**
 * Compact `"Report Kitchen"` action and inline confirmation modal (U11).
 * Submits strictly to `POST /api/kitchens/[id]/report` with zero PII leakage.
 */
export function ReportKitchenButton({
  kitchenId,
  kitchenName,
}: ReportKitchenButtonProps) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("wrong_price");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const response = await fetch(`/api/kitchens/${encodeURIComponent(kitchenId)}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason,
          details: details.trim() || undefined,
        }),
      });
      const json = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: { message?: string } }
        | null;
      if (!response.ok || !json?.ok) {
        setErrorMsg(json?.error?.message ?? "Could not submit report. Please try again.");
        return;
      }
      setSubmitted(true);
    } catch {
      setErrorMsg("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pt-2">
      {!open ? (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setSubmitted(false);
            setErrorMsg(null);
          }}
          data-testid="report-kitchen-btn"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-hairline bg-surface px-4 text-xs font-semibold text-ink-muted transition-colors hover:border-danger/40 hover:text-danger"
        >
          <span>Report kitchen issue</span>
        </button>
      ) : (
        <div className="rounded-[20px] border border-hairline bg-surface p-4">
          {submitted ? (
            <div className="space-y-2">
              <p className="text-sm font-bold text-emerald-badge">
                Thanks for reporting. Our team will review {kitchenName}.
              </p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="inline-flex min-h-[44px] items-center rounded-full border border-hairline bg-canvas px-4 text-xs font-semibold text-ink"
              >
                Close
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-ink">Report {kitchenName}</p>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="min-h-[44px] px-2 text-xs font-semibold text-ink-muted hover:text-ink"
                >
                  Cancel
                </button>
              </div>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                aria-label="Report reason"
                className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3 text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                {REPORT_REASON_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                maxLength={500}
                rows={2}
                placeholder="Optional note (what looked wrong?)"
                className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              />
              {errorMsg ? (
                <p role="alert" className="text-xs font-medium text-danger">
                  {errorMsg}
                </p>
              ) : null}
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-emerald-brand px-5 text-xs font-bold text-white transition-colors hover:bg-emerald-deep disabled:opacity-60"
              >
                {submitting ? "Sending…" : "Submit report"}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
