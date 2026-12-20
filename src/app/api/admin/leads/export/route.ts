/**
 * `GET /api/admin/leads/export` — DB-verified admin endpoint aggregating weekly
 * WhatsApp contact reveals (`lead_reveals`) per kitchen as formula-safe CSV, JSON,
 * or WhatsApp-ready summary text.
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
import { leadsExportQuerySchema } from "@/modules/admin/schemas";
import {
  ADMIN_NO_STORE_HEADERS,
  adminAuthErrorResponse,
  exportWeeklyLeadsReport,
  requireAdminSession,
} from "@/modules/admin/service";

/**
 * Exports per-kitchen WhatsApp reveal lead attribution (`?days=7&format=csv|json|whatsapp`).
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

  const url = new URL(request.url);
  const parsedQuery = leadsExportQuerySchema.safeParse({
    days: url.searchParams.get("days") ?? undefined,
    format: url.searchParams.get("format") ?? undefined,
  });

  if (!parsedQuery.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message:
            parsedQuery.error.issues[0]?.message ?? "Invalid export query parameters.",
        },
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS }
    );
  }

  try {
    const result = await exportWeeklyLeadsReport(
      parsedQuery.data.format,
      parsedQuery.data.days
    );

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status, headers: ADMIN_NO_STORE_HEADERS }
      );
    }

    if (result.data.format === "csv") {
      return new NextResponse(result.data.csv, {
        status: 200,
        headers: {
          ...ADMIN_NO_STORE_HEADERS,
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${result.data.filename}"`,
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    return NextResponse.json(
      { ok: true, data: result.data },
      { status: 200, headers: ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("[api/admin/leads/export] Unexpected GET error:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Could not export weekly lead reveals right now.",
        },
      },
      { status: 500, headers: ADMIN_NO_STORE_HEADERS }
    );
  }
}
