/**
 * Notification & Daily Insight bottom sheet (`NotificationSheet`).
 * Displays today's deterministic Dhaka health insight plus live habit nudges (`brutal`,
 * `helpful`, `hype`) from `src/modules/calories/nudges.ts`.
 */
"use client";

import { ArrowRight, Flame, Sparkles, Zap } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

import { GlassSheet } from "@/components/GlassSheet";
import { getDailyInsight, getDhakaDateString } from "@/modules/calories/insights-data";
import { useTodayCalorieProgress } from "@/modules/calories/local-log-store";
import { buildNudges, type NudgeTone } from "@/modules/calories/nudges";
import { useOjonProfile } from "@/modules/ojon-profile/store";
import { useOjonStreaks } from "@/modules/ojon-profile/streak-store";

export interface NotificationSheetProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
}

const TONE_BADGE: Record<NudgeTone, { label: string; className: string }> = {
  brutal: {
    label: "Reality Check",
    className: "border-[rgba(234,88,12,0.24)] bg-apricot-soft text-[#9A3412]",
  },
  helpful: {
    label: "Smart Move",
    className: "border-[rgba(15,118,110,0.2)] bg-mint-soft text-[#065F46]",
  },
  hype: {
    label: "Aura W",
    className: "border-[rgba(16,185,129,0.24)] bg-mint-soft text-[#065F46]",
  },
};

export function NotificationSheet({ isOpen, onClose }: NotificationSheetProps) {
  const { profile, targets } = useOjonProfile();
  const { streaks, auraPoints, topStreak, markSeen } = useOjonStreaks();
  const { kcalLogged, proteinG } = useTodayCalorieProgress(targets.kcalTarget);

  const todayDhaka = getDhakaDateString();
  const insight = getDailyInsight(todayDhaka);

  useEffect(() => {
    if (isOpen) {
      markSeen();
    }
  }, [isOpen, markSeen]);

  const nudges = buildNudges({
    dateDhaka: todayDhaka,
    streaks,
    todayTotals: { kcal: kcalLogged, proteinG },
    targets,
    profile,
  });

  return (
    <GlassSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Daily Insight & Nudges"
      description="No cap Dhaka nutrition truths — brutal on habits, kind to people."
    >
      <div className="space-y-4">
        {/* Top Aura + Streak summary bar */}
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-[rgba(17,24,21,0.08)] bg-canvas px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-ink">
            <Flame className="h-4 w-4 text-terracotta" aria-hidden="true" />
            <span className="tnum">{topStreak}d top streak</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#065F46]">
            <Zap className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
            <span className="tnum">{auraPoints} Aura</span>
          </div>
        </div>

        {/* Pinned Daily Insight */}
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
        </article>

        {/* Brutal / Helpful / Hype Habit Nudges */}
        <div className="space-y-2.5">
          {nudges.map((nudge) => {
            const badge = TONE_BADGE[nudge.tone];
            return (
              <Link
                key={nudge.id}
                href={nudge.href}
                onClick={onClose}
                data-testid={`nudge-card-${nudge.id}`}
                className="block rounded-[20px] border border-[rgba(17,24,21,0.08)] bg-surface p-3.5 transition-colors hover:border-emerald-brand/30"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-display text-sm font-bold text-ink">
                    {nudge.title}
                  </h4>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                </div>
                <p className="mt-1.5 bangla-safe text-xs leading-relaxed text-ink-secondary">
                  {nudge.body}
                </p>
                <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-brand">
                  <span>Lock in</span>
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </GlassSheet>
  );
}
