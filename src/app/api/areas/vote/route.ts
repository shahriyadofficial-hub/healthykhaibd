/**
 * `POST /api/areas/vote` — Records hyper-local Dhaka neighborhood demand votes when an area
 * has zero active tasted kitchens. Enforces Zod validation, Bengali/ASCII BD phone normalization,
 * hidden honeypot protection, Upstash/memory rate limiting, and SHA-256 IP-hash deduplication.
 * Implements docs/02-PRD.md (Story 2.1) & docs/03-TRD.md (§4).
 */
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";

import { normalizeBdPhone, parseBdPhone } from "@/lib/bd-phone";
import {
  RATE_LIMIT_PRESETS,
  checkCompositeRateLimit,
  getClientIp,
  getClientIpHash,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { getDhakaAreaBySlug } from "@/modules/ojon-profile/calculations";
import { submitAreaVote } from "@/modules/kitchens/service";

function emptyStringToUndefined(value: unknown): unknown {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
}

const honeypotPayloadSchema = z.object({
  company_website: z.string().max(500).optional(),
  website: z.string().max(500).optional(),
  company: z.string().max(500).optional(),
});

const areaVoteBodySchema = z
  .object({
    areaName: z.preprocess(
      emptyStringToUndefined,
      z
        .string()
        .trim()
        .min(2, "Please select or enter a Dhaka neighborhood name.")
        .max(80, "Area name must be 80 characters or fewer.")
        .optional()
    ),
    areaSlug: z.preprocess(
      emptyStringToUndefined,
      z.string().trim().min(2).max(64).optional()
    ),
    whatsapp: z.preprocess(
      emptyStringToUndefined,
      z.string().trim().max(32, "Phone number is too long.").optional()
    ),
    whatsappOptional: z.preprocess(
      emptyStringToUndefined,
      z.string().trim().max(32, "Phone number is too long.").optional()
    ),
    company_website: z.string().max(500).optional(),
    website: z.string().max(500).optional(),
    company: z.string().max(500).optional(),
  })
  .refine((data) => Boolean(data.areaName || data.areaSlug), {
    message: "Please select or enter a Dhaka neighborhood name.",
    path: ["areaName"],
  });

function isVoteHoneypotTriggered(payload: unknown): boolean {
  const parsed = honeypotPayloadSchema.safeParse(payload);
  if (!parsed.success) return false;
  return Boolean(
    parsed.data.company_website?.trim() ||
      parsed.data.website?.trim() ||
      parsed.data.company?.trim()
  );
}

/**
 * Generates a full 64-char salted SHA-256 hash of the caller's IP so `area_requests.ip_hash`
 * can deduplicate repeat votes without ever persisting raw IP addresses.
 */
function buildAreaVoteIpHash(request: Request): string {
  const salt = process.env.SESSION_SECRET ?? "hk-area-vote-v1";
  const clientIp = getClientIp(request);
  return createHash("sha256").update(`${salt}:${clientIp}`).digest("hex");
}

/**
 * Handles empty-area demand votes (`POST /api/areas/vote`).
 */
export async function POST(request: Request): Promise<NextResponse> {
  const rateLimit = await checkCompositeRateLimit([
    {
      rule: RATE_LIMIT_PRESETS.areaVote,
      identifier: getClientIpHash(request),
    },
  ]);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "RATE_LIMITED",
          message:
            "Onk beshi request hoye geche, ektu por abar try korun.",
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

  // Silent 200 OK no-op when bots populate hidden honeypot inputs (zero DB writes).
  if (isVoteHoneypotTriggered(body)) {
    return NextResponse.json(
      {
        ok: true,
        data: {
          voteId: null,
          areaName: "",
          alreadyVoted: false,
          totalVotes: 0,
          ignored: true,
          message: "Vote recorded! Thank you for helping us expand in Dhaka.",
        },
      },
      { status: 200, headers: rateLimitHeaders(rateLimit) }
    );
  }

  const parsed = areaVoteBodySchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: firstIssue?.message ?? "Invalid area vote payload.",
        },
      },
      { status: 400, headers: rateLimitHeaders(rateLimit) }
    );
  }

  const matchedArea = parsed.data.areaSlug
    ? getDhakaAreaBySlug(parsed.data.areaSlug)
    : null;
  const resolvedAreaName = (
    parsed.data.areaName ??
    matchedArea?.nameEn ??
    parsed.data.areaSlug ??
    ""
  ).trim();

  const rawWhatsapp = parsed.data.whatsapp ?? parsed.data.whatsappOptional;
  let normalizedWhatsapp: string | null = null;

  if (rawWhatsapp) {
    const canonical = normalizeBdPhone(rawWhatsapp);
    if (!canonical) {
      const phoneError = parseBdPhone(rawWhatsapp);
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "INVALID_PHONE",
            message: !phoneError.ok
              ? phoneError.message
              : "Please enter a valid Bangladeshi WhatsApp number (01XXXXXXXXX).",
          },
        },
        { status: 400, headers: rateLimitHeaders(rateLimit) }
      );
    }
    normalizedWhatsapp = canonical;
  }

  try {
    const result = await submitAreaVote({
      areaName: resolvedAreaName,
      whatsappOptional: normalizedWhatsapp,
      ipHash: buildAreaVoteIpHash(request),
    });

    const message = result.alreadyVoted
      ? `${result.areaName}-er jonno apnar vote agei count hoyeche! Aro bondhuder share korun.`
      : `${result.areaName}-er jonno apnar vote count hoyeche! 10 jon holei amra okhane healthy homemade kitchen onboard korbo.`;

    return NextResponse.json(
      {
        ok: true,
        data: {
          voteId: result.voteId,
          areaName: result.areaName,
          alreadyVoted: result.alreadyVoted,
          totalVotes: result.totalVotes,
          message,
        },
      },
      {
        status: result.alreadyVoted ? 200 : 201,
        headers: rateLimitHeaders(rateLimit),
      }
    );
  } catch (error) {
    console.error("[api/areas/vote] Failed to record area vote:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message:
            "Vote save korte ektu shomossha hocche, ektu por abar try korun.",
        },
      },
      { status: 500, headers: rateLimitHeaders(rateLimit) }
    );
  }
}
