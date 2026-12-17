/**
 * `POST /api/auth/whatsapp/init` — Initiates zero-cost WhatsApp verification or Day-1
 * `instant_soft_verify` session issuance with IP sliding-window rate limiting and honeypot guard.
 * Implements docs/03-TRD.md (§3–§4) and docs/06-SECURITY-ANTIFRAUD.md (§2.2).
 */
import { NextResponse } from "next/server";
import {
  RATE_LIMIT_PRESETS,
  checkCompositeRateLimit,
  getClientIpHash,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import {
  isHoneypotTriggered,
  whatsappInitSchema,
} from "@/modules/auth/schemas";
import {
  getAuthMode,
  getOfficialWhatsappNumber,
  initWhatsappAuth,
} from "@/modules/auth/service";
import { setSessionCookie } from "@/modules/auth/session";

/**
 * Initiates WhatsApp auth (`whatsapp_inbound` nonce or `instant_soft_verify` cookie).
 */
export async function POST(request: Request): Promise<NextResponse> {
  const rateLimit = await checkCompositeRateLimit([
    {
      rule: RATE_LIMIT_PRESETS.authWhatsappInit,
      identifier: getClientIpHash(request),
    },
  ]);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "RATE_LIMITED",
          message: "Too many verification attempts. Please wait a few minutes.",
        },
      },
      { status: 429, headers: rateLimitHeaders(rateLimit) }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_JSON",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400, headers: rateLimitHeaders(rateLimit) }
    );
  }

  // Silent 200 OK no-op for bots filling hidden honeypot inputs (zero DB writes, zero cookies).
  if (isHoneypotTriggered(body)) {
    return NextResponse.json(
      {
        ok: true,
        data: {
          mode: getAuthMode(),
          verified: false,
          verificationId: null,
          nonce: null,
          expiresAt: null,
          waVerifyUrl: null,
          officialWhatsappNumber: getOfficialWhatsappNumber(),
          user: null,
          ignored: true,
        },
      },
      { status: 200, headers: rateLimitHeaders(rateLimit) }
    );
  }

  const parsed = whatsappInitSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: firstIssue?.message ?? "Invalid verification request.",
        },
      },
      { status: 400, headers: rateLimitHeaders(rateLimit) }
    );
  }

  try {
    const result = await initWhatsappAuth(parsed.data);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status, headers: rateLimitHeaders(rateLimit) }
      );
    }

    const response = NextResponse.json(
      { ok: true, data: result.data },
      { status: 200, headers: rateLimitHeaders(rateLimit) }
    );

    if (result.sessionToken) {
      setSessionCookie(response, result.sessionToken);
    }

    return response;
  } catch (error) {
    console.error("[auth/whatsapp/init] Unexpected failure:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Unable to initiate WhatsApp verification right now.",
        },
      },
      { status: 500, headers: rateLimitHeaders(rateLimit) }
    );
  }
}
