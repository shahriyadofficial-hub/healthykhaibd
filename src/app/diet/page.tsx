/**
 * `/diet` is locked for the Phase 1 launch (`UPCOMING_FEATURE_FLAGS.dietPlan`).
 */
import type { Metadata } from "next";

import { LockedFeatureNotice } from "@/components/LockedFeatureNotice";
import { UPCOMING_FEATURE_METADATA } from "@/lib/feature-flags";

export const metadata: Metadata = {
  title: "Diet Plan (Coming soon)",
  robots: { index: false, follow: true },
};

export default function DietPage() {
  const meta = UPCOMING_FEATURE_METADATA.dietPlan;
  return (
    <LockedFeatureNotice
      title={meta.title}
      message={meta.lockedMessage}
      backHref="/calories"
      backLabel="Open Calorie"
    />
  );
}
