/**
 * Upcoming Phase 2 Custom-Date Weekly & Monthly Subscriptions Preview route (`/subscriptions`).
 * Renders the interactive date-customizer preview while directing Phase 1 buyers to
 * order First-Time Demo boxes directly via WhatsApp (`AGENTS.md` §1.1, §1.3).
 */
import type { Metadata } from "next";

import { LockedSubscriptionPreview } from "@/modules/_future_stubs/subscriptions/components/LockedSubscriptionPreview";

export const metadata: Metadata = {
  title: "Weekly & Monthly Custom Subscriptions (Upcoming · Phase 2)",
  description:
    "Phase 2 preview of HealthyKhai's weekly and monthly meal subscriptions with custom delivery weekdays and 1-tap skip dates.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function SubscriptionsPreviewPage() {
  return <LockedSubscriptionPreview />;
}
