/**
 * `POST /api/kitchens/[id]/reveal` — Authenticated, rate-limited WhatsApp contact reveal
 * endpoint invoking `reveal_contact_and_log` RPC and firing the async n8n 36h webhook.
 * Implements docs/02-PRD.md (Story 3.1), docs/04-DATABASE-RLS.md (§1.2, §4), and AGENTS.md (§4.1).
 */
import { NextResponse } from "next/server";
import {
  RATE_LIMIT_PRESETS,
  checkCompositeRateLimit,
  getClientIpHash,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { isHoneypotTriggered } from "@/modules/auth/schemas";
import { getSessionUser } from "@/modules/auth/session";
import { revealContactAndLog } from "@/modules/kitchens/reveal-service";
import {
  revealParamsSchema,
  revealRequestSchema,
} from "@/modules/kitchens/schemas";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
  Vary: "Cookie",
} as const;

interface RevealRouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Unlocks a kitchen or coach WhatsApp contact for an authenticated `hk_session` user.
 * Enforces: `getSessionUser()` -> composite hourly+daily rate limit -> UUID + Zod validation -> RPC.
 */
export async function POST(
  request: Request,
  context: RevealRouteContext
): Promise<NextResponse> {
  // 1. Authenticate first so unverified guests can never consume or probe locked contacts.
  const user = await getSessionUser(request);
  if (!user) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Please verify your WhatsApp number to unlock this contact.",
        },
      },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  // 2. Enforce composite hourly (10/hr) + daily (25/day) anti-scraping limits per user+IP.
  const compositeKey = `${user.id}:${getClientIpHash(request)}`;
  const rateLimit = await checkCompositeRateLimit([
    { rule: RATE_LIMIT_PRESETS.kitchenRevealHourly, identifier: compositeKey },
    { rule: RATE_LIMIT_PRESETS.kitchenRevealDaily, identifier: compositeKey },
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
            "You have reached the contact reveal limit. Please wait a bit before unlocking more contacts.",
        },
      },
      { status: 429, headers: responseHeaders }
    );
  }

  // 3. Validate dynamic `[id]` param strictly as a UUID (awaited per Next.js 16 contract).
  const rawParams = await context.params;
  const parsedParams = revealParamsSchema.safeParse(rawParams);
  if (!parsedParams.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_TARGET_ID",
          message:
            parsedParams.error.issues[0]?.message ?? "Invalid target ID format.",
        },
      },
      { status: 400, headers: responseHeaders }
    );
  }

  // 4. Parse optional JSON body (allow empty body for quick 1-tap kitchen reveals).
  let rawBody: unknown = {};
  try {
    const rawText = await request.text();
    if (rawText.trim().length > 0) {
      rawBody = JSON.parse(rawText);
    }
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

  // Reject automated bot submissions filling hidden honeypot fields without returning any contact.
  if (isHoneypotTriggered(rawBody)) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_REQUEST",
          message: "Unable to process this request.",
        },
      },
      { status: 400, headers: responseHeaders }
    );
  }

  const parsedBody = revealRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message:
            parsedBody.error.issues[0]?.message ?? "Invalid reveal request.",
        },
      },
      { status: 400, headers: responseHeaders }
    );
  }

  try {
    const result = await revealContactAndLog({
      user,
      targetId: parsedParams.data.id,
      targetType: parsedBody.data.targetType,
      areaSlug: parsedBody.data.areaSlug,
      packageInterest: parsedBody.data.packageInterest,
      utmSource: parsedBody.data.utmSource,
    });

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
    console.error("[api/kitchens/[id]/reveal] Unexpected failure:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Unable to unlock contact right now. Please try again.",
        },
      },
      { status: 500, headers: responseHeaders }
    );
  }
}
