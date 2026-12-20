/**
 * `PATCH /api/admin/kitchens/[id]` — DB-verified admin endpoint to edit kitchen metadata,
 * toggle `is_active` (publish / pause / delist), update `verification_tier`, or edit locked
 * `kitchen_contacts`, writing `admin_audit_logs` and triggering ISR cache revalidation.
 *
 * Implements docs/02-PRD.md (Story 6.2), docs/03-TRD.md (§4–§5),
 * and docs/06-SECURITY-ANTIFRAUD.md (§4.2).
 */
import { NextResponse } from "next/server";

import {
  checkRateLimit,
  RATE_LIMIT_PRESETS,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import {
  adminIdParamSchema,
  adminUpdateKitchenSchema,
} from "@/modules/admin/schemas";
import {
  ADMIN_NO_STORE_HEADERS,
  adminAuthErrorResponse,
  requireAdminSession,
  updateAdminKitchen,
} from "@/modules/admin/service";

interface AdminKitchenRouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Partially updates a kitchen and/or toggles its active/delisted state.
 * Returns `401` for guests, `403` for authenticated non-admins, and `Cache-Control: no-store`.
 */
export async function PATCH(
  request: Request,
  context: AdminKitchenRouteContext
): Promise<NextResponse> {
  const auth = await requireAdminSession(request);
  if (!auth.ok) {
    return adminAuthErrorResponse(auth);
  }

  const rateLimit = await checkRateLimit(RATE_LIMIT_PRESETS.adminOps, auth.admin.id);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { ok: false, error: { code: "RATE_LIMITED", message: "Too many admin requests. Please slow down." } },
      { status: 429, headers: { ...ADMIN_NO_STORE_HEADERS, ...rateLimitHeaders(rateLimit) } }
    );
  }

  const rawParams = await context.params;
  const parsedParams = adminIdParamSchema.safeParse(rawParams);
  if (!parsedParams.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_KITCHEN_ID",
          message: parsedParams.error.issues[0]?.message ?? "Invalid kitchen ID.",
        },
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_JSON",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS }
    );
  }

  const parsedBody = adminUpdateKitchenSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message:
            parsedBody.error.issues[0]?.message ?? "Invalid kitchen update payload.",
        },
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS }
    );
  }

  try {
    const result = await updateAdminKitchen(
      auth.admin.id,
      parsedParams.data.id,
      parsedBody.data
    );

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status, headers: ADMIN_NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: true, data: { kitchen: result.data } },
      { status: 200, headers: ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("[api/admin/kitchens/[id]] Unexpected PATCH error:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Could not update kitchen right now.",
        },
      },
      { status: 500, headers: ADMIN_NO_STORE_HEADERS }
    );
  }
}
