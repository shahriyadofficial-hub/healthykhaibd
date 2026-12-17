/**
 * Upcoming Phase 2 Seller Portal & Inventory Preview route (`/seller`).
 * Renders the feature-locked preview UI while keeping Phase 1 kitchen onboarding
 * routed through `/list-your-kitchen` and `/admin` (`AGENTS.md` §1.1, §1.3).
 */
import type { Metadata } from "next";

import { LockedSellerPortalClient } from "@/modules/_future_stubs/seller-inventory/components/LockedSellerPortalClient";

export const metadata: Metadata = {
  title: "Seller Portal & Inventory (Upcoming · Phase 2)",
  description:
    "Phase 2 preview of HealthyKhai's self-serve seller portal, batch delivery windows, and auto-calculated ingredient bazar list.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function SellerPortalPreviewPage() {
  return <LockedSellerPortalClient />;
}
