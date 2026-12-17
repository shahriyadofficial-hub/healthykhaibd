/**
 * Zod parameter and request body validation schemas for the WhatsApp-gated contact reveal API.
 * Implements contracts from docs/02-PRD.md (Story 3.1), docs/03-TRD.md (§4), and docs/04-DATABASE-RLS.md (§4).
 */
import { z } from "zod";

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
