/**
 * Zod validation schemas and FormData extraction helpers for verified meal reviews.
 * Implements field constraints from docs/02-PRD.md (Story 4.1) and docs/04-DATABASE-RLS.md (§3).
 */
import { z } from "zod";
import { parseBdPhone } from "@/lib/bd-phone";

/**
 * Normalizes blank/whitespace-only FormData strings to `undefined` so optional
 * fields from HTML `<form>` inputs do not trigger false format errors.
 */
function emptyToUndefined(value: unknown): unknown {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length === 0 ? undefined : trimmed;
  }
  return value;
}

/**
 * Parses a strict 1–5 integer star rating from either a JSON number or a FormData
 * string (`"1"`–`"5"`), rejecting decimals, empty strings, and out-of-range values.
 */
function parseRatingValue(value: unknown): unknown {
  if (typeof value === "number") {
    return value;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^[1-5]$/.test(trimmed)) {
      return Number(trimmed);
    }
    return trimmed;
  }
  return value;
}

const requiredRatingSchema = z.preprocess(
  parseRatingValue,
  z
    .number({ message: "Rating must be a whole number between 1 and 5." })
    .int("Rating must be a whole number between 1 and 5.")
    .min(1, "Rating must be between 1 and 5.")
    .max(5, "Rating must be between 1 and 5.")
);

const optionalRatingSchema = z.preprocess((value) => {
  const normalized = emptyToUndefined(value);
  return normalized === undefined ? undefined : parseRatingValue(normalized);
}, requiredRatingSchema.optional());

const optionalUuidSchema = z.preprocess(
  emptyToUndefined,
  z.string().uuid("Invalid UUID format.").optional()
);

const optionalDemoCodeSchema = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .min(4, "Demo code must be at least 4 characters.")
    .max(32, "Demo code must be at most 32 characters.")
    .regex(/^[A-Za-z0-9-]+$/, "Demo code may only contain letters, digits, and hyphens.")
    .optional()
);

/**
 * Canonical validation schema for multipart text fields submitted to `POST /api/reviews`.
 * Mirrors `public.reviews` constraints (`rating_* BETWEEN 1 AND 5`, `trim(comment) >= 20`).
 */
export const reviewSubmissionSchema = z.object({
  kitchenId: z.string().trim().uuid("Kitchen ID must be a valid UUID."),
  leadRevealId: optionalUuidSchema,
  demoCode: optionalDemoCodeSchema,
  ratingOverall: requiredRatingSchema,
  ratingTaste: optionalRatingSchema,
  ratingHygiene: optionalRatingSchema,
  ratingPortion: optionalRatingSchema,
  ratingDelivery: optionalRatingSchema,
  comment: z
    .string({ message: "Please share your honest meal review (at least 20 characters)." })
    .trim()
    .min(20, "Review comment must be at least 20 characters.")
    .max(1500, "Review comment must be at most 1500 characters."),
});

/** Validated text fields for `POST /api/reviews`. */
export type ReviewSubmissionFields = z.infer<typeof reviewSubmissionSchema>;

/** Extracted multipart fields and binary file slots prior to schema + magic-byte checks. */
export interface ExtractedReviewFormData {
  readonly rawFields: Record<string, unknown>;
  readonly mealPhoto: Blob | null;
  readonly receipt: Blob | null;
}

function getStringField(
  formData: FormData,
  primaryKey: string,
  fallbackKey?: string
): unknown {
  const primary = formData.get(primaryKey);
  if (primary !== null) {
    return typeof primary === "string" ? primary : undefined;
  }
  if (fallbackKey) {
    const fallback = formData.get(fallbackKey);
    if (fallback !== null) {
      return typeof fallback === "string" ? fallback : undefined;
    }
  }
  return undefined;
}

function getFileField(formData: FormData, keys: readonly string[]): Blob | null {
  for (const key of keys) {
    const entry = formData.get(key);
    if (entry instanceof Blob) {
      return entry;
    }
  }
  return null;
}

/**
 * Extracts review text fields and file attachments from a `multipart/form-data` payload.
 * Accepts canonical camelCase keys (`kitchenId`, `mealPhoto`, `receipt`) with snake_case
 * fallbacks (`kitchen_id`, `meal_photo`, `receipt_photo`) for client ergonomics.
 *
 * Why blank unnamed receipt check: HTML `<input type="file" name="receipt">` submits a
 * 0-byte unnamed `File` when left unselected; treating that specific browser artifact as
 * `null` prevents spurious `EMPTY_FILE` errors on optional receipt slots.
 *
 * @param formData - Parsed `FormData` from `POST /api/reviews`.
 * @returns Raw field map for Zod validation plus `mealPhoto` and optional `receipt` Blobs.
 */
export function extractReviewFormData(formData: FormData): ExtractedReviewFormData {
  const mealPhoto = getFileField(formData, ["mealPhoto", "meal_photo"]);
  let receipt = getFileField(formData, ["receipt", "receiptPhoto", "receipt_photo"]);

  if (receipt && receipt.size === 0) {
    const filename = "name" in receipt && typeof receipt.name === "string" ? receipt.name : "";
    if (filename.trim() === "") {
      receipt = null;
    }
  }

  return {
    rawFields: {
      kitchenId: getStringField(formData, "kitchenId", "kitchen_id"),
      leadRevealId: getStringField(formData, "leadRevealId", "lead_reveal_id"),
      demoCode: getStringField(formData, "demoCode", "demo_code"),
      ratingOverall: getStringField(formData, "ratingOverall", "rating_overall"),
      ratingTaste: getStringField(formData, "ratingTaste", "rating_taste"),
      ratingHygiene: getStringField(formData, "ratingHygiene", "rating_hygiene"),
      ratingPortion: getStringField(formData, "ratingPortion", "rating_portion"),
      ratingDelivery: getStringField(formData, "ratingDelivery", "rating_delivery"),
      comment: getStringField(formData, "comment"),
    },
    mealPhoto,
    receipt,
  };
}

/**
 * Zod validation schema for instant partner kitchen voucher redemption (`৳20–৳50`).
 * Implements docs/02-PRD.md (Story 4.3) and docs/04-DATABASE-RLS.md (§4 `request_wallet_redemption`).
 */
export const voucherRedeemSchema = z.object({
  type: z.literal("voucher_redeem"),
  kitchenId: z
    .string({ message: "Please select a partner kitchen for your voucher." })
    .trim()
    .uuid("Please select a valid partner kitchen."),
  amountBdt: z
    .number({ message: "Voucher amount must be a whole number in BDT." })
    .int("Voucher amount must be a whole number in BDT.")
    .min(20, "Minimum partner kitchen voucher amount is ৳20.")
    .max(50, "Maximum partner kitchen voucher amount is ৳50."),
});

/**
 * Zod validation schema for bKash / Nagad cashout requests (`>= ৳100`).
 * Accepts ASCII and Bengali digits (`০-৯`) and normalizes strictly into `+8801[3-9]XXXXXXXX`
 * so `wallet_ledger.payout_number` stays canonical for multi-account fraud detection (`docs/06` §3.2).
 */
export const withdrawalRequestSchema = z.object({
  type: z.literal("withdrawal_request"),
  amountBdt: z
    .number({ message: "Withdrawal amount must be a whole number in BDT." })
    .int("Withdrawal amount must be a whole number in BDT.")
    .min(100, "Minimum bKash / Nagad withdrawal amount is ৳100.")
    .max(10000, "Withdrawal amount exceeds the single-request limit."),
  payoutMethod: z.enum(["bkash", "nagad"], {
    message: "Please choose either bKash or Nagad as your payout method.",
  }),
  payoutNumber: z
    .string({ message: "Please enter your personal bKash or Nagad mobile number." })
    .trim()
    .transform((raw, ctx) => {
      const parsed = parseBdPhone(raw);
      if (!parsed.ok) {
        ctx.addIssue({
          code: "custom",
          message: parsed.message,
        });
        return z.NEVER;
      }
      return parsed.phone;
    }),
});

/**
 * Discriminated union schema validating `POST /api/wallet/redeem` payloads.
 */
export const walletRedeemSchema = z.discriminatedUnion("type", [
  voucherRedeemSchema,
  withdrawalRequestSchema,
]);

/** Validated kitchen voucher redemption payload. */
export type VoucherRedeemInput = z.infer<typeof voucherRedeemSchema>;

/** Validated bKash / Nagad withdrawal request payload. */
export type WithdrawalRequestInput = z.infer<typeof withdrawalRequestSchema>;

/** Validated discriminated union payload for `POST /api/wallet/redeem`. */
export type WalletRedeemInput = z.infer<typeof walletRedeemSchema>;
