/**
 * `POST /api/diet/upload` — Authenticated, rate-limited private diet plan upload endpoint.
 * Validates magic bytes (`JPEG/PNG/WebP/PDF`, `<= 5MB`) + strips JPEG APP1 EXIF metadata,
 * uploads strictly to the `private-uploads` bucket (`diet-plans/<userId>/<uuid>.<ext>`),
 * records `diet_plans` (`source_type='uploaded'`), computes matched public Dhaka kitchens,
 * and returns a 60-second owner-scoped signed URL (`Cache-Control: no-store`).
 * Implements docs/02-PRD.md (Story 5.1), docs/03-TRD.md (§4), and AGENTS.md (§1.2, §4.4–§4.5).
 */
import { isFeatureEnabled, lockedFeatureJsonResponse } from "@/lib/feature-flags";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";

import {
  FileSecurityError,
  RECEIPT_AND_DIET_MIME_TYPES,
  inspectAndSanitizeUpload,
} from "@/lib/file-security";
import {
  RATE_LIMIT_PRESETS,
  checkCompositeRateLimit,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { getSessionUser } from "@/modules/auth/session";
import {
  DIET_MEAL_TAG_OPTIONS,
  matchKitchensToDiet,
  normalizeDietMealTags,
  type DietMealTag,
} from "@/modules/diet-engine/matcher";
import { listPublicKitchens } from "@/modules/kitchens/service";

/** Hard 5 MB ceiling for private diet chart uploads (docs/02-PRD.md Story 5.1, docs/03-TRD.md §4). */
const DIET_UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

/** Private Supabase Storage bucket exclusively serving 60-second signed URLs (`AGENTS.md` §4.5). */
const PRIVATE_UPLOADS_BUCKET = "private-uploads";

/** Strict 60-second signed URL lifetime for private health documents (`AGENTS.md` §4.5). */
const SIGNED_URL_TTL_SECONDS = 60;

/** Maximum meal tags persisted per uploaded diet plan (`docs/03-TRD.md` §4). */
const MAX_MEAL_TAGS = 6;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
  Vary: "Cookie",
} as const;

const CANONICAL_TAG_IDS = DIET_MEAL_TAG_OPTIONS.map((option) => option.id) as [
  DietMealTag,
  ...DietMealTag[],
];

const dietTagEnumSchema = z.enum(CANONICAL_TAG_IDS);

const dietUploadMetadataSchema = z.object({
  title: z
    .string()
    .trim()
    .max(120, "Plan title must be 120 characters or fewer.")
    .optional(),
  areaSlug: z
    .string()
    .trim()
    .toLowerCase()
    .max(64, "Invalid Dhaka area slug.")
    .regex(/^[a-z0-9-]+$/, "Invalid Dhaka area slug.")
    .optional(),
  mealTags: z
    .array(dietTagEnumSchema)
    .max(MAX_MEAL_TAGS, `Select up to ${MAX_MEAL_TAGS} meal tags.`),
});

interface OfflineDietPlanRecord {
  readonly id: string;
  readonly user_id: string;
  readonly source_type: "uploaded";
  readonly private_file_path: string;
  readonly plan_json: Json;
  readonly matched_kitchen_ids: readonly string[];
  readonly created_at: string;
}

const globalForOfflineDietPlans = globalThis as typeof globalThis & {
  __hkOfflineDietPlansStore?: OfflineDietPlanRecord[];
};

function getOfflineDietPlansStore(): OfflineDietPlanRecord[] {
  if (!globalForOfflineDietPlans.__hkOfflineDietPlansStore) {
    globalForOfflineDietPlans.__hkOfflineDietPlansStore = [];
  }
  return globalForOfflineDietPlans.__hkOfflineDietPlansStore;
}

function hasAdminSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

/**
 * Extracts raw meal tag strings from `FormData`, accepting JSON arrays
 * (`'["high_protein","low_oil"]'`), comma-separated lists (`"high_protein,low_oil"`),
 * or repeated `mealTags` / `tags` form fields.
 */
function parseRawMealTags(formData: FormData): { ok: true; tags: string[] } | { ok: false; message: string } {
  const entries = [
    ...formData.getAll("mealTags"),
    ...formData.getAll("tags"),
  ];

  const collected: string[] = [];

  for (const entry of entries) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith("[")) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (!Array.isArray(parsed)) {
          return { ok: false, message: "mealTags JSON must be an array of strings." };
        }
        for (const item of parsed) {
          if (typeof item !== "string") {
            return { ok: false, message: "Each meal tag must be a string." };
          }
          if (item.trim()) {
            collected.push(item.trim().toLowerCase());
          }
        }
      } catch {
        return { ok: false, message: "Could not parse mealTags JSON." };
      }
    } else {
      for (const part of trimmed.split(",")) {
        const token = part.trim().toLowerCase();
        if (token) {
          collected.push(token);
        }
      }
    }
  }

  // Deduplicate while preserving original order so unknown tags are still caught by Zod.
  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const tag of collected) {
    // Allow known kitchen alias `keto_friendly` -> canonical `low_carb`.
    const mapped = tag === "keto_friendly" ? "low_carb" : tag;
    if (!seen.has(mapped)) {
      seen.add(mapped);
      deduped.push(mapped);
    }
  }

  return { ok: true, tags: deduped };
}

function readOptionalTextField(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Handles `multipart/form-data` private diet chart uploads for WhatsApp-verified users.
 * Enforces `getSessionUser()` -> `RATE_LIMIT_PRESETS.dietUpload` (5/hr/user) ->
 * Zod metadata validation -> magic-byte + EXIF sanitization (`<= 5MB`) ->
 * `private-uploads` storage -> `diet_plans` insert -> 60-second signed URL.
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!isFeatureEnabled("dietPlan")) {
    return lockedFeatureJsonResponse("dietPlan");
  }
  // 1. Saving a private diet plan to cloud requires WhatsApp verification (AGENTS.md §1.2).
  const user = await getSessionUser(request);
  if (!user) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Please verify your WhatsApp number before saving your diet plan to the cloud.",
        },
      },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  // 2. Enforce 5 req / hour / user sliding-window rate limit (docs/03-TRD.md §4).
  const rateLimit = await checkCompositeRateLimit([
    { rule: RATE_LIMIT_PRESETS.dietUpload, identifier: user.id },
  ]);

  const responseHeaders = {
    ...rateLimitHeaders(rateLimit),
    ...NO_STORE_HEADERS,
  };

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "RATE_LIMITED",
          message:
            "You have uploaded several diet plans recently. Please wait a bit before uploading another.",
        },
      },
      { status: 429, headers: responseHeaders }
    );
  }

  // 3. Require multipart/form-data payload.
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("multipart/form-data")) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_CONTENT_TYPE",
          message: "Diet plan upload must be sent as multipart/form-data.",
        },
      },
      { status: 400, headers: responseHeaders }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_MULTIPART",
          message: "Could not parse multipart diet plan upload.",
        },
      },
      { status: 400, headers: responseHeaders }
    );
  }

  // 4. Parse & validate metadata fields strictly via Zod before inspecting file bytes.
  const parsedTags = parseRawMealTags(formData);
  if (!parsedTags.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsedTags.message,
        },
      },
      { status: 400, headers: responseHeaders }
    );
  }

  const rawAreaSlug = readOptionalTextField(formData, "areaSlug");
  const rawTitle = readOptionalTextField(formData, "title");

  const metaValidation = dietUploadMetadataSchema.safeParse({
    title: rawTitle,
    areaSlug: rawAreaSlug === "all" ? undefined : rawAreaSlug,
    mealTags: parsedTags.tags,
  });

  if (!metaValidation.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message:
            metaValidation.error.issues[0]?.message ??
            "Please check your selected meal tags and area.",
        },
      },
      { status: 400, headers: responseHeaders }
    );
  }

  const fileEntry = formData.get("file") ?? formData.get("dietFile");
  if (!(fileEntry instanceof Blob)) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "MISSING_FILE",
          message: "Please attach your diet chart as a PDF, JPG, PNG, or WebP file (up to 5MB).",
        },
      },
      { status: 400, headers: responseHeaders }
    );
  }

  // 5. Inspect magic bytes (`JPEG/PNG/WebP/PDF`, <= 5MB) and strip JPEG APP1 EXIF metadata.
  let validatedFile;
  try {
    validatedFile = await inspectAndSanitizeUpload({
      file: fileEntry,
      allowedMimeTypes: RECEIPT_AND_DIET_MIME_TYPES,
      maxBytes: DIET_UPLOAD_MAX_BYTES,
      stripExif: true,
      fieldLabel: "Diet plan file",
    });
  } catch (error) {
    if (error instanceof FileSecurityError) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: error.code,
            message: error.message,
          },
        },
        { status: 400, headers: responseHeaders }
      );
    }

    console.error("[api/diet/upload] Unexpected file validation failure:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "FILE_VALIDATION_FAILED",
          message: "Could not inspect your uploaded file. Please try another PDF or image.",
        },
      },
      { status: 400, headers: responseHeaders }
    );
  }

  const mealTags = normalizeDietMealTags(metaValidation.data.mealTags);
  const effectiveAreaSlug = metaValidation.data.areaSlug ?? user.area_slug ?? null;
  const resolvedTitle = metaValidation.data.title ?? "My Uploaded Diet Plan";

  // 6. Compute deterministic matched Dhaka kitchens using strictly public DTOs (zero contact leak).
  const publicKitchens = await listPublicKitchens();
  const matches = matchKitchensToDiet({
    kitchens: publicKitchens,
    areaSlug: effectiveAreaSlug,
    mealTags,
    limit: 6,
  });
  const matchedKitchenIds = matches.map((entry) => entry.kitchen.id);

  // Server-generated UUID path inside `private-uploads` — never trust client filenames.
  const fileUuid = randomUUID();
  const privateFilePath = `diet-plans/${user.id}/${fileUuid}.${validatedFile.extension}`;
  const uploadedAt = new Date().toISOString();

  const planJson: Json = {
    title: resolvedTitle,
    mealTags,
    areaSlug: effectiveAreaSlug,
    mimeType: validatedFile.mimeType,
    sizeBytes: validatedFile.sizeBytes,
    sha256Hex: validatedFile.sha256Hex,
    exifSegmentsStripped: validatedFile.exifSegmentsStripped,
    uploadedAt,
  };

  // 7. Fail-closed on Vercel production if Supabase admin credentials are missing;
  //    otherwise use process-local offline dev/CI parity store for Playwright & Vitest.
  if (!hasAdminSupabaseEnv()) {
    if (process.env.VERCEL === "1") {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "STORAGE_UNAVAILABLE",
            message: "Private diet vault is temporarily unavailable. Please try again shortly.",
          },
        },
        { status: 503, headers: responseHeaders }
      );
    }

    const planId = randomUUID();
    const offlineRecord: OfflineDietPlanRecord = {
      id: planId,
      user_id: user.id,
      source_type: "uploaded",
      private_file_path: privateFilePath,
      plan_json: planJson,
      matched_kitchen_ids: matchedKitchenIds,
      created_at: uploadedAt,
    };
    getOfflineDietPlansStore().push(offlineRecord);

    const expiresEpoch = Math.floor(Date.now() / 1000) + SIGNED_URL_TTL_SECONDS;
    const offlineSignedUrl = `https://private-uploads.local/${privateFilePath}?token=offline-${planId}&expires=${expiresEpoch}`;

    return NextResponse.json(
      {
        ok: true,
        data: {
          planId,
          title: resolvedTitle,
          privateFilePath,
          mimeType: validatedFile.mimeType,
          sizeBytes: validatedFile.sizeBytes,
          exifSegmentsStripped: validatedFile.exifSegmentsStripped,
          signedUrl: offlineSignedUrl,
          signedUrlExpiresInSec: SIGNED_URL_TTL_SECONDS,
          matchedKitchenIds,
          mealTags,
          areaSlug: effectiveAreaSlug,
        },
      },
      { status: 201, headers: responseHeaders }
    );
  }

  // 8. Production Supabase path: upload to `private-uploads` -> insert `diet_plans` -> 60s signed URL.
  const supabaseAdmin = createSupabaseAdminClient();

  try {
    const { error: uploadError } = await supabaseAdmin.storage
      .from(PRIVATE_UPLOADS_BUCKET)
      .upload(privateFilePath, validatedFile.buffer, {
        contentType: validatedFile.mimeType,
        upsert: false,
      });

    if (uploadError) {
      console.error("[api/diet/upload] Private storage upload failed:", uploadError.message);
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "STORAGE_UPLOAD_FAILED",
            message: "Could not save your file to private storage. Please retry.",
          },
        },
        { status: 500, headers: responseHeaders }
      );
    }

    const { data: insertedPlan, error: insertError } = await supabaseAdmin
      .from("diet_plans")
      .insert({
        user_id: user.id,
        source_type: "uploaded",
        private_file_path: privateFilePath,
        plan_json: planJson,
        matched_kitchen_ids: matchedKitchenIds,
      })
      .select("id")
      .single();

    if (insertError || !insertedPlan) {
      console.error(
        "[api/diet/upload] diet_plans insert failed, cleaning up orphaned file:",
        insertError?.message ?? "no row returned"
      );
      // Clean up orphaned object from `private-uploads` when DB insert fails.
      await supabaseAdmin.storage
        .from(PRIVATE_UPLOADS_BUCKET)
        .remove([privateFilePath])
        .catch(() => undefined);

      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "DATABASE_ERROR",
            message: "Could not save your diet plan record. Please try again.",
          },
        },
        { status: 500, headers: responseHeaders }
      );
    }

    const { data: signedData, error: signedError } = await supabaseAdmin.storage
      .from(PRIVATE_UPLOADS_BUCKET)
      .createSignedUrl(privateFilePath, SIGNED_URL_TTL_SECONDS);

    if (signedError || !signedData?.signedUrl) {
      console.error(
        "[api/diet/upload] 60s signed URL generation failed:",
        signedError?.message ?? "empty signedUrl"
      );
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "SIGNED_URL_ERROR",
            message: "Your plan was saved, but generating a temporary access link failed. Please retry.",
          },
        },
        { status: 500, headers: responseHeaders }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        data: {
          planId: insertedPlan.id,
          title: resolvedTitle,
          privateFilePath,
          mimeType: validatedFile.mimeType,
          sizeBytes: validatedFile.sizeBytes,
          exifSegmentsStripped: validatedFile.exifSegmentsStripped,
          signedUrl: signedData.signedUrl,
          signedUrlExpiresInSec: SIGNED_URL_TTL_SECONDS,
          matchedKitchenIds,
          mealTags,
          areaSlug: effectiveAreaSlug,
        },
      },
      { status: 201, headers: responseHeaders }
    );
  } catch (error) {
    console.error("[api/diet/upload] Unexpected upload error:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Could not upload your diet plan right now. Please try again.",
        },
      },
      { status: 500, headers: responseHeaders }
    );
  }
}
