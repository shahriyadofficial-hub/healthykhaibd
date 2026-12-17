/**
 * Phase 2 Consumer Custom-Date Meal Subscriptions API (`/api/subscriptions`).
 * Locked behind `UPCOMING_FEATURE_FLAGS.customSubscriptions` (`false` in Phase 1 MVP)
 * so every request immediately returns HTTP `423 Locked` (`FEATURE_LOCKED_UPCOMING`),
 * while preserving full `getSessionUser()` + Zod validation scaffolding for Phase 2.
 *
 * Implements AGENTS.md (§1.3, §4.2–§4.3, §5).
 */
import { NextResponse } from "next/server";

import {
  isFeatureEnabled,
  lockedFeatureJsonResponse,
} from "@/lib/feature-flags";
import { buildCustomDateSubscriptionPlan } from "@/modules/_future_stubs/subscriptions/calculator";
import { customSubscriptionSchema } from "@/modules/_future_stubs/subscriptions/schemas";
import { getSessionUser } from "@/modules/auth/session";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
} as const;

async function handleSubscriptionSave(request: Request): Promise<NextResponse> {
  if (!isFeatureEnabled("customSubscriptions")) {
    return lockedFeatureJsonResponse("customSubscriptions");
  }

  const user = await getSessionUser(request);
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in required." } },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: { code: "INVALID_JSON", message: "Request body must be valid JSON." } },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = customSubscriptionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid subscription payload.",
        },
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const plan = buildCustomDateSubscriptionPlan({
    planType: parsed.data.planType,
    startDate: parsed.data.startDate,
    selectedWeekdays: parsed.data.selectedWeekdays,
    skippedDates: parsed.data.skippedDates,
    mealSlot: parsed.data.mealSlot,
    pricePerMealBdt: parsed.data.pricePerMealBdt,
  });

  return NextResponse.json(
    { ok: true, data: { kitchenId: parsed.data.kitchenId, plan } },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

/**
 * Lists authenticated consumer subscriptions (Locked in Phase 1 MVP -> HTTP 423).
 */
export async function GET(request: Request): Promise<NextResponse> {
  if (!isFeatureEnabled("customSubscriptions")) {
    return lockedFeatureJsonResponse("customSubscriptions");
  }

  const user = await getSessionUser(request);
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in required." } },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { ok: true, data: { subscriptions: [] } },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

/**
 * Creates a custom-date weekly/monthly meal subscription (Locked in Phase 1 MVP -> HTTP 423).
 */
export async function POST(request: Request): Promise<NextResponse> {
  return handleSubscriptionSave(request);
}

/**
 * Updates skipped/custom dates on a subscription (Locked in Phase 1 MVP -> HTTP 423).
 */
export async function PATCH(request: Request): Promise<NextResponse> {
  return handleSubscriptionSave(request);
}
