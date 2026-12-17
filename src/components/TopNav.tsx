/**
 * Desktop frosted-glass navigation bar for HealthyKhai (by Ojon).
 * Implements desktop header layout, official horizontal brand logo mark, and touch-target invariants from docs/01-BRANDING-DESIGN.md (§1.3, §5.2, §6).
 */
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

interface TopNavLink {
  label: string;
  href: string;
  isCta?: boolean;
}

const PRIMARY_LINKS: readonly TopNavLink[] = [
  { label: "Explore", href: "/" },
  { label: "Diet", href: "/diet" },
  { label: "Calories", href: "/calories" },
  { label: "Ojon", href: "/ojon" },
  { label: "Wallet", href: "/wallet" },
];

const KITCHEN_CTA: TopNavLink = {
  label: "List Kitchen",
  href: "/list-your-kitchen",
  isCta: true,
};

/**
 * Checks whether a desktop navigation item matches the current route.
 */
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
export function TopNav() {
  const pathname = usePathname() ?? "/";
  const ctaActive = isLinkActive(pathname, KITCHEN_CTA.href);

  return (
    <header className="surface-glass sticky top-0 z-40 hidden w-full border-x-0 border-t-0 md:flex">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-6 px-6">
        <Link
          href="/"
          translate="no"
          className="inline-flex min-h-[44px] min-w-[44px] items-center gap-2.5 rounded-full px-2 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
        >
          {/* Official HealthyKhai horizontal logo lockup (4362x930 -> ~150x32 aspect) */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/healthykhai-logo-horizontal.png"
            alt="HealthyKhai"
            width={150}
            height={32}
            className="h-8 w-auto object-contain"
          />
          <span className="rounded-full border border-[rgba(17,24,21,0.08)] bg-subtle px-2.5 py-0.5 text-xs font-semibold text-ink-secondary">
            by Ojon
          </span>
        </Link>

        <nav
          aria-label="Desktop primary navigation"
          className="flex items-center gap-2"
        >
          {PRIMARY_LINKS.map((item) => {
            const active = isLinkActive(pathname, item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                // Disable eager prefetch to avoid speculative 404 logs on downstream routes not yet implemented.
                prefetch={false}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full px-4 text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${
                  active
                    ? "border border-[rgba(15,118,110,0.16)] bg-mint-soft text-[#065F46]"
                    : "text-ink-secondary hover:bg-subtle hover:text-ink"
                }`}
              >
                {item.label}
              </Link>
            );
          })}

          <Link
            href={KITCHEN_CTA.href}
            prefetch={false}
            aria-current={ctaActive ? "page" : undefined}
            className={`ml-2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full px-4 text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${
              ctaActive
                ? "bg-emerald-deep text-surface"
                : "bg-emerald-brand text-surface hover:bg-emerald-deep"
            }`}
          >
            {KITCHEN_CTA.label}
          </Link>
        </nav>
      </div>
    </header>
  );
}
