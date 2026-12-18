/**
 * `GET` & `POST /api/admin/kitchens/[id]/menu` — DB-verified admin menu catalog routes (`T-33`).
 */
import { NextResponse } from "next/server";

import {
  adminCreateMenuItemSchema,
  adminIdParamSchema,
} from "@/modules/admin/schemas";
import {
  ADMIN_NO_STORE_HEADERS,
  adminAuthErrorResponse,
  requireAdminSession,
} from "@/modules/admin/service";
import {
  createAdminKitchenMenuItem,
  listAdminKitchenMenu,
} from "@/modules/admin/studio-service";

interface RouteContext {
  readonly params: Promise<{ id: string }>;
}

export async function GET(
  request: Request,
  context: RouteContext
): Promise<NextResponse> {
  const auth = await requireAdminSession(request);
  if (!auth.ok) {
    return adminAuthErrorResponse(auth);
  }

  const rawParams = await context.params;
  const parsedParams = adminIdParamSchema.safeParse(rawParams);
  if (!parsedParams.success) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: "VALIDATION_ERROR", message: "Invalid kitchen ID." },
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS }
    );
  }

  const result = await listAdminKitchenMenu(parsedParams.data.id);
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status, headers: ADMIN_NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { ok: true, data: { items: result.data } },
    { status: 200, headers: ADMIN_NO_STORE_HEADERS }
  );
}

export async function POST(
  request: Request,
  context: RouteContext
): Promise<NextResponse> {
  const auth = await requireAdminSession(request);
  if (!auth.ok) {
    return adminAuthErrorResponse(auth);
  }

  const rawParams = await context.params;
  const parsedParams = adminIdParamSchema.safeParse(rawParams);
  if (!parsedParams.success) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: "VALIDATION_ERROR", message: "Invalid kitchen ID." },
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

  const parsedBody = adminCreateMenuItemSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsedBody.error.issues[0]?.message ?? "Invalid menu item payload.",
        },
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS }
    );
  }

  const result = await createAdminKitchenMenuItem(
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
    { ok: true, data: { item: result.data } },
    { status: 201, headers: ADMIN_NO_STORE_HEADERS }
  );
}
