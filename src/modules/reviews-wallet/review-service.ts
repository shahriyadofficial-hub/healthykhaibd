import "server-only";
/**
 * Server-only verified photo review submission service with magic-byte & EXIF validation,
 * SHA-256 deduplication, private receipt storage, atomic `submit_review_with_reward` RPC
 * invocation, orphan-upload cleanup, and offline dev/CI in-memory parity store.
 * Implements docs/02-PRD.md (Stories 4.1–4.2), docs/04-DATABASE-RLS.md (§4),
 * docs/06-SECURITY-ANTIFRAUD.md (§3), and AGENTS.md (§4.4–§4.5).
 */
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_MAX_UPLOAD_BYTES,
  FileSecurityError,
  MEAL_IMAGE_MIME_TYPES,
  RECEIPT_AND_DIET_MIME_TYPES,
  inspectAndSanitizeUpload,
  type FileSecurityErrorCode,
} from "@/lib/file-security";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  Database,
  PublicUserDTO,
  SubmitReviewRpcResult,
  Tables,
} from "@/lib/supabase/types";
import { getOfflineAuthUserStore } from "@/modules/auth/session";
import type { ReviewSubmissionFields } from "./schemas";

/** Public Supabase Storage bucket for EXIF-stripped community meal photos. */
export const PUBLIC_MEDIA_BUCKET = "public-media";

/** Private Supabase Storage bucket for sensitive bKash/Nagad receipt proofs (60s signed URLs only). */
export const PRIVATE_UPLOADS_BUCKET = "private-uploads";

/** Hard 3 MB upload cap for meal photos and receipts (docs/06-SECURITY-ANTIFRAUD.md §3.1). */
export const REVIEW_MAX_FILE_BYTES = DEFAULT_MAX_UPLOAD_BYTES;

/** Pending HealthyWallet credit added for an eligible verified photo review. */
export const REVIEW_REWARD_BDT = 10;

const REWARD_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_REWARDS_PER_KITCHEN_7D = 1;
const MAX_REWARDS_PER_USER_7D = 3;

const DEFAULT_SAMPLE_KITCHEN_ID = "00000000-0000-4000-8000-000000000001";
const DEFAULT_SAMPLE_KITCHEN_OWNER_PHONE = "+8801700000001";

/** Polite Dhaka Banglish celebration copy from docs/01-BRANDING-DESIGN.md (§2.2). */
export const REVIEW_REWARD_ADDED_MESSAGE =
  "+৳10 Added to Your HealthyWallet! Aro ৳90 holei bKash withdraw — ba ajkei next kitchen-e voucher hishebe use korun.";

/** Polite Dhaka Banglish velocity-cap copy from docs/01-BRANDING-DESIGN.md (§2.2). */
export const REVIEW_REWARD_CAP_MESSAGE =
  "Ei kitchen-er jonno ei shoptah-er rewarded review dewa hoye geche! Apni chaire normal review dite paren — next reward 7 din por unlock hobe.";

/**
 * Input passed from `POST /api/reviews` into `submitVerifiedReview`.
 */
export interface SubmitVerifiedReviewInput extends ReviewSubmissionFields {
  readonly user: PublicUserDTO;
  readonly mealPhoto: Blob | Uint8Array;
  readonly receipt?: Blob | Uint8Array | null;
  /**
   * Optional canonical `+8801...` phone override used strictly in offline dev/CI
   * tests when verifying self-review protection without a live Postgres DB.
   */
  readonly reviewerWhatsappNumber?: string;
}

/**
 * Successful review submission payload returned with `HTTP 201`.
 */
export interface SubmittedReviewData {
  readonly reviewId: string;
  readonly rewardEligible: boolean;
  readonly creditAddedBdt: number;
  readonly message: string;
}

/**
 * Structured service error codes mapped to exact HTTP status codes.
 */
export type ReviewServiceErrorCode =
  | FileSecurityErrorCode
  | "UNAUTHORIZED"
  | "SELF_REVIEW_FORBIDDEN"
  | "DUPLICATE_PHOTO"
  | "KITCHEN_NOT_FOUND"
  | "STORAGE_UPLOAD_FAILED"
  | "DATABASE_ERROR";

/**
 * Structured error returned when review submission cannot proceed.
 */
export interface ReviewServiceError {
  readonly code: ReviewServiceErrorCode;
  readonly message: string;
}

export type SubmitVerifiedReviewResult =
  | {
      readonly ok: true;
      readonly data: SubmittedReviewData;
    }
  | {
      readonly ok: false;
      readonly status: 400 | 401 | 403 | 404 | 409 | 500;
      readonly error: ReviewServiceError;
    };

/**
 * Process-local offline store shape mirroring `public.reviews`, `public.wallet_ledger`,
 * and locked `public.kitchen_contacts` so T-13, T-15, and T-22 E2E runs share state
 * seamlessly when Supabase admin credentials are unset outside Vercel production.
 */
export interface OfflineReviewsWalletStore {
  readonly reviews: Tables<"reviews">[];
  readonly walletLedger: Tables<"wallet_ledger">[];
  readonly activeKitchenIds: Set<string>;
  readonly kitchenContactsByKitchenId: Map<string, string>;
}

const globalForOfflineReviewsWallet = globalThis as typeof globalThis & {
  __hkOfflineReviewsWalletStore?: OfflineReviewsWalletStore;
};

function createInitialOfflineStore(): OfflineReviewsWalletStore {
  return {
    reviews: [],
    walletLedger: [],
    activeKitchenIds: new Set<string>([DEFAULT_SAMPLE_KITCHEN_ID]),
    kitchenContactsByKitchenId: new Map<string, string>([
      [DEFAULT_SAMPLE_KITCHEN_ID, DEFAULT_SAMPLE_KITCHEN_OWNER_PHONE],
    ]),
  };
}

/**
 * Returns the shared process-local offline reviews & wallet store.
 * Exported so T-13 (`/wallet`), T-15 (`/admin`), and T-22 Playwright E2E tests can
 * read pending reviews and `wallet_ledger` credits when running without live Supabase.
 * Never active on Vercel production (`VERCEL === "1"`) or when Supabase env vars are set.
 *
 * @returns Process-local `OfflineReviewsWalletStore` singleton.
 */
export function getOfflineReviewsWalletStore(): OfflineReviewsWalletStore {
  if (!globalForOfflineReviewsWallet.__hkOfflineReviewsWalletStore) {
    globalForOfflineReviewsWallet.__hkOfflineReviewsWalletStore =
      createInitialOfflineStore();
  }
  return globalForOfflineReviewsWallet.__hkOfflineReviewsWalletStore;
}

/**
 * Resets the offline reviews & wallet store back to the default sample kitchen seed.
 * Intended strictly for deterministic Vitest runs.
 */
export function resetOfflineReviewsWalletStore(): void {
  const store = getOfflineReviewsWalletStore();
  store.reviews.length = 0;
  store.walletLedger.length = 0;
  store.activeKitchenIds.clear();
  store.activeKitchenIds.add(DEFAULT_SAMPLE_KITCHEN_ID);
  store.kitchenContactsByKitchenId.clear();
  store.kitchenContactsByKitchenId.set(
    DEFAULT_SAMPLE_KITCHEN_ID,
    DEFAULT_SAMPLE_KITCHEN_OWNER_PHONE
  );
}

/**
 * Registers an active kitchen and owner WhatsApp number in the offline dev/CI store.
 * Useful for multi-kitchen velocity cap tests and offline E2E seeding.
 *
 * @param kitchenId - Active kitchen UUID.
 * @param ownerWhatsappNumber - Canonical `+8801...` owner WhatsApp number.
 */
export function registerOfflineKitchen(
  kitchenId: string,
  ownerWhatsappNumber: string
): void {
  const store = getOfflineReviewsWalletStore();
  store.activeKitchenIds.add(kitchenId);
  store.kitchenContactsByKitchenId.set(kitchenId, ownerWhatsappNumber);
}

function hasAdminSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

/**
 * Removes newly uploaded storage objects when a downstream step (receipt upload or
 * `submit_review_with_reward` RPC rejection) fails, preventing orphaned media files.
 */
async function cleanupUploadedObjects(
  supabase: SupabaseClient<Database>,
  mealPhotoPath: string | null,
  receiptPath: string | null
): Promise<void> {
  const tasks: Promise<unknown>[] = [];

  if (mealPhotoPath) {
    tasks.push(
      supabase.storage
        .from(PUBLIC_MEDIA_BUCKET)
        .remove([mealPhotoPath])
        .then(({ error }) => {
          if (error) {
            console.warn(
              `[reviews/service] Failed to clean up orphaned meal photo (${mealPhotoPath}): ${error.message}`
            );
          }
        })
    );
  }

  if (receiptPath) {
    tasks.push(
      supabase.storage
        .from(PRIVATE_UPLOADS_BUCKET)
        .remove([receiptPath])
        .then(({ error }) => {
          if (error) {
            console.warn(
              `[reviews/service] Failed to clean up orphaned receipt (${receiptPath}): ${error.message}`
            );
          }
        })
    );
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

/**
 * Offline dev/CI implementation faithfully mirroring `submit_review_with_reward` &
 * `check_review_reward_eligibility` from `supabase/migrations/002_rls_and_atomic_rpcs.sql`.
 */
function submitReviewOffline(params: {
  input: SubmitVerifiedReviewInput;
  photoSha256: string;
  mealExtension: string;
  receiptExtension: string | null;
}): SubmitVerifiedReviewResult {
  const { input, photoSha256, mealExtension, receiptExtension } = params;
  const store = getOfflineReviewsWalletStore();

  if (!store.activeKitchenIds.has(input.kitchenId)) {
    return {
      ok: false,
      status: 404,
      error: {
        code: "KITCHEN_NOT_FOUND",
        message: "Kitchen not found or currently inactive.",
      },
    };
  }

  const ownerPhone = store.kitchenContactsByKitchenId.get(input.kitchenId);
  const offlineUserPhone =
    input.reviewerWhatsappNumber ??
    getOfflineAuthUserStore().usersById.get(input.user.id)?.whatsapp_number;

  if (ownerPhone && offlineUserPhone && ownerPhone === offlineUserPhone) {
    return {
      ok: false,
      status: 403,
      error: {
        code: "SELF_REVIEW_FORBIDDEN",
        message: "Kitchen owners cannot submit reviews for their own listing.",
      },
    };
  }

  // Enforce global `reviews.photo_sha256 UNIQUE` deduplication across all accounts.
  const isDuplicatePhoto = store.reviews.some(
    (review) => review.photo_sha256 === photoSha256
  );
  if (isDuplicatePhoto) {
    return {
      ok: false,
      status: 409,
      error: {
        code: "DUPLICATE_PHOTO",
        message:
          "This meal photo has already been submitted. Please upload an original photo of your own meal.",
      },
    };
  }

  const nowMs = Date.now();
  const windowCutoffMs = nowMs - REWARD_WINDOW_MS;

  let kitchenRecentRewards = 0;
  let weeklyTotalRewards = 0;

  for (const review of store.reviews) {
    if (
      review.user_id !== input.user.id ||
      !review.reward_eligible ||
      review.status === "rejected"
    ) {
      continue;
    }
    const createdMs = Date.parse(review.created_at);
    if (!Number.isFinite(createdMs) || createdMs < windowCutoffMs) {
      continue;
    }
    weeklyTotalRewards++;
    if (review.kitchen_id === input.kitchenId) {
      kitchenRecentRewards++;
    }
  }

  const rewardEligible =
    kitchenRecentRewards < MAX_REWARDS_PER_KITCHEN_7D &&
    weeklyTotalRewards < MAX_REWARDS_PER_USER_7D;

  const nowIso = new Date(nowMs).toISOString();
  const reviewId = randomUUID();
  const mealPhotoUrl = `/offline-media/reviews/${input.user.id}/${reviewId}.${mealExtension}`;
  const receiptPath = receiptExtension
    ? `receipts/${input.user.id}/${reviewId}.${receiptExtension}`
    : null;

  const reviewRow: Tables<"reviews"> = {
    id: reviewId,
    user_id: input.user.id,
    kitchen_id: input.kitchenId,
    lead_reveal_id: input.leadRevealId ?? null,
    demo_code: input.demoCode ?? null,
    rating_overall: input.ratingOverall,
    rating_taste: input.ratingTaste ?? null,
    rating_hygiene: input.ratingHygiene ?? null,
    rating_portion: input.ratingPortion ?? null,
    rating_delivery: input.ratingDelivery ?? null,
    comment: input.comment,
    meal_photo_url: mealPhotoUrl,
    receipt_path: receiptPath,
    photo_sha256: photoSha256,
    hygiene_flag: input.ratingHygiene !== undefined && input.ratingHygiene <= 2,
    status: "pending",
    reward_eligible: rewardEligible,
    moderation_note: null,
    created_at: nowIso,
    moderated_at: null,
  };

  store.reviews.push(reviewRow);

  if (rewardEligible) {
    store.walletLedger.push({
      id: randomUUID(),
      user_id: input.user.id,
      amount_bdt: REVIEW_REWARD_BDT,
      entry_type: "review_reward",
      reference_id: reviewId,
      status: "pending",
      voucher_code: null,
      payout_method: null,
      payout_number: null,
      provider_txn_id: null,
      created_at: nowIso,
      updated_at: nowIso,
    });
  }

  return {
    ok: true,
    data: {
      reviewId,
      rewardEligible,
      creditAddedBdt: rewardEligible ? REVIEW_REWARD_BDT : 0,
      message: rewardEligible
        ? REVIEW_REWARD_ADDED_MESSAGE
        : REVIEW_REWARD_CAP_MESSAGE,
    },
  };
}

/**
 * Validates uploaded review media, strips JPEG `APP1` EXIF GPS metadata, computes a
 * deterministic SHA-256 digest over the sanitized meal photo bytes, uploads meal media
 * to `public-media` and optional receipts strictly to `private-uploads`, and executes
 * the advisory-locked `submit_review_with_reward` Postgres RPC.
 *
 * Why hash AFTER JPEG APP1 EXIF stripping:
 * 1. Prevents attackers from defeating `photo_sha256` deduplication by merely changing
 *    EXIF timestamps/GPS tags on the same recycled meal image.
 * 2. Guarantees the recorded `photo_sha256` matches the exact sanitized bytes stored in
 *    `public-media` for auditability.
 *
 * @param input - Authenticated user, Zod-validated review fields, meal photo, and optional receipt.
 * @returns `201`-ready `{ reviewId, rewardEligible, creditAddedBdt, message }` or typed HTTP error.
 */
export async function submitVerifiedReview(
  input: SubmitVerifiedReviewInput
): Promise<SubmitVerifiedReviewResult> {
  if (!input.user?.id) {
    return {
      ok: false,
      status: 401,
      error: {
        code: "UNAUTHORIZED",
        message: "Please verify your WhatsApp number before submitting a review.",
      },
    };
  }

  // 1. Validate meal photo via magic bytes (<= 3MB, JPEG/PNG/WebP) and strip JPEG APP1 EXIF.
  let validatedMealPhoto;
  try {
    validatedMealPhoto = await inspectAndSanitizeUpload({
      file: input.mealPhoto,
      allowedMimeTypes: MEAL_IMAGE_MIME_TYPES,
      maxBytes: REVIEW_MAX_FILE_BYTES,
      stripExif: true,
      fieldLabel: "Meal photo",
    });
  } catch (error) {
    if (error instanceof FileSecurityError) {
      return {
        ok: false,
        status: 400,
        error: { code: error.code, message: error.message },
      };
    }
    throw error;
  }

  // 2. Validate optional receipt proof (<= 3MB, JPEG/PNG/WebP/PDF) with EXIF stripping on JPEGs.
  let validatedReceipt = null;
  if (input.receipt) {
    try {
      validatedReceipt = await inspectAndSanitizeUpload({
        file: input.receipt,
        allowedMimeTypes: RECEIPT_AND_DIET_MIME_TYPES,
        maxBytes: REVIEW_MAX_FILE_BYTES,
        stripExif: true,
        fieldLabel: "Receipt proof",
      });
    } catch (error) {
      if (error instanceof FileSecurityError) {
        return {
          ok: false,
          status: 400,
          error: { code: error.code, message: error.message },
        };
      }
      throw error;
    }
  }

  // Compute photo_sha256 on the EXIF-stripped, magic-byte-verified bytes so EXIF edits
  // cannot bypass deduplication and the digest matches the stored `public-media` object.
  const photoSha256 = validatedMealPhoto.sha256Hex;

  // 3. Offline dev/CI fallback ONLY when Supabase admin credentials are unset outside Vercel prod.
  if (!hasAdminSupabaseEnv() && process.env.VERCEL !== "1") {
    return submitReviewOffline({
      input,
      photoSha256,
      mealExtension: validatedMealPhoto.extension,
      receiptExtension: validatedReceipt?.extension ?? null,
    });
  }

  const supabase = createSupabaseAdminClient();

  // Always assign server-generated UUID object paths; never reuse client-supplied filenames.
  const mealPhotoPath = `reviews/${input.user.id}/${randomUUID()}.${validatedMealPhoto.extension}`;
  const receiptPath = validatedReceipt
    ? `receipts/${input.user.id}/${randomUUID()}.${validatedReceipt.extension}`
    : null;

  const { error: mealUploadError } = await supabase.storage
    .from(PUBLIC_MEDIA_BUCKET)
    .upload(mealPhotoPath, validatedMealPhoto.buffer, {
      contentType: validatedMealPhoto.mimeType,
      cacheControl: "31536000",
      upsert: false,
    });

  if (mealUploadError) {
    console.error("[reviews/service] Meal photo upload failed:", mealUploadError);
    return {
      ok: false,
      status: 500,
      error: {
        code: "STORAGE_UPLOAD_FAILED",
        message: "Could not upload meal photo right now. Please try again.",
      },
    };
  }

  if (validatedReceipt && receiptPath) {
    // Store receipts strictly in `private-uploads` — NEVER generate or store a public URL.
    const { error: receiptUploadError } = await supabase.storage
      .from(PRIVATE_UPLOADS_BUCKET)
      .upload(receiptPath, validatedReceipt.buffer, {
        contentType: validatedReceipt.mimeType,
        upsert: false,
      });

    if (receiptUploadError) {
      console.error("[reviews/service] Receipt upload failed:", receiptUploadError);
      await cleanupUploadedObjects(supabase, mealPhotoPath, null);
      return {
        ok: false,
        status: 500,
        error: {
          code: "STORAGE_UPLOAD_FAILED",
          message: "Could not upload receipt proof right now. Please try again.",
        },
      };
    }
  }

  const {
    data: { publicUrl: mealPhotoPublicUrl },
  } = supabase.storage.from(PUBLIC_MEDIA_BUCKET).getPublicUrl(mealPhotoPath);

  // 4. Execute advisory-locked atomic review + pending reward ledger RPC.
  const { data: rawRpcData, error: rpcError } = await supabase.rpc(
    "submit_review_with_reward",
    {
      p_user_id: input.user.id,
      p_kitchen_id: input.kitchenId,
      p_lead_reveal_id: input.leadRevealId ?? null,
      p_demo_code: input.demoCode ?? null,
      p_rating_overall: input.ratingOverall,
      p_rating_taste: input.ratingTaste ?? null,
      p_rating_hygiene: input.ratingHygiene ?? null,
      p_rating_portion: input.ratingPortion ?? null,
      p_rating_delivery: input.ratingDelivery ?? null,
      p_comment: input.comment,
      p_meal_photo_url: mealPhotoPublicUrl,
      p_receipt_path: receiptPath,
      p_photo_sha256: photoSha256,
    }
  );

  if (rpcError || !rawRpcData) {
    console.error("[reviews/service] submit_review_with_reward RPC failed:", rpcError);
    await cleanupUploadedObjects(supabase, mealPhotoPath, receiptPath);
    return {
      ok: false,
      status: 500,
      error: {
        code: "DATABASE_ERROR",
        message: "Could not save your review right now. Please try again.",
      },
    };
  }

  const rpcResult = rawRpcData as SubmitReviewRpcResult;

  if (!rpcResult.ok) {
    // Roll back uploaded storage objects immediately so rejected reviews never leave orphans.
    await cleanupUploadedObjects(supabase, mealPhotoPath, receiptPath);

    if (rpcResult.error === "SELF_REVIEW_FORBIDDEN") {
      return {
        ok: false,
        status: 403,
        error: {
          code: "SELF_REVIEW_FORBIDDEN",
          message: "Kitchen owners cannot submit reviews for their own listing.",
        },
      };
    }

    if (rpcResult.error === "DUPLICATE_PHOTO") {
      return {
        ok: false,
        status: 409,
        error: {
          code: "DUPLICATE_PHOTO",
          message:
            "This meal photo has already been submitted. Please upload an original photo of your own meal.",
        },
      };
    }

    return {
      ok: false,
      status: 404,
      error: {
        code: "KITCHEN_NOT_FOUND",
        message: "Kitchen not found or currently inactive.",
      },
    };
  }

  return {
    ok: true,
    data: {
      reviewId: rpcResult.review_id,
      rewardEligible: rpcResult.reward_eligible,
      creditAddedBdt: rpcResult.pending_reward_bdt,
      message: rpcResult.reward_eligible
        ? REVIEW_REWARD_ADDED_MESSAGE
        : REVIEW_REWARD_CAP_MESSAGE,
    },
  };
}
