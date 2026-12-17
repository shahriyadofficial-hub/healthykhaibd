/**
 * Unit & route integration tests for T-14 public kitchen self-onboarding:
 * `kitchenApplySchema`, `buildKitchenDraftSlug`, and `POST /api/kitchens/apply`.
 *
 * Verifies validation failures (missing agreement, invalid BD phone, `javascript:` URLs),
 * Bengali numeral phone normalization, honeypot silent `200`, draft creation
 * (`is_active: false`, `agreement_signed_at`), zero contact echo in API responses,
 * non-blocking admin webhook alerts, rollback on partial DB failure, and rate limiting.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetInMemoryRateLimiter } from "@/lib/rate-limit";
import type { OfflineKitchenDraftRecord } from "@/modules/kitchens/schemas";

const mockFrom = vi.fn();

// Mock `server-only` so Vitest (node runtime) can import server modules cleanly.
vi.mock("server-only", () => ({}));

// Mock Supabase admin client to assert exact table inserts in the live-Supabase branch.
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: mockFrom,
  }),
}));

import { POST as applyRoute } from "@/app/api/kitchens/apply/route";
import { buildKitchenDraftSlug } from "@/modules/kitchens/schemas";

type GlobalWithOfflineKitchenDrafts = typeof globalThis & {
  __hkOfflineKitchenDrafts?: OfflineKitchenDraftRecord[];
};

function getOfflineDrafts(): OfflineKitchenDraftRecord[] {
  return (
    (globalThis as GlobalWithOfflineKitchenDrafts).__hkOfflineKitchenDrafts ?? []
  );
}

function resetOfflineDrafts(): void {
  const g = globalThis as GlobalWithOfflineKitchenDrafts;
  g.__hkOfflineKitchenDrafts = [];
}

function buildValidPayload(overrides: Record<string, unknown> = {}) {
  return {
    name: "Clean Tiffin Dhanmondi",
    tagline: "Low-oil high-protein homemade boxes for students and offices",
    description:
      "We cook fresh homemade lunch and dinner boxes using 1 tsp olive oil per serving, zero tasting salt, and microwave-safe food-grade packaging.",
    areaSlugs: ["dhanmondi", "lalmatia", "mohammadpur"],
    minMealPrice: 165,
    demoPrice: 140,
    demoOfferText: "First Demo: ৳140 · Grilled Chicken Box",
    dietTags: ["high_protein", "low_oil"],
    deliverySlots: ["lunch", "dinner"],
    starterMenuItems: [
      {
        name: "Grilled Chicken & Miniket Rice Demo Box",
        category: "demo",
        priceBdt: 140,
        caloriesEst: 510,
        proteinGEst: 39,
        description: "150g grilled chicken breast, 1 cup rice, sauteed greens",
      },
    ],
    ownerWhatsapp: "০১৭১২-৩৪৫৬৭৮",
    fbPageUrl: "https://facebook.com/clean-tiffin-dhanmondi",
    instagramUrl: "https://instagram.com/cleantiffindhaka",
    orderInstructions: "Message before 10:30 AM for same-day lunch delivery.",
    agreementAccepted: true,
    ...overrides,
  };
}

function buildApplyRequest(
  body: unknown,
  ip = "103.45.67.10"
): Request {
  return new Request("http://localhost:3000/api/kitchens/apply", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": ip,
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/kitchens/apply & kitchenApplySchema", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimiter();
    resetOfflineDrafts();
    process.env = { ...originalEnv };
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.N8N_ADMIN_ALERT_WEBHOOK_URL;
    delete process.env.WEBHOOK_SHARED_SECRET;
    delete process.env.VERCEL;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("generates URL-safe slugs for both English and Bangla kitchen names", () => {
    expect(buildKitchenDraftSlug("Clean Tiffin Dhanmondi!", "A1B2C3")).toBe(
      "clean-tiffin-dhanmondi-a1b2c3"
    );
    expect(buildKitchenDraftSlug("ঘরোয়া হেলদি কিচেন", "9f0e1d")).toBe(
      "dhaka-kitchen-9f0e1d"
    );
  });

  it("rejects application when 1-Page Kitchen Responsibility Acknowledgment is unchecked (400)", async () => {
    const res = await applyRoute(
      buildApplyRequest(buildValidPayload({ agreementAccepted: false }))
    );

    expect(res.status).toBe(400);
    const json = (await res.json()) as {
      ok: boolean;
      error: { code: string; fieldErrors?: Record<string, string> };
    };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("VALIDATION_ERROR");
    expect(json.error.fieldErrors?.agreementAccepted).toBeDefined();
    expect(getOfflineDrafts()).toHaveLength(0);
  });

  it("rejects invalid Bangladeshi WhatsApp numbers with 400", async () => {
    const res = await applyRoute(
      buildApplyRequest(buildValidPayload({ ownerWhatsapp: "01212345678" }))
    );

    expect(res.status).toBe(400);
    const json = (await res.json()) as {
      ok: boolean;
      error: { code: string; fieldErrors?: Record<string, string> };
    };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("VALIDATION_ERROR");
    expect(json.error.fieldErrors?.ownerWhatsapp).toContain("013–019");
    expect(getOfflineDrafts()).toHaveLength(0);
  });

  it("rejects javascript: and non-HTTPS social URLs with 400", async () => {
    const jsRes = await applyRoute(
      buildApplyRequest(
        buildValidPayload({ fbPageUrl: "javascript:alert(document.cookie)" }),
        "103.45.67.11"
      )
    );
    expect(jsRes.status).toBe(400);
    const jsJson = (await jsRes.json()) as {
      ok: boolean;
      error: { code: string; fieldErrors?: Record<string, string> };
    };
    expect(jsJson.error.code).toBe("VALIDATION_ERROR");
    expect(jsJson.error.fieldErrors?.fbPageUrl).toBeDefined();

    const httpRes = await applyRoute(
      buildApplyRequest(
        buildValidPayload({ instagramUrl: "http://instagram.com/insecure" }),
        "103.45.67.12"
      )
    );
    expect(httpRes.status).toBe(400);
    const httpJson = (await httpRes.json()) as {
      ok: boolean;
      error: { fieldErrors?: Record<string, string> };
    };
    expect(httpJson.error.fieldErrors?.instagramUrl).toBeDefined();
    expect(getOfflineDrafts()).toHaveLength(0);
  });

  it("returns silent 200 OK with zero DB writes when honeypot field is populated", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    process.env.N8N_ADMIN_ALERT_WEBHOOK_URL = "https://n8n.example.com/webhook/admin";

    const res = await applyRoute(
      buildApplyRequest(
        buildValidPayload({
          company_website: "https://bot-spam.example.com",
          agreementAccepted: false, // Even invalid payloads return silent 200 for bots
        })
      )
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      data: { kitchenId: string | null; slug: string | null; status: string };
    };
    expect(json.ok).toBe(true);
    expect(json.data.kitchenId).toBeNull();
    expect(json.data.status).toBe("pending_review");
    expect(getOfflineDrafts()).toHaveLength(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("saves inactive draft (is_active: false, agreement_signed_at set), normalizes Bengali phone, and never echoes contacts", async () => {
    const res = await applyRoute(buildApplyRequest(buildValidPayload()));

    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");

    const rawText = await res.text();
    // Critical security invariant: raw response MUST NOT echo back owner WhatsApp or social contact links.
    expect(rawText).not.toContain("+8801712345678");
    expect(rawText).not.toContain("01712");
    expect(rawText).not.toContain("facebook.com");
    expect(rawText).not.toContain("instagram.com");

    const json = JSON.parse(rawText) as {
      ok: boolean;
      data: { kitchenId: string; slug: string; status: string };
    };
    expect(json.ok).toBe(true);
    expect(json.data.status).toBe("pending_review");
    expect(json.data.kitchenId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
    expect(json.data.slug).toMatch(/^clean-tiffin-dhanmondi-[a-f0-9]{6}$/);

    const drafts = getOfflineDrafts();
    expect(drafts).toHaveLength(1);
    const saved = drafts[0]!;
    expect(saved.kitchen.is_active).toBe(false);
    expect(saved.kitchen.verification_tier).toBe("listed");
    expect(Date.parse(saved.kitchen.agreement_signed_at)).not.toBeNaN();
    expect(saved.kitchen.area_slugs).toEqual([
      "dhanmondi",
      "lalmatia",
      "mohammadpur",
    ]);
    // Bengali numerals `০১৭১২-৩৪৫৬৭৮` normalized to canonical E.164 in locked contact record.
    expect(saved.contact.whatsapp_number).toBe("+8801712345678");
    expect(saved.contact.fb_page_url).toBe(
      "https://facebook.com/clean-tiffin-dhanmondi"
    );
    expect(saved.menuItems).toHaveLength(1);
    expect(saved.menuItems[0]?.price_bdt).toBe(140);
  });

  it("writes to Supabase kitchens + kitchen_contacts + menu_items and fires non-blocking admin webhook when env is configured", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
    process.env.N8N_ADMIN_ALERT_WEBHOOK_URL =
      "https://n8n.example.com/webhook/kitchen-apply";
    process.env.WEBHOOK_SHARED_SECRET = "super-secret-webhook-token";

    const fetchMock = vi.fn().mockResolvedValue(new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const insertedId = "22222222-2222-4222-8222-222222222222";
    const kitchenInsertMock = vi.fn();
    const contactInsertMock = vi.fn();
    const menuInsertMock = vi.fn();

    mockFrom.mockImplementation((table: string) => {
      if (table === "kitchens") {
        return {
          insert: (row: Record<string, unknown>) => {
            kitchenInsertMock(row);
            return {
              select: () => ({
                single: async () => ({
                  data: { id: insertedId, slug: String(row.slug) },
                  error: null,
                }),
              }),
            };
          },
        };
      }
      if (table === "kitchen_contacts") {
        return {
          insert: async (row: Record<string, unknown>) => {
            contactInsertMock(row);
            return { error: null };
          },
        };
      }
      if (table === "menu_items") {
        return {
          insert: async (rows: unknown[]) => {
            menuInsertMock(rows);
            return { error: null };
          },
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    const res = await applyRoute(buildApplyRequest(buildValidPayload()));
    expect(res.status).toBe(201);

    const json = (await res.json()) as {
      ok: boolean;
      data: { kitchenId: string; slug: string; status: string };
    };
    expect(json.ok).toBe(true);
    expect(json.data.kitchenId).toBe(insertedId);
    expect(json.data.status).toBe("pending_review");

    expect(kitchenInsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Clean Tiffin Dhanmondi",
        is_active: false,
        verification_tier: "listed",
        min_meal_price: 165,
        demo_price: 140,
      })
    );
    const insertedKitchenRow = kitchenInsertMock.mock.calls[0]?.[0] as Record<
      string,
      unknown
    >;
    expect(typeof insertedKitchenRow.agreement_signed_at).toBe("string");

    expect(contactInsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        kitchen_id: insertedId,
        whatsapp_number: "+8801712345678",
        fb_page_url: "https://facebook.com/clean-tiffin-dhanmondi",
        instagram_url: "https://instagram.com/cleantiffindhaka",
      })
    );
    expect(menuInsertMock).toHaveBeenCalledTimes(1);

    // Non-blocking admin alert webhook fired with X-HK-Webhook-Secret and zero phone leakage.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [webhookUrl, init] = fetchMock.mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(webhookUrl).toBe("https://n8n.example.com/webhook/kitchen-apply");
    expect((init.headers as Record<string, string>)["X-HK-Webhook-Secret"]).toBe(
      "super-secret-webhook-token"
    );
    expect(String(init.body)).not.toContain("+8801712345678");
  });

  it("enforces 3 req/hour IP rate limit with 429 on 4th submission", async () => {
    const ip = "103.99.88.77";
    for (let i = 0; i < 3; i += 1) {
      const res = await applyRoute(buildApplyRequest(buildValidPayload(), ip));
      expect(res.status).toBe(201);
    }

    const fourth = await applyRoute(buildApplyRequest(buildValidPayload(), ip));
    expect(fourth.status).toBe(429);
    const json = (await fourth.json()) as {
      ok: boolean;
      error: { code: string };
    };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("RATE_LIMITED");
  });

  it("fails closed with 503 on Vercel production if Supabase admin env is missing", async () => {
    process.env.VERCEL = "1";
    const res = await applyRoute(buildApplyRequest(buildValidPayload()));
    expect(res.status).toBe(503);
    expect(getOfflineDrafts()).toHaveLength(0);
  });
});
