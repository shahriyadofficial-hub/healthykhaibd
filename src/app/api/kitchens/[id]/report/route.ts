/**
 * `POST /api/kitchens/[id]/report` — Rate-limited, Zod-validated public endpoint
 * allowing diners to flag inaccurate prices, hygiene concerns, or unreachable kitchens (U11).
 * Writes strictly via `service_role` into RLS-locked `public.kitchen_reports`. Zero PII leaked.
 */
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";

import {
  checkRateLimit,
  getClientIpHash,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isHoneypotTriggered } from "@/modules/auth/schemas";
import { getSessionUser } from "@/modules/auth/session";
import {
  kitchenReportSchema,
  revealParamsSchema,
} from "@/modules/kitchens/schemas";

function hasAdminSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

const KITCHEN_REPORT_RATE_LIMIT = {
  prefix: "hk:rl:kitchen:report",
  limit: 5,
  windowMs: 60 * 60 * 1000,
} as const;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
} as const;

interface OfflineKitchenReportRow {
  readonly id: string;
  readonly kitchen_id: string;
  readonly reporter_user_id: string | null;
  readonly ip_hash: string;
  readonly reason: string;
  readonly details: string | null;
  readonly created_at: string;
}

const offlineGlobal = globalThis as typeof globalThis & {
  __hkOfflineKitchenReports?: OfflineKitchenReportRow[];
};

interface ReportRouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Records a diner report for an active kitchen. Returns generic acknowledgement
 * with zero kitchen contact info or reporter PII.
 */
export async function POST(
  request: Request,
  context: ReportRouteContext
): Promise<NextResponse> {
  const ipHash = getClientIpHash(request);

  // 1. Sliding-window rate limit (5 reports / hour / IP hash)
  const rl = await checkRateLimit(KITCHEN_REPORT_RATE_LIMIT, ipHash);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "RATE_LIMITED",
          message: "Too many reports submitted. Please try again later.",
        },
      },
      { status: 429, headers: { ...NO_STORE_HEADERS, ...rateLimitHeaders(rl) } }
    );
  }

  // 2. Validate kitchen UUID param
  const rawParams = await context.params;
  const parsedParams = revealParamsSchema.safeParse(rawParams);
  if (!parsedParams.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_KITCHEN_ID",
          message: "Invalid kitchen identifier.",
        },
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  // 3. Parse & validate JSON payload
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
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = kitchenReportSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message:
            parsed.error.issues[0]?.message ?? "Please check your report details.",
        },
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  // Silently accept honeypot submissions so bots cannot fingerprint validation.
  if (isHoneypotTriggered(parsed.data)) {
    return NextResponse.json(
      { ok: true, data: { received: true } },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  }

  const sessionUser = await getSessionUser(request);
  const kitchenId = parsedParams.data.id;
  const details = parsed.data.details ?? null;

  if (!hasAdminSupabaseEnv() && process.env.VERCEL !== "1") {
    const store = (offlineGlobal.__hkOfflineKitchenReports ??= []);
    store.push({
      id: randomUUID(),
      kitchen_id: kitchenId,
      reporter_user_id: sessionUser?.id ?? null,
      ip_hash: ipHash,
      reason: parsed.data.reason,
      details,
      created_at: new Date().toISOString(),
    });
    return NextResponse.json(
      { ok: true, data: { received: true } },
      { status: 201, headers: { ...NO_STORE_HEADERS, ...rateLimitHeaders(rl) } }
    );
  }

  try {
    const admin = createSupabaseAdminClient();
    const { error } = await admin.from("kitchen_reports").insert({
      kitchen_id: kitchenId,
      reporter_user_id: sessionUser?.id ?? null,
      ip_hash: ipHash,
      reason: parsed.data.reason,
      details,
    });

    if (error) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "REPORT_SAVE_FAILED",
            message: "Could not save your report right now. Please try again.",
          },
        },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: true, data: { received: true } },
      { status: 201, headers: { ...NO_STORE_HEADERS, ...rateLimitHeaders(rl) } }
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Could not save your report right now. Please try again.",
        },
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
