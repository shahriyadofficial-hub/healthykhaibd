/**
 * Compact, collapsible Fit Guide corner companion for non-discovery routes.
 * Uses opaque warm surface styling, zero frosted blur, and clean punctuation.
 */
"use client";

import { AnimatePresence, m } from "framer-motion";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useCallback, useSyncExternalStore } from "react";

import { CloseIcon } from "@/components/icons";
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
    tip: "Tap any bowl on your table to peek inside or update your profile",
  },
  {
    prefix: "/adda",
    routeKey: "adda",
    tip: "No login, no history, just warm Dhaka health adda",
  },
  {
    prefix: "/calories",
    routeKey: "calories",
    tip: "Preview mode: one honest meal log beats a perfect plan",
  },
  {
    prefix: "/diet",
    routeKey: "diet",
    tip: "Preview mode: a taste of how your Deshi diet plan will look soon",
  },
  {
    prefix: "/wallet",
    routeKey: "wallet",
    tip: "Still cooking this bowl. Reviews and rewards unlock soon",
  },
  {
    prefix: "/list-your-kitchen",
    routeKey: "list-your-kitchen",
    tip: "Real homemade food wins hearts. Keep the menu simple",
  },
  {
    prefix: "/offline",
    routeKey: "offline",
    tip: "Looks like the internet took a chai break. Try again in a sec",
  },
];

function isBlockedRoute(pathname: string): boolean {
  if (pathname === "/" || pathname === "") return true;
  if (pathname === "/dhaka" || pathname.startsWith("/dhaka/")) return true;
  if (pathname === "/kitchen" || pathname.startsWith("/kitchen/")) return true;
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return true;
  return false;
}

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

export function FitGuide() {
  const pathname = usePathname();
  const config = getFitGuideTip(pathname);
  const storageKey = config ? `${DISMISS_KEY_PREFIX}${config.routeKey}` : null;

  const isClient = useSyncExternalStore(
    subscribeStorage,
    () => true,
    () => false
  );

  const isDismissed = useSyncExternalStore(
    subscribeStorage,
    () => readDismissed(storageKey),
    () => false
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

  if (!config || !isClient) {
    return null;
  }

  return (
    <aside
      aria-label="Fit Guide"
      data-testid="fit-guide"
      className="pointer-events-none fixed right-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 flex items-end justify-end md:right-6 md:bottom-6"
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
            initial={{ opacity: 0, scale: 0.92, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 6 }}
            transition={SPRING_SNAPPY}
            className="pointer-events-auto relative flex h-12 w-12 items-center justify-center overflow-hidden rounded-[12px] border border-hairline bg-surface transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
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
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: 0.2, ease: EASE_OUT_APPLE }}
            className="pointer-events-auto flex max-w-[min(19.5rem,calc(100vw-1.5rem))] items-center gap-2.5 rounded-[14px] border border-hairline bg-surface py-2 pl-2 pr-1"
          >
            <div className="h-11 w-11 shrink-0 overflow-hidden rounded-[10px] border border-hairline bg-canvas">
              <Image
                src="/images/guide/fit-guide.webp"
                alt="Fit Guide mascot"
                width={44}
                height={44}
                className="h-full w-full object-cover"
              />
            </div>

            <div className="min-w-0 flex-1 py-0.5">
              <p className="font-display text-xs font-semibold text-emerald-badge">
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
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] text-ink-muted transition-colors hover:bg-subtle hover:text-ink active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
            >
              <CloseIcon size={16} />
            </button>
          </m.div>
        )}
      </AnimatePresence>
    </aside>
  );
}
