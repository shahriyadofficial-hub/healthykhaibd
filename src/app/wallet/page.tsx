/**
 * `/wallet` is locked for the Phase 1 launch (`UPCOMING_FEATURE_FLAGS.walletRewards`).
 */
import type { Metadata } from "next";

import { LockedFeatureNotice } from "@/components/LockedFeatureNotice";
import { UPCOMING_FEATURE_METADATA } from "@/lib/feature-flags";

export const metadata: Metadata = {
  title: "HealthyWallet (Coming soon)",
  robots: { index: false, follow: true },
};

export default function WalletPage() {
  const meta = UPCOMING_FEATURE_METADATA.walletRewards;
  return <LockedFeatureNotice title={meta.title} message={meta.lockedMessage} />;
}
