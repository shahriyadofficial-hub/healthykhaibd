/**
 * Translucent iOS-style mobile bottom navigation dock with Framer Motion layoutId active pill.
 * Implements mobile navigation & touch-target invariants from docs/01-BRANDING-DESIGN.md (§5.2, §6).
 */
"use client";

import { LazyMotion, domMax, m } from "framer-motion";
import { Compass, Flame, Scale, Utensils, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { SPRING_SNAPPY } from "@/lib/motion";

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

const NAV_ITEMS: readonly NavItem[] = [
  { label: "Explore", href: "/", icon: Compass },
  { label: "Diet", href: "/diet", icon: Utensils },
  { label: "Calories", href: "/calories", icon: Flame },
  { label: "Ojon", href: "/ojon", icon: Scale },
  { label: "Wallet", href: "/wallet", icon: Wallet },
];

/**
 * Determines whether a bottom-nav tab corresponds to the active Next.js route.
 * Treats `/dhaka/*` and `/kitchen/*` discovery routes as part of the Explore tab.
 */
function isTabActive(pathname: string, href: string): boolean {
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
 * Floating frosted-glass bottom tab bar rendered exclusively on mobile viewports (`md:hidden`).
 */
export function BottomNav() {
  const pathname = usePathname() ?? "/";

  return (
    // Root MotionProvider loads domAnimation for lightweight pages; scope domMax here so layoutId works under strict mode.
    <LazyMotion features={domMax} strict>
      <div className="pointer-events-none fixed inset-x-3 bottom-3 z-40 pb-[env(safe-area-inset-bottom)] md:hidden">
        <nav
          aria-label="Mobile primary navigation"
          className="pointer-events-auto surface-glass mx-auto flex h-16 max-w-md items-center justify-between gap-2 rounded-full px-2 shadow-[0_6px_20px_rgba(17,24,21,0.06)]"
        >
          {NAV_ITEMS.map((item) => {
            const active = isTabActive(pathname, item.href);
            const Icon = item.icon;

            return (
              <Link
                key={item.href}
                href={item.href}
                // Disable eager prefetch to conserve Dhaka 4G data and avoid 404 prefetch logs before downstream tabs ship.
                prefetch={false}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-[44px] min-w-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1.5 text-[11px] font-semibold tracking-tight transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${
                  active
                    ? "text-emerald-brand"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                {active ? (
                  <m.span
                    layoutId="active-nav-pill"
                    transition={SPRING_SNAPPY}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full border border-[rgba(15,118,110,0.16)] bg-mint-soft"
                  />
                ) : null}
                <Icon
                  className="relative z-10 h-5 w-5 shrink-0"
                  strokeWidth={active ? 2 : 1.75}
                  aria-hidden="true"
                />
                <span className="relative z-10 leading-none">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </LazyMotion>
  );
}
