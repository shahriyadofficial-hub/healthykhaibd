/**
 * Unit & API route integration tests for T-11 verified photo reviews:
 * magic-byte validation, JPEG APP1 EXIF stripping, SHA-256 deduplication,
 * orphan-upload cleanup, self-review blocking, and rolling 7-day reward velocity caps
 * (`src/lib/file-security.ts`, `src/modules/reviews-wallet/*`, `src/app/api/reviews/route.ts`).
 */
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_MAX_UPLOAD_BYTES,
  MEAL_IMAGE_MIME_TYPES,
  RECEIPT_AND_DIET_MIME_TYPES,
  computeSha256Hex,
  detectFileMagicBytes,
  hasJpegExifApp1,
  inspectAndSanitizeUpload,
  stripJpegExifApp1,
} from "@/lib/file-security";
import { resetInMemoryRateLimiter } from "@/lib/rate-limit";
import type { PublicUserDTO, SubmitReviewRpcResult } from "@/lib/supabase/types";
import type { OfflineDevUserRecord } from "@/modules/auth/session";

const SAMPLE_KITCHEN_ID = "00000000-0000-4000-8000-000000000001";
const SAMPLE_KITCHEN_OWNER_PHONE = "+8801700000001";

const buyerUser: PublicUserDTO = {
  id: "11111111-1111-4111-8111-111111111111",
  display_name: "Nadia Rahman",
  area_slug: "mirpur-10",
  role: "user",
};

const ownerUser: PublicUserDTO = {
  id: "22222222-2222-4222-8222-222222222222",
  display_name: "Fit Tiffin Owner",
  area_slug: "mirpur-10",
  role: "kitchen",
};

const offlineUsersById = new Map<string, OfflineDevUserRecord>();
const offlineUserIdByPhone = new Map<string, string>();

const rpcMock = vi.fn();
const publicUploadMock = vi.fn();
const publicRemoveMock = vi.fn();
const publicGetUrlMock = vi.fn();
const privateUploadMock = vi.fn();
const privateRemoveMock = vi.fn();
const privateGetUrlMock = vi.fn();
const getSessionUserMock = vi.fn<() => Promise<PublicUserDTO | null>>();

// Mock `server-only` so Vitest (node runtime) can import server modules directly.
vi.mock("server-only", () => ({}));

// Mock Supabase admin client with separate public-media vs private-uploads bucket spies.
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    rpc: rpcMock,
    storage: {
      from: (bucket: string) => {
        if (bucket === "public-media") {
          return {
            upload: publicUploadMock,
            remove: publicRemoveMock,
            getPublicUrl: publicGetUrlMock,
          };
        }
        return {
          upload: privateUploadMock,
          remove: privateRemoveMock,
          getPublicUrl: privateGetUrlMock,
        };
      },
    },
  }),
}));

vi.mock("@/modules/auth/session", () => ({
  getSessionUser: () => getSessionUserMock(),
  getOfflineAuthUserStore: () => ({
    usersById: offlineUsersById,
    userIdByPhone: offlineUserIdByPhone,
  }),
}));

import { POST as submitReviewRoute } from "@/app/api/reviews/route";
import {
  getOfflineReviewsWalletStore,
  registerOfflineKitchen,
  resetOfflineReviewsWalletStore,
} from "@/modules/reviews-wallet/review-service";

/**
 * Builds a minimal, structurally valid JPEG byte stream (`SOI + optional APP1 EXIF + APP0 + SOS + scan + EOI`).
 * Varying `pixelTag` creates distinct valid meal photos for multi-review tests.
 */
function buildTestJpeg(options?: {
  pixelTag?: number;
  exifPayload?: string;
}): Uint8Array<ArrayBuffer> {
  const pixelTag = options?.pixelTag ?? 0x42;
  const parts: Uint8Array[] = [new Uint8Array([0xff, 0xd8])]; // SOI

  if (options?.exifPayload !== undefined) {
    const exifBytes = new TextEncoder().encode(`Exif\0\0${options.exifPayload}`);
    const segLen = exifBytes.byteLength + 2;
    const app1 = new Uint8Array(2 + segLen);
    app1[0] = 0xff;
    app1[1] = 0xe1;
    app1[2] = (segLen >> 8) & 0xff;
    app1[3] = segLen & 0xff;
    app1.set(exifBytes, 4);
    parts.push(app1);
  }

  // Minimal APP0 JFIF segment (length = 7)
  parts.push(new Uint8Array([0xff, 0xe0, 0x00, 0x07, 0x4a, 0x46, 0x49, 0x46, 0x00]));
  // Start of Scan + deterministic pixel byte + EOI
  parts.push(
    new Uint8Array([0xff, 0xda, 0x00, 0x02, pixelTag, 0x13, 0x37, 0xff, 0xd9])
  );

  const totalLen = parts.reduce((sum, p) => sum + p.byteLength, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

function buildTestPng(tag: number = 0x01): Uint8Array<ArrayBuffer> {
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    0x49, 0x48, 0x44, 0x52, tag,
  ]);
}

function buildTestWebp(tag: number = 0x01): Uint8Array<ArrayBuffer> {
  return new Uint8Array([
    0x52, 0x49, 0x46, 0x46, // RIFF
    0x10, 0x00, 0x00, 0x00, // chunk size
    0x57, 0x45, 0x42, 0x50, // WEBP
    0x56, 0x50, 0x38, 0x20, // VP8
    tag,
  ]);
}

function buildTestPdf(tag: string = "1"): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(
    `%PDF-1.4\n% HealthyKhai receipt ${tag}\n%%EOF`
  );
  const copy = new Uint8Array(encoded.byteLength);
  copy.set(encoded);
  return copy;
}

function createMultipartReviewRequest(params: {
  kitchenId?: string;
  ratingOverall?: string;
  ratingTaste?: string;
  ratingHygiene?: string;
  ratingPortion?: string;
  ratingDelivery?: string;
  comment?: string;
  demoCode?: string;
  leadRevealId?: string;
  mealPhoto?: File | null;
  receipt?: File | null;
}): Request {
  const form = new FormData();
  form.set("kitchenId", params.kitchenId ?? SAMPLE_KITCHEN_ID);
  form.set("ratingOverall", params.ratingOverall ?? "5");
  if (params.ratingTaste) form.set("ratingTaste", params.ratingTaste);
  if (params.ratingHygiene) form.set("ratingHygiene", params.ratingHygiene);
  if (params.ratingPortion) form.set("ratingPortion", params.ratingPortion);
  if (params.ratingDelivery) form.set("ratingDelivery", params.ratingDelivery);
  if (params.demoCode) form.set("demoCode", params.demoCode);
  if (params.leadRevealId) form.set("leadRevealId", params.leadRevealId);
  form.set(
    "comment",
    params.comment ??
      "Grilled chicken was juicy, oil was genuinely low, and delivery arrived on time in Mirpur 10."
  );

  if (params.mealPhoto !== null) {
    const defaultPhoto = new File([buildTestJpeg({ pixelTag: 0x55 })], "meal.jpg", {
      type: "image/jpeg",
    });
    form.set("mealPhoto", params.mealPhoto ?? defaultPhoto);
  }

  if (params.receipt) {
    form.set("receipt", params.receipt);
  }

  return new Request("http://localhost:3000/api/reviews", {
    method: "POST",
    body: form,
  });
}

describe("file-security magic-byte inspector & JPEG APP1 EXIF stripper", () => {
  it("detects JPEG, PNG, WebP, and PDF strictly by binary header bytes", () => {
    expect(detectFileMagicBytes(buildTestJpeg())).toEqual({
      mimeType: "image/jpeg",
      extension: "jpg",
    });
    expect(detectFileMagicBytes(buildTestPng())).toEqual({
      mimeType: "image/png",
      extension: "png",
    });
    expect(detectFileMagicBytes(buildTestWebp())).toEqual({
      mimeType: "image/webp",
      extension: "webp",
    });
    expect(detectFileMagicBytes(buildTestPdf())).toEqual({
      mimeType: "application/pdf",
      extension: "pdf",
    });

    // Spoofed plain text / HTML must return null.
    const fakeHtml = new TextEncoder().encode("<html><body>not a jpg</body></html>");
    expect(detectFileMagicBytes(fakeHtml)).toBeNull();
  });

  it("strips JPEG APP1 EXIF/GPS segments cleanly and produces identical SHA-256 across EXIF variants", async () => {
    const gpsString = "GPS_DHAKA_23.8069_90.3687_DEVICE_PIXEL";
    const jpegWithExifA = buildTestJpeg({ pixelTag: 0x77, exifPayload: gpsString });
    const jpegWithExifB = buildTestJpeg({
      pixelTag: 0x77,
      exifPayload: "DIFFERENT_CAMERA_TIMESTAMP_2027",
    });
    const jpegClean = buildTestJpeg({ pixelTag: 0x77 });

    expect(hasJpegExifApp1(jpegWithExifA)).toBe(true);
    expect(hasJpegExifApp1(jpegClean)).toBe(false);

    const stripped = stripJpegExifApp1(jpegWithExifA);
    expect(stripped.strippedSegments).toBe(1);
    expect(hasJpegExifApp1(stripped.buffer)).toBe(false);
    expect(detectFileMagicBytes(stripped.buffer)?.mimeType).toBe("image/jpeg");

    // Confirm sensitive GPS text is completely absent from the sanitized bytes.
    const decodedText = new TextDecoder("latin1").decode(stripped.buffer);
    expect(decodedText).not.toContain("GPS_DHAKA");
    expect(decodedText).not.toContain("Exif");

    // Re-uploading the same image with altered EXIF must yield the exact same SHA-256.
    const validatedA = await inspectAndSanitizeUpload({
      file: jpegWithExifA,
      allowedMimeTypes: MEAL_IMAGE_MIME_TYPES,
    });
    const validatedB = await inspectAndSanitizeUpload({
      file: jpegWithExifB,
      allowedMimeTypes: MEAL_IMAGE_MIME_TYPES,
    });
    const validatedClean = await inspectAndSanitizeUpload({
      file: jpegClean,
      allowedMimeTypes: MEAL_IMAGE_MIME_TYPES,
    });

    expect(validatedA.sha256Hex).toBe(validatedB.sha256Hex);
    expect(validatedA.sha256Hex).toBe(validatedClean.sha256Hex);
    expect(validatedA.sha256Hex).toBe(computeSha256Hex(stripped.buffer));
    expect(validatedA.exifSegmentsStripped).toBe(1);
  });

  it("enforces configurable byte size limits and PDF allow-list boundaries", async () => {
    const oversized = new Uint8Array(DEFAULT_MAX_UPLOAD_BYTES + 1);
    oversized.set([0xff, 0xd8, 0xff, 0xd9], 0);

    await expect(
      inspectAndSanitizeUpload({
        file: oversized,
        allowedMimeTypes: MEAL_IMAGE_MIME_TYPES,
      })
    ).rejects.toMatchObject({ code: "FILE_TOO_LARGE" });

    // PDFs are valid for receipts/diet uploads, but strictly rejected for public meal photos.
    const pdfBytes = buildTestPdf();
    await expect(
      inspectAndSanitizeUpload({
        file: pdfBytes,
        allowedMimeTypes: MEAL_IMAGE_MIME_TYPES,
      })
    ).rejects.toMatchObject({ code: "UNSUPPORTED_FILE_TYPE" });

    const validReceiptPdf = await inspectAndSanitizeUpload({
      file: pdfBytes,
      allowedMimeTypes: RECEIPT_AND_DIET_MIME_TYPES,
    });
    expect(validReceiptPdf.mimeType).toBe("application/pdf");
    expect(validReceiptPdf.extension).toBe("pdf");
  });
});

describe("POST /api/reviews & submitVerifiedReview (Supabase RPC + Storage)", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimiter();
    resetOfflineReviewsWalletStore();
    offlineUsersById.clear();
    offlineUserIdByPhone.clear();

    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
    };
    delete process.env.VERCEL;

    publicUploadMock.mockResolvedValue({ data: { path: "reviews/ok.jpg" }, error: null });
    publicRemoveMock.mockResolvedValue({ data: [], error: null });
    publicGetUrlMock.mockImplementation((path: string) => ({
      data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/public-media/${path}` },
    }));
    privateUploadMock.mockResolvedValue({ data: { path: "receipts/ok.pdf" }, error: null });
    privateRemoveMock.mockResolvedValue({ data: [], error: null });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("returns 401 UNAUTHORIZED when unauthenticated and never touches storage or RPC", async () => {
    getSessionUserMock.mockResolvedValueOnce(null);

    const res = await submitReviewRoute(createMultipartReviewRequest({}));
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(publicUploadMock).not.toHaveBeenCalled();
    expect(rpcMock).not.toHaveBeenCalled();

    const json = (await res.json()) as { ok: boolean; error: { code: string } };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("UNAUTHORIZED");
  });

  it("rejects spoofed .jpg containing plain text/HTML with 400 UNSUPPORTED_FILE_TYPE", async () => {
    getSessionUserMock.mockResolvedValueOnce(buyerUser);

    const spoofedFile = new File(
      ["<html><script>alert('xss')</script></html>"],
      "meal-photo.jpg",
      { type: "image/jpeg" }
    );

    const res = await submitReviewRoute(
      createMultipartReviewRequest({ mealPhoto: spoofedFile })
    );
    expect(res.status).toBe(400);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(publicUploadMock).not.toHaveBeenCalled();
    expect(rpcMock).not.toHaveBeenCalled();

    const json = (await res.json()) as { ok: boolean; error: { code: string } };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("UNSUPPORTED_FILE_TYPE");
  });

  it("uploads EXIF-stripped meal photo to public-media, receipt to private-uploads, and returns 201", async () => {
    getSessionUserMock.mockResolvedValueOnce(buyerUser);

    const reviewId = randomUUID();
    const leadRevealId = randomUUID();
    const rpcPayload: SubmitReviewRpcResult = {
      ok: true,
      review_id: reviewId,
      reward_eligible: true,
      pending_reward_bdt: 10,
    };
    rpcMock.mockResolvedValueOnce({ data: rpcPayload, error: null });

    const jpegWithExif = buildTestJpeg({
      pixelTag: 0x99,
      exifPayload: "GPS_HOSTEL_LOCATION_MIRPUR",
    });
    const mealFile = new File([jpegWithExif], "camera-gps.jpg", { type: "image/jpeg" });
    const receiptFile = new File([buildTestPdf("bkash")], "bkash-receipt.pdf", {
      type: "application/pdf",
    });

    const res = await submitReviewRoute(
      createMultipartReviewRequest({
        leadRevealId,
        demoCode: "HK-MIR42",
        ratingOverall: "5",
        ratingTaste: "5",
        ratingHygiene: "4",
        ratingPortion: "5",
        ratingDelivery: "4",
        mealPhoto: mealFile,
        receipt: receiptFile,
      })
    );

    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-ratelimit-limit")).toBe("5");

    // Verify EXIF was stripped BEFORE uploading to public-media.
    expect(publicUploadMock).toHaveBeenCalledTimes(1);
    const [uploadedMealPath, uploadedMealBytes, mealOpts] = publicUploadMock.mock
      .calls[0] as [string, Uint8Array, { contentType: string }];
    expect(uploadedMealPath).toMatch(new RegExp(`^reviews/${buyerUser.id}/[0-9a-f-]+\\.jpg$`));
    expect(hasJpegExifApp1(uploadedMealBytes)).toBe(false);
    expect(mealOpts.contentType).toBe("image/jpeg");

    // Verify receipt uploaded strictly to private-uploads and NEVER exposed via getPublicUrl.
    expect(privateUploadMock).toHaveBeenCalledTimes(1);
    expect(privateGetUrlMock).not.toHaveBeenCalled();
    const [uploadedReceiptPath] = privateUploadMock.mock.calls[0] as [string];
    expect(uploadedReceiptPath).toMatch(
      new RegExp(`^receipts/${buyerUser.id}/[0-9a-f-]+\\.pdf$`)
    );

    expect(rpcMock).toHaveBeenCalledWith(
      "submit_review_with_reward",
      expect.objectContaining({
        p_user_id: buyerUser.id,
        p_kitchen_id: SAMPLE_KITCHEN_ID,
        p_lead_reveal_id: leadRevealId,
        p_demo_code: "HK-MIR42",
        p_rating_overall: 5,
        p_rating_taste: 5,
        p_rating_hygiene: 4,
        p_rating_portion: 5,
        p_rating_delivery: 4,
        p_receipt_path: uploadedReceiptPath,
        p_photo_sha256: computeSha256Hex(uploadedMealBytes),
      })
    );

    const json = (await res.json()) as {
      ok: boolean;
      data: { reviewId: string; rewardEligible: boolean; creditAddedBdt: number };
    };
    expect(json.ok).toBe(true);
    expect(json.data.reviewId).toBe(reviewId);
    expect(json.data.rewardEligible).toBe(true);
    expect(json.data.creditAddedBdt).toBe(10);
  });

  it("maps RPC DUPLICATE_PHOTO to 409 and cleans up orphaned storage uploads", async () => {
    getSessionUserMock.mockResolvedValueOnce(buyerUser);
    rpcMock.mockResolvedValueOnce({
      data: { ok: false, error: "DUPLICATE_PHOTO" } satisfies SubmitReviewRpcResult,
      error: null,
    });

    const receiptFile = new File([buildTestPng(0x11)], "receipt.png", {
      type: "image/png",
    });

    const res = await submitReviewRoute(
      createMultipartReviewRequest({ receipt: receiptFile })
    );
    expect(res.status).toBe(409);

    const json = (await res.json()) as { ok: boolean; error: { code: string } };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("DUPLICATE_PHOTO");

    // Both uploaded objects must be cleaned up on RPC failure.
    expect(publicRemoveMock).toHaveBeenCalledTimes(1);
    expect(privateRemoveMock).toHaveBeenCalledTimes(1);
  });

  it("maps RPC SELF_REVIEW_FORBIDDEN to 403 and cleans up orphaned storage upload", async () => {
    getSessionUserMock.mockResolvedValueOnce(ownerUser);
    rpcMock.mockResolvedValueOnce({
      data: { ok: false, error: "SELF_REVIEW_FORBIDDEN" } satisfies SubmitReviewRpcResult,
      error: null,
    });

    const res = await submitReviewRoute(createMultipartReviewRequest({}));
    expect(res.status).toBe(403);
    expect(publicRemoveMock).toHaveBeenCalledTimes(1);

    const json = (await res.json()) as { ok: boolean; error: { code: string } };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("SELF_REVIEW_FORBIDDEN");
  });

  it("rejects comments shorter than 20 characters with 400 VALIDATION_ERROR", async () => {
    getSessionUserMock.mockResolvedValueOnce(buyerUser);

    const res = await submitReviewRoute(
      createMultipartReviewRequest({ comment: "Too short" })
    );
    expect(res.status).toBe(400);
    expect(publicUploadMock).not.toHaveBeenCalled();

    const json = (await res.json()) as { ok: boolean; error: { code: string } };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("POST /api/reviews offline anti-fraud store parity (dedupe, self-review, velocity caps)", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimiter();
    resetOfflineReviewsWalletStore();
    offlineUsersById.clear();
    offlineUserIdByPhone.clear();

    // Unset Supabase admin env outside Vercel to activate offline dev/CI store.
    process.env = { ...originalEnv };
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.VERCEL;

    offlineUsersById.set(buyerUser.id, {
      ...buyerUser,
      whatsapp_number: "+8801711111111",
    });
    offlineUsersById.set(ownerUser.id, {
      ...ownerUser,
      whatsapp_number: SAMPLE_KITCHEN_OWNER_PHONE,
    });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("blocks duplicate photo uploads with 409 DUPLICATE_PHOTO even if EXIF metadata is modified", async () => {
    const photo1 = new File(
      [buildTestJpeg({ pixelTag: 0x31, exifPayload: "EXIF_RUN_1" })],
      "first.jpg",
      { type: "image/jpeg" }
    );
    const photo1ModifiedExif = new File(
      [buildTestJpeg({ pixelTag: 0x31, exifPayload: "EXIF_RUN_2_FAKE" })],
      "second.jpg",
      { type: "image/jpeg" }
    );

    getSessionUserMock.mockResolvedValueOnce(buyerUser);
    const firstRes = await submitReviewRoute(
      createMultipartReviewRequest({ mealPhoto: photo1 })
    );
    expect(firstRes.status).toBe(201);

    // Second upload (even from a different buyer account!) with the same meal image must return 409.
    const anotherBuyer: PublicUserDTO = {
      id: "33333333-3333-4333-8333-333333333333",
      display_name: "Rafiq Hasan",
      area_slug: "mirpur-10",
      role: "user",
    };
    offlineUsersById.set(anotherBuyer.id, {
      ...anotherBuyer,
      whatsapp_number: "+8801722222222",
    });

    getSessionUserMock.mockResolvedValueOnce(anotherBuyer);
    const dupRes = await submitReviewRoute(
      createMultipartReviewRequest({ mealPhoto: photo1ModifiedExif })
    );
    expect(dupRes.status).toBe(409);

    const json = (await dupRes.json()) as { ok: boolean; error: { code: string } };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("DUPLICATE_PHOTO");
    expect(getOfflineReviewsWalletStore().reviews).toHaveLength(1);
  });

  it("blocks kitchen owner self-review with 403 SELF_REVIEW_FORBIDDEN", async () => {
    getSessionUserMock.mockResolvedValueOnce(ownerUser);

    const res = await submitReviewRoute(
      createMultipartReviewRequest({
        kitchenId: SAMPLE_KITCHEN_ID,
        mealPhoto: new File([buildTestJpeg({ pixelTag: 0x21 })], "own.jpg", {
          type: "image/jpeg",
        }),
      })
    );

    expect(res.status).toBe(403);
    const json = (await res.json()) as { ok: boolean; error: { code: string } };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("SELF_REVIEW_FORBIDDEN");
    expect(getOfflineReviewsWalletStore().reviews).toHaveLength(0);
    expect(getOfflineReviewsWalletStore().walletLedger).toHaveLength(0);
  });

  it("awards +10 BDT on 1st review and marks 2nd review for the same kitchen within 7 days rewardEligible=false", async () => {
    // 1st review for sample kitchen -> rewardEligible: true, creditAddedBdt: 10
    getSessionUserMock.mockResolvedValueOnce(buyerUser);
    const firstRes = await submitReviewRoute(
      createMultipartReviewRequest({
        kitchenId: SAMPLE_KITCHEN_ID,
        mealPhoto: new File([buildTestJpeg({ pixelTag: 0x61 })], "meal-1.jpg", {
          type: "image/jpeg",
        }),
      })
    );
    expect(firstRes.status).toBe(201);
    const firstJson = (await firstRes.json()) as {
      ok: boolean;
      data: { reviewId: string; rewardEligible: boolean; creditAddedBdt: number };
    };
    expect(firstJson.ok).toBe(true);
    expect(firstJson.data.rewardEligible).toBe(true);
    expect(firstJson.data.creditAddedBdt).toBe(10);

    // 2nd review for the SAME kitchen within 7d (different photo) -> 201, rewardEligible: false, creditAddedBdt: 0
    getSessionUserMock.mockResolvedValueOnce(buyerUser);
    const secondRes = await submitReviewRoute(
      createMultipartReviewRequest({
        kitchenId: SAMPLE_KITCHEN_ID,
        mealPhoto: new File([buildTestJpeg({ pixelTag: 0x62 })], "meal-2.jpg", {
          type: "image/jpeg",
        }),
      })
    );
    expect(secondRes.status).toBe(201);
    const secondJson = (await secondRes.json()) as {
      ok: boolean;
      data: { reviewId: string; rewardEligible: boolean; creditAddedBdt: number };
    };
    expect(secondJson.ok).toBe(true);
    expect(secondJson.data.rewardEligible).toBe(false);
    expect(secondJson.data.creditAddedBdt).toBe(0);

    // Offline store should hold 2 reviews but only 1 pending +10 BDT wallet ledger entry.
    const store = getOfflineReviewsWalletStore();
    expect(store.reviews).toHaveLength(2);
    expect(store.walletLedger).toHaveLength(1);
    expect(store.walletLedger[0]).toMatchObject({
      user_id: buyerUser.id,
      amount_bdt: 10,
      entry_type: "review_reward",
      status: "pending",
      reference_id: firstJson.data.reviewId,
    });
  });

  it("enforces weekly cap of 3 rewarded reviews across different kitchens (4th gets rewardEligible=false, creditAddedBdt=0)", async () => {
    const kitchenIds = [
      SAMPLE_KITCHEN_ID,
      "00000000-0000-4000-8000-000000000012",
      "00000000-0000-4000-8000-000000000013",
      "00000000-0000-4000-8000-000000000014",
    ];

    registerOfflineKitchen(kitchenIds[1]!, "+8801700000012");
    registerOfflineKitchen(kitchenIds[2]!, "+8801700000013");
    registerOfflineKitchen(kitchenIds[3]!, "+8801700000014");

    const results: Array<{ rewardEligible: boolean; creditAddedBdt: number }> = [];

    for (let i = 0; i < kitchenIds.length; i++) {
      getSessionUserMock.mockResolvedValueOnce(buyerUser);
      const res = await submitReviewRoute(
        createMultipartReviewRequest({
          kitchenId: kitchenIds[i],
          mealPhoto: new File([buildTestJpeg({ pixelTag: 0xa0 + i })], `meal-${i}.jpg`, {
            type: "image/jpeg",
          }),
        })
      );
      expect(res.status).toBe(201);
      const json = (await res.json()) as {
        ok: boolean;
        data: { rewardEligible: boolean; creditAddedBdt: number };
      };
      expect(json.ok).toBe(true);
      results.push({
        rewardEligible: json.data.rewardEligible,
        creditAddedBdt: json.data.creditAddedBdt,
      });
    }

    // Reviews 1–3 earn +10 BDT each; review #4 across a 4th distinct kitchen earns 0 BDT.
    expect(results).toEqual([
      { rewardEligible: true, creditAddedBdt: 10 },
      { rewardEligible: true, creditAddedBdt: 10 },
      { rewardEligible: true, creditAddedBdt: 10 },
      { rewardEligible: false, creditAddedBdt: 0 },
    ]);

    const store = getOfflineReviewsWalletStore();
    expect(store.reviews).toHaveLength(4);
    expect(store.walletLedger).toHaveLength(3);
    expect(
      store.walletLedger.reduce((sum, entry) => sum + entry.amount_bdt, 0)
    ).toBe(30);
  });

  it("enforces RATE_LIMIT_PRESETS.reviewSubmit (5 req/hour/user) with 429 RATE_LIMITED", async () => {
    for (let i = 0; i < 5; i++) {
      getSessionUserMock.mockResolvedValueOnce(buyerUser);
      const res = await submitReviewRoute(
        createMultipartReviewRequest({
          mealPhoto: new File([buildTestJpeg({ pixelTag: 0xb0 + i })], `rl-${i}.jpg`, {
            type: "image/jpeg",
          }),
        })
      );
      expect(res.status).toBe(201);
    }

    // 6th request within the same hour must be rate-limited before touching service logic.
    getSessionUserMock.mockResolvedValueOnce(buyerUser);
    const blockedRes = await submitReviewRoute(
      createMultipartReviewRequest({
        mealPhoto: new File([buildTestJpeg({ pixelTag: 0xbf })], "rl-6.jpg", {
          type: "image/jpeg",
        }),
      })
    );
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.headers.get("retry-after")).toBeTruthy();

    const json = (await blockedRes.json()) as { ok: boolean; error: { code: string } };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("RATE_LIMITED");
  });
});
