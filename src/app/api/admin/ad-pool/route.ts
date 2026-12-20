/**
 * `GET` & `POST /api/admin/ad-pool` — DB-verified admin endpoint to inspect and publish
 * weekly transparent Co-Op Meta Ad pool cycles (`ad_pool_cycles`) with `admin_audit_logs`.
 *
 * Implements docs/02-PRD.md (Story 6.2), docs/03-TRD.md (§4),
 * and docs/06-SECURITY-ANTIFRAUD.md (§4.2).
 */
import { NextResponse } from "next/server";

import {
  checkRateLimit,
  RATE_LIMIT_PRESETS,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { publishAdPoolCycleSchema } from "@/modules/admin/schemas";
import {
  ADMIN_NO_STORE_HEADERS,
  adminAuthErrorResponse,
  listAdPoolCycles,
  publishAdPoolCycle,
  requireAdminSession,
} from "@/modules/admin/service";

/**
 * Lists published Co-Op Meta Ad pool cycles for DB-verified administrators.
 * Returns `401` for guests, `403` for authenticated non-admins, and `Cache-Control: no-store`.
 */
export async function GET(request: Request): Promise<NextResponse> {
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

  try {
    const result = await listAdPoolCycles();
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status, headers: ADMIN_NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: true, data: { cycles: result.data } },
      { status: 200, headers: ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("[api/admin/ad-pool] Unexpected GET error:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Could not load Co-Op ad pool cycles right now.",
        },
      },
      { status: 500, headers: ADMIN_NO_STORE_HEADERS }
    );
  }
}

/**
 * Publishes or updates a weekly Co-Op Meta Ad pool cycle (`ad_pool_cycles`)
 * and logs `ad_pool_published` in `admin_audit_logs`.
 * Returns `401` for guests, `403` for authenticated non-admins, and `201` on publish.
 */
export async function POST(request: Request): Promise<NextResponse> {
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

  const parsed = publishAdPoolCycleSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message:
            parsed.error.issues[0]?.message ?? "Invalid Co-Op ad pool payload.",
        },
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS }
    );
  }

  try {
    const result = await publishAdPoolCycle(auth.admin.id, parsed.data);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status, headers: ADMIN_NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: true, data: { cycle: result.data } },
      { status: 201, headers: ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("[api/admin/ad-pool] Unexpected POST error:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Could not publish Co-Op ad pool cycle right now.",
        },
      },
      { status: 500, headers: ADMIN_NO_STORE_HEADERS }
    );
  }
}
