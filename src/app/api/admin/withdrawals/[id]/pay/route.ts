/**
 * `POST /api/admin/withdrawals/[id]/pay` — DB-verified admin endpoint that marks a
 * `processing` `৳100+` bKash/Nagad `withdrawal_request` ledger entry as `completed`
 * with the recorded `provider_txn_id` and writes an immutable `admin_audit_logs` record.
 *
 * Implements docs/02-PRD.md (Story 6.2), docs/03-TRD.md (§4),
 * docs/04-DATABASE-RLS.md (§4), and docs/06-SECURITY-ANTIFRAUD.md (§3.2, §4.2).
 */
import { NextResponse } from "next/server";

import {
  checkRateLimit,
  RATE_LIMIT_PRESETS,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { adminIdParamSchema, payWithdrawalSchema } from "@/modules/admin/schemas";
import {
  ADMIN_NO_STORE_HEADERS,
  adminAuthErrorResponse,
  markWithdrawalPaid,
  requireAdminSession,
} from "@/modules/admin/service";

interface PayWithdrawalRouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Completes a `processing` withdrawal request by recording the verified bKash/Nagad TxnID.
 * Returns `401` for guests, `403` for authenticated non-admins, and `Cache-Control: no-store`.
 */
export async function POST(
  request: Request,
  context: PayWithdrawalRouteContext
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
          code: "INVALID_LEDGER_ID",
          message: parsedParams.error.issues[0]?.message ?? "Invalid withdrawal ID.",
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

  const parsedBody = payWithdrawalSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message:
            parsedBody.error.issues[0]?.message ??
            "Provide a valid bKash/Nagad transaction ID.",
        },
      },
      { status: 400, headers: ADMIN_NO_STORE_HEADERS }
    );
  }

  try {
    const result = await markWithdrawalPaid(
      auth.admin.id,
      parsedParams.data.id,
      parsedBody.data.providerTxnId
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
    console.error("[api/admin/withdrawals/pay] Unexpected error:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Could not mark withdrawal as paid right now.",
        },
      },
      { status: 500, headers: ADMIN_NO_STORE_HEADERS }
    );
  }
}
