/**
 * Unit tests for HealthyKhai Transparent Co-Op Meta Ad Pool service & ledger helpers
 * (`src/modules/kitchens/service.ts` and `src/modules/kitchens/components/AdPoolLedger.tsx`).
 *
 * Verifies cost-per-lead math, Dhaka cluster filtering, strict `https://` proof URL
 * sanitization, explicit column projection, offline empty fallback, and zero PII in `PublicAdPoolCycleDTO`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Tables } from "@/lib/supabase/types";

// Mock `server-only` so Vitest (node environment without react-server condition) can import service.ts.
vi.mock("server-only", () => ({}));

import {
  CLUSTER_FILTER_OPTIONS,
  computeCostPerLeadBdt,
  filterAdPoolCyclesByCluster,
  normalizeClusterId,
  sanitizeProofUrl,
  summarizeAdPoolMetrics,
} from "../components/AdPoolLedger";
import {
  PUBLIC_AD_POOL_CYCLE_COLUMNS,
  listPublishedAdPoolCycles,
  sanitizePublicAdPoolProofUrl,
  toPublicAdPoolCycleDTO,
  type PublicAdPoolCycleDTO,
} from "../service";

const BD_PHONE_PATTERN = /(?:\+?88)?01[3-9]\d{8}/;

const ORIGINAL_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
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
}

const FIXTURE_CYCLES: readonly PublicAdPoolCycleDTO[] = [
  {
    id: "cycle-mirpur-1",
    cluster_id: "cluster_mirpur",
    week_start: "2027-01-04",
    total_spend_bdt: 4000,
    participating_kitchens: [
      {
        kitchen_id: "k-1",
        name: "Mirpur Clean Box",
        contribution_bdt: 2000,
        reveals: 25,
      },
      {
        kitchen_id: "k-2",
        name: "Kazipara Protein Tiffin",
        contribution_bdt: 2000,
        reveals: 15,
      },
    ],
    leads_generated: 40,
    proof_screenshot_url: "https://business.facebook.com/adsmanager/proof-mirpur",
    published_at: "2027-01-11T09:00:00.000Z",
  },
  {
    id: "cycle-dhanmondi-1",
    cluster_id: "cluster_dhanmondi",
    week_start: "2027-01-04",
    total_spend_bdt: 3000,
    participating_kitchens: [
      {
        kitchen_id: "k-3",
        name: "Dhanmondi Home Plate",
        contribution_bdt: 3000,
        reveals: 35,
      },
    ],
    leads_generated: 35,
    proof_screenshot_url: null,
    published_at: "2027-01-11T10:00:00.000Z",
  },
  {
    id: "cycle-mirpur-0",
    cluster_id: "cluster_mirpur",
    week_start: "2026-12-28",
    total_spend_bdt: 2500,
    participating_kitchens: [
      {
        kitchen_id: "k-1",
        name: "Mirpur Clean Box",
        contribution_bdt: 2500,
        reveals: 20,
      },
    ],
    leads_generated: 20,
    proof_screenshot_url: "https://cdn.healthykhaibd.com/proofs/mirpur-w1.png",
    published_at: "2027-01-04T09:00:00.000Z",
  },
];

describe("Co-Op Meta Ad Pool transparency service & helpers (T-21)", () => {
  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  });

  afterEach(() => {
    restoreEnv();
  });

  it("computes cost-per-lead accurately and handles zero/negative/invalid edge cases", () => {
    expect(computeCostPerLeadBdt(4000, 40)).toBe(100);
    expect(computeCostPerLeadBdt(3000, 35)).toBe(85.7);
    expect(computeCostPerLeadBdt(0, 10)).toBe(0);
    expect(computeCostPerLeadBdt(4000, 0)).toBeNull();
    expect(computeCostPerLeadBdt(4000, -5)).toBeNull();
    expect(computeCostPerLeadBdt(-100, 10)).toBeNull();
    expect(computeCostPerLeadBdt(Number.NaN, 10)).toBeNull();
    expect(computeCostPerLeadBdt(1000, Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("aggregates total spend, WhatsApp reveals, unique kitchens, and avg CPL across cycles", () => {
    const allSummary = summarizeAdPoolMetrics(FIXTURE_CYCLES);
    expect(allSummary).toEqual({
      totalSpendBdt: 9500,
      totalLeadsGenerated: 95,
      avgCostPerLeadBdt: 100,
      cycleCount: 3,
      uniqueKitchenCount: 3,
    });

    const emptySummary = summarizeAdPoolMetrics([]);
    expect(emptySummary).toEqual({
      totalSpendBdt: 0,
      totalLeadsGenerated: 0,
      avgCostPerLeadBdt: null,
      cycleCount: 0,
      uniqueKitchenCount: 0,
    });
  });

  it("filters cycles accurately by Dhaka cluster pills and aliases", () => {
    expect(CLUSTER_FILTER_OPTIONS.map((c) => c.id)).toEqual([
      "all",
      "cluster_mirpur",
      "cluster_dhanmondi",
      "cluster_gulshan",
      "cluster_uttara",
      "cluster_central",
    ]);

    expect(normalizeClusterId("Mirpur")).toBe("cluster_mirpur");
    expect(normalizeClusterId("Gulshan/Banani")).toBe("cluster_gulshan");

    expect(
      filterAdPoolCyclesByCluster(FIXTURE_CYCLES, "all").map((c) => c.id)
    ).toEqual(["cycle-mirpur-1", "cycle-dhanmondi-1", "cycle-mirpur-0"]);

    expect(
      filterAdPoolCyclesByCluster(FIXTURE_CYCLES, "cluster_mirpur").map(
        (c) => c.id
      )
    ).toEqual(["cycle-mirpur-1", "cycle-mirpur-0"]);

    expect(
      filterAdPoolCyclesByCluster(FIXTURE_CYCLES, "dhanmondi").map((c) => c.id)
    ).toEqual(["cycle-dhanmondi-1"]);

    expect(filterAdPoolCyclesByCluster(FIXTURE_CYCLES, "cluster_uttara")).toEqual(
      []
    );
  });

  it("accepts only public https:// URLs on proof_screenshot_url and blocks XSS/insecure schemes", () => {
    const validMeta = "https://business.facebook.com/adsmanager/manage/campaigns?act=123";
    expect(sanitizePublicAdPoolProofUrl(validMeta)).toBe(validMeta);
    expect(sanitizeProofUrl(validMeta)).toBe(validMeta);

    const unsafeInputs = [
      null,
      undefined,
      "",
      "   ",
      "javascript:alert(document.cookie)",
      "JAVASCRIPT:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "http://business.facebook.com/proof.png",
      "//evil.example.com/proof.png",
      "/relative/path/proof.png",
      "https://admin:secret@example.com/proof.png",
      "https://localhost/proof.png",
      "not-a-url",
    ];

    for (const bad of unsafeInputs) {
      expect(sanitizePublicAdPoolProofUrl(bad)).toBeNull();
      expect(sanitizeProofUrl(bad)).toBeNull();
    }
  });

  it("enforces explicit PUBLIC_AD_POOL_CYCLE_COLUMNS and strips any PII from PublicAdPoolCycleDTO", () => {
    expect(PUBLIC_AD_POOL_CYCLE_COLUMNS).not.toContain("*");
    expect(PUBLIC_AD_POOL_CYCLE_COLUMNS).not.toMatch(
      /whatsapp|phone|email|kitchen_contacts|user_id/i
    );

    const dirtyRow = {
      id: "cycle-dirty",
      cluster_id: "cluster_mirpur",
      week_start: "2027-01-04",
      total_spend_bdt: 2000,
      leads_generated: 22,
      proof_screenshot_url: "javascript:alert(1)",
      published_at: "2027-01-11T09:00:00.000Z",
      // Unexpected PII fields that must NEVER survive DTO projection:
      owner_phone: "+8801700000001",
      whatsapp_number: "01712345678",
      kitchen_contacts: { whatsapp_number: "+8801700000001" },
      participating_kitchens: [
        {
          kitchen_id: "k-safe",
          name: "Clean Tiffin",
          contribution_bdt: 2000,
          reveals: 22,
          whatsapp_number: "+8801700000001",
          owner_email: "owner@example.com",
        },
      ],
    };

    const sanitized = toPublicAdPoolCycleDTO(
      dirtyRow as unknown as Tables<"ad_pool_cycles">
    );
    const serialized = JSON.stringify(sanitized);

    expect(sanitized.proof_screenshot_url).toBeNull();
    expect(sanitized.participating_kitchens).toEqual([
      {
        kitchen_id: "k-safe",
        name: "Clean Tiffin",
        contribution_bdt: 2000,
        reveals: 22,
      },
    ]);
    expect(serialized).not.toContain("whatsapp_number");
    expect(serialized).not.toContain("owner_phone");
    expect(serialized).not.toContain("owner_email");
    expect(serialized).not.toContain("kitchen_contacts");
    expect(serialized).not.toMatch(BD_PHONE_PATTERN);
  });

  it("returns an honest empty ledger array offline when Supabase env vars are unset", async () => {
    const cycles = await listPublishedAdPoolCycles();
    expect(cycles).toEqual([]);
  });
});
