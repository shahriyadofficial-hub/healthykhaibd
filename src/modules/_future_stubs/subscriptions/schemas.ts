/**
 * Zod validation schemas for the upcoming Phase 2 Consumer Custom-Date Subscriptions API
 * (`/api/subscriptions`). Validates weekly (7d) vs monthly (30d) plan selection,
 * Dhaka meal slots, ISO start dates, weekday masks, and skipped dates.
 *
 * Implements AGENTS.md (§4.3, §5) and supabase/migrations/005_upcoming_locked_phase2_features.sql.
 */
import { z } from "zod";

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates a Phase 2 consumer weekly/monthly custom-date meal subscription request.
 */
export const customSubscriptionSchema = z.object({
  kitchenId: z.string().trim().uuid("Invalid kitchen ID."),
  planType: z.enum(["weekly", "monthly"]),
  mealSlot: z.enum(["lunch", "dinner", "both"]),
  startDate: z
    .string()
    .trim()
    .regex(ISO_DATE_REGEX, "Start date must be formatted as YYYY-MM-DD."),
  selectedWeekdays: z
    .array(z.coerce.number().int().min(0).max(6))
    .min(1, "Select at least one weekday.")
    .max(7)
    .transform((days) => Array.from(new Set(days)).sort((a, b) => a - b)),
  skippedDates: z
    .array(
      z
        .string()
        .trim()
        .regex(ISO_DATE_REGEX, "Skipped dates must be formatted as YYYY-MM-DD.")
    )
    .max(30)
    .optional()
    .default([]),
  pricePerMealBdt: z.coerce
    .number()
    .int("Meal price must be a whole number in BDT.")
    .min(50)
    .max(2000),
});

export type CustomSubscriptionInput = z.infer<typeof customSubscriptionSchema>;
