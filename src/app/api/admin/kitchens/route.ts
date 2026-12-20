/**
 * `GET` & `POST /api/admin/kitchens` — DB-verified admin kitchen catalog endpoints.
 * Lists all kitchens (with complaint alerts and locked `kitchen_contacts`) and creates
 * new Dhaka partner kitchens with `admin_audit_logs` and ISR cache revalidation.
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
import { adminCreateKitchenSchema } from "@/modules/admin/schemas";
import {
  ADMIN_NO_STORE_HEADERS,
  adminAuthErrorResponse,
  createAdminKitchen,
  listAdminKitchens,
  requireAdminSession,
} from "@/modules/admin/service";

/**
 * Lists all kitchens (active, paused, and pending drafts) for DB-verified administrators.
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
    const result = await listAdminKitchens();
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status, headers: ADMIN_NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: true, data: { kitchens: result.data } },
      { status: 200, headers: ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("[api/admin/kitchens] Unexpected GET error:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Could not load kitchens right now.",
        },
      },
      { status: 500, headers: ADMIN_NO_STORE_HEADERS }
    );
  }
}

/**
 * Creates a new Dhaka kitchen listing + optional locked `kitchen_contacts` entry.
 * Returns `401` for guests, `403` for authenticated non-admins, and `201` on creation.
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

  const parsed = adminCreateKitchenSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message:
            parsed.error.issues[0]?.message ?? "Invalid kitchen details.",
        },
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS }
    );
  }

  try {
    const result = await createAdminKitchen(auth.admin.id, parsed.data);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status, headers: ADMIN_NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: true, data: { kitchen: result.data } },
      { status: 201, headers: ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("[api/admin/kitchens] Unexpected POST error:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Could not create kitchen right now.",
        },
      },
      { status: 500, headers: ADMIN_NO_STORE_HEADERS }
    );
  }
}
