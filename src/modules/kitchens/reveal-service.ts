import "server-only";
/**
 * Server-only WhatsApp contact reveal service, demo code generator, and non-blocking
 * n8n 36-hour review knock webhook dispatcher.
 * Implements docs/02-PRD.md (Story 3.1), docs/04-DATABASE-RLS.md (§1.2, §4), and AGENTS.md (§4.1–§4.2).
 */
import { randomBytes, randomUUID } from "node:crypto";
import { buildWhatsAppUrl, formatBdPhoneLocal } from "@/lib/bd-phone";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { PublicUserDTO, RevealContactRpcResult } from "@/lib/supabase/types";
import type { RevealTargetType } from "./schemas";

/** Timeout (ms) for the async non-blocking n8n 36-hour follow-up webhook. */
const N8N_WEBHOOK_TIMEOUT_MS = 2500;

/**
 * Sample dev/CI fallback contacts matching `003_seed_dhaka_areas_and_sample_data.sql`.
 * Strictly server-only and ONLY reachable after `hk_session` authentication when
 * `SUPABASE_SERVICE_ROLE_KEY` is unset outside Vercel production.
 */
const OFFLINE_SAMPLE_CONTACTS: Readonly<
  Record<
    RevealTargetType,
    Readonly<
      Record<
        string,
        {
          readonly targetName: string;
          readonly whatsappNumber: string;
          readonly fbPageUrl: string | null;
          readonly instagramUrl: string | null;
          readonly orderInstructions: string;
        }
      >
    >
  >
> = {
  kitchen: {
    "00000000-0000-4000-8000-000000000001": {
      targetName: "[SAMPLE] Fit Tiffin Mirpur",
      whatsappNumber: "+8801700000001",
      fbPageUrl: "https://facebook.com/sample-fit-tiffin",
      instagramUrl: null,
      orderInstructions:
        "Message on WhatsApp with your HealthyKhai Demo Code and delivery address.",
    },
  },
  coach: {
    "00000000-0000-4000-8000-000000000002": {
      targetName: "[SAMPLE] Coach Arafat",
      whatsappNumber: "+8801700000002",
      fbPageUrl: null,
      instagramUrl: null,
      orderInstructions: "Message with your Ojon goal and daily food budget.",
    },
  },
};

/**
 * Input passed from the authenticated route handler into `revealContactAndLog`.
 */
export interface RevealContactInput {
  readonly user: PublicUserDTO;
  readonly targetId: string;
  readonly targetType: RevealTargetType;
  readonly areaSlug?: string;
  readonly packageInterest?: string;
  readonly utmSource?: string;
}

/**
 * Unlocked contact payload returned to the authenticated user after logging `lead_reveals`.
 */
export interface RevealedContactData {
  readonly leadRevealId: string;
  readonly targetType: RevealTargetType;
  readonly targetId: string;
  readonly targetName: string;
  readonly demoCode: string;
  readonly whatsappNumber: string;
  readonly displayPhone: string;
  readonly waUrl: string | null;
  readonly prefillMessage: string;
  readonly fbPageUrl: string | null;
  readonly instagramUrl: string | null;
  readonly orderInstructions: string;
  readonly revealedAt: string;
}

/**
 * Structured error returned when a reveal request cannot be fulfilled.
 */
export interface RevealServiceError {
  readonly code:
    | "UNAUTHORIZED"
    | "KITCHEN_NOT_FOUND"
    | "COACH_NOT_FOUND"
    | "UNSUPPORTED_TARGET_TYPE"
    | "DATABASE_ERROR";
  readonly message: string;
}

export type RevealContactResult =
  | {
      readonly ok: true;
      readonly data: RevealedContactData;
    }
  | {
      readonly ok: false;
      readonly status: 400 | 401 | 404 | 500;
      readonly error: RevealServiceError;
    };

/**
 * Outbound JSON payload posted to n8n so the automation engine can schedule
 * the 36-hour verified review follow-up knock without stalling the reveal API.
 */
export interface N8nRevealWebhookPayload {
  readonly event: "lead_reveal_created";
  readonly leadRevealId: string;
  readonly userId: string;
  readonly targetType: RevealTargetType;
  readonly targetId: string;
  readonly targetName: string;
  readonly areaSlug: string | null;
  readonly packageInterest: string | null;
  readonly demoCode: string;
  readonly utmSource: string | null;
  readonly revealedAt: string;
  readonly followupDelayHours: 36;
}

function hasAdminSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

/**
 * Generates a readable, unique HealthyKhai demo/referral code (`HK-MIR4A9` or `HK-7F9A2C`)
 * that satisfies the `lead_reveals.demo_code` constraint (`>= 4` chars) and is effortless
 * for Dhaka buyers to recognize when pasting into WhatsApp.
 *
 * @param areaSlug - Optional Dhaka neighborhood slug used for the 3-letter prefix.
 * @returns Uppercase demo code prefixed with `HK-`.
 */
export function generateDemoCode(areaSlug?: string | null): string {
  const lettersOnly = (areaSlug ?? "")
    .replace(/[^a-zA-Z]/g, "")
    .toUpperCase()
    .slice(0, 3);

  if (lettersOnly.length >= 2) {
    const suffix = randomBytes(2).toString("hex").toUpperCase().slice(0, 3);
    return `HK-${lettersOnly}${suffix}`;
  }

  return `HK-${randomBytes(3).toString("hex").toUpperCase()}`;
}

/**
 * Builds the pre-filled Banglish WhatsApp order/consultation message containing the unique
 * Demo Code so kitchen owners can attribute HealthyKhai leads and apply Demo pricing.
 *
 * @param params - Target metadata, generated `demoCode`, and optional package/area context.
 * @returns Plain-text message ready for both `wa.me/?text=` and 1-tap clipboard fallback.
 */
export function buildRevealPrefillMessage(params: {
  targetType: RevealTargetType;
  targetName: string;
  demoCode: string;
  packageInterest?: string | null;
  areaSlug?: string | null;
}): string {
  if (params.targetType === "coach") {
    return `Assalamu Alaikum! HealthyKhai (by Ojon) theke dekhlam. Amar Referral Code: ${params.demoCode}. Ami online fitness coaching niye kotha bolte chai.`;
  }

  const areaLabel = params.areaSlug
    ? params.areaSlug
        .split("-")
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ")
    : null;

  const areaSuffix = areaLabel ? ` (Delivery area: ${areaLabel})` : "";

  if (params.packageInterest) {
    return `Assalamu Alaikum! HealthyKhai (by Ojon) theke dekhlam. Amar Demo Code: ${params.demoCode}. Ami "${params.packageInterest}" niye order korte chai${areaSuffix}.`;
  }

  return `Assalamu Alaikum! HealthyKhai (by Ojon) theke dekhlam. Amar Demo Code: ${params.demoCode}. Ami apnader healthy meal menu / demo box order korte chai${areaSuffix}.`;
}

/**
 * Fires the async, non-blocking n8n 36-hour review knock webhook with `X-HK-Webhook-Secret`
 * and a short `AbortSignal.timeout`.
 *
 * Why non-blocking: Dhaka 4G visitors must unlock the WhatsApp contact immediately; n8n
 * cold starts, DNS hiccups, or unconfigured webhook URLs must never delay or fail a reveal.
 *
 * @param payload - Attribution payload for scheduling the 36-hour review follow-up.
 */
export function dispatchN8nRevealWebhook(payload: N8nRevealWebhookPayload): void {
  const webhookUrl =
    process.env.N8N_REVEAL_WEBHOOK_URL?.trim() ||
    process.env.N8N_WEBHOOK_URL?.trim();

  if (!webhookUrl) {
    return;
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  const webhookSecret = process.env.WEBHOOK_SHARED_SECRET?.trim();
  if (webhookSecret) {
    headers["X-HK-Webhook-Secret"] = webhookSecret;
  }

  try {
    void fetch(webhookUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(N8N_WEBHOOK_TIMEOUT_MS),
      cache: "no-store",
    })
      .then((res) => {
        if (!res.ok) {
          console.warn(
            `[kitchens/reveal] n8n webhook returned HTTP ${res.status} (non-blocking).`
          );
        }
      })
      .catch((error: unknown) => {
        const reason = error instanceof Error ? error.message : "unknown error";
        console.warn(
          `[kitchens/reveal] n8n webhook dispatch failed (non-blocking): ${reason}`
        );
      });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown error";
    console.warn(
      `[kitchens/reveal] n8n webhook setup error (non-blocking): ${reason}`
    );
  }
}

function buildUnlockedData(params: {
  leadRevealId: string;
  targetType: RevealTargetType;
  targetId: string;
  targetName: string;
  demoCode: string;
  whatsappNumber: string;
  fbPageUrl: string | null;
  instagramUrl: string | null;
  orderInstructions: string | null;
  areaSlug?: string;
  packageInterest?: string;
  revealedAt: string;
}): RevealedContactData {
  const prefillMessage = buildRevealPrefillMessage({
    targetType: params.targetType,
    targetName: params.targetName,
    demoCode: params.demoCode,
    packageInterest: params.packageInterest ?? null,
    areaSlug: params.areaSlug ?? null,
  });

  return {
    leadRevealId: params.leadRevealId,
    targetType: params.targetType,
    targetId: params.targetId,
    targetName: params.targetName,
    demoCode: params.demoCode,
    whatsappNumber: params.whatsappNumber,
    displayPhone: formatBdPhoneLocal(params.whatsappNumber) ?? params.whatsappNumber,
    waUrl: buildWhatsAppUrl(params.whatsappNumber, prefillMessage),
    prefillMessage,
    fbPageUrl: params.fbPageUrl,
    instagramUrl: params.instagramUrl,
    orderInstructions:
      params.orderInstructions?.trim() ||
      "Message on WhatsApp with your HealthyKhai Demo Code and delivery address.",
    revealedAt: params.revealedAt,
  };
}

/**
 * Unlocks a locked `kitchen_contacts` or `coach_contacts` record ONLY after recording an
 * attribution row in `lead_reveals` via the `SECURITY DEFINER` `reveal_contact_and_log`
 * Postgres RPC, then fires the async n8n 36-hour review follow-up webhook.
 *
 * Why service_role RPC only: `kitchen_contacts` and `coach_contacts` have zero public RLS
 * read policies and `REVOKE ALL` from `anon`/`authenticated` (`docs/04-DATABASE-RLS.md` §4),
 * ensuring raw phone numbers never leak outside an authenticated, rate-limited reveal.
 *
 * @param input - Authenticated `PublicUserDTO` and validated target/attribution metadata.
 * @returns Unlocked contact details with `demoCode` and `waUrl`, or structured HTTP error.
 */
export async function revealContactAndLog(
  input: RevealContactInput
): Promise<RevealContactResult> {
  if (!input.user?.id) {
    return {
      ok: false,
      status: 401,
      error: {
        code: "UNAUTHORIZED",
        message: "Please verify your WhatsApp number before unlocking contacts.",
      },
    };
  }

  const demoCode = generateDemoCode(input.areaSlug);
  const revealedAt = new Date().toISOString();

  // Clean local/CI fallback ONLY when Supabase admin credentials are unset outside Vercel production.
  // Auth (`hk_session`) is still strictly enforced before this function runs.
  if (!hasAdminSupabaseEnv() && process.env.VERCEL !== "1") {
    const sampleContact = OFFLINE_SAMPLE_CONTACTS[input.targetType][input.targetId];
    if (!sampleContact) {
      return {
        ok: false,
        status: 404,
        error: {
          code:
            input.targetType === "coach" ? "COACH_NOT_FOUND" : "KITCHEN_NOT_FOUND",
          message:
            input.targetType === "coach"
              ? "Coach not found or currently inactive."
              : "Kitchen not found or currently inactive.",
        },
      };
    }

    const leadRevealId = randomUUID();
    const data = buildUnlockedData({
      leadRevealId,
      targetType: input.targetType,
      targetId: input.targetId,
      targetName: sampleContact.targetName,
      demoCode,
      whatsappNumber: sampleContact.whatsappNumber,
      fbPageUrl: sampleContact.fbPageUrl,
      instagramUrl: sampleContact.instagramUrl,
      orderInstructions: sampleContact.orderInstructions,
      areaSlug: input.areaSlug,
      packageInterest: input.packageInterest,
      revealedAt,
    });

    dispatchN8nRevealWebhook({
      event: "lead_reveal_created",
      leadRevealId: data.leadRevealId,
      userId: input.user.id,
      targetType: input.targetType,
      targetId: input.targetId,
      targetName: data.targetName,
      areaSlug: input.areaSlug ?? null,
      packageInterest: input.packageInterest ?? null,
      demoCode: data.demoCode,
      utmSource: input.utmSource ?? null,
      revealedAt,
      followupDelayHours: 36,
    });

    return { ok: true, data };
  }

  const supabase = createSupabaseAdminClient();
  const { data: rawRpcData, error: rpcError } = await supabase.rpc(
    "reveal_contact_and_log",
    {
      p_user_id: input.user.id,
      p_target_type: input.targetType,
      p_target_id: input.targetId,
      p_area_slug: input.areaSlug ?? null,
      p_package_interest: input.packageInterest ?? null,
      p_demo_code: demoCode,
      p_utm_source: input.utmSource ?? null,
    }
  );

  if (rpcError || !rawRpcData) {
    console.error("[kitchens/reveal] reveal_contact_and_log RPC failed:", rpcError);
    return {
      ok: false,
      status: 500,
      error: {
        code: "DATABASE_ERROR",
        message: "Unable to unlock contact right now. Please try again.",
      },
    };
  }

  const rpcResult = rawRpcData as RevealContactRpcResult;

  if (!rpcResult.ok) {
    if (rpcResult.error === "UNAUTHORIZED") {
      return {
        ok: false,
        status: 401,
        error: {
          code: "UNAUTHORIZED",
          message: "Please verify your WhatsApp number first.",
        },
      };
    }

    if (
      rpcResult.error === "KITCHEN_NOT_FOUND" ||
      rpcResult.error === "COACH_NOT_FOUND"
    ) {
      return {
        ok: false,
        status: 404,
        error: {
          code: rpcResult.error,
          message:
            rpcResult.error === "COACH_NOT_FOUND"
              ? "Coach not found or currently inactive."
              : "Kitchen not found or currently inactive.",
        },
      };
    }

    return {
      ok: false,
      status: 400,
      error: {
        code: "UNSUPPORTED_TARGET_TYPE",
        message: "Unsupported contact reveal target.",
      },
    };
  }

  const data = buildUnlockedData({
    leadRevealId: rpcResult.lead_reveal_id,
    targetType: input.targetType,
    targetId: input.targetId,
    targetName: rpcResult.target_name,
    demoCode: rpcResult.demo_code,
    whatsappNumber: rpcResult.whatsapp_number,
    fbPageUrl: rpcResult.fb_page_url,
    instagramUrl: rpcResult.instagram_url,
    orderInstructions: rpcResult.order_instructions,
    areaSlug: input.areaSlug,
    packageInterest: input.packageInterest,
    revealedAt,
  });

  dispatchN8nRevealWebhook({
    event: "lead_reveal_created",
    leadRevealId: data.leadRevealId,
    userId: input.user.id,
    targetType: input.targetType,
    targetId: input.targetId,
    targetName: data.targetName,
    areaSlug: input.areaSlug ?? null,
    packageInterest: input.packageInterest ?? null,
    demoCode: data.demoCode,
    utmSource: input.utmSource ?? null,
    revealedAt,
    followupDelayHours: 36,
  });

  return { ok: true, data };
}
