/**
 * Zod request/query validation schemas and honeypot guards for WhatsApp auth endpoints.
 * Implements contracts from docs/03-TRD.md (§3–§4) and docs/06-SECURITY-ANTIFRAUD.md (§2.2).
 */
import { z } from "zod";

/**
 * Coerces blank/whitespace-only strings to `undefined` so optional form fields
 * like `fullName: ""` do not trigger min-length validation errors.
 */
function emptyStringToUndefined(value: unknown): unknown {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
}

/**
 * Lightweight pre-validation schema for hidden honeypot fields (`company_website`,
 * `website`, `company`). Checked before full input validation so bots receive a
 * silent `200 OK` no-op without hints or database writes.
 */
export const honeypotSchema = z.object({
  company_website: z.string().max(500).optional(),
  website: z.string().max(500).optional(),
  company: z.string().max(500).optional(),
});

/**
 * Request body schema for `POST /api/auth/whatsapp/init`.
 * Accepts both `fullName` and `name` aliases plus hidden honeypot fields.
 */
export const whatsappInitSchema = z.object({
  phone: z
    .string({ required_error: "Phone number is required." })
    .trim()
    .min(1, "Phone number is required.")
    .max(32, "Phone number is too long."),
  fullName: z.preprocess(
    emptyStringToUndefined,
    z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters.")
      .max(80, "Name must be 80 characters or fewer.")
      .optional()
  ),
  name: z.preprocess(
    emptyStringToUndefined,
    z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters.")
      .max(80, "Name must be 80 characters or fewer.")
      .optional()
  ),
  areaSlug: z.preprocess(
    emptyStringToUndefined,
    z.string().trim().max(64, "Invalid area slug.").optional()
  ),
  company_website: z.string().max(500).optional(),
  website: z.string().max(500).optional(),
  company: z.string().max(500).optional(),
});

export type WhatsappInitInput = z.infer<typeof whatsappInitSchema>;

/**
 * Query parameter schema for `GET /api/auth/whatsapp/status`.
 * Supports polling by either `verificationId` (UUID) or `nonce` (`HK-XXXXXX`).
 */
export const whatsappStatusQuerySchema = z
  .object({
    verificationId: z.preprocess(
      emptyStringToUndefined,
      z.string().trim().uuid("Invalid verificationId format.").optional()
    ),
    nonce: z.preprocess(
      emptyStringToUndefined,
      z
        .string()
        .trim()
        .regex(/^HK-[A-Z0-9]{4,12}$/i, "Invalid verification nonce format.")
        .transform((value) => value.toUpperCase())
        .optional()
    ),
  })
  .refine((value) => Boolean(value.verificationId || value.nonce), {
    message: "Provide either verificationId or nonce.",
  });

export type WhatsappStatusQuery = z.infer<typeof whatsappStatusQuerySchema>;

/**
 * Webhook payload schema for `POST /api/webhooks/whatsapp-verify`.
 * Accepts either `text` or `messageText` for n8n / Meta WhatsApp Cloud API compatibility.
 */
export const whatsappWebhookSchema = z
  .object({
    senderPhone: z
      .string({ required_error: "senderPhone is required." })
      .trim()
      .min(1, "senderPhone is required.")
      .max(32, "senderPhone is too long."),
    text: z.preprocess(
      emptyStringToUndefined,
      z.string().trim().min(1).max(500).optional()
    ),
    messageText: z.preprocess(
      emptyStringToUndefined,
      z.string().trim().min(1).max(500).optional()
    ),
  })
  .refine((value) => Boolean(value.text || value.messageText), {
    message: "Provide text or messageText in webhook payload.",
  });

export type WhatsappWebhookInput = z.infer<typeof whatsappWebhookSchema>;

/**
 * Returns `true` when any hidden honeypot field contains non-whitespace text,
 * indicating automated bot submission.
 *
 * @param payload - Raw or parsed request body object.
 * @returns `true` if a honeypot field was populated.
 */
export function isHoneypotTriggered(payload: unknown): boolean {
  const parsed = honeypotSchema.safeParse(payload);
  if (!parsed.success) return false;
  const { company_website, website, company } = parsed.data;
  return Boolean(
    company_website?.trim() || website?.trim() || company?.trim()
  );
}

/**
 * Resolves the user's display name from `fullName` or `name`, falling back to a
 * valid 2+ char default so `users.display_name` DB check constraint never fails.
 *
 * @param input - Validated `whatsappInitSchema` payload.
 * @returns Resolved display name and whether the caller explicitly supplied one.
 */
export function resolveDisplayName(
  input: Pick<WhatsappInitInput, "fullName" | "name">
): { displayName: string; isExplicitName: boolean } {
  const candidate = (input.fullName ?? input.name)?.trim();
  if (candidate && candidate.length >= 2) {
    return { displayName: candidate, isExplicitName: true };
  }
  return { displayName: "HealthyKhai User", isExplicitName: false };
}

/**
 * Extracts normalized message body from `text` or `messageText` in webhook payloads.
 *
 * @param input - Validated `whatsappWebhookSchema` payload.
 * @returns Trimmed inbound WhatsApp message text.
 */
export function extractWebhookMessageText(input: WhatsappWebhookInput): string {
  return (input.text ?? input.messageText ?? "").trim();
}
