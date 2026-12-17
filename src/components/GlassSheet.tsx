/**
 * Reusable frosted-glass drag-to-dismiss mobile bottom sheet and centered desktop modal.
 * Implements dialog accessibility, escape dismissal, and Apple sheet physics from docs/01-BRANDING-DESIGN.md (§5.2, §6).
 */
"use client";

import {
  AnimatePresence,
  LazyMotion,
  domMax,
  m,
  useDragControls,
  type PanInfo,
} from "framer-motion";
import { X } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { BACKDROP_FADE, EASE_OUT_APPLE, SPRING_SHEET } from "@/lib/motion";

const SHEET_PANEL_VARIANTS = {
  hidden: { opacity: 0, y: 40 },
  visible: { opacity: 1, y: 0, transition: SPRING_SHEET },
  exit: {
    opacity: 0,
    y: 36,
    transition: { duration: 0.18, ease: EASE_OUT_APPLE },
  },
};

export interface GlassSheetProps {
  /** Controls whether the sheet/modal is mounted and visible. */
  isOpen: boolean;
  /** Called when the user presses Escape, taps the backdrop, clicks close, or drags past threshold. */
  onClose: () => void;
  /** Visible dialog heading linked via aria-labelledby. */
  title: string;
  /** Optional supporting copy linked via aria-describedby. */
  description?: string;
  /** Inner sheet body content. */
  children: ReactNode;
  /** Optional Tailwind max-width override for desktop presentation (defaults to max-w-lg). */
  maxWidthClassName?: string;
}

const emptySubscribe = () => () => {};

/**
 * Hydration-safe client mount detector so portals never run during SSR.
 */
function useIsMounted(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

/**
 * Frosted glass bottom sheet on mobile (`< 768px`) that adapts into a centered dialog on desktop.
 */
export function GlassSheet({
  isOpen,
  onClose,
  title,
  description,
  children,
  maxWidthClassName = "max-w-lg",
}: GlassSheetProps) {
  const isMounted = useIsMounted();
  const titleId = useId();
  const descriptionId = useId();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const dragControls = useDragControls();

  // Keep latest onClose callback in a ref so inline parent handlers never re-trigger focus steal on re-render.
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Handle Escape dismissal, body scroll lock, and accessible focus return.
  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 20);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocusRef.current?.focus();
    };
  }, [isOpen]);

  const handleDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    if (info.offset.y > 90 || info.velocity.y > 450) {
      onClose();
    }
  };

  if (!isMounted) return null;

  return createPortal(
    // Scope domMax inside the portal so drag-to-dismiss gestures function under root strict LazyMotion.
    <LazyMotion features={domMax} strict>
      <AnimatePresence>
        {isOpen ? (
          <m.div
            key="glass-sheet-overlay"
            initial="hidden"
            animate="visible"
            exit="exit"
            className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6"
          >
            {/* Tinted deep-forest scrim (never pure #000000) */}
            <m.div
              variants={BACKDROP_FADE}
              onClick={onClose}
              aria-hidden="true"
              className="fixed inset-0 bg-[rgba(17,24,21,0.38)] backdrop-blur-[4px]"
            />

            <m.section
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              aria-describedby={description ? descriptionId : undefined}
              variants={SHEET_PANEL_VARIANTS}
              drag="y"
              // Restrict drag initiation to the top handle/header so inner scrollable content remains effortless to scroll.
              dragListener={false}
              dragControls={dragControls}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.04, bottom: 0.55 }}
              dragSnapToOrigin
              onDragEnd={handleDragEnd}
              className={`relative z-10 flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-[28px] border border-[rgba(17,24,21,0.08)] bg-[rgba(255,255,255,0.92)] shadow-[0_16px_48px_rgba(17,24,21,0.12)] backdrop-blur-2xl overscroll-contain md:rounded-[28px] ${maxWidthClassName}`}
            >
              {/* Drag handle hit area (>= 44px touch target) */}
              <div
                onPointerDown={(event) => dragControls.start(event)}
                className="flex min-h-[44px] w-full shrink-0 cursor-grab touch-none items-center justify-center pt-2 active:cursor-grabbing md:hidden"
                aria-hidden="true"
              >
                <span className="h-1.5 w-11 rounded-full bg-[rgba(17,24,21,0.18)]" />
              </div>

              <div
                onPointerDown={(event) => dragControls.start(event)}
                className="flex items-start justify-between gap-4 border-b border-[rgba(17,24,21,0.08)] px-5 pb-4 pt-2 md:pt-5"
              >
                <div className="min-w-0 flex-1">
                  <h2
                    id={titleId}
                    className="font-display text-xl font-bold tracking-tight text-ink text-balance"
                  >
                    {title}
                  </h2>
                  {description ? (
                    <p
                      id={descriptionId}
                      className="mt-1 bangla-safe text-sm text-ink-secondary"
                    >
                      {description}
                    </p>
                  ) : null}
                </div>

                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={onClose}
                  aria-label="Close sheet"
                  className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-[rgba(17,24,21,0.08)] bg-subtle text-ink-secondary transition-colors duration-150 hover:bg-canvas hover:text-ink touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                >
                  <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>

              <div className="overflow-y-auto px-5 py-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] md:pb-6">
                {children}
              </div>
            </m.section>
          </m.div>
        ) : null}
      </AnimatePresence>
    </LazyMotion>,
    document.body
  );
}
