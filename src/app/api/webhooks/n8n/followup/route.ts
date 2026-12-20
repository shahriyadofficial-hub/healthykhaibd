/**
 * `POST /api/webhooks/n8n/followup` — Authenticated n8n callback webhook that stamps
 * `lead_reveals.followup_sent_at` after the 36-hour post-reveal WhatsApp review knock
 * dispatches (or records opt-out / failure status idempotently).
 * Implements docs/03-TRD.md (§4), docs/06-SECURITY-ANTIFRAUD.md (§4.2), and docs/07-MARKETING-LAUNCH.md (§5.2).
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  checkRateLimit,
  getClientIpHash,
  RATE_LIMIT_PRESETS,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifyWebhookSecret } from "@/modules/auth/service";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
} as const;

const followupWebhookSchema = z.object({
  leadRevealId: z.string().uuid("leadRevealId must be a valid UUID."),
  sentAt: z
    .string()
    .datetime({ offset: true, message: "sentAt must be an ISO-8601 timestamp." })
    .optional(),
  status: z.enum(["sent", "opted_out", "failed"]).default("sent"),
});

const globalForOfflineFollowups = globalThis as typeof globalThis & {
  __hkOfflineFollowups?: Map<string, string>;
};

function hasAdminSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

function getOfflineFollowupStore(): Map<string, string> {
  if (!globalForOfflineFollowups.__hkOfflineFollowups) {
    globalForOfflineFollowups.__hkOfflineFollowups = new Map<string, string>();
  }
  return globalForOfflineFollowups.__hkOfflineFollowups;
}

/**
 * Records completion (or opt-out / failure) of an automated 36-hour post-reveal
 * WhatsApp review knock from n8n, authenticating `X-HK-Webhook-Secret` in constant time.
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
      { status: 429, headers: { ...NO_STORE_HEADERS, ...rateLimitHeaders(rateLimit) } }
    );
  }

  const configuredSecret = process.env.WEBHOOK_SHARED_SECRET?.trim();

  // Fail closed with 503 on Vercel production if WEBHOOK_SHARED_SECRET is unset.
  if (!configuredSecret && process.env.VERCEL === "1") {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "WEBHOOK_UNCONFIGURED",
          message: "Webhook verification secret is not configured.",
        },
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const providedSecret = request.headers.get("x-hk-webhook-secret");
  if (!verifyWebhookSecret(providedSecret, configuredSecret)) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Invalid webhook secret.",
        },
      },
      { status: 401, headers: NO_STORE_HEADERS }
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
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = followupWebhookSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: firstIssue?.message ?? "Invalid follow-up payload.",
        },
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const { leadRevealId, sentAt, status } = parsed.data;

  // Clean offline dev/CI fallback ONLY when Supabase admin credentials are unset outside Vercel prod.
  if (!hasAdminSupabaseEnv()) {
    if (process.env.VERCEL !== "1") {
      const store = getOfflineFollowupStore();
      const existingTimestamp = store.get(leadRevealId) ?? null;

      if (status === "failed") {
        return NextResponse.json(
          {
            ok: true,
            data: {
              leadRevealId,
              followupSentAt: existingTimestamp,
              status,
            },
          },
          { status: 200, headers: NO_STORE_HEADERS }
        );
      }

      const followupSentAt =
        existingTimestamp ?? sentAt ?? new Date().toISOString();
      if (!existingTimestamp) {
        store.set(leadRevealId, followupSentAt);
      }

      return NextResponse.json(
        {
          ok: true,
          data: {
            leadRevealId,
            followupSentAt,
            status,
          },
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "SERVICE_UNAVAILABLE",
          message: "Database credentials are not configured.",
        },
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data: existing, error: lookupError } = await supabase
      .from("lead_reveals")
      .select("id, user_id, followup_sent_at")
      .eq("id", leadRevealId)
      .maybeSingle();

    if (lookupError) {
      console.error("[webhooks/n8n/followup] Lookup failed:", lookupError);
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "DATABASE_ERROR",
            message: "Unable to query lead reveal record.",
          },
        },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    if (!existing) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "LEAD_REVEAL_NOT_FOUND",
            message: "Lead reveal record not found.",
          },
        },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    // Honor STOP / opt-out immediately so future knocks or broadcasts never target this user.
    if (status === "opted_out") {
      const { error: optOutError } = await supabase
        .from("users")
        .update({
          whatsapp_opt_out: true,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.user_id);

      if (optOutError) {
        console.error(
          "[webhooks/n8n/followup] Failed to set whatsapp_opt_out:",
          optOutError
        );
        return NextResponse.json(
          {
            ok: false,
            error: {
              code: "DATABASE_ERROR",
              message: "Unable to record WhatsApp opt-out.",
            },
          },
          { status: 500, headers: NO_STORE_HEADERS }
        );
      }
    }

    // Failed deliveries preserve null followup_sent_at unless already stamped earlier.
    if (status === "failed") {
      return NextResponse.json(
        {
          ok: true,
          data: {
            leadRevealId: existing.id,
            followupSentAt: existing.followup_sent_at,
            status,
          },
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    // Idempotent return when followup_sent_at was already stamped by an earlier callback.
    if (existing.followup_sent_at) {
      return NextResponse.json(
        {
          ok: true,
          data: {
            leadRevealId: existing.id,
            followupSentAt: existing.followup_sent_at,
            status,
          },
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const targetTimestamp = sentAt ?? new Date().toISOString();
    const { data: updated, error: updateError } = await supabase
      .from("lead_reveals")
      .update({ followup_sent_at: targetTimestamp })
      .eq("id", existing.id)
      .is("followup_sent_at", null)
      .select("id, followup_sent_at")
      .maybeSingle();

    if (updateError) {
      console.error("[webhooks/n8n/followup] Update failed:", updateError);
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "DATABASE_ERROR",
            message: "Unable to update follow-up timestamp.",
          },
        },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    let finalFollowupSentAt = updated?.followup_sent_at ?? null;
    if (!finalFollowupSentAt) {
      // Concurrent callback beat the conditional update; re-read winning timestamp idempotently.
      const { data: reread, error: rereadError } = await supabase
        .from("lead_reveals")
        .select("id, followup_sent_at")
        .eq("id", existing.id)
        .maybeSingle();

      if (rereadError || !reread?.followup_sent_at) {
        return NextResponse.json(
          {
            ok: false,
            error: {
              code: "DATABASE_ERROR",
              message: "Unable to confirm follow-up timestamp.",
            },
          },
          { status: 500, headers: NO_STORE_HEADERS }
        );
      }

      finalFollowupSentAt = reread.followup_sent_at;
    }

    return NextResponse.json(
      {
        ok: true,
        data: {
          leadRevealId: existing.id,
          followupSentAt: finalFollowupSentAt,
          status,
        },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("[webhooks/n8n/followup] Unexpected failure:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Unable to process n8n follow-up callback.",
        },
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
