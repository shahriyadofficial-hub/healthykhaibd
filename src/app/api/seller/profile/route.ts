/**
 * Phase 2 Self-Serve Seller Profile API (`/api/seller/profile`).
 * Locked behind `UPCOMING_FEATURE_FLAGS.sellerSelfPortal` (`false` in Phase 1 MVP)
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
import { sellerProfileUpdateSchema } from "@/modules/_future_stubs/seller-inventory/schemas";
import { getSessionUser } from "@/modules/auth/session";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
} as const;

async function handleProfileMutation(request: Request): Promise<NextResponse> {
  if (!isFeatureEnabled("sellerSelfPortal")) {
    return lockedFeatureJsonResponse("sellerSelfPortal");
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

  const parsed = sellerProfileUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid seller profile payload.",
        },
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { ok: true, data: { profile: parsed.data } },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

/**
 * Fetches seller-owned kitchen profile metadata (Locked in Phase 1 MVP -> HTTP 423).
 */
export async function GET(request: Request): Promise<NextResponse> {
  if (!isFeatureEnabled("sellerSelfPortal")) {
    return lockedFeatureJsonResponse("sellerSelfPortal");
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
    { ok: true, data: { kitchens: [] } },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

/**
 * Updates seller-owned kitchen profile metadata (Locked in Phase 1 MVP -> HTTP 423).
 */
export async function POST(request: Request): Promise<NextResponse> {
  return handleProfileMutation(request);
}

/**
 * Partially updates seller-owned kitchen profile metadata (Locked in Phase 1 MVP -> HTTP 423).
 */
export async function PATCH(request: Request): Promise<NextResponse> {
  return handleProfileMutation(request);
}
