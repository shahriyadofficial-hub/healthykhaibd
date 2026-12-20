/**
 * Compact, collapsible Fit Guide corner companion for non-discovery routes.
 * Implements docs/MVP-EVOLUTION-PLAN.md §2.D using the matte-ceramic bowl mascot
 * with strict route gating so discovery (/, /dhaka/*, /kitchen/*) and /admin* stay uncluttered.
 */
"use client";

import { AnimatePresence, m } from "framer-motion";
import { X } from "lucide-react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useCallback, useSyncExternalStore } from "react";

import { EASE_OUT_APPLE, SPRING_SNAPPY } from "@/lib/motion";

export interface FitGuideConfig {
  readonly routeKey: string;
  readonly tip: string;
}

const DISMISS_KEY_PREFIX = "hk_fit_guide_dismissed:";
const DISMISS_CHANGE_EVENT = "hk-fit-guide-change";

const ROUTE_TIPS: ReadonlyArray<{
  readonly prefix: string;
  readonly routeKey: string;
  readonly tip: string;
}> = [
  {
    prefix: "/ojon",
    routeKey: "ojon",
    tip: "Tap any bowl on your table to peek inside or update your profile!",
  },
  {
    prefix: "/adda",
    routeKey: "adda",
    tip: "No login, no history — just warm Dhaka health adda. Answer a couple questions to match!",
  },
  {
    prefix: "/calories",
    routeKey: "calories",
    tip: "Preview mode! Look around — one honest meal log beats a perfect plan.",
  },
  {
    prefix: "/diet",
    routeKey: "diet",
    tip: "Preview mode! Here's a taste of how your Deshi diet plan will look soon.",
  },
  {
    prefix: "/wallet",
    routeKey: "wallet",
    tip: "Still cooking this bowl! Reviews and rewards unlock soon.",
  },
  {
    prefix: "/list-your-kitchen",
    routeKey: "list-your-kitchen",
    tip: "Real homemade food wins hearts. Keep the menu simple.",
  },
  {
    prefix: "/offline",
    routeKey: "offline",
    tip: "Looks like the internet took a chai break. Try again in a sec.",
  },
];

function isBlockedRoute(pathname: string): boolean {
  if (pathname === "/" || pathname === "") return true;
  if (pathname === "/dhaka" || pathname.startsWith("/dhaka/")) return true;
  if (pathname === "/kitchen" || pathname.startsWith("/kitchen/")) return true;
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return true;
  return false;
}

/**
 * Resolves the Fit Guide tip config for an allowed non-discovery route.
 * Returns `null` on discovery pages (`/`, `/dhaka/*`, `/kitchen/*`), `/admin*`,
 * and any route outside the explicit allowlist.
 */
export function getFitGuideTip(pathname: string | null | undefined): FitGuideConfig | null {
  if (!pathname) return null;
  const normalized = pathname.endsWith("/") && pathname.length > 1
    ? pathname.slice(0, -1)
    : pathname;

  if (isBlockedRoute(normalized)) return null;

  for (const entry of ROUTE_TIPS) {
    if (normalized === entry.prefix || normalized.startsWith(`${entry.prefix}/`)) {
      return { routeKey: entry.routeKey, tip: entry.tip };
    }
  }

  return null;
}

/**
 * Convenience predicate for shell chrome route gating.
 */
export function isFitGuideRoute(pathname: string | null | undefined): boolean {
  return getFitGuideTip(pathname) !== null;
}

function subscribeStorage(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => callback();
  window.addEventListener("storage", handler);
  window.addEventListener(DISMISS_CHANGE_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(DISMISS_CHANGE_EVENT, handler);
  };
}

function readDismissed(storageKey: string | null): boolean {
  if (!storageKey || typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(storageKey) === "1";
  } catch {
    return false;
  }
}

function writeDismissed(storageKey: string, dismissed: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (dismissed) {
      window.localStorage.setItem(storageKey, "1");
    } else {
      window.localStorage.removeItem(storageKey);
    }
    window.dispatchEvent(new Event(DISMISS_CHANGE_EVENT));
  } catch {
    // Ignore storage quota or private-mode access errors.
  }
}

/**
 * Floating corner Fit Guide mascot with a collapsible, per-route persistent tip bubble.
 * Performs a defensive route check internally even when gated by `AppShellChrome`.
 */
export function FitGuide() {
  const pathname = usePathname();
  const config = getFitGuideTip(pathname);
  const storageKey = config ? `${DISMISS_KEY_PREFIX}${config.routeKey}` : null;

  const isClient = useSyncExternalStore(
    subscribeStorage,
    () => true,
    () => false,
  );

  const isDismissed = useSyncExternalStore(
    subscribeStorage,
    () => readDismissed(storageKey),
    () => false,
  );

  const handleDismiss = useCallback(() => {
    if (storageKey) {
      writeDismissed(storageKey, true);
    }
  }, [storageKey]);

  const handleExpand = useCallback(() => {
    if (storageKey) {
      writeDismissed(storageKey, false);
    }
  }, [storageKey]);

  // Defensive gate: never render on discovery/admin routes or before client hydration.
  if (!config || !isClient) {
    return null;
  }

  return (
    <aside
      aria-label="Fit Guide"
      data-testid="fit-guide"
      className="pointer-events-none fixed right-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 flex items-end justify-end md:right-6 md:bottom-6"
    >
      <AnimatePresence mode="wait" initial={false}>
        {isDismissed ? (
          <m.button
            key={`collapsed-${config.routeKey}`}
            type="button"
            onClick={handleExpand}
            aria-label="Show Fit Guide tip"
            aria-expanded={false}
            data-testid="fit-guide-toggle"
            initial={{ opacity: 0, scale: 0.88, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.88, y: 8 }}
            transition={SPRING_SNAPPY}
            className="pointer-events-auto relative flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border border-hairline bg-surface/95 shadow-[0_8px_24px_rgba(17,24,21,0.12)] backdrop-blur-md transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
          >
            <Image
              src="/images/guide/fit-guide.webp"
              alt="Fit Guide mascot"
              width={48}
              height={48}
              className="h-full w-full object-cover"
            />
          </m.button>
        ) : (
          <m.div
            key={`expanded-${config.routeKey}`}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 10 }}
            transition={{ duration: 0.24, ease: EASE_OUT_APPLE }}
            className="pointer-events-auto flex max-w-[min(19.5rem,calc(100vw-1.5rem))] items-center gap-2.5 rounded-2xl border border-hairline bg-surface/95 py-2 pl-2 pr-1 shadow-[0_12px_32px_rgba(17,24,21,0.14)] backdrop-blur-md"
          >
            <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-hairline bg-[#FAF9F6]">
              <Image
                src="/images/guide/fit-guide.webp"
                alt="Fit Guide mascot"
                width={44}
                height={44}
                className="h-full w-full object-cover"
              />
            </div>

            <div className="min-w-0 flex-1 py-0.5">
              <p className="text-[11px] font-semibold tracking-wide text-emerald-badge">
                Fit Guide
              </p>
              <p className="mt-0.5 text-[12.5px] leading-snug text-ink">
                {config.tip}
              </p>
            </div>

            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss Fit Guide tip"
              aria-expanded={true}
              data-testid="fit-guide-dismiss"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-subtle hover:text-ink active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </m.div>
        )}
      </AnimatePresence>
    </aside>
  );
}
