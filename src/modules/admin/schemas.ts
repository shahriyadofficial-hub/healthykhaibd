/**
 * Strict Zod validation schemas for HealthyKhai's protected `/admin` operations console
 * and all `/api/admin/*` Route Handlers.
 * Implements docs/02-PRD.md (Story 6.2), docs/03-TRD.md (§4),
 * docs/04-DATABASE-RLS.md (§4), and docs/06-SECURITY-ANTIFRAUD.md (§3.2, §4.2).
 */
import { z } from "zod";
import { parseBdPhone } from "@/lib/bd-phone";
import {
  KITCHEN_DELIVERY_SLOT_VALUES,
  KITCHEN_DIET_TAG_VALUES,
  MENU_ITEM_CATEGORY_VALUES,
} from "@/modules/kitchens/schemas";
import { DHAKA_AREAS } from "@/modules/ojon-profile/calculations";

const VALID_DHAKA_AREA_SLUG_SET = new Set<string>(
  DHAKA_AREAS.map((area) => area.slug)
);

/**
 * Canonical verification tiers matching `public.kitchens.verification_tier` CHECK constraint.
 */
export const KITCHEN_VERIFICATION_TIER_VALUES = [
  "listed",
  "tasted",
  "verified_partner",
] as const;

export type KitchenVerificationTierValue =
  (typeof KITCHEN_VERIFICATION_TIER_VALUES)[number];

/**
 * Coerces blank/whitespace-only strings to `undefined` so optional form fields validate cleanly.
 */
function emptyStringToUndefined(value: unknown): unknown {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
}

/**
 * Coerces blank strings to `undefined` while preserving explicit `null` for nullable patch fields.
 */
function blankStringToUndefinedPreserveNull(value: unknown): unknown {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
}

/**
 * Validates strict `https://` URLs without embedded credentials to prevent stored XSS
 * (`javascript:`, `data:`, `vbscript:`) or insecure links across admin-published records.
 */
function refineStrictHttpsUrl(raw: string, ctx: z.RefinementCtx): void {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Please enter a valid https:// URL.",
    });
    return;
  }

  if (parsed.protocol !== "https:") {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "URLs must start with https://.",
    });
    return;
  }

  if (parsed.username || parsed.password || !parsed.hostname.includes(".")) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Please enter a valid public https:// URL.",
    });
  }
}

const optionalHttpsUrlSchema = z.preprocess(
  emptyStringToUndefined,
  z
    .string()
    .trim()
    .max(300, "URL must be 300 characters or fewer.")
    .superRefine(refineStrictHttpsUrl)
    .optional()
);

const nullableOptionalHttpsUrlSchema = z.preprocess(
  blankStringToUndefinedPreserveNull,
  z
    .union([
      z.null(),
      z
        .string()
        .trim()
        .max(300, "URL must be 300 characters or fewer.")
        .superRefine(refineStrictHttpsUrl),
    ])
    .optional()
);

/**
 * Validates either a safe local asset path (`/images/...`) or a strict `https://` URL
 * for kitchen hero imagery.
 */
const safeHeroImageUrlSchema = z.preprocess(
  emptyStringToUndefined,
  z
    .string()
    .trim()
    .max(300, "Hero image URL must be 300 characters or fewer.")
    .superRefine((raw, ctx) => {
      if (raw.startsWith("/")) {
        // Block protocol-relative URLs (`//evil.example`) that bypass scheme validation.
        if (raw.startsWith("//")) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Relative image paths cannot start with //.",
          });
        }
        return;
      }
      refineStrictHttpsUrl(raw, ctx);
    })
    .optional()
);

/**
 * Normalizes optional Bangladeshi mobile numbers (including Bengali digits `০-৯`)
 * into canonical E.164 `+8801[3-9]XXXXXXXX` (`AGENTS.md` §4.3).
 */
const optionalBdPhoneSchema = z.preprocess(
  emptyStringToUndefined,
  z
    .string()
    .trim()
    .max(32, "Phone number is too long.")
    .transform((raw, ctx) => {
      const parsed = parseBdPhone(raw);
      if (!parsed.ok) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: parsed.message,
        });
        return z.NEVER;
      }
      return parsed.phone;
    })
    .optional()
);

/**
 * Shared UUID route parameter schema for admin `[id]` endpoints.
 */
export const adminIdParamSchema = z.object({
  id: z
    .string({ required_error: "Resource ID is required." })
    .trim()
    .uuid("Invalid resource ID format."),
});

export type AdminIdParamInput = z.infer<typeof adminIdParamSchema>;

/**
 * Request body schema for `POST /api/admin/reviews/[id]/moderate`.
 */
export const moderateReviewSchema = z.object({
  decision: z.enum(["approve", "reject"], {
    errorMap: () => ({
      message: "Decision must be either 'approve' or 'reject'.",
    }),
  }),
  reason: z.preprocess(
    emptyStringToUndefined,
    z
      .string()
      .trim()
      .max(400, "Moderation note must be 400 characters or fewer.")
      .optional()
  ),
});

export type ModerateReviewInput = z.infer<typeof moderateReviewSchema>;

/**
 * Request body schema for `POST /api/admin/withdrawals/[id]/pay`.
 * Requires a provider transaction reference (`>= 4` chars) for payout auditability.
 */
export const payWithdrawalSchema = z.object({
  providerTxnId: z
    .string({ required_error: "Provider transaction ID is required." })
    .trim()
    .min(4, "Provider transaction ID must be at least 4 characters.")
    .max(120, "Provider transaction ID must be 120 characters or fewer."),
});

export type PayWithdrawalInput = z.infer<typeof payWithdrawalSchema>;

const areaSlugsArraySchema = z
  .array(z.string().trim().min(1))
  .min(1, "Select at least one Dhaka delivery area.")
  .max(DHAKA_AREAS.length, "Too many areas selected.")
  .transform((slugs) => Array.from(new Set(slugs)))
  .refine(
    (slugs) => slugs.every((slug) => VALID_DHAKA_AREA_SLUG_SET.has(slug)),
    "One or more selected Dhaka areas are invalid."
  );

const dietTagsArraySchema = z
  .array(z.enum(KITCHEN_DIET_TAG_VALUES))
  .min(1, "Select at least one diet tag.")
  .max(KITCHEN_DIET_TAG_VALUES.length)
  .transform((tags) => Array.from(new Set(tags)));

const deliverySlotsArraySchema = z
  .array(z.enum(KITCHEN_DELIVERY_SLOT_VALUES))
  .min(1, "Select at least one delivery slot.")
  .max(KITCHEN_DELIVERY_SLOT_VALUES.length)
  .transform((slots) => Array.from(new Set(slots)));

/**
 * Request body schema for `POST /api/admin/kitchens`.
 * Creates a kitchen catalog entry and optional locked `kitchen_contacts` row.
 */
export const adminCreateKitchenSchema = z.object({
  name: z
    .string({ required_error: "Kitchen name is required." })
    .trim()
    .min(2, "Kitchen name must be at least 2 characters.")
    .max(100, "Kitchen name must be 100 characters or fewer."),
  slug: z.preprocess(
    emptyStringToUndefined,
    z
      .string()
      .trim()
      .toLowerCase()
      .min(3, "Slug must be at least 3 characters.")
      .max(80, "Slug must be 80 characters or fewer.")
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug may only contain lowercase letters, numbers, and hyphens.")
      .optional()
  ),
  tagline: z
    .string({ required_error: "Tagline is required." })
    .trim()
    .min(4, "Tagline must be at least 4 characters.")
    .max(140, "Tagline must be 140 characters or fewer."),
  description: z
    .string({ required_error: "Description is required." })
    .trim()
    .min(10, "Description must be at least 10 characters.")
    .max(1200, "Description must be 1,200 characters or fewer."),
  heroImageUrl: safeHeroImageUrlSchema,
  areaSlugs: areaSlugsArraySchema,
  minMealPrice: z.coerce
    .number({
      required_error: "Starting meal price is required.",
      invalid_type_error: "Starting meal price must be a number in BDT.",
    })
    .int("Starting meal price must be a whole number in BDT.")
    .min(50, "Starting meal price must be at least ৳50.")
    .max(5000, "Starting meal price must be ৳5,000 or less."),
  demoPrice: z.preprocess(
    blankStringToUndefinedPreserveNull,
    z
      .union([
        z.null(),
        z.coerce
          .number({ invalid_type_error: "Demo price must be a number in BDT." })
          .int("Demo price must be a whole number in BDT.")
          .min(50, "Demo price must be at least ৳50.")
          .max(5000, "Demo price must be ৳5,000 or less."),
      ])
      .optional()
  ),
  demoOfferText: z.preprocess(
    blankStringToUndefinedPreserveNull,
    z
      .union([
        z.null(),
        z
          .string()
          .trim()
          .max(120, "Demo offer text must be 120 characters or fewer."),
      ])
      .optional()
  ),
  dietTags: dietTagsArraySchema,
  deliverySlots: deliverySlotsArraySchema,
  verificationTier: z
    .enum(KITCHEN_VERIFICATION_TIER_VALUES)
    .default("listed"),
  isActive: z.boolean().default(false),
  whatsappNumber: optionalBdPhoneSchema,
  fbPageUrl: optionalHttpsUrlSchema,
  instagramUrl: optionalHttpsUrlSchema,
  orderInstructions: z.preprocess(
    emptyStringToUndefined,
    z
      .string()
      .trim()
      .max(280, "Order instructions must be 280 characters or fewer.")
      .optional()
  ),
});

export type AdminCreateKitchenInput = z.infer<typeof adminCreateKitchenSchema>;

/**
 * Request body schema for `PATCH /api/admin/kitchens/[id]`.
 * Supports toggling `isActive`, changing `verificationTier`, editing catalog fields,
 * and updating locked `kitchen_contacts` without requiring the full kitchen object.
 */
export const adminUpdateKitchenSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Kitchen name must be at least 2 characters.")
      .max(100, "Kitchen name must be 100 characters or fewer.")
      .optional(),
    tagline: z
      .string()
      .trim()
      .min(4, "Tagline must be at least 4 characters.")
      .max(140, "Tagline must be 140 characters or fewer.")
      .optional(),
    description: z
      .string()
      .trim()
      .min(10, "Description must be at least 10 characters.")
      .max(1200, "Description must be 1,200 characters or fewer.")
      .optional(),
    heroImageUrl: safeHeroImageUrlSchema,
    areaSlugs: areaSlugsArraySchema.optional(),
    minMealPrice: z.coerce
      .number({ invalid_type_error: "Starting meal price must be a number in BDT." })
      .int("Starting meal price must be a whole number in BDT.")
      .min(50, "Starting meal price must be at least ৳50.")
      .max(5000, "Starting meal price must be ৳5,000 or less.")
      .optional(),
    demoPrice: z.preprocess(
      blankStringToUndefinedPreserveNull,
      z
        .union([
          z.null(),
          z.coerce
            .number({ invalid_type_error: "Demo price must be a number in BDT." })
            .int("Demo price must be a whole number in BDT.")
            .min(50, "Demo price must be at least ৳50.")
            .max(5000, "Demo price must be ৳5,000 or less."),
        ])
        .optional()
    ),
    demoOfferText: z.preprocess(
      blankStringToUndefinedPreserveNull,
      z
        .union([
          z.null(),
          z
            .string()
            .trim()
            .max(120, "Demo offer text must be 120 characters or fewer."),
        ])
        .optional()
    ),
    dietTags: dietTagsArraySchema.optional(),
    deliverySlots: deliverySlotsArraySchema.optional(),
    verificationTier: z.enum(KITCHEN_VERIFICATION_TIER_VALUES).optional(),
    isActive: z.boolean().optional(),
    whatsappNumber: optionalBdPhoneSchema,
    fbPageUrl: nullableOptionalHttpsUrlSchema,
    instagramUrl: nullableOptionalHttpsUrlSchema,
    orderInstructions: z.preprocess(
      blankStringToUndefinedPreserveNull,
      z
        .union([
          z.null(),
          z
            .string()
            .trim()
            .max(280, "Order instructions must be 280 characters or fewer."),
        ])
        .optional()
    ),
  })
  .refine(
    (payload) =>
      Object.values(payload).some((value) => value !== undefined),
    {
      message: "Provide at least one kitchen field to update.",
    }
  );

export type AdminUpdateKitchenInput = z.infer<typeof adminUpdateKitchenSchema>;

/**
 * Query parameter schema for `GET /api/admin/leads/export`.
 */
export const leadsExportQuerySchema = z.object({
  days: z.preprocess(
    emptyStringToUndefined,
    z.coerce
      .number({ invalid_type_error: "days must be a valid integer." })
      .int("days must be a whole number.")
      .min(1, "days must be at least 1.")
      .max(90, "days cannot exceed 90.")
      .default(7)
  ),
  format: z.preprocess(
    emptyStringToUndefined,
    z.enum(["csv", "json", "whatsapp"]).default("csv")
  ),
});

export type LeadsExportQueryInput = z.infer<typeof leadsExportQuerySchema>;

/**
 * Single participating kitchen breakdown inside `ad_pool_cycles.participating_kitchens`.
 */
export const adPoolParticipantSchema = z.object({
  kitchenId: z
    .string({ required_error: "Kitchen ID is required." })
    .trim()
    .uuid("Invalid kitchen ID format."),
  name: z
    .string({ required_error: "Kitchen name is required." })
    .trim()
    .min(2, "Kitchen name must be at least 2 characters.")
    .max(120, "Kitchen name must be 120 characters or fewer."),
  contributionBdt: z.coerce
    .number({ invalid_type_error: "Contribution must be a number in BDT." })
    .int("Contribution must be a whole number in BDT.")
    .min(0, "Contribution cannot be negative.")
    .max(500000, "Contribution looks too high."),
  reveals: z.coerce
    .number({ invalid_type_error: "Reveals must be a number." })
    .int("Reveals must be a whole number.")
    .min(0, "Reveals cannot be negative.")
    .max(100000, "Reveals looks too high.")
    .default(0),
});

export type AdPoolParticipantInput = z.infer<typeof adPoolParticipantSchema>;

/**
 * Request body schema for `POST /api/admin/ad-pool`.
 * Publishes or updates a weekly transparent Co-Op Meta Ad cycle for a Dhaka cluster.
 */
export const publishAdPoolCycleSchema = z.object({
  clusterId: z
    .string({ required_error: "Cluster ID is required." })
    .trim()
    .min(2, "Cluster ID must be at least 2 characters.")
    .max(64, "Cluster ID must be 64 characters or fewer.")
    .regex(
      /^[a-z0-9_-]+$/i,
      "Cluster ID may only contain letters, numbers, underscores, and hyphens."
    ),
  weekStart: z
    .string({ required_error: "Week start date is required." })
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Week start must be a YYYY-MM-DD date.")
    .refine((value) => {
      const parsed = new Date(`${value}T00:00:00Z`);
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
    }, "Week start must be a valid calendar date."),
  totalSpendBdt: z.coerce
    .number({
      required_error: "Total ad spend is required.",
      invalid_type_error: "Total ad spend must be a number in BDT.",
    })
    .int("Total ad spend must be a whole number in BDT.")
    .min(0, "Total ad spend cannot be negative.")
    .max(5000000, "Total ad spend exceeds maximum limit."),
  participatingKitchens: z
    .array(adPoolParticipantSchema)
    .min(1, "Include at least one participating kitchen.")
    .max(50, "Cannot exceed 50 participating kitchens per cycle."),
  leadsGenerated: z.coerce
    .number({
      required_error: "Leads generated count is required.",
      invalid_type_error: "Leads generated must be a number.",
    })
    .int("Leads generated must be a whole number.")
    .min(0, "Leads generated cannot be negative.")
    .max(1000000, "Leads generated exceeds maximum limit."),
  proofScreenshotUrl: optionalHttpsUrlSchema,
});

export type PublishAdPoolCycleInput = z.infer<typeof publishAdPoolCycleSchema>;

/**
 * Route params schema for `/api/admin/kitchens/[id]/menu/[itemId]`.
 */
export const adminMenuItemParamSchema = z.object({
  id: z.string().trim().uuid("Invalid kitchen ID."),
  itemId: z.string().trim().uuid("Invalid menu item ID."),
});

/**
 * Restricts menu dish imagery strictly to local `/images/...` assets or Supabase
 * `public-media` public storage objects (`AGENTS.md` §4.5, T-33).
 */
const safeMenuImageUrlSchema = z.preprocess(
  blankStringToUndefinedPreserveNull,
  z
    .union([
      z.null(),
      z
        .string()
        .trim()
        .max(400, "Image URL must be 400 characters or fewer.")
        .superRefine((raw, ctx) => {
          if (raw.startsWith("/images/")) {
            if (raw.includes("..")) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Relative image path cannot traverse directories.",
              });
            }
            return;
          }
          refineStrictHttpsUrl(raw, ctx);
          if (!raw.includes("/storage/v1/object/public/public-media/")) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Menu image URL must reside in the public-media bucket or /images/.",
            });
          }
        }),
    ])
    .optional()
);

export const adminCreateMenuItemSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Dish name must be at least 2 characters.")
    .max(120, "Dish name must be 120 characters or fewer."),
  description: z.preprocess(
    blankStringToUndefinedPreserveNull,
    z
      .union([
        z.null(),
        z.string().trim().max(500, "Description must be 500 characters or fewer."),
      ])
      .optional()
  ),
  category: z.enum(MENU_ITEM_CATEGORY_VALUES, {
    errorMap: () => ({ message: "Category must be demo, daily, weekly, or monthly." }),
  }),
  priceBdt: z.coerce
    .number({ invalid_type_error: "Price must be a number in BDT." })
    .int("Price must be a whole number in BDT.")
    .min(30, "Price must be at least ৳30.")
    .max(30000, "Price must be ৳30,000 or less."),
  caloriesEst: z.preprocess(
    blankStringToUndefinedPreserveNull,
    z
      .union([
        z.null(),
        z.coerce.number().int().min(30).max(5000),
      ])
      .optional()
  ),
  proteinGEst: z.preprocess(
    blankStringToUndefinedPreserveNull,
    z
      .union([
        z.null(),
        z.coerce.number().int().min(0).max(400),
      ])
      .optional()
  ),
  imageUrl: safeMenuImageUrlSchema,
  isAvailable: z.boolean().default(true),
});

export type AdminCreateMenuItemInput = z.infer<typeof adminCreateMenuItemSchema>;

export const adminUpdateMenuItemSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.preprocess(
      blankStringToUndefinedPreserveNull,
      z.union([z.null(), z.string().trim().max(500)]).optional()
    ),
    category: z.enum(MENU_ITEM_CATEGORY_VALUES).optional(),
    priceBdt: z.coerce.number().int().min(30).max(30000).optional(),
    caloriesEst: z.preprocess(
      blankStringToUndefinedPreserveNull,
      z.union([z.null(), z.coerce.number().int().min(30).max(5000)]).optional()
    ),
    proteinGEst: z.preprocess(
      blankStringToUndefinedPreserveNull,
      z.union([z.null(), z.coerce.number().int().min(0).max(400)]).optional()
    ),
    imageUrl: safeMenuImageUrlSchema,
    isAvailable: z.boolean().optional(),
  })
  .refine((payload) => Object.values(payload).some((val) => val !== undefined), {
    message: "Provide at least one menu field to update.",
  });

export type AdminUpdateMenuItemInput = z.infer<typeof adminUpdateMenuItemSchema>;
