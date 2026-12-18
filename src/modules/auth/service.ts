import "server-only";
/**
 * Dual-mode zero-cost WhatsApp authentication service (`whatsapp_inbound` nonce webhook
 * and `instant_soft_verify` Day-1 fallback) plus constant-time webhook secret verification.
 * Implements docs/03-TRD.md (§3–§4), docs/04-DATABASE-RLS.md (§3), and docs/06-SECURITY-ANTIFRAUD.md (§4.2).
 */
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { buildWhatsAppUrl, parseBdPhone, type CanonicalBdPhone } from "@/lib/bd-phone";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { PublicUserDTO, WhatsAppVerificationStatus } from "@/lib/supabase/types";
import {
  extractWebhookMessageText,
  resolveDisplayName,
  type WhatsappInitInput,
  type WhatsappStatusQuery,
  type WhatsappWebhookInput,
} from "./schemas";
import {
  getOfflineAuthUserStore,
  isOfflineAuthFallbackEnabled,
  signSessionToken,
} from "./session";

/** Preserved founder placeholder token per AGENTS.md §1.4 until confirmed. */
export const OFFICIAL_WHATSAPP_PLACEHOLDER = "[OFFICIAL_WHATSAPP_NUMBER_TBD]";

/** 5-minute TTL matching `whatsapp_verifications.expires_at` default in Migration 001. */
const NONCE_TTL_MS = 5 * 60 * 1000;

export type AuthMode = "whatsapp_inbound" | "instant_soft_verify";

export interface AuthServiceError {
  readonly code:
    | "INVALID_PHONE"
    | "NONCE_NOT_FOUND"
    | "VERIFICATION_NOT_FOUND"
    | "PHONE_MISMATCH"
    | "VERIFICATION_EXPIRED"
    | "DATABASE_ERROR";
  readonly message: string;
}

export type InitWhatsappAuthResult =
  | {
      readonly ok: true;
      readonly sessionToken: string | null;
      readonly data: {
        readonly mode: AuthMode;
        readonly verified: boolean;
        readonly verificationId: string | null;
        readonly nonce: string | null;
        readonly expiresAt: string | null;
        readonly waVerifyUrl: string | null;
        readonly officialWhatsappNumber: string;
        readonly user: PublicUserDTO | null;
      };
    }
  | {
      readonly ok: false;
      readonly status: 400 | 500;
      readonly error: AuthServiceError;
    };

export type CheckWhatsappStatusResult =
  | {
      readonly ok: true;
      readonly sessionToken: string | null;
      readonly data: {
        readonly verificationId: string;
        readonly nonce: string;
        readonly status: WhatsAppVerificationStatus;
        readonly verified: boolean;
        readonly user: PublicUserDTO | null;
      };
    }
  | {
      readonly ok: false;
      readonly status: 404 | 500;
      readonly error: AuthServiceError;
    };

export type VerifyInboundNonceResult =
  | {
      readonly ok: true;
      readonly data: {
        readonly verificationId: string;
        readonly nonce: string;
        readonly verified: true;
        readonly alreadyVerified: boolean;
      };
    }
  | {
      readonly ok: false;
      readonly status: 400 | 403 | 404 | 410 | 500;
      readonly error: AuthServiceError;
    };

/**
 * Resolves active authentication mode from the `AUTH_MODE` env var.
 * Defaults to `"whatsapp_inbound"` so a session always proves control of the phone number.
 * `"instant_soft_verify"` (no proof of ownership) must be requested explicitly and is
 * ignored on Vercel production.
 *
 * @returns Active `AuthMode`.
 */
export function getAuthMode(): AuthMode {
  const requested = process.env.AUTH_MODE?.trim();
  if (requested === "instant_soft_verify" && process.env.VERCEL_ENV !== "production") {
    return "instant_soft_verify";
  }
  return "whatsapp_inbound";
}

/**
 * Reads the official HealthyKhai WhatsApp number from environment variables, preserving
 * `[OFFICIAL_WHATSAPP_NUMBER_TBD]` when unconfigured rather than inventing a phone number.
 *
 * @returns Configured number string or `[OFFICIAL_WHATSAPP_NUMBER_TBD]`.
 */
export function getOfficialWhatsappNumber(): string {
  const configured =
    process.env.NEXT_PUBLIC_OFFICIAL_WHATSAPP_NUMBER?.trim() ||
    process.env.NEXT_PUBLIC_OFFICIAL_WHATSAPP?.trim();

  if (!configured || configured === OFFICIAL_WHATSAPP_PLACEHOLDER) {
    return OFFICIAL_WHATSAPP_PLACEHOLDER;
  }

  return configured;
}

/**
 * Builds a pre-filled `https://wa.me/...` verification deep-link for a generated nonce
 * when a valid official Bangladeshi WhatsApp number is configured; returns `null` when
 * `[OFFICIAL_WHATSAPP_NUMBER_TBD]` is still active so UI does not link to a broken target.
 *
 * @param nonce - Ephemeral verification token (e.g. `HK-4F9A2C`).
 * @returns `wa.me` deep-link URL or `null`.
 */
export function buildVerificationWhatsappUrl(nonce: string): string | null {
  const officialNumber = getOfficialWhatsappNumber();
  if (officialNumber === OFFICIAL_WHATSAPP_PLACEHOLDER) {
    return null;
  }
  return buildWhatsAppUrl(officialNumber, `VERIFY ${nonce}`);
}

/**
 * Compares `X-HK-Webhook-Secret` against `WEBHOOK_SHARED_SECRET` in constant time.
 * Checks buffer byte lengths before `crypto.timingSafeEqual` so mismatched secret lengths
 * fail cleanly instead of throwing `RangeError` (`docs/06-SECURITY-ANTIFRAUD.md` §4.2).
 *
 * @param providedHeader - Header value received on the webhook request.
 * @param expectedSecret - Expected secret (defaults to `process.env.WEBHOOK_SHARED_SECRET`).
 * @returns `true` only when both secrets are non-empty and byte-identical.
 */
export function verifyWebhookSecret(
  providedHeader: string | null,
  expectedSecret: string | undefined = process.env.WEBHOOK_SHARED_SECRET?.trim()
): boolean {
  if (!providedHeader || !expectedSecret) {
    return false;
  }

  const providedBuf = Buffer.from(providedHeader, "utf8");
  const expectedBuf = Buffer.from(expectedSecret, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return timingSafeEqual(providedBuf, expectedBuf);
}

/**
 * Extracts a verification nonce (`HK-XXXX...`) from inbound WhatsApp message text.
 * Accepts both `VERIFY HK-7392AB` and bare `HK-7392AB` (case-insensitive) in case a
 * Dhaka mobile user accidentally trims the leading `VERIFY` keyword before hitting Send.
 *
 * @param messageText - Inbound WhatsApp message body.
 * @returns Uppercase nonce string or `null` if none matched.
 */
export function extractNonceFromText(messageText: string): string | null {
  const match = /\b(?:VERIFY\s+)?(HK-[A-Z0-9]{4,12})\b/i.exec(messageText);
  return match?.[1] ? match[1].toUpperCase() : null;
}

/**
 * Finds or creates a user in `public.users` by canonical `+8801` WhatsApp number.
 * Never sets or overwrites `role` on conflict so elevated accounts (`admin`, `kitchen`,
 * `coach`) cannot be downgraded or escalated via sign-in payloads.
 */
async function upsertUserByWhatsapp(params: {
  whatsappNumber: CanonicalBdPhone;
  displayName: string;
  isExplicitName: boolean;
  areaSlug?: string;
}): Promise<PublicUserDTO> {
  // Offline dev/CI fallback when Supabase env vars are unset outside Vercel production.
  if (isOfflineAuthFallbackEnabled()) {
    const { usersById, userIdByPhone } = getOfflineAuthUserStore();
    const existingId = userIdByPhone.get(params.whatsappNumber);
    const existing = existingId ? usersById.get(existingId) : undefined;

    if (existing) {
      const updated = {
        ...existing,
        display_name: params.isExplicitName ? params.displayName : existing.display_name,
        area_slug: params.areaSlug ?? existing.area_slug,
      };
      usersById.set(existing.id, updated);
      return {
        id: updated.id,
        display_name: updated.display_name,
        area_slug: updated.area_slug,
        role: updated.role,
      };
    }

    const created = {
      id: randomUUID(),
      whatsapp_number: params.whatsappNumber,
      display_name: params.displayName,
      area_slug: params.areaSlug ?? null,
      role: "user" as const,
    };
    usersById.set(created.id, created);
    userIdByPhone.set(params.whatsappNumber, created.id);
    return {
      id: created.id,
      display_name: created.display_name,
      area_slug: created.area_slug,
      role: created.role,
    };
  }

  const supabase = createSupabaseAdminClient();

  const { data: existing, error: selectError } = await supabase
    .from("users")
    .select("id, display_name, area_slug, role")
    .eq("whatsapp_number", params.whatsappNumber)
    .maybeSingle();

  if (selectError) {
    throw new Error(`Failed to lookup user: ${selectError.message}`);
  }

  if (existing) {
    const shouldUpdateName =
      params.isExplicitName && params.displayName !== existing.display_name;
    const shouldUpdateArea =
      Boolean(params.areaSlug) && params.areaSlug !== existing.area_slug;

    if (!shouldUpdateName && !shouldUpdateArea) {
      return existing;
    }

    const { data: updated, error: updateError } = await supabase
      .from("users")
      .update({
        ...(shouldUpdateName ? { display_name: params.displayName } : {}),
        ...(shouldUpdateArea ? { area_slug: params.areaSlug } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)
      .select("id, display_name, area_slug, role")
      .single();

    if (updateError || !updated) {
      throw new Error(`Failed to update user profile: ${updateError?.message ?? "unknown"}`);
    }

    return updated;
  }

  const { data: inserted, error: insertError } = await supabase
    .from("users")
    .insert({
      whatsapp_number: params.whatsappNumber,
      display_name: params.displayName,
      area_slug: params.areaSlug ?? null,
    })
    .select("id, display_name, area_slug, role")
    .single();

  if (insertError) {
    // Handle concurrent first-time sign-in race cleanly by re-reading the winning row.
    if (insertError.code === "23505") {
      const { data: raced, error: raceError } = await supabase
        .from("users")
        .select("id, display_name, area_slug, role")
        .eq("whatsapp_number", params.whatsappNumber)
        .single();
      if (!raceError && raced) {
        return raced;
      }
    }
    throw new Error(`Failed to create user: ${insertError.message}`);
  }

  if (!inserted) {
    throw new Error("User insert returned empty row.");
  }

  return inserted;
}

/**
 * Initiates WhatsApp authentication in either `whatsapp_inbound` (nonce + `wa.me` link)
 * or `instant_soft_verify` (immediate user upsert + signed `hk_session` JWT) mode.
 *
 * @param input - Validated `WhatsappInitInput` payload.
 * @returns Mode-specific response payload and optional `sessionToken` for cookie issuance.
 */
export async function initWhatsappAuth(
  input: WhatsappInitInput
): Promise<InitWhatsappAuthResult> {
  const parsedPhone = parseBdPhone(input.phone);
  if (!parsedPhone.ok) {
    return {
      ok: false,
      status: 400,
      error: {
        code: "INVALID_PHONE",
        message: parsedPhone.message,
      },
    };
  }

  const { displayName, isExplicitName } = resolveDisplayName(input);
  const mode = getAuthMode();
  const officialWhatsappNumber = getOfficialWhatsappNumber();

  if (mode === "instant_soft_verify") {
    const user = await upsertUserByWhatsapp({
      whatsappNumber: parsedPhone.phone,
      displayName,
      isExplicitName,
      areaSlug: input.areaSlug,
    });
    const sessionToken = await signSessionToken({
      userId: user.id,
      role: user.role,
    });

    return {
      ok: true,
      sessionToken,
      data: {
        mode,
        verified: true,
        verificationId: null,
        nonce: null,
        expiresAt: null,
        waVerifyUrl: null,
        officialWhatsappNumber,
        user,
      },
    };
  }

  // Generate 24-bit cryptographically random hex nonce (16.7M combinations) for 5-min window.
  const nonce = `HK-${randomBytes(3).toString("hex").toUpperCase()}`;
  const expiresAt = new Date(Date.now() + NONCE_TTL_MS).toISOString();
  const supabase = createSupabaseAdminClient();

  const { data: created, error } = await supabase
    .from("whatsapp_verifications")
    .insert({
      whatsapp_number: parsedPhone.phone,
      display_name: displayName,
      nonce,
      status: "pending",
      expires_at: expiresAt,
    })
    .select("id, nonce, expires_at")
    .single();

  if (error || !created) {
    return {
      ok: false,
      status: 500,
      error: {
        code: "DATABASE_ERROR",
        message: "Unable to create WhatsApp verification session.",
      },
    };
  }

  return {
    ok: true,
    sessionToken: null,
    data: {
      mode,
      verified: false,
      verificationId: created.id,
      nonce: created.nonce,
      expiresAt: created.expires_at,
      waVerifyUrl: buildVerificationWhatsappUrl(created.nonce),
      officialWhatsappNumber,
      user: null,
    },
  };
}

/**
 * Polls a pending `whatsapp_verifications` record by `verificationId` or `nonce`.
 * Marks expired pending records automatically and issues an `hk_session` JWT once verified.
 *
 * @param query - Validated `verificationId` or `nonce` query params.
 * @returns Current verification state plus `sessionToken` & `PublicUserDTO` when verified.
 */
export async function checkWhatsappVerificationStatus(
  query: WhatsappStatusQuery
): Promise<CheckWhatsappStatusResult> {
  const supabase = createSupabaseAdminClient();

  let builder = supabase
    .from("whatsapp_verifications")
    .select("id, whatsapp_number, display_name, nonce, status, expires_at, verified_at");

  if (query.verificationId) {
    builder = builder.eq("id", query.verificationId);
  } else if (query.nonce) {
    builder = builder.eq("nonce", query.nonce);
  }

  const { data: record, error } = await builder.maybeSingle();
  if (error) {
    return {
      ok: false,
      status: 500,
      error: {
        code: "DATABASE_ERROR",
        message: "Unable to check verification status.",
      },
    };
  }

  if (!record) {
    return {
      ok: false,
      status: 404,
      error: {
        code: "VERIFICATION_NOT_FOUND",
        message: "Verification request not found.",
      },
    };
  }

  if (record.status === "pending" && Date.parse(record.expires_at) <= Date.now()) {
    await supabase
      .from("whatsapp_verifications")
      .update({ status: "expired" })
      .eq("id", record.id)
      .eq("status", "pending");

    return {
      ok: true,
      sessionToken: null,
      data: {
        verificationId: record.id,
        nonce: record.nonce,
        status: "expired",
        verified: false,
        user: null,
      },
    };
  }

  if (record.status !== "verified") {
    return {
      ok: true,
      sessionToken: null,
      data: {
        verificationId: record.id,
        nonce: record.nonce,
        status: record.status,
        verified: false,
        user: null,
      },
    };
  }

  const canonicalPhone = parseBdPhone(record.whatsapp_number);
  if (!canonicalPhone.ok) {
    return {
      ok: false,
      status: 500,
      error: {
        code: "DATABASE_ERROR",
        message: "Stored verification phone number is invalid.",
      },
    };
  }

  const hasCustomName =
    record.display_name.trim().length >= 2 &&
    record.display_name.trim() !== "HealthyKhai User";

  const user = await upsertUserByWhatsapp({
    whatsappNumber: canonicalPhone.phone,
    displayName: record.display_name,
    isExplicitName: hasCustomName,
  });
  const sessionToken = await signSessionToken({
    userId: user.id,
    role: user.role,
  });

  return {
    ok: true,
    sessionToken,
    data: {
      verificationId: record.id,
      nonce: record.nonce,
      status: "verified",
      verified: true,
      user,
    },
  };
}

/**
 * Verifies an inbound WhatsApp message webhook (`VERIFY HK-XXXXXX`) from n8n / Meta
 * Cloud API. Enforces sender-phone ownership against the stored nonce row so an attacker
 * cannot confirm another user's pending verification nonce from their own phone.
 *
 * @param input - Validated `{ senderPhone, text | messageText }` webhook payload.
 * @returns Verification result or structured HTTP error status (`400`/`403`/`404`/`410`).
 */
export async function verifyInboundWhatsappNonce(
  input: WhatsappWebhookInput
): Promise<VerifyInboundNonceResult> {
  const parsedSender = parseBdPhone(input.senderPhone);
  if (!parsedSender.ok) {
    return {
      ok: false,
      status: 400,
      error: {
        code: "INVALID_PHONE",
        message: parsedSender.message,
      },
    };
  }

  const nonce = extractNonceFromText(extractWebhookMessageText(input));
  if (!nonce) {
    return {
      ok: false,
      status: 400,
      error: {
        code: "NONCE_NOT_FOUND",
        message: "No verification code found in message text.",
      },
    };
  }

  const supabase = createSupabaseAdminClient();
  const { data: record, error } = await supabase
    .from("whatsapp_verifications")
    .select("id, whatsapp_number, nonce, status, expires_at")
    .eq("nonce", nonce)
    .maybeSingle();

  if (error) {
    return {
      ok: false,
      status: 500,
      error: {
        code: "DATABASE_ERROR",
        message: "Unable to query verification nonce.",
      },
    };
  }

  if (!record) {
    return {
      ok: false,
      status: 404,
      error: {
        code: "VERIFICATION_NOT_FOUND",
        message: "Verification code not found.",
      },
    };
  }

  // Prevent nonce hijacking: carrier-verified WhatsApp sender MUST match the initiator phone.
  if (record.whatsapp_number !== parsedSender.phone) {
    return {
      ok: false,
      status: 403,
      error: {
        code: "PHONE_MISMATCH",
        message: "Sender WhatsApp number does not match this verification request.",
      },
    };
  }

  if (
    record.status === "expired" ||
    (record.status === "pending" && Date.parse(record.expires_at) <= Date.now())
  ) {
    if (record.status === "pending") {
      await supabase
        .from("whatsapp_verifications")
        .update({ status: "expired" })
        .eq("id", record.id)
        .eq("status", "pending");
    }

    return {
      ok: false,
      status: 410,
      error: {
        code: "VERIFICATION_EXPIRED",
        message: "Verification code has expired. Please request a new code.",
      },
    };
  }

  if (record.status === "verified") {
    return {
      ok: true,
      data: {
        verificationId: record.id,
        nonce: record.nonce,
        verified: true,
        alreadyVerified: true,
      },
    };
  }

  const { error: updateError } = await supabase
    .from("whatsapp_verifications")
    .update({
      status: "verified",
      verified_at: new Date().toISOString(),
    })
    .eq("id", record.id)
    .eq("status", "pending");

  if (updateError) {
    return {
      ok: false,
      status: 500,
      error: {
        code: "DATABASE_ERROR",
        message: "Unable to mark verification as complete.",
      },
    };
  }

  return {
    ok: true,
    data: {
      verificationId: record.id,
      nonce: record.nonce,
      verified: true,
      alreadyVerified: false,
    },
  };
}
