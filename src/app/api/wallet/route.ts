/**
 * `GET /api/wallet` — Authenticated, rate-limited HealthyWallet summary & itemized
 * ledger endpoint. Always derives balances directly from immutable `wallet_ledger`
 * entries scoped strictly to the verified `hk_session` user.
 *
 * Implements docs/02-PRD.md (Story 4.3), docs/03-TRD.md (§4),
 * docs/04-DATABASE-RLS.md (§1.3), and AGENTS.md (§4.4).
 */
import { isFeatureEnabled, lockedFeatureJsonResponse } from "@/lib/feature-flags";
import { NextResponse } from "next/server";
import {
  RATE_LIMIT_PRESETS,
  checkCompositeRateLimit,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { getSessionUser } from "@/modules/auth/session";
import { getUserWalletSummary } from "@/modules/reviews-wallet/wallet-service";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
  Vary: "Cookie",
} as const;

/**
 * Returns the signed-in user's derived HealthyWallet balances (`availableBdt`,
 * `pendingBdt`, `totalEarnedBdt`) and reverse-chronological ledger history.
 * Rejects unauthenticated guests with `HTTP 401` and sets `Cache-Control: no-store`.
 */
export async function GET(request: Request): Promise<NextResponse> {
  if (!isFeatureEnabled("walletRewards")) {
    return lockedFeatureJsonResponse("walletRewards");
  }
  const user = await getSessionUser(request);
  if (!user) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Please verify your WhatsApp number to view your HealthyWallet.",
        },
      },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const rateLimit = await checkCompositeRateLimit([
    { rule: RATE_LIMIT_PRESETS.walletRead, identifier: user.id },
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
          message: "Too many wallet refresh requests. Please wait a moment and try again.",
        },
      },
      { status: 429, headers: responseHeaders }
    );
  }

  try {
    const result = await getUserWalletSummary(user.id);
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
    console.error("[api/wallet] Unexpected wallet read failure:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Could not load your HealthyWallet right now. Please try again.",
        },
      },
      { status: 500, headers: responseHeaders }
    );
  }
}
