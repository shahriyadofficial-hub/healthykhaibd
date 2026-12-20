/**
 * Zod validation schemas and privacy guards for HealthyBuddy profiles,
 * connections, messages, and safety reports.
 * Implements docs/MVP-EVOLUTION-PLAN.md (§3.A, §3.B).
 */
import { z } from "zod";
import { toAsciiDigits } from "@/lib/bd-phone";

export const BUDDY_AVATAR_IDS = [
  "bowl",
  "dumbbell",
  "tea_cup",
  "boiled_egg",
  "running_shoe",
] as const;

export const BUDDY_GOAL_TYPES = [
  "fat_loss",
  "muscle_gain",
  "budget_clean",
  "everyday_fit",
] as const;

export const BUDDY_CHEERS = [
  "Nice streak!",
  "Drink water!",
  "Protein check!",
  "Solid meal choice!",
  "Skipping biryani today",
] as const;

export const BUDDY_MAX_ACCEPTED_CONNECTIONS = 10;
export const BUDDY_MAX_PRE_ACCEPT_MESSAGES = 3;
export const BUDDY_AUTO_HIDE_REPORT_THRESHOLD = 3;

export const BUDDY_AVATAR_LABELS: Record<
  (typeof BUDDY_AVATAR_IDS)[number],
  string
> = {
  bowl: "Bowl",
  dumbbell: "Dumbbell",
  tea_cup: "Tea Cup",
  boiled_egg: "Boiled Egg",
  running_shoe: "Running Shoe",
};

export const BUDDY_GOAL_LABELS: Record<
  (typeof BUDDY_GOAL_TYPES)[number],
  string
> = {
  fat_loss: "Fat Loss",
  muscle_gain: "Muscle Gain",
  budget_clean: "Budget Clean",
  everyday_fit: "Everyday Fit",
};

// Matches BD mobile numbers even when embedded in text with spaces, dashes, dots, or parentheses.
const BD_PHONE_IN_TEXT_REGEX =
  /(?:\+?88[\s\-–—().]*)?0[\s\-–—().]*1[\s\-–—().]*[3-9](?:[\s\-–—().]*\d){8}/;

// Matches URLs, shortlinks, and messaging invite domains.
const URL_IN_TEXT_REGEX =
  /(?:https?:\/\/|www\.|\b(?:wa\.me|t\.me|bit\.ly|tinyurl\.com|facebook\.com|fb\.com|instagram\.com|ig\.me|m\.me)\b|\b[a-z0-9-]+\.(?:com|net|org|bd|io|me|ly|xyz|info|app|co)\b)/i;

/**
 * Checks whether arbitrary text contains a Bangladeshi mobile phone number
 * (including Bengali Unicode digits `০-৯` normalized via `toAsciiDigits`).
 *
 * @param text - Candidate handle, bio, or message text.
 * @returns True if a BD phone number pattern is detected.
 */
export function containsBdPhonePattern(text: string): boolean {
  const ascii = toAsciiDigits(text);
  return BD_PHONE_IN_TEXT_REGEX.test(ascii);
}

/**
 * Checks whether arbitrary text contains a URL or social/messaging link.
 *
 * @param text - Candidate handle or bio text.
 * @returns True if a URL or domain pattern is detected.
 */
export function containsUrlPattern(text: string): boolean {
  return URL_IN_TEXT_REGEX.test(text);
}

/**
 * Buckets an exact weight in kilograms into a privacy-safe 10 kg zone
 * (e.g. `67` -> `"60-69 kg"`) so `buddy_profiles` never stores exact weight.
 *
 * @param weightKg - Optional user weight in kg.
 * @returns Bucketed weight zone string.
 */
export function bucketWeightZone(weightKg: number | null | undefined): string {
  if (typeof weightKg !== "number" || !Number.isFinite(weightKg) || weightKg <= 0) {
    return "60-69 kg";
  }
  const clamped = Math.max(30, Math.min(180, Math.round(weightKg)));
  const lower = Math.floor(clamped / 10) * 10;
  return `${lower}-${lower + 9} kg`;
}

const safeHandleSchema = z
  .string()
  .trim()
  .min(3, "Handle must be at least 3 characters.")
  .max(24, "Handle must be 24 characters or fewer.")
  .regex(
    /^[A-Za-z0-9_]+$/,
    "Use only letters, numbers, and underscores for your handle."
  )
  .refine((val) => !containsBdPhonePattern(val), {
    message: "Please do not put a phone number in your handle.",
  })
  .refine((val) => !containsUrlPattern(val), {
    message: "Please do not put links in your handle.",
  });

const safeBioShortSchema = z
  .string()
  .trim()
  .max(80, "Goal note must be 80 characters or fewer.")
  .refine((val) => !containsBdPhonePattern(val), {
    message: "Please keep phone numbers out of your goal note.",
  })
  .refine((val) => !containsUrlPattern(val), {
    message: "Please keep links out of your goal note.",
  });

export const buddyWeightZoneSchema = z
  .string()
  .trim()
  .min(3, "Weight zone is required.")
  .max(20, "Weight zone is too long.")
  .regex(/^\d{2,3}-\d{2,3}\s*kg$/i, "Use a bucketed range like 60-69 kg.");

export const buddyProfileCreateSchema = z.object({
  handle: safeHandleSchema,
  avatar_id: z.enum(BUDDY_AVATAR_IDS),
  goal_type: z.enum(BUDDY_GOAL_TYPES),
  weight_zone: buddyWeightZoneSchema,
  area_slug: z.string().trim().min(1).max(60).nullable().optional(),
  bio_short: safeBioShortSchema.nullable().optional(),
  streak_count: z.number().int().min(0).max(3650).optional(),
  ojon_score: z.number().int().min(0).max(100).nullable().optional(),
  is_discoverable: z.boolean().optional(),
  age_confirmed: z.literal(true, {
    errorMap: () => ({
      message: "You must confirm that you are 18 or older to join HealthyBuddy.",
    }),
  }),
});

export const buddyProfilePatchSchema = z
  .object({
    handle: safeHandleSchema.optional(),
    avatar_id: z.enum(BUDDY_AVATAR_IDS).optional(),
    goal_type: z.enum(BUDDY_GOAL_TYPES).optional(),
    weight_zone: buddyWeightZoneSchema.optional(),
    area_slug: z.string().trim().min(1).max(60).nullable().optional(),
    bio_short: safeBioShortSchema.nullable().optional(),
    streak_count: z.number().int().min(0).max(3650).optional(),
    ojon_score: z.number().int().min(0).max(100).nullable().optional(),
    is_discoverable: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one profile field to update.",
  });

export const buddyConnectionCreateSchema = z.object({
  addresseeId: z.string().uuid("Valid addresseeId UUID is required."),
});

export const buddyConnectionPatchSchema = z.object({
  peerId: z.string().uuid("Valid peerId UUID is required."),
  action: z.enum(["accept", "decline", "remove", "block"]),
});

export const buddyMessageSendSchema = z.object({
  receiverId: z.string().uuid("Valid receiverId UUID is required."),
  message_type: z.enum(["text", "cheer"]).default("text"),
  body: z
    .string()
    .trim()
    .min(1, "Message cannot be empty.")
    .max(280, "Message must be 280 characters or fewer."),
});

export const buddyReportCreateSchema = z.object({
  reportedUserId: z.string().uuid("Valid reportedUserId UUID is required."),
  reason: z
    .string()
    .trim()
    .min(2, "Please select a short reason.")
    .max(80, "Reason must be 80 characters or fewer."),
  details: z
    .string()
    .trim()
    .max(500, "Details must be 500 characters or fewer.")
    .nullable()
    .optional(),
});

export type BuddyProfileCreateInput = z.infer<typeof buddyProfileCreateSchema>;
export type BuddyProfilePatchInput = z.infer<typeof buddyProfilePatchSchema>;
export type BuddyConnectionPatchAction = z.infer<
  typeof buddyConnectionPatchSchema
>["action"];
export type BuddyMessageSendInput = z.infer<typeof buddyMessageSendSchema>;
export type BuddyReportCreateInput = z.infer<typeof buddyReportCreateSchema>;
