/**
 * `GET /api/auth/whatsapp/status` — Polls `whatsapp_verifications` by `verificationId` or
 * `nonce` and sets the signed `HttpOnly` `hk_session` cookie once inbound WhatsApp succeeds.
 * Implements docs/03-TRD.md (§3–§4).
 */
import { NextResponse } from "next/server";
import {
  RATE_LIMIT_PRESETS,
  checkCompositeRateLimit,
  getClientIpHash,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { whatsappStatusQuerySchema } from "@/modules/auth/schemas";
import { checkWhatsappVerificationStatus } from "@/modules/auth/service";
import { setSessionCookie } from "@/modules/auth/session";

/**
 * Polls verification state (`pending` | `verified` | `expired`) and issues `hk_session` cookie.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const rateLimit = await checkCompositeRateLimit([
    {
      rule: RATE_LIMIT_PRESETS.authWhatsappStatus,
      identifier: getClientIpHash(request),
    },
  ]);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "RATE_LIMITED",
          message: "Polling too quickly. Please wait a moment.",
        },
      },
      { status: 429, headers: rateLimitHeaders(rateLimit) }
    );
  }

  const { searchParams } = new URL(request.url);
  const parsed = whatsappStatusQuerySchema.safeParse({
    verificationId: searchParams.get("verificationId") ?? undefined,
    nonce: searchParams.get("nonce") ?? undefined,
  });

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: firstIssue?.message ?? "Provide verificationId or nonce.",
        },
      },
      { status: 400, headers: rateLimitHeaders(rateLimit) }
    );
  }

  try {
    const result = await checkWhatsappVerificationStatus(parsed.data);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status, headers: rateLimitHeaders(rateLimit) }
      );
    }

    const response = NextResponse.json(
      { ok: true, data: result.data },
      {
        status: 200,
        headers: {
          ...rateLimitHeaders(rateLimit),
          "Cache-Control": "no-store",
        },
      }
    );

    if (result.sessionToken) {
      setSessionCookie(response, result.sessionToken);
    }

    return response;
  } catch (error) {
    console.error("[auth/whatsapp/status] Unexpected failure:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Unable to check verification status right now.",
        },
      },
      { status: 500, headers: rateLimitHeaders(rateLimit) }
    );
  }
}
