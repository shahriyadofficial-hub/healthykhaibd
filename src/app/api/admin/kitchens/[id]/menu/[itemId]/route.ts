/**
 * `PATCH` & `DELETE /api/admin/kitchens/[id]/menu/[itemId]` — DB-verified admin menu
 * item mutation endpoints (`T-33`) with audit logging and ISR revalidation.
 */
import { NextResponse } from "next/server";

import {
  checkRateLimit,
  RATE_LIMIT_PRESETS,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import {
  adminMenuItemParamSchema,
  adminUpdateMenuItemSchema,
} from "@/modules/admin/schemas";
import {
  ADMIN_NO_STORE_HEADERS,
  adminAuthErrorResponse,
  requireAdminSession,
} from "@/modules/admin/service";
import {
  deleteAdminKitchenMenuItem,
  updateAdminKitchenMenuItem,
} from "@/modules/admin/studio-service";

interface RouteContext {
  readonly params: Promise<{ id: string; itemId: string }>;
}

export async function PATCH(
  request: Request,
  context: RouteContext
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
  const parsedParams = adminMenuItemParamSchema.safeParse(rawParams);
  if (!parsedParams.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsedParams.error.issues[0]?.message ?? "Invalid route parameters.",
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
        error: { code: "INVALID_JSON", message: "Request body must be valid JSON." },
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS }
    );
  }

  const parsedBody = adminUpdateMenuItemSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsedBody.error.issues[0]?.message ?? "Invalid menu update payload.",
        },
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS }
    );
  }

  const result = await updateAdminKitchenMenuItem(
    auth.admin.id,
    parsedParams.data.id,
    parsedParams.data.itemId,
    parsedBody.data
  );
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status, headers: ADMIN_NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { ok: true, data: { item: result.data } },
    { status: 200, headers: ADMIN_NO_STORE_HEADERS }
  );
}

export async function DELETE(
  request: Request,
  context: RouteContext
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
  const parsedParams = adminMenuItemParamSchema.safeParse(rawParams);
  if (!parsedParams.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsedParams.error.issues[0]?.message ?? "Invalid route parameters.",
        },
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS }
    );
  }

  const result = await deleteAdminKitchenMenuItem(
    auth.admin.id,
    parsedParams.data.id,
    parsedParams.data.itemId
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
}
