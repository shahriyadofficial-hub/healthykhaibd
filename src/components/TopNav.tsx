/**
 * Desktop opaque navigation bar (`TopNav`) for HealthyKhai (by Ojon).
 * Uses warm toasted-parchment / cast-iron surface separation with crisp hairline edges
 * (no frosted glass blur blocks), Bricolage Grotesque playful wordmark, and custom SVG icons.
 */
"use client";

import { LazyMotion, domMax, m } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { ThemeToggle } from "@/components/ThemeToggle";
import { BellIcon, FlameIcon } from "@/components/icons";
import {
  AddaGlyph,
  KhujoGlyph,
  OjonGlyph,
} from "@/components/nav/NavGlyphs";
import { SPRING_SNAPPY } from "@/lib/motion";

export interface TopNavProps {
  readonly isSignedIn?: boolean;
  readonly isRegisterOpen?: boolean;
  readonly onOpenRegister?: () => void;
  readonly onOpenNotifications: () => void;
  readonly streakCount?: number;
  readonly hasUnreadNudges?: boolean;
}

type NavTabId = "khao" | "adda" | "ojon";

interface TopNavSlot {
  readonly id: NavTabId;
  readonly label: string;
  readonly href: string;
}

function isLinkActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return (
      pathname === "/" ||
      pathname.startsWith("/dhaka/") ||
      pathname.startsWith("/kitchen/")
    );
  }
  if (href === "/ojon") {
    return (
      pathname === "/ojon" ||
      pathname.startsWith("/ojon/") ||
      pathname === "/diet" ||
      pathname.startsWith("/diet/") ||
      pathname === "/calories" ||
      pathname.startsWith("/calories/") ||
      pathname === "/wallet" ||
      pathname.startsWith("/wallet/")
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function TopNav({
  isRegisterOpen = false,
  onOpenNotifications,
  streakCount = 0,
  hasUnreadNudges = true,
}: TopNavProps) {
  const pathname = usePathname() ?? "/";

  const slots: readonly TopNavSlot[] = [
    { id: "khao", label: "Khao", href: "/" },
    { id: "adda", label: "Adda", href: "/adda" },
    { id: "ojon", label: "My Ojon", href: "/ojon" },
  ];

  const renderGlyph = (id: NavTabId, active: boolean) => {
    switch (id) {
      case "khao":
        return <KhujoGlyph active={active} className="h-4 w-4 shrink-0" />;
      case "adda":
        return <AddaGlyph active={active} className="h-4 w-4 shrink-0" />;
      case "ojon":
        return <OjonGlyph active={active} className="h-4 w-4 shrink-0" />;
    }
  };

  return (
    <LazyMotion features={domMax} strict>
      <header className="sticky top-0 z-40 hidden w-full border-b border-hairline bg-surface md:flex">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-6">
          <Link
            href="/"
            translate="no"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center gap-2.5 rounded-[10px] px-1.5 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/healthykhai-symbol.png"
              alt=""
              width={28}
              height={28}
              className="h-7 w-7 shrink-0 object-contain"
            />
            <span className="font-phunky text-[21px] font-bold leading-none">
              <span className="text-ink">Healthy</span>
              <span className="text-emerald-badge">Khai</span>
            </span>
            <span className="rounded-[6px] border border-hairline bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink-secondary">
              by Ojon
            </span>
          </Link>

          <nav
            aria-label="Desktop primary navigation"
            className="flex items-center gap-1 rounded-[12px] border border-hairline bg-canvas p-1"
          >
            {slots.map((slot) => {
              const active = !isRegisterOpen && isLinkActive(pathname, slot.href);

              const linkTitle =
                slot.id === "khao"
                  ? "Browse Dhaka home kitchens"
                  : slot.id === "adda"
                    ? "Anonymous health adda and HealthBuddy"
                    : "Dining table: profile, diet, calories, wallet and streaks";
              const linkAriaLabel =
                slot.id === "khao"
                  ? "Khao, browse Dhaka home kitchens"
                  : slot.id === "adda"
                    ? "Adda, chat with health-minded strangers"
                    : "My Ojon, profile, diet plan, calorie track, wallet and streaks";

              return (
                <Link
                  key={slot.id}
                  href={slot.href}
                  prefetch={false}
                  title={linkTitle}
                  aria-label={linkAriaLabel}
                  aria-current={active ? "page" : undefined}
                  className={`relative inline-flex min-h-[38px] items-center justify-center rounded-[8px] px-4 text-sm transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand ${
                    active
                      ? "font-semibold text-emerald-badge"
                      : "font-medium text-ink-secondary hover:text-ink"
                  }`}
                >
                  {active ? (
                    <m.span
                      layoutId="top-nav-pill"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 rounded-[8px] border border-hairline bg-surface"
                    />
                  ) : null}
                  <span className="relative z-10 flex items-center gap-2">
                    {renderGlyph(slot.id, active)}
                    <span>{slot.label}</span>
                  </span>
                </Link>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {streakCount > 0 ? (
              <Link
                href="/ojon"
                className="tnum inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-hairline bg-apricot-soft px-3 py-1.5 text-xs font-semibold text-terracotta-ink"
              >
                <FlameIcon size={15} className="text-terracotta" />
                <span>{streakCount}d</span>
              </Link>
            ) : null}

            <ThemeToggle />

            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label="Open insights and nudges"
              className="relative inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] border border-hairline bg-canvas text-ink transition-colors hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
            >
              <BellIcon size={18} />
              {hasUnreadNudges ? (
                <span
                  aria-hidden="true"
                  className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-terracotta ring-2 ring-canvas"
                />
              ) : null}
            </button>
          </div>
        </div>
      </header>
    </LazyMotion>
  );
}
