/**
 * Unit & integration tests for HealthyKhai public kitchen directory service and
 * empty-area demand voting endpoint (`src/modules/kitchens/service.ts`, `src/app/api/areas/vote/route.ts`).
 * Verifies zero contact leakage, explicit PublicKitchenDTO projection, offline seed fallbacks,
 * filtering/sorting, BD phone normalization, honeypot guard, IP-hash dedupe, and rate limiting.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetInMemoryRateLimiter } from "@/lib/rate-limit";
import type {
  PublicKitchenDTO,
  PublicMenuItemDTO,
  PublicReviewDTO,
} from "@/lib/supabase/types";

// Mock `server-only` so Vitest (node environment without react-server condition) can import server modules.
vi.mock("server-only", () => ({}));

import { POST as postAreaVote } from "@/app/api/areas/vote/route";
import {
  FALLBACK_DHAKA_AREAS,
  PUBLIC_KITCHEN_COLUMNS,
  PUBLIC_MENU_ITEM_COLUMNS,
  PUBLIC_REVIEW_COLUMNS,
  escapeLikePattern,
  filterAndSortPublicKitchens,
  getPublicKitchenDetailBySlug,
  listActiveAreas,
  listPublicDishFeed,
  listPublicKitchenSlugs,
  listPublicKitchens,
  resetInMemoryAreaVotes,
  toPublicKitchenDTO,
  toPublicMenuItemDTO,
  toPublicReviewDTO,
} from "../service";

const BD_PHONE_PATTERN = /(?:\+?88)?01[3-9]\d{8}/;

const ORIGINAL_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
};

function restoreEnv(): void {
  if (ORIGINAL_ENV.NEXT_PUBLIC_SUPABASE_URL === undefined) {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  } else {
    process.env.NEXT_PUBLIC_SUPABASE_URL = ORIGINAL_ENV.NEXT_PUBLIC_SUPABASE_URL;
  }
  if (ORIGINAL_ENV.NEXT_PUBLIC_SUPABASE_ANON_KEY === undefined) {
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  } else {
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY =
      ORIGINAL_ENV.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  }
  if (ORIGINAL_ENV.SUPABASE_SERVICE_ROLE_KEY === undefined) {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  } else {
    process.env.SUPABASE_SERVICE_ROLE_KEY =
      ORIGINAL_ENV.SUPABASE_SERVICE_ROLE_KEY;
  }
}

function makeVoteRequest(body: unknown, ip = "103.10.20.30"): Request {
  return new Request("http://localhost:3000/api/areas/vote", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("kitchens public service (T-07)", () => {
  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    resetInMemoryRateLimiter();
    resetInMemoryAreaVotes();
  });

  afterEach(() => {
    restoreEnv();
    resetInMemoryRateLimiter();
    resetInMemoryAreaVotes();
  });

  it("enforces explicit PUBLIC_KITCHEN_COLUMNS without SELECT * or contact fields", () => {
    expect(PUBLIC_KITCHEN_COLUMNS).not.toContain("*");
    expect(PUBLIC_KITCHEN_COLUMNS).not.toMatch(/whatsapp/i);
    expect(PUBLIC_KITCHEN_COLUMNS).not.toMatch(/kitchen_contacts/i);
    expect(PUBLIC_KITCHEN_COLUMNS).not.toMatch(/fb_page_url/i);
    expect(PUBLIC_KITCHEN_COLUMNS).not.toMatch(/instagram/i);
    expect(PUBLIC_KITCHEN_COLUMNS).toContain("slug");
    expect(PUBLIC_KITCHEN_COLUMNS).toContain("area_slugs");
    expect(PUBLIC_KITCHEN_COLUMNS).toContain("verification_tier");
  });

  it("strips any unexpected contact keys in toPublicKitchenDTO and normalizes placeholder images", () => {
    const dirtyRow = {
      id: "00000000-0000-4000-8000-000000000099",
      slug: "test-kitchen",
      name: "Test Kitchen",
      tagline: "Clean meals",
      description: "Homemade",
      hero_image_url: "/images/sample-meal-1.webp",
      area_slugs: ["mirpur-10"],
      min_meal_price: 160,
      demo_price: 140,
      demo_offer_text: "Demo ৳140",
      diet_tags: ["low_oil"],
      delivery_slots: ["lunch"],
      verification_tier: "tasted" as const,
      avg_rating: 4.9,
      review_count: 8,
      whatsapp_number: "+8801700000001",
      kitchen_contacts: { whatsapp_number: "+8801700000001" },
    };

    const sanitized = toPublicKitchenDTO(dirtyRow as PublicKitchenDTO);
    const serialized = JSON.stringify(sanitized);

    expect(sanitized.hero_image_url).toBe("/images/sample-meal-1.svg");
    expect(serialized).not.toContain("whatsapp_number");
    expect(serialized).not.toContain("kitchen_contacts");
    expect(serialized).not.toMatch(BD_PHONE_PATTERN);
  });

  it("falls back cleanly to [SAMPLE] Fit Tiffin Mirpur when Supabase env vars are unset", async () => {
    const kitchens = await listPublicKitchens();

    expect(kitchens.length).toBeGreaterThanOrEqual(1);
    expect(kitchens[0]?.slug).toBe("sample-fit-tiffin-mirpur");
    expect(kitchens[0]?.name).toBe("[SAMPLE] Fit Tiffin Mirpur");
    expect(JSON.stringify(kitchens)).not.toMatch(BD_PHONE_PATTERN);
  });

  it("filters kitchens accurately by Dhaka area, budget tier, diet tag, and delivery slot", async () => {
    const mirpurMatches = await listPublicKitchens({ areaSlug: "mirpur-10" });
    expect(mirpurMatches).toHaveLength(1);

    const uttaraMatches = await listPublicKitchens({ areaSlug: "uttara" });
    expect(uttaraMatches).toHaveLength(0);

    const midBudgetMatches = await listPublicKitchens({ priceTier: "150_220" });
    expect(midBudgetMatches).toHaveLength(1);

    const lowBudgetMatches = await listPublicKitchens({ priceTier: "under_150" });
    expect(lowBudgetMatches).toHaveLength(0);

    const highProteinLunch = await listPublicKitchens({
      dietTag: "high_protein",
      deliverySlot: "lunch",
    });
    expect(highProteinLunch).toHaveLength(1);
  });

  it("sorts kitchens deterministically by lowest_price, top_rated, and recommended", () => {
    const fixture: PublicKitchenDTO[] = [
      {
        id: "k1",
        slug: "k1",
        name: "Budget Kitchen",
        tagline: "Budget",
        description: "Desc",
        hero_image_url: "/images/sample-meal-1.svg",
        area_slugs: ["dhanmondi"],
        min_meal_price: 130,
        demo_price: 115,
        demo_offer_text: "Demo ৳115",
        diet_tags: ["budget_student"],
        delivery_slots: ["lunch"],
        verification_tier: "listed",
        avg_rating: 4.3,
        review_count: 5,
      },
      {
        id: "k2",
        slug: "k2",
        name: "Top Rated Partner",
        tagline: "Partner",
        description: "Desc",
        hero_image_url: "/images/sample-meal-1.svg",
        area_slugs: ["dhanmondi"],
        min_meal_price: 210,
        demo_price: 180,
        demo_offer_text: "Demo ৳180",
        diet_tags: ["high_protein"],
        delivery_slots: ["lunch", "dinner"],
        verification_tier: "verified_partner",
        avg_rating: 4.9,
        review_count: 42,
      },
      {
        id: "k3",
        slug: "k3",
        name: "Low Oil Tasted",
        tagline: "Low oil",
        description: "Desc",
        hero_image_url: "/images/sample-meal-1.svg",
        area_slugs: ["dhanmondi"],
        min_meal_price: 165,
        demo_price: 145,
        demo_offer_text: "Demo ৳145",
        diet_tags: ["low_oil"],
        delivery_slots: ["dinner"],
        verification_tier: "tasted",
        avg_rating: 4.7,
        review_count: 14,
      },
    ];

    expect(
      filterAndSortPublicKitchens(fixture, { sort: "lowest_price" }).map((k) => k.slug)
    ).toEqual(["k1", "k3", "k2"]);

    expect(
      filterAndSortPublicKitchens(fixture, { sort: "top_rated" }).map((k) => k.slug)
    ).toEqual(["k2", "k3", "k1"]);

    expect(
      filterAndSortPublicKitchens(fixture, {
        sort: "recommended",
        preferredDietTag: "low_oil",
      }).map((k) => k.slug)
    ).toEqual(["k3", "k2", "k1"]);
  });

  it("returns all 29 Dhaka & Bangladesh areas when Supabase is unset", async () => {
    const areas = await listActiveAreas();
    expect(areas).toHaveLength(29);
    expect(areas.map((a) => a.slug)).toEqual(FALLBACK_DHAKA_AREAS.map((a) => a.slug));
    expect(areas.some((a) => a.slug === "mirpur-10" && a.name_bn === "মিরপুর ১০")).toBe(
      true
    );
  });

  it("escapes PostgreSQL ILIKE wildcards so untrusted area inputs match literally", () => {
    expect(escapeLikePattern("%%")).toBe("\\%\\%");
    expect(escapeLikePattern("Uttara_Sector\\7%")).toBe("Uttara\\_Sector\\\\7\\%");
    expect(escapeLikePattern("Mirpur 10")).toBe("Mirpur 10");
  });
});

describe("kitchen detail public service (T-09)", () => {
  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  afterEach(() => {
    restoreEnv();
  });

  it("enforces explicit PUBLIC_MENU_ITEM_COLUMNS and PUBLIC_REVIEW_COLUMNS without SELECT * or private PII fields", () => {
    expect(PUBLIC_MENU_ITEM_COLUMNS).not.toContain("*");
    expect(PUBLIC_MENU_ITEM_COLUMNS).not.toMatch(/whatsapp|phone|kitchen_contacts/i);
    expect(PUBLIC_MENU_ITEM_COLUMNS).toContain("price_bdt");
    expect(PUBLIC_MENU_ITEM_COLUMNS).toContain("calories_est");
    expect(PUBLIC_MENU_ITEM_COLUMNS).toContain("protein_g_est");

    expect(PUBLIC_REVIEW_COLUMNS).not.toContain("*");
    expect(PUBLIC_REVIEW_COLUMNS).not.toMatch(
      /receipt_path|photo_sha256|user_id|whatsapp|phone|demo_code|moderation_note/i
    );
    expect(PUBLIC_REVIEW_COLUMNS).toContain("rating_overall");
    expect(PUBLIC_REVIEW_COLUMNS).toContain("meal_photo_url");
    expect(PUBLIC_REVIEW_COLUMNS).toContain("comment");
  });

  it("strips unexpected private fields in toPublicMenuItemDTO and toPublicReviewDTO", () => {
    const dirtyMenu = {
      id: "m-1",
      kitchen_id: "k-1",
      name: "Demo Box",
      description: "Grilled chicken",
      category: "demo" as const,
      price_bdt: 135,
      calories_est: 510,
      protein_g_est: 39,
      image_url: null,
      is_available: true,
      whatsapp_number: "+8801700000001",
      owner_phone: "01700000001",
    };

    const sanitizedMenu = toPublicMenuItemDTO(dirtyMenu as PublicMenuItemDTO);
    const serializedMenu = JSON.stringify(sanitizedMenu);
    expect(serializedMenu).not.toContain("whatsapp_number");
    expect(serializedMenu).not.toContain("owner_phone");
    expect(serializedMenu).not.toMatch(BD_PHONE_PATTERN);

    const dirtyReview = {
      id: "r-1",
      kitchen_id: "k-1",
      rating_overall: 5,
      rating_taste: 5,
      rating_hygiene: 5,
      rating_portion: 4,
      rating_delivery: 5,
      comment: "Khube bhalo, tel ekdom kom chilo.",
      meal_photo_url: "/images/sample-meal-1.svg",
      created_at: "2026-12-17T10:00:00.000Z",
      user_id: "u-secret",
      receipt_path: "private-uploads/receipt-123.jpg",
      photo_sha256: "abc123deadbeef",
      whatsapp_number: "+8801700000001",
      demo_code: "HK-MIR42",
    };

    const sanitizedReview = toPublicReviewDTO(dirtyReview as PublicReviewDTO);
    const serializedReview = JSON.stringify(sanitizedReview);
    expect(serializedReview).not.toContain("receipt_path");
    expect(serializedReview).not.toContain("photo_sha256");
    expect(serializedReview).not.toContain("user_id");
    expect(serializedReview).not.toContain("demo_code");
    expect(serializedReview).not.toContain("whatsapp_number");
    expect(serializedReview).not.toMatch(BD_PHONE_PATTERN);
  });

  it("lists public kitchen slugs offline including sample-fit-tiffin-mirpur", async () => {
    const slugs = await listPublicKitchenSlugs();
    expect(slugs).toContain("sample-fit-tiffin-mirpur");
  });

  it("returns sample kitchen detail with demo & weekly menu items and zero contact leakage", async () => {
    const detail = await getPublicKitchenDetailBySlug("sample-fit-tiffin-mirpur");

    expect(detail).not.toBeNull();
    expect(detail?.kitchen.slug).toBe("sample-fit-tiffin-mirpur");
    expect(detail?.kitchen.demo_price).toBe(135);
    expect(detail?.menuItems).toHaveLength(2);
    expect(detail?.menuItems.map((item) => item.category)).toEqual([
      "demo",
      "weekly",
    ]);
    expect(detail?.menuItems[0]).toMatchObject({
      name: "First-Time Demo Grilled Chicken Box",
      price_bdt: 135,
      calories_est: 510,
      protein_g_est: 39,
    });
    expect(detail?.menuItems[1]).toMatchObject({
      name: "5-Day Student Gym Lunch Plan",
      price_bdt: 750,
      calories_est: 520,
      protein_g_est: 38,
    });
    expect(Array.isArray(detail?.reviews)).toBe(true);

    const serialized = JSON.stringify(detail);
    expect(serialized).not.toContain("kitchen_contacts");
    expect(serialized).not.toContain("whatsapp_number");
    expect(serialized).not.toContain("receipt_path");
    expect(serialized).not.toContain("photo_sha256");
    expect(serialized).not.toContain("+8801700000001");
    expect(serialized).not.toContain("01700000001");
    expect(serialized).not.toMatch(BD_PHONE_PATTERN);
  });

  it("returns null for unknown or blank kitchen slugs", async () => {
    expect(await getPublicKitchenDetailBySlug("unknown-kitchen-slug")).toBeNull();
    expect(await getPublicKitchenDetailBySlug("   ")).toBeNull();
  });
});

describe("POST /api/areas/vote", () => {
  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    resetInMemoryRateLimiter();
    resetInMemoryAreaVotes();
  });

  afterEach(() => {
    restoreEnv();
    resetInMemoryRateLimiter();
    resetInMemoryAreaVotes();
  });

  it("accepts a new area vote with Bengali-digit BD WhatsApp and deduplicates repeat IP votes", async () => {
    const firstRes = await postAreaVote(
      makeVoteRequest(
        {
          areaName: "Uttara",
          whatsapp: "০১৭১২-৩৪৫৬৭৮",
        },
        "103.55.10.1"
      )
    );
    expect(firstRes.status).toBe(201);
    const firstJson = (await firstRes.json()) as {
      ok: boolean;
      data: { alreadyVoted: boolean; totalVotes: number; areaName: string };
    };
    expect(firstJson.ok).toBe(true);
    expect(firstJson.data.alreadyVoted).toBe(false);
    expect(firstJson.data.totalVotes).toBe(1);
    expect(firstJson.data.areaName).toBe("Uttara");

    // Repeat vote from same IP for same area returns idempotent 200 without inflating vote count.
    const dupRes = await postAreaVote(
      makeVoteRequest({ areaName: "uttara" }, "103.55.10.1")
    );
    expect(dupRes.status).toBe(200);
    const dupJson = (await dupRes.json()) as {
      ok: boolean;
      data: { alreadyVoted: boolean; totalVotes: number };
    };
    expect(dupJson.ok).toBe(true);
    expect(dupJson.data.alreadyVoted).toBe(true);
    expect(dupJson.data.totalVotes).toBe(1);

    // Repeat vote from a DIFFERENT IP using the same phone number must NOT inflate vote count.
    const dupPhoneRes = await postAreaVote(
      makeVoteRequest(
        {
          areaName: "Uttara",
          whatsapp: "01712345678",
        },
        "103.55.10.99"
      )
    );
    expect(dupPhoneRes.status).toBe(200);
    const dupPhoneJson = (await dupPhoneRes.json()) as {
      ok: boolean;
      data: { alreadyVoted: boolean; totalVotes: number };
    };
    expect(dupPhoneJson.ok).toBe(true);
    expect(dupPhoneJson.data.alreadyVoted).toBe(true);
    expect(dupPhoneJson.data.totalVotes).toBe(1);

    // Distinct IP increments totalVotes cleanly.
    const secondIpRes = await postAreaVote(
      makeVoteRequest({ areaName: "Uttara" }, "103.55.10.2")
    );
    expect(secondIpRes.status).toBe(201);
    const secondIpJson = (await secondIpRes.json()) as {
      ok: boolean;
      data: { alreadyVoted: boolean; totalVotes: number };
    };
    expect(secondIpJson.data.totalVotes).toBe(2);
  });

  it("rejects invalid Bangladeshi WhatsApp numbers with HTTP 400 INVALID_PHONE", async () => {
    const res = await postAreaVote(
      makeVoteRequest({ areaName: "Gulshan", whatsapp: "01112345678" }, "103.55.10.3")
    );
    expect(res.status).toBe(400);
    const json = (await res.json()) as { ok: boolean; error: { code: string } };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("INVALID_PHONE");
  });

  it("silently drops bot submissions when hidden honeypot field is populated", async () => {
    const res = await postAreaVote(
      makeVoteRequest(
        {
          areaName: "Banani",
          company_website: "https://spam-bot.example",
        },
        "103.55.10.4"
      )
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      data: { ignored: boolean; totalVotes: number };
    };
    expect(json.ok).toBe(true);
    expect(json.data.ignored).toBe(true);
    expect(json.data.totalVotes).toBe(0);
  });

  it("enforces the 5 req/hour per-IP rate limit", async () => {
    const ip = "103.55.10.99";
    for (let i = 0; i < 5; i++) {
      const res = await postAreaVote(
        makeVoteRequest({ areaName: `Area ${i + 1}` }, ip)
      );
      expect(res.status).toBe(201);
    }

    const blocked = await postAreaVote(
      makeVoteRequest({ areaName: "Area 6" }, ip)
    );
    expect(blocked.status).toBe(429);
    const json = (await blocked.json()) as { ok: boolean; error: { code: string } };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("RATE_LIMITED");
  });
});

describe("listPublicDishFeed", () => {
  it("projects public dish cards cleanly with resolved WebP imagery and zero phone/contact keys", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const dishes = await listPublicDishFeed();
    expect(dishes.length).toBeGreaterThan(0);
    for (const dish of dishes) {
      expect(dish.resolved_image_url).toMatch(/^\/images\/food\/.*\.webp$/);
      expect(dish.kitchen_slug).toBeTruthy();
      expect(Object.keys(dish)).not.toContain("whatsapp_number");
      expect(Object.keys(dish)).not.toContain("phone");
      expect(Object.keys(dish)).not.toContain("kitchen_contacts");
    }
    expect(JSON.stringify(dishes)).not.toMatch(BD_PHONE_PATTERN);
  });
});
