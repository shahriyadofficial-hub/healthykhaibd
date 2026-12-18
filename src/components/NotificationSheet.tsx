/**
 * Notification & Daily Insight bottom sheet (`NotificationSheet`).
 * Displays today's deterministic Dhaka health insight plus habit nudges (populated in T-30).
 */
"use client";

import { ArrowRight, Flame, Sparkles } from "lucide-react";
import Link from "next/link";

import { GlassSheet } from "@/components/GlassSheet";
import { getDailyInsight } from "@/modules/calories/insights-data";

export interface NotificationSheetProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
}

export function NotificationSheet({ isOpen, onClose }: NotificationSheetProps) {
  const insight = getDailyInsight();

  return (
    <GlassSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Daily Insight & Nudges"
      description="No cap Dhaka nutrition truths — zero body-shaming, pure habit wins."
    >
      <div className="space-y-4">
        <article className="rounded-[22px] border border-[rgba(15,118,110,0.18)] bg-mint-soft/55 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-[11px] font-bold text-[#065F46]">
              <Sparkles className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
              <span>{insight.tag}</span>
            </span>
            <span className="tnum rounded-full bg-apricot-soft px-2.5 py-1 text-[11px] font-bold text-[#9A3412]">
              {insight.kcalImpactLabel}
            </span>
          </div>

          <h3 lang="bn" className="mt-3 bangla-safe font-display text-base font-bold text-ink">
            {insight.titleBn}
          </h3>
          <p className="mt-2 bangla-safe text-sm leading-relaxed text-ink-secondary">
            {insight.bodyBn}
          </p>

          <p className="mt-3 rounded-xl border border-[rgba(15,118,110,0.14)] bg-surface px-3 py-2 text-xs font-semibold text-[#065F46]">
            {insight.swapHighlight}
          </p>

          <Link
            href="/calories"
            onClick={onClose}
            className="mt-3 inline-flex min-h-[44px] items-center gap-1.5 text-xs font-bold text-emerald-brand hover:underline"
          >
            <span>Log today&rsquo;s meals on Calorie</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </article>

        <div className="rounded-[20px] border border-dashed border-[rgba(17,24,21,0.14)] bg-canvas p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-ink">
            <Flame className="h-4 w-4 text-terracotta" aria-hidden="true" />
            <span>Habit Nudges &amp; Streaks</span>
          </div>
          <p className="mt-1 bangla-safe text-xs text-ink-secondary">
            Keep logging meals and protein hits on Calorie — personalized habit nudges ar aura alerts eikhane lock in hobe.
          </p>
        </div>
      </div>
    </GlassSheet>
  );
}
