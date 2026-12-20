/**
 * Lightweight rate-limited anonymous report endpoint for `/adda`.
 * Never stores chat messages, real names, or phone numbers — only records an
 * anonymous hashed-IP rate-limit cooldown so abusive clients are briefly throttled.
 */
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import {
  checkRateLimit,
  getClientIpHash,
  rateLimitHeaders,
  type RateLimitRule,
} from "@/lib/rate-limit";

const ADDA_REPORT_RULE: RateLimitRule = {
  prefix: "hk:rl:adda:report",
  limit: 10,
  windowMs: 60 * 60 * 1000,
};

const reportBodySchema = z.object({
  reason: z.string().trim().min(1).max(120).optional(),
  peerRef: z.string().trim().min(1).max(64).optional(),
});

export async function POST(req: NextRequest) {
  const ipHash = getClientIpHash(req);
  const limit = await checkRateLimit(ADDA_REPORT_RULE, ipHash);

  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: "RATE_LIMITED", message: "Too many reports. Please pause briefly." },
      { status: 429, headers: rateLimitHeaders(limit) }
    );
  }

  let parsedReason = "unspecified";
  try {
    const raw = (await req.json()) as unknown;
    const parsed = reportBodySchema.safeParse(raw);
    if (parsed.success && parsed.data.reason) {
      parsedReason = parsed.data.reason;
    }
  } catch {
    // Allow empty body.
  }

  return NextResponse.json(
    {
      ok: true,
      cooldownSeconds: 60,
      logged: true,
      reason: parsedReason,
    },
    { headers: rateLimitHeaders(limit) }
  );
}
