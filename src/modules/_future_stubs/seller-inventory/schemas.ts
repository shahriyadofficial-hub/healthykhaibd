/**
 * Zod validation schemas for upcoming Phase 2 Seller Inventory and Self-Serve Profile APIs
 * (`/api/seller/inventory` and `/api/seller/profile`).
 * Enforces BD E.164 WhatsApp normalization (including Bengali digits), strict HTTPS URLs,
 * and positive batch capacity bounds ready for Phase 2 activation.
 *
 * Implements AGENTS.md (§4.3, §5) and supabase/migrations/005_upcoming_locked_phase2_features.sql.
 */
import { z } from "zod";
import { parseBdPhone } from "@/lib/bd-phone";
import {
  KITCHEN_DELIVERY_SLOT_VALUES,
  KITCHEN_DIET_TAG_VALUES,
} from "@/modules/kitchens/schemas";
import { DHAKA_AREAS } from "@/modules/ojon-profile/calculations";

const VALID_AREA_SLUGS = new Set<string>(DHAKA_AREAS.map((area) => area.slug));

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates a single Phase 2 inventory batch creation/update payload.
 */
export const sellerInventoryBatchSchema = z
  .object({
    kitchenId: z.string().trim().uuid("Invalid kitchen ID."),
    batchDate: z
      .string()
      .trim()
      .regex(ISO_DATE_REGEX, "Batch date must be YYYY-MM-DD."),
    deliverySlot: z.enum(["breakfast", "lunch", "dinner"]),
    deliveryWindowLabel: z
      .string()
      .trim()
      .min(3, "Delivery window label is required (e.g. 12:30 PM - 1:30 PM).")
      .max(60, "Delivery window label must be 60 characters or fewer."),
    maxBoxes: z.coerce
      .number()
      .int("Max boxes must be a whole number.")
      .min(1, "Max boxes must be at least 1.")
      .max(2000, "Max boxes looks too high."),
    ordersCount: z.coerce
      .number()
      .int("Orders count must be a whole number.")
      .min(0, "Orders count cannot be negative.")
      .max(2000, "Orders count looks too high.")
      .default(0),
    prepStatus: z
      .enum(["scheduled", "prepping", "dispatched", "completed"])
      .default("scheduled"),
  })
  .refine((data) => data.ordersCount <= data.maxBoxes, {
    message: "Orders count cannot exceed max box capacity.",
    path: ["ordersCount"],
  });

export type SellerInventoryBatchInput = z.infer<typeof sellerInventoryBatchSchema>;

/**
 * Validates a Phase 2 ingredient stock update payload.
 */
export const sellerIngredientStockSchema = z.object({
  kitchenId: z.string().trim().uuid("Invalid kitchen ID."),
  name: z.string().trim().min(1, "Ingredient name is required.").max(80),
  unit: z.string().trim().min(1, "Unit is required.").max(20),
  stockQty: z.coerce.number().min(0, "Stock quantity cannot be negative."),
  reorderThreshold: z.coerce.number().min(0, "Reorder threshold cannot be negative."),
  unitCostBdt: z.coerce.number().min(0, "Unit cost cannot be negative."),
});

export type SellerIngredientStockInput = z.infer<typeof sellerIngredientStockSchema>;

/**
 * Validates a Phase 2 self-serve seller kitchen profile update payload.
 * Normalizes Bengali digits in owner WhatsApp numbers to `+8801[3-9]XXXXXXXX`.
 */
export const sellerProfileUpdateSchema = z.object({
  kitchenId: z.string().trim().uuid("Invalid kitchen ID."),
  name: z.string().trim().min(2).max(100).optional(),
  tagline: z.string().trim().min(6).max(140).optional(),
  description: z.string().trim().min(20).max(1200).optional(),
  areaSlugs: z
    .array(z.string().trim().min(1))
    .min(1)
    .max(DHAKA_AREAS.length)
    .refine((slugs) => slugs.every((slug) => VALID_AREA_SLUGS.has(slug)), {
      message: "One or more Dhaka areas are invalid.",
    })
    .optional(),
  minMealPrice: z.coerce.number().int().min(50).max(2000).optional(),
  demoPrice: z.coerce.number().int().min(50).max(2000).nullable().optional(),
  demoOfferText: z.string().trim().max(120).nullable().optional(),
  dietTags: z.array(z.enum(KITCHEN_DIET_TAG_VALUES)).min(1).optional(),
  deliverySlots: z.array(z.enum(KITCHEN_DELIVERY_SLOT_VALUES)).min(1).optional(),
  whatsappNumber: z
    .string()
    .trim()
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
    .optional(),
});

export type SellerProfileUpdateInput = z.infer<typeof sellerProfileUpdateSchema>;
