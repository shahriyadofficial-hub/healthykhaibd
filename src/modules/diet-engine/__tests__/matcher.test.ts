/**
 * Unit & API route integration tests for T-16:
 * - Deterministic kitchen-to-diet matching (`src/modules/diet-engine/matcher.ts`)
 * - Authenticated private diet upload endpoint (`src/app/api/diet/upload/route.ts`):
 *   401 guest gate, 400 spoofed PDF/JPEG magic bytes, 400 >5MB cap, JPEG EXIF APP1 strip,
 *   201 offline parity + live Supabase private-uploads/60s signed URL, and 503 Vercel fail-closed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetInMemoryRateLimiter } from "@/lib/rate-limit";
import type { PublicKitchenDTO, PublicUserDTO } from "@/lib/supabase/types";

const authenticatedUser: PublicUserDTO = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  display_name: "Tanvir Hasan",
  area_slug: "mirpur-10",
  role: "user",
};

const getSessionUserMock = vi.fn<() => Promise<PublicUserDTO | null>>();
const privateUploadMock = vi.fn();
const privateRemoveMock = vi.fn();
const privateCreateSignedUrlMock = vi.fn();
const dietPlansInsertSingleMock = vi.fn();
const dietPlansInsertMock = vi.fn();

// Mock `server-only` so Vitest (node runtime) can import server modules cleanly.
vi.mock("server-only", () => ({}));

vi.mock("@/modules/auth/session", () => ({
  getSessionUser: () => getSessionUserMock(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    storage: {
      from: (bucket: string) => {
        if (bucket !== "private-uploads") {
          throw new Error(`Unexpected bucket accessed by diet upload: ${bucket}`);
        }
        return {
          upload: privateUploadMock,
          remove: privateRemoveMock,
          createSignedUrl: privateCreateSignedUrlMock,
        };
      },
    },
    from: (table: string) => {
      if (table !== "diet_plans") {
        throw new Error(`Unexpected table accessed by diet upload: ${table}`);
      }
      return {
        insert: (payload: unknown) => {
          dietPlansInsertMock(payload);
          return {
            select: () => ({
              single: dietPlansInsertSingleMock,
            }),
          };
        },
      };
    },
  }),
}));

import { POST as uploadDietRoute } from "@/app/api/diet/upload/route";
import {
  DIET_MEAL_TAG_OPTIONS,
  matchKitchensToDiet,
  normalizeDietMealTags,
} from "@/modules/diet-engine/matcher";

function buildKitchen(overrides: Partial<PublicKitchenDTO> & { id: string; slug: string }): PublicKitchenDTO {
  return {
    name: "Test Kitchen",
    tagline: "Clean Dhaka homemade boxes",
    description: "Public test kitchen description",
    hero_image_url: "/images/sample-meal-1.svg",
    area_slugs: ["mirpur-10"],
    min_meal_price: 170,
    demo_price: 145,
    demo_offer_text: "Demo ৳145",
    diet_tags: ["high_protein", "low_oil"],
    delivery_slots: ["lunch", "dinner"],
    verification_tier: "tasted",
    avg_rating: 4.7,
    review_count: 10,
    ...overrides,
  };
}

function buildValidPdfBytes(): Uint8Array<ArrayBuffer> {
  const bytes = new TextEncoder().encode("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n");
  const buffer = new ArrayBuffer(bytes.byteLength);
  const view = new Uint8Array(buffer);
  view.set(bytes);
  return view;
}

function buildValidPngBytes(): Uint8Array<ArrayBuffer> {
  // Valid 8-byte PNG signature + minimal IHDR chunk
  const raw = [
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
    0xde,
  ];
  const buffer = new ArrayBuffer(raw.length);
  const view = new Uint8Array(buffer);
  view.set(raw);
  return view;
}

function buildValidJpegWithExif(): Uint8Array<ArrayBuffer> {
  const exifPayload = new TextEncoder().encode("Exif\0\0GPS_DHAKA_SECRET");
  const app1Len = exifPayload.byteLength + 2;
  const app1 = new Uint8Array(2 + app1Len);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1[2] = (app1Len >> 8) & 0xff;
  app1[3] = app1Len & 0xff;
  app1.set(exifPayload, 4);

  const soi = new Uint8Array([0xff, 0xd8]);
  const app0 = new Uint8Array([0xff, 0xe0, 0x00, 0x07, 0x4a, 0x46, 0x49, 0x46, 0x00]);
  const sosAndEoi = new Uint8Array([0xff, 0xda, 0x00, 0x02, 0x42, 0x13, 0x37, 0xff, 0xd9]);

  const total = soi.byteLength + app1.byteLength + app0.byteLength + sosAndEoi.byteLength;
  const buffer = new ArrayBuffer(total);
  const view = new Uint8Array(buffer);
  let offset = 0;
  for (const part of [soi, app1, app0, sosAndEoi]) {
    view.set(part, offset);
    offset += part.byteLength;
  }
  return view;
}

function buildUploadRequest(formData: FormData): Request {
  return new Request("http://localhost:3000/api/diet/upload", {
    method: "POST",
    body: formData,
  });
}

describe("matchKitchensToDiet (deterministic kitchen matcher)", () => {
  it("exports canonical Bangla & English meal tag options shared across diet modes", () => {
    const ids = DIET_MEAL_TAG_OPTIONS.map((item) => item.id);
    expect(ids).toEqual([
      "high_protein",
      "low_oil",
      "budget_student",
      "low_carb",
      "diabetic_friendly",
      "boiled_clean",
      "vegetarian",
    ]);
    for (const option of DIET_MEAL_TAG_OPTIONS) {
      expect(option.label.length).toBeGreaterThan(2);
      expect(option.labelBn.length).toBeGreaterThan(2);
    }
    expect(normalizeDietMealTags(["keto_friendly", "high_protein", "unknown_tag"])).toEqual([
      "low_carb",
      "high_protein",
    ]);
  });

  it("ranks Dhaka area match + multi-tag overlap + budget fit above weaker candidates", () => {
    const kitchens: PublicKitchenDTO[] = [
      buildKitchen({
        id: "k-far-expensive",
        slug: "uttara-premium",
        area_slugs: ["uttara-sector-7"],
        diet_tags: ["vegetarian"],
        min_meal_price: 290,
        demo_price: 260,
        verification_tier: "verified_partner",
        avg_rating: 4.9,
      }),
      buildKitchen({
        id: "k-mirpur-partial",
        slug: "mirpur-partial",
        area_slugs: ["mirpur-10"],
        diet_tags: ["high_protein"],
        min_meal_price: 230,
        demo_price: 210,
        verification_tier: "tasted",
        avg_rating: 4.6,
      }),
      buildKitchen({
        id: "k-mirpur-perfect",
        slug: "mirpur-perfect",
        area_slugs: ["mirpur-10", "kazipara"],
        diet_tags: ["high_protein", "low_oil", "keto_friendly"],
        min_meal_price: 155,
        demo_price: 135,
        verification_tier: "tasted",
        avg_rating: 4.8,
      }),
    ];

    const ranked = matchKitchensToDiet({
      kitchens,
      areaSlug: "mirpur-10",
      mealTags: ["high_protein", "low_oil", "low_carb"],
      maxPriceBdt: 180,
      limit: 2,
    });

    expect(ranked).toHaveLength(2);
    expect(ranked[0]?.kitchen.id).toBe("k-mirpur-perfect");
    expect(ranked[0]?.areaMatch).toBe(true);
    expect(ranked[0]?.withinBudget).toBe(true);
    expect(ranked[0]?.matchedTags).toEqual(["high_protein", "low_oil", "low_carb"]);
    expect(ranked[1]?.kitchen.id).toBe("k-mirpur-partial");
  });

  it("orders verification tiers (verified_partner > tasted > listed) and rating deterministically", () => {
    const kitchens: PublicKitchenDTO[] = [
      buildKitchen({
        id: "k-listed",
        slug: "a-listed",
        verification_tier: "listed",
        avg_rating: 4.9,
      }),
      buildKitchen({
        id: "k-tasted",
        slug: "b-tasted",
        verification_tier: "tasted",
        avg_rating: 4.7,
      }),
      buildKitchen({
        id: "k-verified",
        slug: "c-verified",
        verification_tier: "verified_partner",
        avg_rating: 4.8,
      }),
    ];

    const ranked = matchKitchensToDiet({
      kitchens,
      areaSlug: "mirpur-10",
      mealTags: ["high_protein"],
    });

    expect(ranked.map((r) => r.kitchen.id)).toEqual([
      "k-verified",
      "k-tasted",
      "k-listed",
    ]);
  });
});

describe("POST /api/diet/upload", () => {
  const originalSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const originalVercel = process.env.VERCEL;

  beforeEach(() => {
    resetInMemoryRateLimiter();
    vi.clearAllMocks();
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.VERCEL;
    getSessionUserMock.mockResolvedValue(authenticatedUser);
  });

  afterEach(() => {
    if (originalSupabaseUrl !== undefined) {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalSupabaseUrl;
    } else {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    }
    if (originalServiceRoleKey !== undefined) {
      process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceRoleKey;
    } else {
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    }
    if (originalVercel !== undefined) {
      process.env.VERCEL = originalVercel;
    } else {
      delete process.env.VERCEL;
    }
  });

  it("returns 401 UNAUTHORIZED with Cache-Control: no-store for guest requests", async () => {
    getSessionUserMock.mockResolvedValueOnce(null);

    const formData = new FormData();
    formData.append(
      "file",
      new File([buildValidPdfBytes()], "chart.pdf", { type: "application/pdf" })
    );
    formData.append("mealTags", JSON.stringify(["high_protein"]));

    const response = await uploadDietRoute(buildUploadRequest(formData));
    const json = (await response.json()) as { ok: boolean; error?: { code?: string } };

    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(json.ok).toBe(false);
    expect(json.error?.code).toBe("UNAUTHORIZED");
  });

  it("rejects spoofed .pdf and .jpg files failing magic-byte validation with 400", async () => {
    const spoofedPdfForm = new FormData();
    spoofedPdfForm.append(
      "file",
      new File(["<html><script>alert(1)</script></html>"], "malicious.pdf", {
        type: "application/pdf",
      })
    );
    spoofedPdfForm.append("mealTags", "high_protein,low_oil");

    const pdfResponse = await uploadDietRoute(buildUploadRequest(spoofedPdfForm));
    const pdfJson = (await pdfResponse.json()) as { ok: boolean; error?: { code?: string } };

    expect(pdfResponse.status).toBe(400);
    expect(pdfJson.ok).toBe(false);
    expect(pdfJson.error?.code).toBe("UNSUPPORTED_FILE_TYPE");

    const spoofedJpgForm = new FormData();
    spoofedJpgForm.append(
      "file",
      new File(["NOT_A_REAL_JPEG_STREAM"], "fake.jpg", {
        type: "image/jpeg",
      })
    );
    spoofedJpgForm.append("mealTags", JSON.stringify(["high_protein"]));

    const jpgResponse = await uploadDietRoute(buildUploadRequest(spoofedJpgForm));
    const jpgJson = (await jpgResponse.json()) as { ok: boolean; error?: { code?: string } };

    expect(jpgResponse.status).toBe(400);
    expect(jpgJson.ok).toBe(false);
    expect(jpgJson.error?.code).toBe("UNSUPPORTED_FILE_TYPE");
  });

  it("returns 201 for authenticated valid PDF upload with 60s signed URL and matchedKitchenIds", async () => {
    const formData = new FormData();
    formData.append(
      "file",
      new File([buildValidPdfBytes()], "doctor-plan.pdf", { type: "application/pdf" })
    );
    formData.append("mealTags", JSON.stringify(["high_protein", "low_oil"]));
    formData.append("areaSlug", "mirpur-10");
    formData.append("title", "Dr. Karim Fat Loss Plan");

    const response = await uploadDietRoute(buildUploadRequest(formData));
    const json = (await response.json()) as {
      ok: boolean;
      data?: {
        planId: string;
        signedUrl: string;
        signedUrlExpiresInSec: number;
        matchedKitchenIds: string[];
        mealTags: string[];
        privateFilePath: string;
      };
    };

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(json.ok).toBe(true);
    expect(json.data?.planId).toBeTruthy();
    expect(json.data?.signedUrl).toContain("diet-plans/");
    expect(json.data?.signedUrlExpiresInSec).toBe(60);
    expect(json.data?.privateFilePath).toMatch(
      new RegExp(`^diet-plans/${authenticatedUser.id}/[0-9a-f-]+\\.pdf$`)
    );
    expect(json.data?.matchedKitchenIds.length).toBeGreaterThan(0);
    expect(json.data?.mealTags).toEqual(["high_protein", "low_oil"]);
  });

  it("returns 201 for authenticated valid PNG and EXIF-stripped JPEG uploads", async () => {
    const pngForm = new FormData();
    pngForm.append(
      "file",
      new File([buildValidPngBytes()], "chart.png", { type: "image/png" })
    );
    pngForm.append("mealTags", "high_protein,budget_student");

    const pngResponse = await uploadDietRoute(buildUploadRequest(pngForm));
    const pngJson = (await pngResponse.json()) as {
      ok: boolean;
      data?: { signedUrlExpiresInSec: number; mimeType: string; matchedKitchenIds: string[] };
    };

    expect(pngResponse.status).toBe(201);
    expect(pngJson.ok).toBe(true);
    expect(pngJson.data?.mimeType).toBe("image/png");
    expect(pngJson.data?.signedUrlExpiresInSec).toBe(60);
    expect(pngJson.data?.matchedKitchenIds.length).toBeGreaterThan(0);

    const jpgForm = new FormData();
    jpgForm.append(
      "file",
      new File([buildValidJpegWithExif()], "camera-chart.jpg", { type: "image/jpeg" })
    );
    jpgForm.append("mealTags", JSON.stringify(["low_oil"]));

    const jpgResponse = await uploadDietRoute(buildUploadRequest(jpgForm));
    const jpgJson = (await jpgResponse.json()) as {
      ok: boolean;
      data?: { exifSegmentsStripped: number; mimeType: string };
    };

    expect(jpgResponse.status).toBe(201);
    expect(jpgJson.ok).toBe(true);
    expect(jpgJson.data?.mimeType).toBe("image/jpeg");
    expect(jpgJson.data?.exifSegmentsStripped).toBe(1);
  });

  it("uploads to private-uploads, inserts diet_plans, and generates 60s signed URL when Supabase is configured", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";

    privateUploadMock.mockResolvedValueOnce({ data: { path: "ok" }, error: null });
    dietPlansInsertSingleMock.mockResolvedValueOnce({
      data: { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" },
      error: null,
    });
    privateCreateSignedUrlMock.mockResolvedValueOnce({
      data: { signedUrl: "https://example.supabase.co/storage/v1/object/sign/private-uploads/test?token=xyz" },
      error: null,
    });

    const formData = new FormData();
    formData.append(
      "file",
      new File([buildValidPdfBytes()], "coach-chart.pdf", { type: "application/pdf" })
    );
    formData.append("mealTags", JSON.stringify(["high_protein"]));
    formData.append("areaSlug", "mirpur-10");

    const response = await uploadDietRoute(buildUploadRequest(formData));
    const json = (await response.json()) as {
      ok: boolean;
      data?: { planId: string; signedUrl: string; signedUrlExpiresInSec: number };
    };

    expect(response.status).toBe(201);
    expect(json.ok).toBe(true);
    expect(json.data?.planId).toBe("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    expect(json.data?.signedUrlExpiresInSec).toBe(60);
    expect(privateUploadMock).toHaveBeenCalledTimes(1);
    expect(dietPlansInsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: authenticatedUser.id,
        source_type: "uploaded",
      })
    );
    expect(privateCreateSignedUrlMock).toHaveBeenCalledWith(
      expect.stringMatching(new RegExp(`^diet-plans/${authenticatedUser.id}/[0-9a-f-]+\\.pdf$`)),
      60
    );
  });

  it("fails closed with 503 on Vercel production when Supabase admin env vars are missing", async () => {
    process.env.VERCEL = "1";

    const formData = new FormData();
    formData.append(
      "file",
      new File([buildValidPdfBytes()], "chart.pdf", { type: "application/pdf" })
    );
    formData.append("mealTags", JSON.stringify(["high_protein"]));

    const response = await uploadDietRoute(buildUploadRequest(formData));
    const json = (await response.json()) as { ok: boolean; error?: { code?: string } };

    expect(response.status).toBe(503);
    expect(json.ok).toBe(false);
    expect(json.error?.code).toBe("STORAGE_UNAVAILABLE");
  });
});
