/**
 * Zod parameter and request body validation schemas for the WhatsApp-gated contact reveal API
 * and the public kitchen self-onboarding application endpoint (`POST /api/kitchens/apply`).
 * Implements contracts from docs/02-PRD.md (Stories 3.1, 6.1), docs/03-TRD.md (§4),
 * and docs/04-DATABASE-RLS.md (§4).
 */
import { z } from "zod";
import { parseBdPhone } from "@/lib/bd-phone";
import { DHAKA_AREAS } from "@/modules/ojon-profile/calculations";

/**
 * Coerces blank/whitespace-only strings to `undefined` so optional client fields
 * (such as empty UTM params or unset package selection) validate cleanly.
 */
function emptyStringToUndefined(value: unknown): unknown {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
}

/**
 * Supported polymorphic reveal targets matching `public.reveal_contact_and_log` (`kitchen` | `coach`).
 */
export type RevealTargetType = "kitchen" | "coach";

/**
 * Route parameter schema for `POST /api/kitchens/[id]/reveal`.
 * Enforces strict UUID format before invoking the `SECURITY DEFINER` Postgres RPC.
 */
export const revealParamsSchema = z.object({
  id: z
    .string({ required_error: "Target ID is required." })
    .trim()
    .uuid("Invalid target ID format."),
});

export type RevealParamsInput = z.infer<typeof revealParamsSchema>;

/**
 * JSON body schema for `POST /api/kitchens/[id]/reveal`.
 * Defaults `targetType` to `"kitchen"` so callers can reveal kitchens with an empty `{}` body
 * and seamlessly reuse the same endpoint for `"coach"` reveals in T-18.
 */
export const revealRequestSchema = z.object({
  targetType: z.preprocess(
    emptyStringToUndefined,
    z.enum(["kitchen", "coach"]).default("kitchen")
  ),
  areaSlug: z.preprocess(
    emptyStringToUndefined,
    z.string().trim().max(64, "Area slug is too long.").optional()
  ),
  packageInterest: z.preprocess(
    emptyStringToUndefined,
    z.string().trim().max(140, "Package interest is too long.").optional()
  ),
  utmSource: z.preprocess(
    emptyStringToUndefined,
    z.string().trim().max(80, "UTM source is too long.").optional()
  ),
  company_website: z.string().max(500).optional(),
  website: z.string().max(500).optional(),
  company: z.string().max(500).optional(),
});

export type RevealRequestInput = z.infer<typeof revealRequestSchema>;

/**
 * Canonical diet tags stored in `kitchens.diet_tags` (GIN-indexed for directory filtering).
 */
export const KITCHEN_DIET_TAG_VALUES = [
  "high_protein",
  "low_oil",
  "budget_student",
  "balanced_deshi",
] as const;

export type KitchenDietTagValue = (typeof KITCHEN_DIET_TAG_VALUES)[number];

/**
 * Canonical delivery slots stored in `kitchens.delivery_slots`.
 */
export const KITCHEN_DELIVERY_SLOT_VALUES = ["lunch", "dinner"] as const;

export type KitchenDeliverySlotValue =
  (typeof KITCHEN_DELIVERY_SLOT_VALUES)[number];

/**
 * Canonical menu item categories matching `public.menu_items.category` CHECK constraint.
 */
export const MENU_ITEM_CATEGORY_VALUES = [
  "demo",
  "daily",
  "weekly",
  "monthly",
] as const;

export type MenuItemCategoryValue = (typeof MENU_ITEM_CATEGORY_VALUES)[number];

const VALID_DHAKA_AREA_SLUG_SET = new Set<string>(
  DHAKA_AREAS.map((area) => area.slug)
);

/**
 * Coerces blank strings or `null` to `undefined` for optional numeric inputs
 * so HTML `<input type="number" />` empty values don't become `0`.
 */
function optionalNumericPreprocess(value: unknown): unknown {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
}

/**
 * Strict optional `https://` URL validator for kitchen social links.
 * Explicitly rejects `javascript:`, `data:`, `http:`, and malformed URLs to prevent
 * stored XSS when links are rendered in the unlocked WhatsApp reveal sheet.
 */
const safeOptionalHttpsUrlSchema = z.preprocess(
  emptyStringToUndefined,
  z
    .string()
    .trim()
    .max(300, "URL must be 300 characters or fewer.")
    .superRefine((raw, ctx) => {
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

      // Reject non-HTTPS schemes (`javascript:`, `data:`, `http:`, etc.) and embedded credentials.
      if (parsed.protocol !== "https:") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Links must start with https://.",
        });
        return;
      }

      if (parsed.username || parsed.password || !parsed.hostname.includes(".")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Please enter a valid public https:// page URL.",
        });
      }
    })
    .optional()
);

/**
 * Single starter menu item submitted during kitchen self-onboarding (`1–3` items).
 */
export const starterMenuItemSchema = z.object({
  name: z
    .string({ required_error: "Dish name is required." })
    .trim()
    .min(2, "Dish name must be at least 2 characters.")
    .max(100, "Dish name must be 100 characters or fewer."),
  description: z.preprocess(
    emptyStringToUndefined,
    z
      .string()
      .trim()
      .max(240, "Dish description must be 240 characters or fewer.")
      .optional()
  ),
  category: z.enum(MENU_ITEM_CATEGORY_VALUES, {
    errorMap: () => ({
      message: "Choose a valid menu category (demo, daily, weekly, or monthly).",
    }),
  }),
  priceBdt: z.coerce
    .number({
      required_error: "Dish price is required.",
      invalid_type_error: "Dish price must be a number in BDT.",
    })
    .int("Dish price must be a whole number in BDT.")
    .min(50, "Dish price must be at least ৳50.")
    .max(15000, "Dish price looks too high, please double-check."),
  caloriesEst: z.preprocess(
    optionalNumericPreprocess,
    z.coerce
      .number({ invalid_type_error: "Estimated calories must be a number." })
      .int("Estimated calories must be a whole number.")
      .min(50, "Estimated calories must be at least 50 kcal.")
      .max(3000, "Estimated calories must be 3,000 kcal or fewer.")
      .optional()
  ),
  proteinGEst: z.preprocess(
    optionalNumericPreprocess,
    z.coerce
      .number({ invalid_type_error: "Estimated protein must be a number." })
      .int("Estimated protein must be a whole number.")
      .min(0, "Estimated protein cannot be negative.")
      .max(250, "Estimated protein must be 250g or fewer.")
      .optional()
  ),
});

export type StarterMenuItemInput = z.infer<typeof starterMenuItemSchema>;

/**
 * Request body schema for `POST /api/kitchens/apply` (Story 6.1).
 * Validates public catalog draft fields, normalizes owner Bangladeshi WhatsApp numbers
 * (including Bengali digits `০-৯`) to canonical `+8801[3-9]XXXXXXXX`, enforces `https://`
 * social links, and requires explicit acceptance of the 1-Page Kitchen Responsibility Acknowledgment.
 */
export const kitchenApplySchema = z
  .object({
    name: z
      .string({ required_error: "Kitchen name is required." })
      .trim()
      .min(2, "Kitchen name must be at least 2 characters.")
      .max(100, "Kitchen name must be 100 characters or fewer."),
    tagline: z
      .string({ required_error: "A short tagline is required." })
      .trim()
      .min(6, "Tagline must be at least 6 characters.")
      .max(140, "Tagline must be 140 characters or fewer."),
    description: z
      .string({ required_error: "Please share a short note about your kitchen." })
      .trim()
      .min(20, "Kitchen description must be at least 20 characters.")
      .max(1200, "Kitchen description must be 1,200 characters or fewer."),
    areaSlugs: z
      .array(z.string().trim().min(1))
      .min(1, "Select at least one Dhaka delivery area.")
      .max(DHAKA_AREAS.length, "Too many areas selected.")
      .transform((slugs) => Array.from(new Set(slugs)))
      .refine(
        (slugs) => slugs.every((slug) => VALID_DHAKA_AREA_SLUG_SET.has(slug)),
        "One or more selected Dhaka areas are invalid."
      ),
    minMealPrice: z.coerce
      .number({
        required_error: "Starting meal price is required.",
        invalid_type_error: "Starting meal price must be a number in BDT.",
      })
      .int("Starting meal price must be a whole number in BDT.")
      .min(50, "Starting meal price must be at least ৳50.")
      .max(2000, "Starting meal price must be ৳2,000 or less."),
    demoPrice: z.preprocess(
      optionalNumericPreprocess,
      z.coerce
        .number({ invalid_type_error: "Demo meal price must be a number in BDT." })
        .int("Demo meal price must be a whole number in BDT.")
        .min(50, "Demo meal price must be at least ৳50.")
        .max(2000, "Demo meal price must be ৳2,000 or less.")
        .optional()
    ),
    demoOfferText: z.preprocess(
      emptyStringToUndefined,
      z
        .string()
        .trim()
        .max(120, "Demo offer label must be 120 characters or fewer.")
        .optional()
    ),
    dietTags: z
      .array(z.enum(KITCHEN_DIET_TAG_VALUES))
      .min(1, "Select at least one diet style.")
      .max(KITCHEN_DIET_TAG_VALUES.length)
      .transform((tags) => Array.from(new Set(tags))),
    deliverySlots: z
      .array(z.enum(KITCHEN_DELIVERY_SLOT_VALUES))
      .min(1, "Select at least one delivery slot (Lunch or Dinner).")
      .max(KITCHEN_DELIVERY_SLOT_VALUES.length)
      .transform((slots) => Array.from(new Set(slots))),
    sampleMenuSummary: z.preprocess(
      emptyStringToUndefined,
      z
        .string()
        .trim()
        .max(1000, "Sample menu summary must be 1,000 characters or fewer.")
        .optional()
    ),
    starterMenuItems: z
      .array(starterMenuItemSchema)
      .max(3, "You can include up to 3 starter menu items.")
      .optional()
      .default([]),
    ownerWhatsapp: z
      .string({ required_error: "Owner WhatsApp number is required." })
      .trim()
      .min(1, "Owner WhatsApp number is required.")
      .max(32, "Phone number is too long.")
      .transform((raw, ctx) => {
        // Normalize ASCII and Bengali digits (`০-৯`) to canonical `+8801[3-9]XXXXXXXX` (`AGENTS.md` §4.3).
        const parsed = parseBdPhone(raw);
        if (!parsed.ok) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: parsed.message,
          });
          return z.NEVER;
        }
        return parsed.phone;
      }),
    fbPageUrl: safeOptionalHttpsUrlSchema,
    instagramUrl: safeOptionalHttpsUrlSchema,
    orderInstructions: z.preprocess(
      emptyStringToUndefined,
      z
        .string()
        .trim()
        .max(280, "Order instructions must be 280 characters or fewer.")
        .optional()
    ),
    allergens_note: z.preprocess(
      emptyStringToUndefined,
      z
        .string()
        .trim()
        .max(200, "Allergen note must be 200 characters or fewer.")
        .optional()
    ),
    agreementAccepted: z.literal(true, {
      errorMap: () => ({
        message:
          "You must accept the 1-Page Kitchen Responsibility Acknowledgment before applying.",
      }),
    }),
    company_website: z.string().max(500).optional(),
    website: z.string().max(500).optional(),
    company: z.string().max(500).optional(),
  })
  .superRefine((data, ctx) => {
    const hasStructuredItems = data.starterMenuItems.length > 0;
    const hasSummary =
      typeof data.sampleMenuSummary === "string" &&
      data.sampleMenuSummary.trim().length >= 6;

    if (!hasStructuredItems && !hasSummary) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["starterMenuItems"],
        message:
          "Add at least 1 starter menu item (or describe your sample menu).",
      });
    }
  });

export type KitchenApplyInput = z.infer<typeof kitchenApplySchema>;

/**
 * Generates a clean, URL-safe kitchen slug with a short unique hex suffix so duplicate
 * or non-Latin (Bangla) kitchen names never collide on `kitchens.slug UNIQUE`.
 *
 * @param name - Raw kitchen name entered by the applicant.
 * @param uniqueSuffix - Short lowercase alphanumeric suffix (e.g. 6 hex chars).
 * @returns Lowercase URL-safe slug (`[a-z0-9-]`).
 */
export function buildKitchenDraftSlug(
  name: string,
  uniqueSuffix: string
): string {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);

  const safeSuffix = uniqueSuffix
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 8) || "draft";

  return `${base || "dhaka-kitchen"}-${safeSuffix}`;
}

/**
 * Offline dev/CI parity draft record persisted in `globalThis.__hkOfflineKitchenDrafts`
 * strictly when `!hasAdminSupabaseEnv() && process.env.VERCEL !== "1"`.
 * Allows Vitest, Playwright, and T-15 `/admin` to inspect submitted draft applications
 * without requiring live Supabase credentials locally.
 */
export interface OfflineKitchenDraftRecord {
  readonly kitchen: {
    readonly id: string;
    readonly slug: string;
    readonly name: string;
    readonly tagline: string;
    readonly description: string;
    readonly hero_image_url: string;
    readonly area_slugs: readonly string[];
    readonly min_meal_price: number;
    readonly demo_price: number | null;
    readonly demo_offer_text: string | null;
    readonly diet_tags: readonly KitchenDietTagValue[];
    readonly delivery_slots: readonly KitchenDeliverySlotValue[];
    readonly verification_tier: "listed";
    readonly agreement_signed_at: string;
    readonly is_active: false;
    readonly created_at: string;
  };
  readonly contact: {
    readonly kitchen_id: string;
    readonly whatsapp_number: string;
    readonly fb_page_url: string | null;
    readonly instagram_url: string | null;
    readonly order_instructions: string;
  };
  readonly menuItems: ReadonlyArray<{
    readonly id: string;
    readonly kitchen_id: string;
    readonly name: string;
    readonly description: string | null;
    readonly category: MenuItemCategoryValue;
    readonly price_bdt: number;
    readonly calories_est: number | null;
    readonly protein_g_est: number | null;
    readonly is_available: true;
  }>;
}

/**
 * Canonical reason enum for public kitchen reporting (`POST /api/kitchens/[id]/report`).
 * Matches the CHECK constraint in `supabase/migrations/009_kitchen_reports_and_trust.sql`.
 */
export const KITCHEN_REPORT_REASONS = [
  "wrong_price",
  "unreachable",
  "hygiene_concern",
  "misleading_menu",
  "spam_or_fake",
  "other",
] as const;

export type KitchenReportReason = (typeof KITCHEN_REPORT_REASONS)[number];

/**
 * Request body schema for `POST /api/kitchens/[id]/report` (U11).
 */
export const kitchenReportSchema = z.object({
  reason: z.enum(KITCHEN_REPORT_REASONS, {
    errorMap: () => ({ message: "Please select a valid report reason." }),
  }),
  details: z.preprocess(
    emptyStringToUndefined,
    z
      .string()
      .trim()
      .max(500, "Details must be 500 characters or fewer.")
      .optional()
  ),
  company_website: z.string().max(500).optional(),
  website: z.string().max(500).optional(),
  company: z.string().max(500).optional(),
});

export type KitchenReportInput = z.infer<typeof kitchenReportSchema>;
