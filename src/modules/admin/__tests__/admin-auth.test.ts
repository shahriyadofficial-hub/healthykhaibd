/**
 * Security & integration tests for T-15 Protected Admin Operations Dashboard (`/admin` & `/api/admin/*`).
 *
 * Verifies:
 * 1. EVERY `/api/admin/*` route returns `401 UNAUTHORIZED` for unauthenticated guests
 *    and `403 FORBIDDEN` for authenticated non-admin accounts (`role !== 'admin'`),
 *    with `Cache-Control: no-store`.
 * 2. Admin happy paths: review moderation (+৳10 pending -> available / reversed + cache revalidation),
 *    withdrawal payout completion with TxnID + shared `payout_number` fraud detection,
 *    kitchen creation (Bengali phone normalization + `https://` guard) & pause/delist toggle,
 *    weekly leads CSV export with formula-injection neutralization (`=`, `+`, `-`, `@`, `\t`, `\r`),
 *    Co-Op Meta Ad pool publish + audit log trail, and fail-closed `VERCEL=1` guard.
 */
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicUserDTO } from "@/lib/supabase/types";

const SAMPLE_KITCHEN_ID = "00000000-0000-4000-8000-000000000001";
const SAMPLE_REVIEW_ID = "11111111-1111-4111-8111-111111111111";
const SAMPLE_WITHDRAWAL_ID = "22222222-2222-4222-8222-222222222222";

const adminUser: PublicUserDTO = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  display_name: "Founder Admin",
  area_slug: "dhanmondi",
  role: "admin",
};

const regularUser: PublicUserDTO = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  display_name: "Nadia Buyer",
  area_slug: "mirpur-10",
  role: "user",
};

const kitchenRoleUser: PublicUserDTO = {
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  display_name: "Kitchen Partner",
  area_slug: "mirpur-10",
  role: "kitchen",
};

const getSessionUserMock = vi.fn<() => Promise<PublicUserDTO | null>>();
const revalidatePathMock = vi.fn();
const revalidateTagMock = vi.fn();

// Mock `server-only` so Vitest node runtime can import server modules cleanly.
vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
  revalidateTag: (...args: unknown[]) => revalidateTagMock(...args),
  unstable_cache: <T extends (...args: unknown[]) => unknown>(fn: T): T => fn,
}));

vi.mock("@/modules/auth/session", () => ({
  getSessionUser: () => getSessionUserMock(),
  getOfflineAuthUserStore: () => ({
    usersById: new Map(),
    userIdByPhone: new Map(),
  }),
}));

import {
  GET as getAdPoolRoute,
  POST as postAdPoolRoute,
} from "@/app/api/admin/ad-pool/route";
import { PATCH as patchKitchenRoute } from "@/app/api/admin/kitchens/[id]/route";
import {
  GET as getKitchensRoute,
  POST as postKitchensRoute,
} from "@/app/api/admin/kitchens/route";
import { GET as exportLeadsRoute } from "@/app/api/admin/leads/export/route";
import { POST as moderateReviewRoute } from "@/app/api/admin/reviews/[id]/moderate/route";
import { POST as payWithdrawalRoute } from "@/app/api/admin/withdrawals/[id]/pay/route";
import {
  getAdminDashboardData,
  getOfflineAdminStore,
  neutralizeCsvCell,
  resetOfflineAdminStore,
} from "@/modules/admin/service";
import {
  getOfflineReviewsWalletStore,
  resetOfflineReviewsWalletStore,
} from "@/modules/reviews-wallet/review-service";

function jsonRequest(
  url: string,
  method: "POST" | "PATCH",
  body: unknown
): Request {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function getRequest(url: string): Request {
  return new Request(url, { method: "GET" });
}

/**
 * Invokes EVERY `/api/admin/*` route handler once so we guarantee 100% coverage
 * of the 401/403 authorization gate across the entire admin API surface.
 */
async function callEveryAdminRoute(): Promise<
  Array<{ name: string; response: Response }>
> {
  return [
    {
      name: "POST /api/admin/reviews/[id]/moderate",
      response: await moderateReviewRoute(
        jsonRequest(
          `http://localhost:3000/api/admin/reviews/${SAMPLE_REVIEW_ID}/moderate`,
          "POST",
          { decision: "approve" }
        ),
        { params: Promise.resolve({ id: SAMPLE_REVIEW_ID }) }
      ),
    },
    {
      name: "POST /api/admin/withdrawals/[id]/pay",
      response: await payWithdrawalRoute(
        jsonRequest(
          `http://localhost:3000/api/admin/withdrawals/${SAMPLE_WITHDRAWAL_ID}/pay`,
          "POST",
          { providerTxnId: "BKASH998877" }
        ),
        { params: Promise.resolve({ id: SAMPLE_WITHDRAWAL_ID }) }
      ),
    },
    {
      name: "GET /api/admin/kitchens",
      response: await getKitchensRoute(
        getRequest("http://localhost:3000/api/admin/kitchens")
      ),
    },
    {
      name: "POST /api/admin/kitchens",
      response: await postKitchensRoute(
        jsonRequest("http://localhost:3000/api/admin/kitchens", "POST", {
          name: "Test Kitchen",
          tagline: "Low-oil healthy meals",
          description: "Homemade healthy meal boxes in Mirpur.",
          areaSlugs: ["mirpur-10"],
          minMealPrice: 160,
          dietTags: ["high_protein"],
          deliverySlots: ["lunch"],
        })
      ),
    },
    {
      name: "PATCH /api/admin/kitchens/[id]",
      response: await patchKitchenRoute(
        jsonRequest(
          `http://localhost:3000/api/admin/kitchens/${SAMPLE_KITCHEN_ID}`,
          "PATCH",
          { isActive: false }
        ),
        { params: Promise.resolve({ id: SAMPLE_KITCHEN_ID }) }
      ),
    },
    {
      name: "GET /api/admin/leads/export",
      response: await exportLeadsRoute(
        getRequest("http://localhost:3000/api/admin/leads/export?format=csv")
      ),
    },
    {
      name: "GET /api/admin/ad-pool",
      response: await getAdPoolRoute(
        getRequest("http://localhost:3000/api/admin/ad-pool")
      ),
    },
    {
      name: "POST /api/admin/ad-pool",
      response: await postAdPoolRoute(
        jsonRequest("http://localhost:3000/api/admin/ad-pool", "POST", {
          clusterId: "cluster_mirpur",
          weekStart: "2027-01-04",
          totalSpendBdt: 3000,
          participatingKitchens: [
            {
              kitchenId: SAMPLE_KITCHEN_ID,
              name: "[SAMPLE] Fit Tiffin Mirpur",
              contributionBdt: 3000,
              reveals: 18,
            },
          ],
          leadsGenerated: 18,
        })
      ),
    },
  ];
}

describe("T-15 Protected Admin API Authorization & Operations", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetOfflineAdminStore();
    resetOfflineReviewsWalletStore();
    process.env = { ...originalEnv };
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.VERCEL;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("returns 401 UNAUTHORIZED with Cache-Control: no-store on EVERY /api/admin/* route for guests", async () => {
    getSessionUserMock.mockResolvedValue(null);

    const results = await callEveryAdminRoute();
    expect(results).toHaveLength(8);

    for (const { name, response } of results) {
      expect(response.status, `${name} should return 401 for guest`).toBe(401);
      expect(
        response.headers.get("cache-control"),
        `${name} should set Cache-Control: no-store`
      ).toContain("no-store");
      const body = (await response.json()) as {
        ok: boolean;
        error: { code: string };
      };
      expect(body.ok).toBe(false);
      expect(body.error.code).toBe("UNAUTHORIZED");
    }
  });

  it("returns 403 FORBIDDEN with Cache-Control: no-store on EVERY /api/admin/* route for authenticated non-admin (role='user')", async () => {
    getSessionUserMock.mockResolvedValue(regularUser);

    const results = await callEveryAdminRoute();
    expect(results).toHaveLength(8);

    for (const { name, response } of results) {
      expect(
        response.status,
        `${name} should return 403 for authenticated non-admin`
      ).toBe(403);
      expect(
        response.headers.get("cache-control"),
        `${name} should set Cache-Control: no-store`
      ).toContain("no-store");
      const body = (await response.json()) as {
        ok: boolean;
        error: { code: string };
      };
      expect(body.ok).toBe(false);
      expect(body.error.code).toBe("FORBIDDEN");
    }
  });

  it("returns 403 FORBIDDEN for kitchen role accounts attempting admin endpoints", async () => {
    getSessionUserMock.mockResolvedValue(kitchenRoleUser);

    const res = await getKitchensRoute(
      getRequest("http://localhost:3000/api/admin/kitchens")
    );
    expect(res.status).toBe(403);
  });

  it("moderates pending review atomically (approve promotes +৳10 pending -> available, logs audit, revalidates caches, rejects double moderation)", async () => {
    getSessionUserMock.mockResolvedValue(adminUser);

    const rwStore = getOfflineReviewsWalletStore();
    const nowIso = new Date().toISOString();
    rwStore.reviews.push({
      id: SAMPLE_REVIEW_ID,
      user_id: regularUser.id,
      kitchen_id: SAMPLE_KITCHEN_ID,
      lead_reveal_id: null,
      demo_code: "HK-MIR42",
      rating_overall: 5,
      rating_taste: 5,
      rating_hygiene: 5,
      rating_portion: 4,
      rating_delivery: 5,
      comment: "Fresh grilled chicken box delivered hot with almost zero oil!",
      meal_photo_url: "/offline-media/reviews/meal.webp",
      receipt_path: "receipts/user/receipt.webp",
      photo_sha256: "abc123sha256",
      hygiene_flag: false,
      status: "pending",
      reward_eligible: true,
      moderation_note: null,
      created_at: nowIso,
      moderated_at: null,
    });
    rwStore.walletLedger.push({
      id: randomUUID(),
      user_id: regularUser.id,
      amount_bdt: 10,
      entry_type: "review_reward",
      reference_id: SAMPLE_REVIEW_ID,
      status: "pending",
      voucher_code: null,
      payout_method: null,
      payout_number: null,
      provider_txn_id: null,
      created_at: nowIso,
      updated_at: nowIso,
    });

    const approveRes = await moderateReviewRoute(
      jsonRequest(
        `http://localhost:3000/api/admin/reviews/${SAMPLE_REVIEW_ID}/moderate`,
        "POST",
        { decision: "approve", reason: "Verified receipt and meal photo." }
      ),
      { params: Promise.resolve({ id: SAMPLE_REVIEW_ID }) }
    );

    expect(approveRes.status).toBe(200);
    expect(approveRes.headers.get("cache-control")).toContain("no-store");
    const approveBody = (await approveRes.json()) as {
      ok: true;
      data: { reviewId: string; status: string };
    };
    expect(approveBody.data.status).toBe("approved");

    // Pending +৳10 ledger row must now be `available`.
    expect(rwStore.walletLedger[0].status).toBe("available");

    // Audit log recorded and Next.js 16 caches revalidated with 2nd profile argument.
    const adminStore = getOfflineAdminStore();
    expect(
      adminStore.auditLogs.some(
        (log) =>
          log.action === "review_approved" && log.target_id === SAMPLE_REVIEW_ID
      )
    ).toBe(true);
    expect(revalidatePathMock).toHaveBeenCalledWith("/");
    expect(revalidateTagMock).toHaveBeenCalledWith("kitchens", "max");

    // Re-moderating the same review must return 409 ALREADY_MODERATED.
    const repeatRes = await moderateReviewRoute(
      jsonRequest(
        `http://localhost:3000/api/admin/reviews/${SAMPLE_REVIEW_ID}/moderate`,
        "POST",
        { decision: "reject" }
      ),
      { params: Promise.resolve({ id: SAMPLE_REVIEW_ID }) }
    );
    expect(repeatRes.status).toBe(409);
  });

  it("flags shared payout_number fraud across multiple users and completes withdrawal with valid TxnID", async () => {
    getSessionUserMock.mockResolvedValue(adminUser);

    const rwStore = getOfflineReviewsWalletStore();
    const nowIso = new Date().toISOString();
    const sharedBkash = "+8801711223344";

    rwStore.walletLedger.push(
      {
        id: SAMPLE_WITHDRAWAL_ID,
        user_id: regularUser.id,
        amount_bdt: -100,
        entry_type: "withdrawal_request",
        reference_id: null,
        status: "processing",
        voucher_code: null,
        payout_method: "bkash",
        payout_number: sharedBkash,
        provider_txn_id: null,
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: randomUUID(),
        user_id: kitchenRoleUser.id,
        amount_bdt: -100,
        entry_type: "withdrawal_request",
        reference_id: null,
        status: "processing",
        voucher_code: null,
        payout_method: "bkash",
        payout_number: sharedBkash,
        provider_txn_id: null,
        created_at: nowIso,
        updated_at: nowIso,
      }
    );

    // Dashboard data must flag shared payout_number across 2 distinct user accounts.
    const dashboard = await getAdminDashboardData();
    expect(dashboard.ok).toBe(true);
    if (dashboard.ok) {
      const flagged = dashboard.data.processingWithdrawals.find(
        (w) => w.id === SAMPLE_WITHDRAWAL_ID
      );
      expect(flagged?.sharedAccountCount).toBe(2);
      expect(flagged?.isSharedPayoutFlagged).toBe(true);
      expect(dashboard.data.summary.flaggedPayoutsCount).toBe(2);
    }

    // Reject TxnID shorter than 4 chars (400).
    const badTxnRes = await payWithdrawalRoute(
      jsonRequest(
        `http://localhost:3000/api/admin/withdrawals/${SAMPLE_WITHDRAWAL_ID}/pay`,
        "POST",
        { providerTxnId: "123" }
      ),
      { params: Promise.resolve({ id: SAMPLE_WITHDRAWAL_ID }) }
    );
    expect(badTxnRes.status).toBe(400);

    // Succeed with valid providerTxnId (200) and record `payout_paid` audit log.
    const payRes = await payWithdrawalRoute(
      jsonRequest(
        `http://localhost:3000/api/admin/withdrawals/${SAMPLE_WITHDRAWAL_ID}/pay`,
        "POST",
        { providerTxnId: "BKX88776655" }
      ),
      { params: Promise.resolve({ id: SAMPLE_WITHDRAWAL_ID }) }
    );
    expect(payRes.status).toBe(200);
    expect(rwStore.walletLedger[0].status).toBe("completed");
    expect(rwStore.walletLedger[0].provider_txn_id).toBe("BKX88776655");

    const adminStore = getOfflineAdminStore();
    expect(
      adminStore.auditLogs.some(
        (log) =>
          log.action === "payout_paid" && log.target_id === SAMPLE_WITHDRAWAL_ID
      )
    ).toBe(true);

    // Second pay attempt returns 409 ALREADY_PROCESSED.
    const duplicatePayRes = await payWithdrawalRoute(
      jsonRequest(
        `http://localhost:3000/api/admin/withdrawals/${SAMPLE_WITHDRAWAL_ID}/pay`,
        "POST",
        { providerTxnId: "BKX99999999" }
      ),
      { params: Promise.resolve({ id: SAMPLE_WITHDRAWAL_ID }) }
    );
    expect(duplicatePayRes.status).toBe(409);
  });

  it("creates kitchen with Bengali BD phone normalization, toggles isActive, and sorts complaint_count >= 2 first", async () => {
    getSessionUserMock.mockResolvedValue(adminUser);

    // Reject javascript: social link on creation.
    const badUrlRes = await postKitchensRoute(
      jsonRequest("http://localhost:3000/api/admin/kitchens", "POST", {
        name: "Unsafe Kitchen",
        tagline: "Low-oil healthy boxes",
        description: "Fresh daily homemade tiffin in Dhanmondi.",
        areaSlugs: ["dhanmondi"],
        minMealPrice: 170,
        dietTags: ["high_protein"],
        deliverySlots: ["lunch"],
        fbPageUrl: "javascript:alert(1)",
      })
    );
    expect(badUrlRes.status).toBe(400);

    // Create kitchen with Bengali numerals in WhatsApp number.
    const createRes = await postKitchensRoute(
      jsonRequest("http://localhost:3000/api/admin/kitchens", "POST", {
        name: "Dhanmondi Clean Kitchen",
        tagline: "Zero-oil grilled chicken and brown rice boxes",
        description: "Daily measured protein boxes prepared fresh every morning.",
        areaSlugs: ["dhanmondi", "lalmatia"],
        minMealPrice: 180,
        demoPrice: 150,
        demoOfferText: "First Demo: ৳150",
        dietTags: ["high_protein", "low_oil"],
        deliverySlots: ["lunch", "dinner"],
        verificationTier: "tasted",
        isActive: true,
        whatsappNumber: "০১৭১২-৩৪৫৬৭৮",
      })
    );
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as {
      ok: true;
      data: {
        kitchen: {
          id: string;
          isActive: boolean;
          contact: { whatsappNumber: string | null };
        };
      };
    };
    expect(createdBody.data.kitchen.contact.whatsappNumber).toBe("+8801712345678");
    expect(createdBody.data.kitchen.isActive).toBe(true);

    // Toggle kitchen to paused/delisted via PATCH.
    const toggleRes = await patchKitchenRoute(
      jsonRequest(
        `http://localhost:3000/api/admin/kitchens/${createdBody.data.kitchen.id}`,
        "PATCH",
        { isActive: false }
      ),
      { params: Promise.resolve({ id: createdBody.data.kitchen.id }) }
    );
    expect(toggleRes.status).toBe(200);
    const toggledBody = (await toggleRes.json()) as {
      ok: true;
      data: { kitchen: { isActive: boolean } };
    };
    expect(toggledBody.data.kitchen.isActive).toBe(false);

    // Simulate 2+ complaints on the newly created kitchen and confirm GET sorts it first.
    const adminStore = getOfflineAdminStore();
    const targetKitchen = adminStore.kitchens.find(
      (k) => k.id === createdBody.data.kitchen.id
    );
    if (targetKitchen) {
      targetKitchen.complaint_count = 3;
    }

    const listRes = await getKitchensRoute(
      getRequest("http://localhost:3000/api/admin/kitchens")
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      ok: true;
      data: {
        kitchens: Array<{ id: string; complaintAlert: boolean; complaintCount: number }>;
      };
    };
    expect(listBody.data.kitchens[0].id).toBe(createdBody.data.kitchen.id);
    expect(listBody.data.kitchens[0].complaintAlert).toBe(true);
    expect(
      adminStore.auditLogs.some((log) => log.action === "kitchen_created")
    ).toBe(true);
    expect(
      adminStore.auditLogs.some((log) => log.action === "kitchen_toggled")
    ).toBe(true);
  });

  it("neutralizes CSV formula injection (=, +, -, @, tab, CR) on weekly leads export", async () => {
    expect(neutralizeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(neutralizeCsvCell("+SUM(A1:A5)")).toBe("'+SUM(A1:A5)");
    expect(neutralizeCsvCell("-2+3")).toBe("'-2+3");
    expect(neutralizeCsvCell("@SUM(1+1)")).toBe("'@SUM(1+1)");
    expect(neutralizeCsvCell("\t=1+1")).toBe("'\t=1+1");
    expect(neutralizeCsvCell("\r=1+1")).toBe("\"'\\r=1+1\"".replace("\\r", "\r"));

    getSessionUserMock.mockResolvedValue(adminUser);

    const adminStore = getOfflineAdminStore();
    const maliciousKitchenId = randomUUID();
    const nowIso = new Date().toISOString();
    adminStore.kitchens.push({
      id: maliciousKitchenId,
      slug: "formula-kitchen",
      name: "=HYPERLINK(\"https://evil.example\",\"Click\")",
      tagline: "Test",
      description: "Test description for CSV formula injection guard.",
      hero_image_url: "/images/sample-meal-1.svg",
      area_slugs: ["mirpur-10"],
      min_meal_price: 150,
      demo_price: null,
      demo_offer_text: null,
      diet_tags: ["high_protein"],
      delivery_slots: ["lunch"],
      verification_tier: "listed",
      agreement_signed_at: nowIso,
      avg_rating: 0,
      review_count: 0,
      complaint_count: 0,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
    });

    adminStore.leadReveals.push({
      id: randomUUID(),
      user_id: regularUser.id,
      target_type: "kitchen",
      target_id: maliciousKitchenId,
      area_slug: "mirpur-10",
      demo_code: "HK-MIR99",
      revealed_at: nowIso,
      converted_to_order: false,
    });

    const csvRes = await exportLeadsRoute(
      getRequest("http://localhost:3000/api/admin/leads/export?days=7&format=csv")
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("content-type")).toContain("text/csv");
    expect(csvRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(csvRes.headers.get("cache-control")).toContain("no-store");

    const csvText = await csvRes.text();
    expect(csvText).toContain('"\'=HYPERLINK(""https://evil.example"",""Click"")"');
    expect(csvText).not.toMatch(/,\s*=HYPERLINK/);

    const jsonRes = await exportLeadsRoute(
      getRequest("http://localhost:3000/api/admin/leads/export?days=7&format=json")
    );
    expect(jsonRes.status).toBe(200);
    const jsonBody = (await jsonRes.json()) as {
      ok: true;
      data: { totalReveals: number; rows: Array<{ kitchenId: string }> };
    };
    expect(jsonBody.data.totalReveals).toBe(1);
    expect(jsonBody.data.rows[0].kitchenId).toBe(maliciousKitchenId);
  });

  it("publishes Co-Op Ad pool cycle with strict https:// proof URL validation and writes audit log", async () => {
    getSessionUserMock.mockResolvedValue(adminUser);

    // Reject non-https proof screenshot URL.
    const badProofRes = await postAdPoolRoute(
      jsonRequest("http://localhost:3000/api/admin/ad-pool", "POST", {
        clusterId: "cluster_mirpur",
        weekStart: "2027-01-04",
        totalSpendBdt: 4000,
        participatingKitchens: [
          {
            kitchenId: SAMPLE_KITCHEN_ID,
            name: "[SAMPLE] Fit Tiffin Mirpur",
            contributionBdt: 4000,
            reveals: 32,
          },
        ],
        leadsGenerated: 32,
        proofScreenshotUrl: "http://insecure.example/proof.png",
      })
    );
    expect(badProofRes.status).toBe(400);

    // Publish valid cycle.
    const publishRes = await postAdPoolRoute(
      jsonRequest("http://localhost:3000/api/admin/ad-pool", "POST", {
        clusterId: "cluster_mirpur",
        weekStart: "2027-01-04",
        totalSpendBdt: 4000,
        participatingKitchens: [
          {
            kitchenId: SAMPLE_KITCHEN_ID,
            name: "[SAMPLE] Fit Tiffin Mirpur",
            contributionBdt: 4000,
            reveals: 32,
          },
        ],
        leadsGenerated: 32,
        proofScreenshotUrl: "https://res.cloudinary.com/demo/image/upload/proof.png",
      })
    );
    expect(publishRes.status).toBe(201);

    const listRes = await getAdPoolRoute(
      getRequest("http://localhost:3000/api/admin/ad-pool")
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      ok: true;
      data: { cycles: Array<{ clusterId: string; totalSpendBdt: number }> };
    };
    expect(listBody.data.cycles).toHaveLength(1);
    expect(listBody.data.cycles[0].totalSpendBdt).toBe(4000);

    const adminStore = getOfflineAdminStore();
    expect(
      adminStore.auditLogs.some((log) => log.action === "ad_pool_published")
    ).toBe(true);
  });

  it("fails closed with 503 on Vercel production when Supabase admin env vars are missing", async () => {
    getSessionUserMock.mockResolvedValue(adminUser);
    process.env.VERCEL = "1";

    const res = await getKitchensRoute(
      getRequest("http://localhost:3000/api/admin/kitchens")
    );
    expect(res.status).toBe(503);
    const body = (await res.json()) as { ok: false; error: { code: string } };
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
  });
});
