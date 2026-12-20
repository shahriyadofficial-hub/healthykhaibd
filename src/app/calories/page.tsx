/**
 * Zero-wall public `/calories` Server Component (`revalidate = 300`).
 * Renders the interactive Deshi 85+ Food Calorie Lookup, live Apple Health `<MacroRing />`
 * synced to `useOjonProfile()`, swipeable Dhaka Health Insights, and the Phase 1
 * Direct Kitchen Order disclaimer without any login gate.
 * Implements docs/02-PRD.md (Story 5.4), docs/01-BRANDING-DESIGN.md (§5.2), and AGENTS.md (§1.1–§1.2).
 */
import { ArrowLeft, Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { CalorieTracker } from "@/modules/calories/components/CalorieTracker";
import { getDhakaDateString } from "@/modules/calories/insights-data";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Deshi Calorie Lookup & Dhaka Health Insights",
  description:
    "Search 85+ Bangladeshi foods (bhat, dal, ruti, dim, singara, dudh cha, khichuri, oats), log meals in 1 tap against your daily macro rings, and read practical Dhaka nutrition insights.",
};

export default function CaloriesPage() {
  const todayDhaka = getDhakaDateString();

  return (
    <main id="main-content" className="min-h-dvh bg-canvas">
      {/* Locked Preview ribbon — users can look around and test freely */}
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-6">
        <Link
          href="/ojon"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-hairline bg-surface px-3.5 text-xs font-bold text-ink transition-colors hover:bg-subtle"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>My Ojon Table</span>
        </Link>
        <div
          role="status"
          className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(234,88,12,0.24)] bg-apricot-soft px-3 py-1.5 text-xs font-bold text-terracotta-ink"
        >
          <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Preview Mode · Cloud sync locked for now</span>
        </div>
      </div>

      <CalorieTracker initialDate={todayDhaka} />

      <section
        aria-label="Direct Kitchen Order Policy"
        className="mx-auto w-full max-w-6xl px-4 pt-8 sm:px-6"
      >
        <DisclaimerBanner />
      </section>
    </main>
  );
}
