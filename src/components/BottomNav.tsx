/**
 * Translucent mobile bottom navigation dock with 3 focused tabs (`Khao`, `Adda`, `My Ojon`),
 * custom SVG glyphs, and jelly-spring `layoutId` active pill.
 * Diet Plan, Calorie Track, Wallet, and Join now live inside `My Ojon`.
 */
"use client";

import { LazyMotion, domMax, m } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  AddaGlyph,
  KhujoGlyph,
  OjonGlyph,
} from "@/components/nav/NavGlyphs";
import { SPRING_SNAPPY } from "@/lib/motion";

export interface BottomNavProps {
  readonly isSignedIn?: boolean;
  readonly isRegisterOpen?: boolean;
  readonly onOpenRegister?: () => void;
  readonly streakCount?: number;
}

type NavTabId = "khao" | "adda" | "ojon";

interface NavSlot {
  readonly id: NavTabId;
  readonly label: string;
  readonly href: string;
}

function isRouteActive(pathname: string, href: string): boolean {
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

/**
 * Floating frosted-glass bottom tab bar rendered exclusively on mobile viewports (`md:hidden`).
 */
export function BottomNav({
  isRegisterOpen = false,
  streakCount = 0,
}: BottomNavProps) {
  const pathname = usePathname() ?? "/";

  const slots: readonly NavSlot[] = [
    { id: "khao", label: "Khao", href: "/" },
    { id: "adda", label: "Adda", href: "/adda" },
    { id: "ojon", label: "My Ojon", href: "/ojon" },
  ];

  const renderGlyph = (id: NavTabId, active: boolean) => {
    switch (id) {
      case "khao":
        return <KhujoGlyph active={active} className="relative z-10 h-5 w-5 shrink-0" />;
      case "adda":
        return <AddaGlyph active={active} className="relative z-10 h-5 w-5 shrink-0" />;
      case "ojon":
        return <OjonGlyph active={active} className="relative z-10 h-5 w-5 shrink-0" />;
    }
  };

  return (
    <LazyMotion features={domMax} strict>
      <div className="pointer-events-none fixed inset-x-3 bottom-3 z-40 pb-safe md:hidden">
        <nav
          aria-label="Mobile primary navigation"
          className="pointer-events-auto surface-glass mx-auto flex h-16 max-w-sm items-center justify-between gap-1.5 rounded-full px-2 shadow-[0_8px_24px_rgba(17,24,21,0.08)]"
        >
          {slots.map((slot) => {
            const active = !isRegisterOpen && isRouteActive(pathname, slot.href);

            const linkTitle =
              slot.id === "khao"
                ? "Browse Dhaka home kitchens"
                : slot.id === "adda"
                  ? "Anonymous health adda & HealthBuddy"
                  : "Dining table: profile, diet, calories, wallet & streaks";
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
                className={`relative flex min-h-[44px] min-w-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-2 py-1.5 text-[11px] tracking-tight transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${
                  active ? "text-emerald-badge" : "text-ink-secondary hover:text-ink"
                }`}
              >
                {active ? (
                  <m.span
                    layoutId="bottom-nav-jelly"
                    transition={SPRING_SNAPPY}
                    style={{
                      backgroundImage:
                        "linear-gradient(135deg, rgba(15,118,110,0.16) 0%, rgba(16,185,129,0.22) 100%)",
                    }}
                    className="absolute inset-0 rounded-full border border-[rgba(15,118,110,0.2)]"
                  />
                ) : null}

                <m.span
                  initial={false}
                  animate={{ y: active ? -2 : 0 }}
                  transition={SPRING_SNAPPY}
                  className="relative z-10 flex items-center justify-center"
                >
                  {renderGlyph(slot.id, active)}
                  {slot.id === "ojon" && streakCount > 0 ? (
                    <span
                      aria-label={`${streakCount} day streak`}
                      className="tnum absolute -right-2.5 -top-1.5 rounded-full bg-terracotta px-1 text-[9px] font-extrabold leading-tight text-white"
                    >
                      {streakCount}
                    </span>
                  ) : null}
                </m.span>

                <span
                  className={`relative z-10 leading-none ${
                    active ? "font-bold text-emerald-badge" : "font-semibold"
                  }`}
                >
                  {slot.label}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>
    </LazyMotion>
  );
}
