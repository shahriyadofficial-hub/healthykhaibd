/**
 * Translucent mobile bottom navigation dock with custom SVG glyphs,
 * jelly-spring `layoutId` active pill, daily calorie ring progress, and Join/Account sheet trigger.
 */
"use client";

import { LazyMotion, domMax, m } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { LockedBadge } from "@/components/LockedBadge";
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

export interface BottomNavProps {
  readonly isSignedIn?: boolean;
  readonly isRegisterOpen?: boolean;
  readonly onOpenRegister: () => void;
  readonly streakCount?: number;
}

type NavTabId = "khujo" | "diet" | "calorie" | "ojon" | "join";

interface NavSlot {
  readonly id: NavTabId;
  readonly label: string;
  readonly href?: string;
  readonly locked?: boolean;
}

function isRouteActive(pathname: string, href: string): boolean {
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
export function BottomNav({
  isSignedIn = false,
  isRegisterOpen = false,
  onOpenRegister,
  streakCount = 0,
}: BottomNavProps) {
  const pathname = usePathname() ?? "/";
  const { targets } = useOjonProfile();
  const { progress } = useTodayCalorieProgress(targets.kcalTarget);

  const slots: readonly NavSlot[] = [
    { id: "khujo", label: "Khao", href: "/" },
    { id: "diet", label: "Diet Plan", href: "/diet", locked: true },
    { id: "calorie", label: "Calorie", href: "/calories" },
    { id: "ojon", label: "My Ojon", href: "/ojon" },
    { id: "join", label: isSignedIn ? "Account" : "Join" },
  ];

  const renderGlyph = (id: NavTabId, active: boolean) => {
    switch (id) {
      case "khujo":
        return <KhujoGlyph active={active} className="relative z-10 h-5 w-5 shrink-0" />;
      case "diet":
        return <DietGlyph active={active} className="relative z-10 h-5 w-5 shrink-0" />;
      case "calorie":
        return (
          <CalorieGlyph
            active={active}
            progress={progress}
            className="relative z-10 h-5 w-5 shrink-0"
          />
        );
      case "ojon":
        return <OjonGlyph active={active} className="relative z-10 h-5 w-5 shrink-0" />;
      case "join":
        return <JoinGlyph active={active} className="relative z-10 h-5 w-5 shrink-0" />;
    }
  };

  return (
    <LazyMotion features={domMax} strict>
      <div className="pointer-events-none fixed inset-x-3 bottom-3 z-40 pb-safe md:hidden">
        <nav
          aria-label="Mobile primary navigation"
          className="pointer-events-auto surface-glass mx-auto flex h-16 max-w-md items-center justify-between gap-1 rounded-full px-1.5 shadow-[0_8px_24px_rgba(17,24,21,0.08)]"
        >
          {slots.map((slot) => {
            const active = slot.href
              ? !isRegisterOpen && isRouteActive(pathname, slot.href)
              : isRegisterOpen;

            const innerContent = (
              <>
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

                {slot.locked ? (
                  <LockedBadge featureKey="dietPlan" variant="corner" />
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
              </>
            );

            const sharedClass = `relative flex min-h-[44px] min-w-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1.5 text-[10px] tracking-tight transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${
              active ? "text-emerald-badge" : "text-ink-secondary hover:text-ink"
            }`;

            if (!slot.href) {
              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={onOpenRegister}
                  aria-expanded={isRegisterOpen}
                  data-testid="nav-join-btn"
                  className={sharedClass}
                >
                  {innerContent}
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
                {innerContent}
              </Link>
            );
          })}
        </nav>
      </div>
    </LazyMotion>
  );
}
