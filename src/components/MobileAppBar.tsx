/**
 * Mobile sticky top app bar (`MobileAppBar`) — clean single row.
 * Right controls in order: Theme toggle and Notification bell (opens daily insights,
 * notifications, and streaks). My Ojon lives cleanly in the bottom dock.
 */
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { GlassSheet } from "@/components/GlassSheet";
import { ThemeToggle } from "@/components/ThemeToggle";
import { BellIcon, ChevronDownIcon, PinIcon } from "@/components/icons";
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
  hasUnreadNudges = true,
}: MobileAppBarProps) {
  const pathname = usePathname() ?? "/";
  const { profile, setAreaSlug } = useOjonProfile();
  const [areaSheetOpen, setAreaSheetOpen] = useState(false);

  const routeAreaSlug = pathname.startsWith("/dhaka/")
    ? pathname.slice("/dhaka/".length).split("/")[0] ?? null
    : null;
  const effectiveAreaSlug =
    routeAreaSlug && DHAKA_AREAS.some((a) => a.slug === routeAreaSlug)
      ? routeAreaSlug
      : profile.areaSlug;
  const selectedArea = DHAKA_AREAS.find((a) => a.slug === effectiveAreaSlug);
  const areaLabel = selectedArea ? selectedArea.nameEn : "All Bangladesh";

  return (
    <>
      <header className="pt-safe sticky top-0 z-30 bg-canvas/85 backdrop-blur-md md:hidden">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-3.5 py-2.5">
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
              <span className="max-w-[104px] truncate">{areaLabel}</span>
              <ChevronDownIcon size={15} className="shrink-0" />
            </button>
          </div>

          {/* Right action order: Theme toggle → Notification bell */}
          <div className="flex shrink-0 items-center gap-1.5">
            <ThemeToggle />

            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label="Open daily insights, notifications, and streaks"
              data-testid="mobile-notifications-btn"
              className="relative inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-surface text-ink transition-colors hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
            >
              <BellIcon size={18} />
              {hasUnreadNudges ? (
                <span
                  aria-hidden="true"
                  className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-terracotta ring-2 ring-surface"
                />
              ) : null}
            </button>
          </div>
        </div>
      </header>

      <GlassSheet
        isOpen={areaSheetOpen}
        onClose={() => setAreaSheetOpen(false)}
        title="Pick Your City or Area"
        description="Explore Dhaka areas or major cities across Bangladesh."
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
            <span>All Bangladesh</span>
            <span lang="bn" className="bangla-safe text-xs text-ink-secondary">
              সারা বাংলাদেশ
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
