/**
 * Mobile sticky top app bar (`MobileAppBar`) with soft borderless capsule controls,
 * Dhaka area selector sheet, theme toggle, and 1-line daily swap ticker.
 */
"use client";

import Link from "next/link";
import { useState } from "react";

import { GlassSheet } from "@/components/GlassSheet";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ChevronDownIcon, PinIcon } from "@/components/icons";
import { getDailyInsight } from "@/modules/calories/insights-data";
import { DHAKA_AREAS } from "@/modules/ojon-profile/calculations";
import { useOjonProfile } from "@/modules/ojon-profile/store";

export interface MobileAppBarProps {
  readonly onOpenNotifications: () => void;
  readonly streakCount?: number;
  readonly auraPoints?: number;
  readonly hasUnreadNudges?: boolean;
}

export function MobileAppBar({
  onOpenNotifications,
}: MobileAppBarProps) {
  const { profile, setAreaSlug } = useOjonProfile();
  const [areaSheetOpen, setAreaSheetOpen] = useState(false);

  const selectedArea = DHAKA_AREAS.find((a) => a.slug === profile.areaSlug);
  const areaLabel = selectedArea ? selectedArea.nameEn : "All Dhaka";
  const insight = getDailyInsight();

  return (
    <>
      <header className="pt-safe sticky top-0 z-30 bg-canvas/95 md:hidden">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-3.5 pb-2 pt-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Link
                href="/"
                translate="no"
                aria-label="HealthyKhai Home"
                className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full bg-surface touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brand/healthykhai-symbol.png"
                  alt="HealthyKhai"
                  width={24}
                  height={24}
                  className="h-6 w-6 object-contain"
                />
              </Link>

              <button
                type="button"
                onClick={() => setAreaSheetOpen(true)}
                aria-label={`Selected area: ${areaLabel}. Change neighborhood`}
                data-testid="mobile-area-chip"
                className="inline-flex min-h-[44px] min-w-0 items-center gap-1.5 rounded-full bg-mint-soft px-3.5 py-1.5 text-xs font-semibold text-emerald-badge transition-colors hover:bg-emerald-brand hover:text-white touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                <PinIcon size={15} className="shrink-0" />
                <span className="max-w-[118px] truncate">{areaLabel}</span>
                <ChevronDownIcon size={15} className="shrink-0" />
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <ThemeToggle />

              <Link
                href="/ojon"
                aria-label="Open My Ojon profile and habits"
                className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-emerald-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                My Ojon
              </Link>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenNotifications}
            data-testid="insight-ticker-btn"
            className="flex min-h-[42px] w-full items-center gap-2 rounded-full bg-surface px-3.5 py-1.5 text-left transition-colors hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full bg-emerald-brand"
            />
            <span className="min-w-0 flex-1 truncate text-xs font-normal text-ink-secondary">
              <strong className="font-semibold text-emerald-badge">
                {insight.tag}:
              </strong>{" "}
              {insight.swapHighlight}
            </span>
            <span className="tnum shrink-0 text-[11px] font-semibold text-terracotta-ink">
              {insight.kcalImpactLabel}
            </span>
          </button>
        </div>
      </header>

      <GlassSheet
        isOpen={areaSheetOpen}
        onClose={() => setAreaSheetOpen(false)}
        title="Pick Dhaka Neighborhood"
        description="Kitchens and meals filter automatically to your selected area."
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              setAreaSlug("all");
              setAreaSheetOpen(false);
            }}
            className={`flex min-h-[44px] items-center justify-between rounded-full px-4 py-2.5 text-left text-sm font-medium transition-colors touch-manipulation ${
              profile.areaSlug === "all"
                ? "bg-mint-soft text-emerald-badge"
                : "bg-canvas text-ink hover:bg-subtle"
            }`}
          >
            <span>All Dhaka</span>
            <span lang="bn" className="bangla-safe text-xs text-ink-secondary">
              সারা ঢাকা
            </span>
          </button>
          {DHAKA_AREAS.map((area) => {
            const active = profile.areaSlug === area.slug;
            return (
              <button
                key={area.slug}
                type="button"
                onClick={() => {
                  setAreaSlug(area.slug);
                  setAreaSheetOpen(false);
                }}
                className={`flex min-h-[44px] items-center justify-between rounded-full px-4 py-2.5 text-left text-sm font-medium transition-colors touch-manipulation ${
                  active
                    ? "bg-mint-soft text-emerald-badge"
                    : "bg-canvas text-ink hover:bg-subtle"
                }`}
              >
                <span>{area.nameEn}</span>
                <span lang="bn" className="bangla-safe text-xs text-ink-secondary">
                  {area.nameBn}
                </span>
              </button>
            );
          })}
        </div>
      </GlassSheet>
    </>
  );
}
