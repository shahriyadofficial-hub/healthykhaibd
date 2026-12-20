/**
 * `POST /api/admin/media` — DB-verified admin image upload endpoint (`T-33`).
 * Inspects magic bytes (`JPEG/PNG/WebP` <= 3MB), strips JPEG `APP1` EXIF segments,
 * uploads to `public-media/kitchens/<kitchenId>/<uuid>.<ext>`, and returns the public URL.
 */
import { NextResponse } from "next/server";

import {
  checkRateLimit,
  RATE_LIMIT_PRESETS,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { adminIdParamSchema } from "@/modules/admin/schemas";
import {
  ADMIN_NO_STORE_HEADERS,
  adminAuthErrorResponse,
  requireAdminSession,
} from "@/modules/admin/service";
import { uploadAdminKitchenMedia } from "@/modules/admin/studio-service";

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

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_MULTIPART",
          message: "Expected multipart/form-data upload.",
        },
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS }
    );
  }

  const rawKitchenId = formData.get("kitchenId");
  const parsedId = adminIdParamSchema.safeParse({
    id: typeof rawKitchenId === "string" ? rawKitchenId : "",
  });
  if (!parsedId.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Valid kitchenId UUID is required.",
        },
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS }
    );
  }

  const rawFile = formData.get("file");
  if (!(rawFile instanceof Blob)) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "MISSING_FILE",
          message: "Attach an image file under the 'file' field.",
        },
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS }
    );
  }

  const result = await uploadAdminKitchenMedia(
    auth.admin.id,
    parsedId.data.id,
    rawFile
  );
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status, headers: ADMIN_NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { ok: true, data: result.data },
    { status: 201, headers: ADMIN_NO_STORE_HEADERS }
  );
}
