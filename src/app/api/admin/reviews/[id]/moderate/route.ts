/**
 * `POST /api/admin/reviews/[id]/moderate` — DB-verified admin endpoint that atomically
 * approves or rejects a pending meal review via `moderate_review_atomic` RPC
 * (promoting pending `+৳10` HealthyWallet credits to `available` or reversing them),
 * logs `admin_audit_logs`, and invalidates public kitchen ISR caches.
 *
 * Implements docs/02-PRD.md (Story 6.2), docs/03-TRD.md (§4),
 * docs/04-DATABASE-RLS.md (§4), and docs/06-SECURITY-ANTIFRAUD.md (§4.2).
 */
import { NextResponse } from "next/server";

import {
  checkRateLimit,
  RATE_LIMIT_PRESETS,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { adminIdParamSchema, moderateReviewSchema } from "@/modules/admin/schemas";
import {
  ADMIN_NO_STORE_HEADERS,
  adminAuthErrorResponse,
  moderateReview,
  requireAdminSession,
} from "@/modules/admin/service";

interface ModerateReviewRouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Moderates a pending review (`approve` | `reject`) for DB-verified administrators.
 * Returns `401` for guests, `403` for authenticated non-admins, and `Cache-Control: no-store`.
 */
export async function POST(
  request: Request,
  context: ModerateReviewRouteContext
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
          code: "INVALID_REVIEW_ID",
          message: parsedParams.error.issues[0]?.message ?? "Invalid review ID.",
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

  const parsedBody = moderateReviewSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message:
            parsedBody.error.issues[0]?.message ?? "Invalid moderation payload.",
        },
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS }
    );
  }

  try {
    const result = await moderateReview(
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
      { ok: true, data: result.data },
      { status: 200, headers: ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("[api/admin/reviews/moderate] Unexpected error:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Could not complete review moderation right now.",
        },
      },
      { status: 500, headers: ADMIN_NO_STORE_HEADERS }
    );
  }
}
