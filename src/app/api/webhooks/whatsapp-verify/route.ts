/**
 * `POST /api/webhooks/whatsapp-verify` — Receives inbound WhatsApp verification messages
 * from n8n / Meta WhatsApp Cloud API, authenticates `X-HK-Webhook-Secret` via constant-time
 * `timingSafeEqual`, and marks matching pending nonces as `verified`.
 * Implements docs/03-TRD.md (§3–§4) and docs/06-SECURITY-ANTIFRAUD.md (§4.2).
 */
import { NextResponse } from "next/server";
import {
  checkRateLimit,
  getClientIpHash,
  RATE_LIMIT_PRESETS,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { whatsappWebhookSchema } from "@/modules/auth/schemas";
import {
  verifyInboundWhatsappNonce,
  verifyWebhookSecret,
} from "@/modules/auth/service";

/**
 * Confirms an inbound `VERIFY HK-XXXXXX` message from a carrier-verified WhatsApp sender.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const rateLimit = await checkRateLimit(
    RATE_LIMIT_PRESETS.webhookInbound,
    getClientIpHash(request)
  );
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "RATE_LIMITED",
          message: "Too many webhook requests. Please retry shortly.",
        },
      },
      { status: 429, headers: rateLimitHeaders(rateLimit) }
    );
  }

  const providedSecret = request.headers.get("x-hk-webhook-secret");
  if (!verifyWebhookSecret(providedSecret)) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Invalid webhook secret.",
        },
      },
      { status: 401 }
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
          message: "Webhook body must be valid JSON.",
        },
      },
      { status: 400 }
    );
  }

  const parsed = whatsappWebhookSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: firstIssue?.message ?? "Invalid webhook payload.",
        },
      },
      { status: 400 }
    );
  }

  try {
    const result = await verifyInboundWhatsappNonce(parsed.data);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json(
      { ok: true, data: result.data },
      { status: 200 }
    );
  } catch (error) {
    console.error("[webhooks/whatsapp-verify] Unexpected failure:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Unable to process WhatsApp verification webhook.",
        },
      },
      { status: 500 }
    );
  }
}
