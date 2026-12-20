/**
 * Desktop frosted-glass navigation bar (`TopNav`) for HealthyKhai (by Ojon).
 * Renders the centered 5-item segmented pill (`Khujo`, `Diet Plan`, `Calorie`,
 * `My Ojon`, `Join`/`Account`) with custom SVG glyphs and notification bell.
 */
"use client";

import { LazyMotion, domMax, m } from "framer-motion";
import { Bell, Flame } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { LockedBadge } from "@/components/LockedBadge";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  CalorieGlyph,
  DietGlyph,
  JoinGlyph,
  KhujoGlyph,
  OjonGlyph,
} from "@/components/nav/NavGlyphs";
import { SPRING_SNAPPY } from "@/lib/motion";
import { useTodayCalorieProgress } from "@/modules/calories/local-log-store";
import { useOjonProfile } from "@/modules/ojon-profile/store";

export interface TopNavProps {
  readonly isSignedIn?: boolean;
  readonly isRegisterOpen?: boolean;
  readonly onOpenRegister: () => void;
  readonly onOpenNotifications: () => void;
  readonly streakCount?: number;
  readonly hasUnreadNudges?: boolean;
}

type NavTabId = "khujo" | "diet" | "calorie" | "ojon" | "join";

interface TopNavSlot {
  readonly id: NavTabId;
  readonly label: string;
  readonly href?: string;
  readonly locked?: boolean;
}

function isLinkActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return (
      pathname === "/" ||
      pathname.startsWith("/dhaka/") ||
      pathname.startsWith("/kitchen/")
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Sticky frosted desktop navigation bar (`hidden md:flex`).
 */
export function TopNav({
  isSignedIn = false,
  isRegisterOpen = false,
  onOpenRegister,
  onOpenNotifications,
  streakCount = 0,
  hasUnreadNudges = true,
}: TopNavProps) {
  const pathname = usePathname() ?? "/";
  const { targets } = useOjonProfile();
  const { progress } = useTodayCalorieProgress(targets.kcalTarget);

  const slots: readonly TopNavSlot[] = [
    { id: "khujo", label: "Khao", href: "/" },
    { id: "diet", label: "Diet Plan", href: "/diet", locked: true },
    { id: "calorie", label: "Calorie", href: "/calories" },
    { id: "ojon", label: "My Ojon", href: "/ojon" },
    { id: "join", label: isSignedIn ? "Account" : "Join" },
  ];

  const renderGlyph = (id: NavTabId, active: boolean) => {
    switch (id) {
      case "khujo":
        return <KhujoGlyph active={active} className="h-4 w-4 shrink-0" />;
      case "diet":
        return <DietGlyph active={active} className="h-4 w-4 shrink-0" />;
      case "calorie":
        return (
          <CalorieGlyph
            active={active}
            progress={progress}
            className="h-4 w-4 shrink-0"
          />
        );
      case "ojon":
        return <OjonGlyph active={active} className="h-4 w-4 shrink-0" />;
      case "join":
        return <JoinGlyph active={active} className="h-4 w-4 shrink-0" />;
    }
  };

  return (
    <LazyMotion features={domMax} strict>
      <header className="surface-glass sticky top-0 z-40 hidden w-full border-x-0 border-t-0 md:flex">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-6">
          <Link
            href="/"
            translate="no"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center gap-2 rounded-full px-2 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/healthykhai-symbol.png"
              alt=""
              width={28}
              height={28}
              className="h-7 w-7 shrink-0 object-contain"
            />
            <span className="font-display text-lg font-extrabold tracking-tight">
              <span className="text-ink">Healthy</span>
              <span className="text-emerald-badge">Khai</span>
            </span>
            <span className="rounded-full border border-hairline bg-subtle px-2.5 py-0.5 text-xs font-semibold text-ink-secondary">
              by Ojon
            </span>
          </Link>

          <nav
            aria-label="Desktop primary navigation"
            className="flex items-center gap-1 rounded-full border border-hairline bg-subtle/80 p-1"
          >
            {slots.map((slot) => {
              const active = slot.href
                ? !isRegisterOpen && isLinkActive(pathname, slot.href)
                : isRegisterOpen;

              const inner = (
                <>
                  {active ? (
                    <m.span
                      layoutId="top-nav-pill"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 rounded-full border border-[rgba(15,118,110,0.18)] bg-surface shadow-xs"
                    />
                  ) : null}
                  <span className="relative z-10 flex items-center gap-1.5">
                    {renderGlyph(slot.id, active)}
                    <span>{slot.label}</span>
                  </span>
                  {slot.locked ? (
                    <LockedBadge featureKey="dietPlan" variant="corner" className="-right-1 -top-1.5" />
                  ) : null}
                </>
              );

              const sharedClass = `relative inline-flex min-h-[38px] items-center justify-center rounded-full px-3.5 text-sm transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand ${
                active
                  ? "font-bold text-emerald-badge"
                  : "font-semibold text-ink-secondary hover:text-ink"
              }`;

              if (!slot.href) {
                return (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={onOpenRegister}
                    aria-expanded={isRegisterOpen}
                    data-testid="desktop-nav-join-btn"
                    className={sharedClass}
                  >
                    {inner}
                  </button>
                );
              }

              const linkTitle = slot.locked
                ? "Coming soon"
                : slot.id === "khujo"
                  ? "Browse Dhaka home kitchens"
                  : slot.id === "ojon"
                    ? "Weight, streaks and daily habits"
                    : undefined;
              const linkAriaLabel = slot.locked
                ? `${slot.label} (coming soon)`
                : slot.id === "khujo"
                  ? "Khao, browse Dhaka home kitchens"
                  : slot.id === "ojon"
                    ? "My Ojon, weight, streaks and daily habits"
                    : undefined;

              return (
                <Link
                  key={slot.id}
                  href={slot.href}
                  prefetch={false}
                  title={linkTitle}
                  aria-label={linkAriaLabel}
                  aria-current={active ? "page" : undefined}
                  className={sharedClass}
                >
                  {inner}
                </Link>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {streakCount > 0 ? (
              <Link
                href="/ojon"
                className="tnum inline-flex min-h-[44px] items-center gap-1 rounded-full border border-[rgba(234,88,12,0.2)] bg-apricot-soft px-3 py-1.5 text-xs font-bold text-terracotta-ink"
              >
                <Flame className="h-3.5 w-3.5 text-terracotta" aria-hidden="true" />
                <span>{streakCount}d</span>
              </Link>
            ) : null}

            <ThemeToggle />

            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label="Open insights and nudges"
              className="relative inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-hairline bg-surface text-ink transition-colors hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
            >
              <Bell className="h-4 w-4" strokeWidth={1.85} aria-hidden="true" />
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
    </LazyMotion>
  );
}
