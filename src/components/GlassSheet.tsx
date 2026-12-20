/**
 * Soft organic drag-to-dismiss mobile bottom sheet and centered desktop modal.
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
import {
  useEffect,
  useId,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { CloseIcon } from "@/components/icons";
import { BACKDROP_FADE, EASE_OUT_APPLE, SPRING_SHEET } from "@/lib/motion";

const SHEET_PANEL_VARIANTS = {
  hidden: { opacity: 0, y: 40 },
  visible: { opacity: 1, y: 0, transition: SPRING_SHEET },
  exit: {
    opacity: 0,
    y: 34,
    transition: { duration: 0.18, ease: EASE_OUT_APPLE },
  },
};

export interface GlassSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  maxWidthClassName?: string;
}

const emptySubscribe = () => () => {};

function useIsMounted(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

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

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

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
            <m.div
              variants={BACKDROP_FADE}
              onClick={onClose}
              aria-hidden="true"
              className="fixed inset-0 bg-[#121513]/55 dark:bg-black/70"
            />

            <m.section
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              aria-describedby={description ? descriptionId : undefined}
              variants={SHEET_PANEL_VARIANTS}
              drag="y"
              dragListener={false}
              dragControls={dragControls}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.04, bottom: 0.55 }}
              dragSnapToOrigin
              onDragEnd={handleDragEnd}
              style={{ boxShadow: "var(--shadow-dock)" }}
              className={`relative z-10 flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-[var(--bg-sheet)] overscroll-contain md:rounded-[28px] ${maxWidthClassName}`}
            >
              <div
                onPointerDown={(event) => dragControls.start(event)}
                className="flex min-h-[44px] w-full shrink-0 cursor-grab touch-none items-center justify-center pt-2 active:cursor-grabbing md:hidden"
                aria-hidden="true"
              >
                <span className="h-1.5 w-11 rounded-full bg-ink/18" />
              </div>

              <div
                onPointerDown={(event) => dragControls.start(event)}
                className="flex items-start justify-between gap-4 border-b border-hairline px-5 pb-4 pt-2 md:pt-5"
              >
                <div className="min-w-0 flex-1">
                  <h2
                    id={titleId}
                    className="font-phunky text-xl font-semibold text-ink text-balance"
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
                  className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full bg-canvas text-ink-secondary transition-colors duration-150 hover:bg-subtle hover:text-ink touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                >
                  <CloseIcon size={18} />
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
