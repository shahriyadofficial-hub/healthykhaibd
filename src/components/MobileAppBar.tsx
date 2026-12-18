/**
 * Mobile sticky top app bar (`MobileAppBar`) with Dhaka area selector chip,
 * streak/aura preview pill, notifications bell, and 1-line daily `InsightTicker`.
 */
"use client";

import { Bell, ChevronDown, Flame, MapPin, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { GlassSheet } from "@/components/GlassSheet";
import { ThemeToggle } from "@/components/ThemeToggle";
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
  streakCount = 0,
  auraPoints = 0,
  hasUnreadNudges = true,
}: MobileAppBarProps) {
  const { profile, setAreaSlug } = useOjonProfile();
  const [areaSheetOpen, setAreaSheetOpen] = useState(false);

  const selectedArea = DHAKA_AREAS.find((a) => a.slug === profile.areaSlug);
  const areaLabel = selectedArea ? selectedArea.nameEn : "All Dhaka";
  const insight = getDailyInsight();

  return (
    <>
      <header className="surface-glass pt-safe sticky top-0 z-30 border-x-0 border-t-0 md:hidden">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-1.5 px-3 pb-2 pt-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Link
                href="/"
                translate="no"
                aria-label="HealthyKhai Home"
                className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-2xl bg-surface/90 border border-hairline touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brand/healthykhai-symbol.png"
                  alt="HealthyKhai"
                  width={26}
                  height={26}
                  className="h-6 w-6 object-contain"
                />
              </Link>

              <button
                type="button"
                onClick={() => setAreaSheetOpen(true)}
                aria-label={`Selected area: ${areaLabel}. Change neighborhood`}
                data-testid="mobile-area-chip"
                className="inline-flex min-h-[44px] min-w-0 items-center gap-1.5 rounded-full border border-[rgba(15,118,110,0.2)] bg-mint-soft px-3 py-1.5 text-xs font-bold text-emerald-badge transition-colors hover:bg-emerald-brand hover:text-white touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="max-w-[116px] truncate">{areaLabel}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <Link
                href="/ojon"
                aria-label={`Streak ${streakCount} days and ${auraPoints} aura points`}
                className="tnum inline-flex min-h-[44px] items-center gap-1 rounded-full border border-[rgba(234,88,12,0.2)] bg-apricot-soft px-2.5 py-1 text-xs font-bold text-terracotta-ink touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                <Flame className="h-3.5 w-3.5 shrink-0 text-terracotta" aria-hidden="true" />
                <span>{streakCount}d</span>
                <span aria-hidden="true">·</span>
                <span>{auraPoints}</span>
              </Link>

              <ThemeToggle />

              <button
                type="button"
                onClick={onOpenNotifications}
                aria-label="Open insights and nudges"
                data-testid="mobile-bell-btn"
                className="relative inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-hairline bg-surface text-ink transition-colors hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                <Bell className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                {hasUnreadNudges ? (
                  <span
                    aria-hidden="true"
                    className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-terracotta ring-2 ring-surface"
                  />
                ) : null}
              </button>
            </div>
          </div>

          {/* InsightTicker: 1-tap open NotificationSheet */}
          <button
            type="button"
            onClick={onOpenNotifications}
            data-testid="insight-ticker-btn"
            className="flex min-h-[44px] w-full items-center gap-2 rounded-2xl border border-hairline bg-surface/85 px-3 py-1.5 text-left transition-colors hover:bg-surface touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
          >
            <Sparkles
              className="h-3.5 w-3.5 shrink-0 text-emerald-brand"
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink-secondary">
              <strong className="font-bold text-emerald-badge">{insight.tag}:</strong>{" "}
              {insight.swapHighlight}
            </span>
            <span className="tnum shrink-0 text-[11px] font-bold text-terracotta-ink">
              {insight.kcalImpactLabel}
            </span>
          </button>
        </div>
      </header>

      <GlassSheet
        isOpen={areaSheetOpen}
        onClose={() => setAreaSheetOpen(false)}
        title="Pick Dhaka Neighborhood"
        description="Khao dishes, kitchens, ar targets apnar area onujayi filter hobe."
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              setAreaSlug("all");
              setAreaSheetOpen(false);
            }}
            className={`flex min-h-[44px] items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left text-sm font-semibold touch-manipulation ${
              profile.areaSlug === "all"
                ? "border-emerald-brand bg-mint-soft text-[#065F46]"
                : "border-[rgba(17,24,21,0.08)] bg-canvas text-ink hover:bg-subtle"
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
                className={`flex min-h-[44px] items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left text-sm font-semibold touch-manipulation ${
                  active
                    ? "border-emerald-brand bg-mint-soft text-[#065F46]"
                    : "border-[rgba(17,24,21,0.08)] bg-canvas text-ink hover:bg-subtle"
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
