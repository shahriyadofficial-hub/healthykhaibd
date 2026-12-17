/**
 * Zero-wall public `/calories` Server Component (`revalidate = 300`).
 * Renders the interactive Deshi 85+ Food Calorie Lookup, live Apple Health `<MacroRing />`
 * synced to `useOjonProfile()`, swipeable Dhaka Health Insights, and the Phase 1
 * Direct Kitchen Order disclaimer without any login gate.
 * Implements docs/02-PRD.md (Story 5.4), docs/01-BRANDING-DESIGN.md (§5.2), and AGENTS.md (§1.1–§1.2).
 */
import type { Metadata } from "next";

import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { CalorieTracker } from "@/modules/calories/components/CalorieTracker";
import { getDhakaDateString } from "@/modules/calories/insights-data";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Deshi Calorie Lookup & Dhaka Health Insights",
  description:
    "Search 85+ Bangladeshi foods (bhat, dal, ruti, dim, singara, dudh cha, khichuri, oats), log meals in 1 tap against your Apple Health macro rings, and read practical Dhaka nutrition insights.",
};

export default function CaloriesPage() {
  const todayDhaka = getDhakaDateString();

  return (
    <main id="main-content" className="min-h-dvh bg-canvas">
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
