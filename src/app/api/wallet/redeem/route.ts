/**
 * `POST /api/wallet/redeem` — Authenticated, rate-limited atomic HealthyWallet
 * redemption endpoint for partner kitchen discount vouchers (`৳20–৳50`) and
 * bKash/Nagad withdrawals (`>= ৳100`).
 *
 * Enforces `getSessionUser()` -> `RATE_LIMIT_PRESETS.walletRedeem` (3/day/user) ->
 * Zod discriminated union validation -> `request_wallet_redemption` RPC
 * (`pg_advisory_xact_lock` + `SELECT ... FOR UPDATE`).
 *
 * Implements docs/02-PRD.md (Story 4.3), docs/04-DATABASE-RLS.md (§4),
 * docs/06-SECURITY-ANTIFRAUD.md (§2.2, §3.2), and AGENTS.md (§4.3–§4.4).
 */
import { isFeatureEnabled, lockedFeatureJsonResponse } from "@/lib/feature-flags";
import { NextResponse } from "next/server";
import {
  RATE_LIMIT_PRESETS,
  checkCompositeRateLimit,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { getSessionUser } from "@/modules/auth/session";
import { walletRedeemSchema } from "@/modules/reviews-wallet/schemas";
import { redeemWalletCredit } from "@/modules/reviews-wallet/wallet-service";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
  Vary: "Cookie",
} as const;

/**
 * Processes an atomic voucher or bKash/Nagad redemption request for the signed-in user.
 * Returns `200` on success, `401` if unauthenticated, `400` on validation errors,
 * `409` on `INSUFFICIENT_BALANCE`, and `429` when daily redemption rate limit is exceeded.
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!isFeatureEnabled("walletRewards")) {
    return lockedFeatureJsonResponse("walletRewards");
  }
  // 1. Authenticate before consuming rate-limit budget or touching the ledger RPC.
  const user = await getSessionUser(request);
  if (!user) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Please verify your WhatsApp number before redeeming HealthyWallet credit.",
        },
      },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  // 2. Enforce 3 req / day / user sliding-window rate limit (docs/06-SECURITY-ANTIFRAUD.md §2.2).
  const rateLimit = await checkCompositeRateLimit([
    { rule: RATE_LIMIT_PRESETS.walletRedeem, identifier: user.id },
  ]);

  const responseHeaders = {
    ...rateLimitHeaders(rateLimit),
    ...NO_STORE_HEADERS,
  };

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "RATE_LIMITED",
          message:
            "Daily HealthyWallet redemption limit (3 requests/day) reached. Please try again tomorrow.",
        },
      },
      { status: 429, headers: responseHeaders }
    );
  }

  // 3. Parse JSON payload safely.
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
      { status: 400, headers: responseHeaders }
    );
  }

  // 4. Validate discriminated union (`voucher_redeem` vs `withdrawal_request`) with Zod.
  const parsed = walletRedeemSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message:
            parsed.error.issues[0]?.message ??
            "Please check your redemption details and try again.",
        },
      },
      { status: 400, headers: responseHeaders }
    );
  }

  try {
    const result = await redeemWalletCredit(user.id, parsed.data);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status, headers: responseHeaders }
      );
    }

    return NextResponse.json(
      { ok: true, data: result.data },
      { status: 200, headers: responseHeaders }
    );
  } catch (error) {
    console.error("[api/wallet/redeem] Unexpected wallet redemption failure:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Could not process your HealthyWallet redemption right now. Please try again.",
        },
      },
      { status: 500, headers: responseHeaders }
    );
  }
}
