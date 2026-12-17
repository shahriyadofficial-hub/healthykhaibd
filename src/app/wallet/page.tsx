/**
 * Publicly visitable `/wallet` route for HealthyWallet balances, Partner Kitchen
 * Vouchers (`৳20–৳50`), and atomic bKash/Nagad withdrawals (`>= ৳100`).
 *
 * Server Component resolving the current `hk_session` user (or rendering the
 * inline WhatsApp sign-in gate for guests with zero dead ends) alongside strictly
 * public kitchen options (`PublicKitchenDTO` — zero phone/contact leakage).
 *
 * Implements docs/02-PRD.md (Story 4.3), docs/04-DATABASE-RLS.md (§1.3),
 * and AGENTS.md (§1.2, §3–§5).
 */
import type { Metadata } from "next";

import { getSessionUser } from "@/modules/auth/session";
import { listPublicKitchens } from "@/modules/kitchens/service";
import {
  WalletDashboard,
  type WalletKitchenOption,
} from "@/modules/reviews-wallet/components/WalletDashboard";
import {
  getUserWalletSummary,
  type UserWalletSummaryDTO,
} from "@/modules/reviews-wallet/wallet-service";

/** Always render dynamically per request because wallet balances are user-scoped. */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "HealthyWallet",
  description:
    "Check your verified meal review credits (+৳10), redeem instant ৳20–৳50 Dhaka partner kitchen vouchers, or withdraw ৳100+ via bKash or Nagad.",
  robots: {
    index: false,
    follow: true,
  },
};

export default async function WalletPage() {
  // Parallelize independent session lookup and public kitchen catalog fetch (no waterfall).
  const [user, publicKitchens] = await Promise.all([
    getSessionUser(),
    listPublicKitchens(),
  ]);

  let initialSummary: UserWalletSummaryDTO | null = null;
  if (user) {
    const summaryResult = await getUserWalletSummary(user.id);
    if (summaryResult.ok) {
      initialSummary = summaryResult.data;
    }
  }

  // Strictly project minimal public display fields for the voucher dropdown (zero PII/contacts).
  const kitchenOptions: WalletKitchenOption[] = publicKitchens.map((kitchen) => ({
    id: kitchen.id,
    slug: kitchen.slug,
    name: kitchen.name,
    areaSlugs: kitchen.area_slugs,
    demoPrice: kitchen.demo_price,
  }));

  return (
    <WalletDashboard
      initialUser={user}
      initialSummary={initialSummary}
      kitchens={kitchenOptions}
    />
  );
}
