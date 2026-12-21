/**
 * Prompt-style trigger bar (`AskOjonBar`) mounted on `Khao` (`/`) and `/calories`.
 * Rotates real Dhaka prompt examples and opens `AskOjonSheet` in 1 tap.
 */
"use client";

import { Sprout } from "lucide-react";
import { useEffect, useState } from "react";

import { DHAKA_AREAS } from "@/modules/ojon-profile/calculations";
import { AskOjonSheet } from "@/modules/ojon-profile/components/AskOjonSheet";
import { useOjonProfile } from "@/modules/ojon-profile/store";

const ROTATING_EXAMPLES = [
  "Ask Gullu: high protein lunch under ৳200 in Mirpur…",
  "Ask Gullu: calories in 2 atta ruti + dim bhaji…",
  "Ask Gullu: low oil fish plate in Dhanmondi…",
  "Ask Gullu: protein in bhuna khichuri + 2 dim…",
] as const;

export interface AskOjonBarProps {
  readonly compact?: boolean;
}

export function AskOjonBar({ compact = false }: AskOjonBarProps) {
  const { profile } = useOjonProfile();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [exampleIdx, setExampleIdx] = useState(0);

  const activeAreaLabel =
    profile.areaSlug !== "all"
      ? DHAKA_AREAS.find((a) => a.slug === profile.areaSlug)?.nameEn ?? null
      : null;

  useEffect(() => {
    const timer = window.setInterval(() => {
      setExampleIdx((prev) => (prev + 1) % ROTATING_EXAMPLES.length);
    }, 3800);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setSheetOpen(true)}
        data-testid="ask-ojon-bar-btn"
        className={`group flex min-h-[48px] w-full items-center justify-between gap-3 rounded-full border border-[rgba(15,118,110,0.22)] bg-surface px-4 text-left shadow-[0_4px_14px_rgba(17,24,21,0.04)] transition-colors hover:border-emerald-brand hover:bg-mint-soft/35 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand ${
          compact ? "py-2" : "py-2.5"
        }`}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-mint-soft text-emerald-badge">
            <Sprout className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          </span>
          <span className="truncate text-xs font-medium text-ink-secondary sm:text-sm">
            {activeAreaLabel
              ? `Ask Gullu (${activeAreaLabel}): lunch under ৳200 or calories…`
              : ROTATING_EXAMPLES[exampleIdx]}
          </span>
        </span>
        <span className="shrink-0 rounded-full bg-emerald-brand px-3 py-1 text-xs font-bold text-white transition-colors group-hover:bg-emerald-deep">
          Ask
        </span>
      </button>

      <AskOjonSheet isOpen={sheetOpen} onClose={() => setSheetOpen(false)} />
    </>
  );
}
