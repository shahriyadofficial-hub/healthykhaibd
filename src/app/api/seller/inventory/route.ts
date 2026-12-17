/**
 * Phase 2 Seller Inventory & Bazar API (`/api/seller/inventory`).
 * Locked behind `UPCOMING_FEATURE_FLAGS.sellerInventory` (`false` in Phase 1 MVP)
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
import {
  sellerIngredientStockSchema,
  sellerInventoryBatchSchema,
} from "@/modules/_future_stubs/seller-inventory/schemas";
import { getSessionUser } from "@/modules/auth/session";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
} as const;

/**
 * Fetches seller daily batches and ingredient bazar plan (Locked in Phase 1 MVP -> HTTP 423).
 */
export async function GET(request: Request): Promise<NextResponse> {
  if (!isFeatureEnabled("sellerInventory")) {
    return lockedFeatureJsonResponse("sellerInventory");
  }

  const user = await getSessionUser(request);
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in required." } },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  if (user.role !== "kitchen" && user.role !== "admin") {
    return NextResponse.json(
      { ok: false, error: { code: "FORBIDDEN", message: "Approved kitchen owner role required." } },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { ok: true, data: { batches: [], ingredients: [] } },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

/**
 * Upserts a daily batch capacity/delivery window (Locked in Phase 1 MVP -> HTTP 423).
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!isFeatureEnabled("sellerInventory")) {
    return lockedFeatureJsonResponse("sellerInventory");
  }

  const user = await getSessionUser(request);
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in required." } },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  if (user.role !== "kitchen" && user.role !== "admin") {
    return NextResponse.json(
      { ok: false, error: { code: "FORBIDDEN", message: "Approved kitchen owner role required." } },
      { status: 403, headers: NO_STORE_HEADERS }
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

  const parsed = sellerInventoryBatchSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid batch payload.",
        },
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { ok: true, data: { batch: parsed.data } },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

/**
 * Updates pantry ingredient stock levels (Locked in Phase 1 MVP -> HTTP 423).
 */
export async function PATCH(request: Request): Promise<NextResponse> {
  if (!isFeatureEnabled("sellerInventory")) {
    return lockedFeatureJsonResponse("sellerInventory");
  }

  const user = await getSessionUser(request);
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in required." } },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  if (user.role !== "kitchen" && user.role !== "admin") {
    return NextResponse.json(
      { ok: false, error: { code: "FORBIDDEN", message: "Approved kitchen owner role required." } },
      { status: 403, headers: NO_STORE_HEADERS }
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

  const parsed = sellerIngredientStockSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid ingredient payload.",
        },
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { ok: true, data: { ingredient: parsed.data } },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}
