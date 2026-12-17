/**
 * Unit & integration tests for T-18 Option 3 Expert Online Coach Directory service
 * (`src/modules/diet-engine/coach-service.ts`) and polymorphic `targetType: "coach"`
 * WhatsApp contact reveal (`src/modules/kitchens/reveal-service.ts`).
 * Verifies zero contact leakage in `PublicCoachDTO`, explicit `PUBLIC_COACH_COLUMNS`
 * querying, clean offline fallback, and authenticated coach reveal parity.
 */
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicUserDTO, RevealContactRpcResult } from "@/lib/supabase/types";

const selectMock = vi.fn();
const eqMock = vi.fn();
const orderMock = vi.fn();
const fromMock = vi.fn();
const rpcMock = vi.fn();

// Mock `server-only` so Vitest (node runtime) can import server modules directly.
vi.mock("server-only", () => ({}));

// Mock `createSupabaseAnonClient` to verify explicit column projection on `public.coaches`.
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseAnonClient: () => ({
    from: fromMock,
  }),
}));

// Mock `createSupabaseAdminClient` to verify `reveal_contact_and_log` RPC calls for coaches.
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    rpc: rpcMock,
  }),
}));

import {
  FALLBACK_SAMPLE_COACHES,
  PUBLIC_COACH_COLUMNS,
  SAMPLE_COACH_ID,
  listPublicCoaches,
  toPublicCoachDTO,
  type CoachProjectionInput,
} from "@/modules/diet-engine/coach-service";
import { revealContactAndLog } from "@/modules/kitchens/reveal-service";

const mockUser: PublicUserDTO = {
  id: "11111111-1111-4111-8111-111111111111",
  display_name: "Nadia Rahman",
  area_slug: "dhanmondi",
  role: "user",
};

const BD_PHONE_PATTERN = /01[3-9]\d{8}/;

function setupSupabaseCoachQueryResult(result: {
  data: unknown[] | null;
  error: { message: string } | null;
}) {
  orderMock
    .mockReset()
    .mockReturnValueOnce({ order: orderMock })
    .mockResolvedValueOnce(result);
  eqMock.mockReset().mockReturnValue({ order: orderMock });
  selectMock.mockReset().mockReturnValue({ eq: eqMock });
  fromMock.mockReset().mockReturnValue({ select: selectMock });
}

describe("coach-service & Option 3 Expert Coach reveal (T-18)", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.N8N_REVEAL_WEBHOOK_URL;
    delete process.env.N8N_WEBHOOK_URL;
    delete process.env.VERCEL;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("toPublicCoachDTO strips accidental whatsapp_number, coach_contacts, and unsafe avatar URLs", () => {
    const poisonedRow = {
      id: SAMPLE_COACH_ID,
      name: "  Coach Rafiq  ",
      specialty: "  Fat Loss & Deshi Macros  ",
      fee_bdt: 1800,
      bio: "  Helps Dhaka office workers stay consistent.  ",
      avatar_url: "javascript:alert(1)",
      is_active: true,
      created_at: "2026-12-17T00:00:00Z",
      whatsapp_number: "+8801700000002",
      booking_note: "Private booking note",
      coach_contacts: {
        coach_id: SAMPLE_COACH_ID,
        whatsapp_number: "+8801700000002",
        booking_note: "DM directly",
      },
    } as unknown as CoachProjectionInput;

    const dto = toPublicCoachDTO(poisonedRow);

    expect(dto).toEqual({
      id: SAMPLE_COACH_ID,
      name: "Coach Rafiq",
      specialty: "Fat Loss & Deshi Macros",
      fee_bdt: 1800,
      bio: "Helps Dhaka office workers stay consistent.",
      avatar_url: null,
    });
    expect(Object.keys(dto).sort()).toEqual([
      "avatar_url",
      "bio",
      "fee_bdt",
      "id",
      "name",
      "specialty",
    ]);
    expect("whatsapp_number" in dto).toBe(false);
    expect("coach_contacts" in dto).toBe(false);
    expect("booking_note" in dto).toBe(false);

    const serialized = JSON.stringify(dto);
    expect(serialized).not.toContain("+8801700000002");
    expect(serialized).not.toContain("01700000002");
    expect(serialized).not.toContain("coach_contacts");
    expect(BD_PHONE_PATTERN.test(serialized)).toBe(false);

    // Safe https:// and local /... avatar URLs are preserved.
    expect(
      toPublicCoachDTO({
        ...FALLBACK_SAMPLE_COACHES[0],
        avatar_url: "https://cdn.healthykhaibd.com/coaches/arafat.webp",
      }).avatar_url
    ).toBe("https://cdn.healthykhaibd.com/coaches/arafat.webp");

    expect(
      toPublicCoachDTO({
        ...FALLBACK_SAMPLE_COACHES[0],
        avatar_url: "/images/coach-arafat.webp",
      }).avatar_url
    ).toBe("/images/coach-arafat.webp");
  });

  it("listPublicCoaches returns clean offline sample coach matching seed & reveal-service UUID with zero phone numbers", async () => {
    const coaches = await listPublicCoaches();

    expect(fromMock).not.toHaveBeenCalled();
    expect(coaches).toHaveLength(1);
    expect(coaches[0]).toEqual({
      id: "00000000-0000-4000-8000-000000000002",
      name: "[SAMPLE] Coach Arafat",
      specialty: "Fat Loss & Deshi Hostel Macros",
      fee_bdt: 1500,
      bio: "Sample dev coach entry for testing Option 3 Diet tab & polymorphic WhatsApp reveal.",
      avatar_url: null,
    });

    const serialized = JSON.stringify(coaches);
    expect(serialized).not.toContain("+8801700000002");
    expect(serialized).not.toContain("01700000002");
    expect(serialized).not.toContain("8801700000002");
    expect(serialized).not.toContain("coach_contacts");
    expect(BD_PHONE_PATTERN.test(serialized)).toBe(false);
  });

  it("listPublicCoaches queries explicit PUBLIC_COACH_COLUMNS (never SELECT * or coach_contacts) and sanitizes rows", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";

    setupSupabaseCoachQueryResult({
      data: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          name: "Coach Tanha",
          specialty: "Muscle Gain & Home Strength",
          fee_bdt: 2200,
          bio: "Evidence-based coaching for busy Dhaka university students.",
          avatar_url: null,
          is_active: true,
          created_at: "2026-12-17T00:00:00Z",
          // Simulate accidental leaked fields to prove sanitizer strips them.
          whatsapp_number: "+8801812345678",
          coach_contacts: { whatsapp_number: "+8801812345678" },
        },
      ],
      error: null,
    });

    const coaches = await listPublicCoaches();

    expect(fromMock).toHaveBeenCalledWith("coaches");
    expect(selectMock).toHaveBeenCalledWith(PUBLIC_COACH_COLUMNS);
    expect(PUBLIC_COACH_COLUMNS).not.toContain("*");
    expect(PUBLIC_COACH_COLUMNS).not.toContain("coach_contacts");
    expect(PUBLIC_COACH_COLUMNS).not.toContain("whatsapp_number");
    expect(eqMock).toHaveBeenCalledWith("is_active", true);

    expect(coaches).toHaveLength(1);
    expect(coaches[0]).toEqual({
      id: "22222222-2222-4222-8222-222222222222",
      name: "Coach Tanha",
      specialty: "Muscle Gain & Home Strength",
      fee_bdt: 2200,
      bio: "Evidence-based coaching for busy Dhaka university students.",
      avatar_url: null,
    });

    const serialized = JSON.stringify(coaches);
    expect(serialized).not.toContain("01812345678");
    expect(serialized).not.toContain("coach_contacts");
    expect(BD_PHONE_PATTERN.test(serialized)).toBe(false);
  });

  it("listPublicCoaches falls back gracefully to sample coach when Supabase returns an error", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    setupSupabaseCoachQueryResult({
      data: null,
      error: { message: "connection timeout" },
    });

    const coaches = await listPublicCoaches();

    expect(warnSpy).toHaveBeenCalled();
    expect(coaches).toHaveLength(1);
    expect(coaches[0]?.id).toBe(SAMPLE_COACH_ID);
    expect(BD_PHONE_PATTERN.test(JSON.stringify(coaches))).toBe(false);
  });

  it("unlocks [SAMPLE] Coach Arafat cleanly via revealContactAndLog with targetType='coach' in offline mode", async () => {
    const result = await revealContactAndLog({
      user: mockUser,
      targetId: SAMPLE_COACH_ID,
      targetType: "coach",
      areaSlug: "dhanmondi",
      packageInterest: "Fat Loss & Deshi Hostel Macros (৳1,500/month)",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.targetType).toBe("coach");
    expect(result.data.targetId).toBe(SAMPLE_COACH_ID);
    expect(result.data.targetName).toBe("[SAMPLE] Coach Arafat");
    expect(result.data.whatsappNumber).toBe("+8801700000002");
    expect(result.data.displayPhone).toBe("01700-000002");
    expect(result.data.demoCode).toMatch(/^HK-DHA[A-F0-9]{3}$/);
    expect(result.data.waUrl).toContain("https://wa.me/8801700000002?text=");
    expect(result.data.prefillMessage).toContain(result.data.demoCode);
    expect(result.data.orderInstructions).toContain("Ojon goal");
  });

  it("invokes reveal_contact_and_log RPC with p_target_type='coach' when Supabase admin env is configured", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";

    const leadRevealId = randomUUID();
    const rpcPayload: RevealContactRpcResult = {
      ok: true,
      lead_reveal_id: leadRevealId,
      target_name: "[SAMPLE] Coach Arafat",
      demo_code: "HK-DHA999",
      whatsapp_number: "+8801700000002",
      fb_page_url: null,
      instagram_url: null,
      order_instructions: "Message with your Ojon goal and daily food budget.",
    };
    rpcMock.mockResolvedValueOnce({ data: rpcPayload, error: null });

    const result = await revealContactAndLog({
      user: mockUser,
      targetId: SAMPLE_COACH_ID,
      targetType: "coach",
      areaSlug: "dhanmondi",
    });

    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith(
      "reveal_contact_and_log",
      expect.objectContaining({
        p_user_id: mockUser.id,
        p_target_type: "coach",
        p_target_id: SAMPLE_COACH_ID,
        p_area_slug: "dhanmondi",
      })
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.leadRevealId).toBe(leadRevealId);
    expect(result.data.whatsappNumber).toBe("+8801700000002");
    expect(result.data.demoCode).toBe("HK-DHA999");
  });
});
