/**
 * Phase 2 upcoming feature flags and standardized HTTP 423 Locked response helper.
 * Ensures all upcoming Phase 2 modules (`sellerInventory`, `customSubscriptions`,
 * `sellerSelfPortal`) remain strictly locked (`false`) in Phase 1 MVP so production
 * stays focused on verified discovery, Ojon/calorie tools, and WhatsApp lead reveals.
 *
 * Implements AGENTS.md (§1.1, §1.3, §5).
 */
import { NextResponse } from "next/server";

/**
 * Compile-time default feature flag registry for upcoming Phase 2 capabilities.
 * Every flag MUST default to `false` in Phase 1 MVP.
 */
export const UPCOMING_FEATURE_FLAGS = {
  sellerInventory: false,
  customSubscriptions: false,
  sellerSelfPortal: false,
  walletRewards: false,
  dietPlan: false,
  healthyBuddy: false,
} as const;

export type UpcomingFeatureKey = keyof typeof UPCOMING_FEATURE_FLAGS;

export interface UpcomingFeatureMetadata {
  readonly key: UpcomingFeatureKey;
  readonly title: string;
  readonly phase: "Phase 2";
  readonly previewRoute: string;
  readonly lockedMessage: string;
}

export const UPCOMING_FEATURE_METADATA: Readonly<
  Record<UpcomingFeatureKey, UpcomingFeatureMetadata>
> = {
  sellerInventory: {
    key: "sellerInventory",
    title: "Seller Inventory, Batch Capacity & Bazar Planner",
    phase: "Phase 2",
    previewRoute: "/seller",
    lockedMessage:
      "Seller inventory & automated bazar lists unlock in Phase 2. Today kitchens manage orders directly via WhatsApp.",
  },
  customSubscriptions: {
    key: "customSubscriptions",
    title: "Custom-Date Weekly & Monthly Meal Subscriptions",
    phase: "Phase 2",
    previewRoute: "/subscriptions",
    lockedMessage:
      "Custom-date weekly & monthly subscriptions unlock in Phase 2. Unlock kitchen WhatsApp to book a First-Time Demo or weekly plan directly.",
  },
  sellerSelfPortal: {
    key: "sellerSelfPortal",
    title: "Self-Serve Seller Profile & Approval Portal",
    phase: "Phase 2",
    previewRoute: "/seller",
    lockedMessage:
      "Self-serve seller editing unlocks in Phase 2. Submit your kitchen via /list-your-kitchen for admin taste-check & approval.",
  },
  walletRewards: {
    key: "walletRewards",
    title: "HealthyWallet Rewards & Payouts",
    phase: "Phase 2",
    previewRoute: "/wallet",
    lockedMessage:
      "Rewards and payouts are not open yet. Reviews still help other buyers, and we will tell you when rewards start.",
  },
  dietPlan: {
    key: "dietPlan",
    title: "Diet Plan Builder & Coaches",
    phase: "Phase 2",
    previewRoute: "/diet",
    lockedMessage:
      "Diet Plan is coming soon. For now, use Calorie and Ask Gullu to check your meals.",
  },
  healthyBuddy: {
    key: "healthyBuddy",
    title: "HealthyBuddy Accountability Partners",
    phase: "Phase 2",
    previewRoute: "/ojon",
    lockedMessage:
      "HealthyBuddy opens after live WhatsApp verification rolls out in Dhaka.",
  },
};

const NO_STORE_LOCKED_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
} as const;

/**
 * Checks whether an upcoming Phase 2 feature flag is enabled.
 * Always returns `false` by default (`UPCOMING_FEATURE_FLAGS`); only permits an explicit
 * non-production staging override via `HK_PHASE2_STAGING_FLAGS` when `VERCEL_ENV !== "production"`.
 *
 * @param key - Feature key inside `UPCOMING_FEATURE_FLAGS`.
 * @returns `true` only when explicitly enabled in a non-production staging override; otherwise `false`.
 */
export function isFeatureEnabled(key: UpcomingFeatureKey): boolean {
  const defaultValue = UPCOMING_FEATURE_FLAGS[key];
  if (defaultValue) {
    return true;
  }

  // Never allow staging env overrides in Vercel production.
  if (process.env.VERCEL_ENV === "production") {
    return false;
  }

  const rawOverride = process.env.HK_PHASE2_STAGING_FLAGS?.trim();
  if (!rawOverride) {
    return false;
  }

  const enabledKeys = rawOverride
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);

  return enabledKeys.includes(key);
}

/**
 * Returns an HTTP `423 Locked` JSON `NextResponse` with `Cache-Control: no-store`
 * when a locked Phase 2 API endpoint is called while its feature flag is disabled.
 *
 * @param key - Locked Phase 2 feature key.
 * @returns `NextResponse` with status `423` and `FEATURE_LOCKED_UPCOMING` payload.
 */
export function lockedFeatureJsonResponse(key: UpcomingFeatureKey): NextResponse {
  const meta = UPCOMING_FEATURE_METADATA[key];

  return NextResponse.json(
    {
      ok: false,
      error: "FEATURE_LOCKED_UPCOMING",
      phase: meta.phase,
      feature: key,
      message: meta.lockedMessage,
    },
    {
      status: 423,
      headers: NO_STORE_LOCKED_HEADERS,
    }
  );
}
