/**
 * Unit & API route integration tests for the T-10 WhatsApp-gated contact reveal service,
 * `POST /api/kitchens/[id]/reveal` route handler, composite rate limiting, and non-blocking
 * n8n 36-hour review knock webhook (`src/modules/kitchens/reveal-service.ts`, `schemas.ts`, route).
 */
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetInMemoryRateLimiter } from "@/lib/rate-limit";
import type { PublicUserDTO, RevealContactRpcResult } from "@/lib/supabase/types";

const SAMPLE_KITCHEN_ID = "00000000-0000-4000-8000-000000000001";
const SAMPLE_COACH_ID = "00000000-0000-4000-8000-000000000002";
const TEST_SESSION_SECRET = "test-session-secret-minimum-32-chars-long-987654";
const TEST_WEBHOOK_SECRET = "test-n8n-webhook-shared-secret-value";

const mockUser: PublicUserDTO = {
  id: "11111111-1111-4111-8111-111111111111",
  display_name: "Tanvir Ahmed",
  area_slug: "mirpur-10",
  role: "user",
};

const rpcMock = vi.fn();
const getSessionUserMock = vi.fn<() => Promise<PublicUserDTO | null>>();

// Mock `server-only` so Vitest (node runtime) can import server modules directly.
vi.mock("server-only", () => ({}));

// Mock `createSupabaseAdminClient` to assert exact `reveal_contact_and_log` RPC calls.
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    rpc: rpcMock,
  }),
}));

// Mock `getSessionUser` so route tests can deterministically exercise guest vs verified sessions.
vi.mock("@/modules/auth/session", () => ({
  getSessionUser: () => getSessionUserMock(),
}));

import { POST as revealRoute } from "@/app/api/kitchens/[id]/reveal/route";
import {
  buildRevealPrefillMessage,
  generateDemoCode,
  revealContactAndLog,
} from "@/modules/kitchens/reveal-service";

function buildRouteContext(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

describe("POST /api/kitchens/[id]/reveal & revealContactAndLog service", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimiter();
    process.env = {
      ...originalEnv,
      SESSION_SECRET: TEST_SESSION_SECRET,
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
    };
    delete process.env.N8N_REVEAL_WEBHOOK_URL;
    delete process.env.N8N_WEBHOOK_URL;
    delete process.env.WEBHOOK_SHARED_SECRET;
    delete process.env.VERCEL;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("returns 401 UNAUTHORIZED when unauthenticated and never invokes reveal RPC", async () => {
    getSessionUserMock.mockResolvedValueOnce(null);

    const req = new Request(`http://localhost:3000/api/kitchens/${SAMPLE_KITCHEN_ID}/reveal`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "103.10.20.1",
      },
      body: JSON.stringify({ areaSlug: "mirpur-10" }),
    });

    const res = await revealRoute(req, buildRouteContext(SAMPLE_KITCHEN_ID));
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(rpcMock).not.toHaveBeenCalled();

    const json = (await res.json()) as {
      ok: boolean;
      error: { code: string };
    };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("UNAUTHORIZED");
  });

  it("returns 400 INVALID_TARGET_ID when [id] is not a valid UUID", async () => {
    getSessionUserMock.mockResolvedValueOnce(mockUser);

    const req = new Request("http://localhost:3000/api/kitchens/not-a-uuid/reveal", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "103.10.20.2",
      },
      body: JSON.stringify({}),
    });

    const res = await revealRoute(req, buildRouteContext("not-a-uuid"));
    expect(res.status).toBe(400);
    expect(rpcMock).not.toHaveBeenCalled();

    const json = (await res.json()) as {
      ok: boolean;
      error: { code: string };
    };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("INVALID_TARGET_ID");
  });

  it("rejects honeypot submissions with 400 and never leaks a contact", async () => {
    getSessionUserMock.mockResolvedValueOnce(mockUser);

    const req = new Request(`http://localhost:3000/api/kitchens/${SAMPLE_KITCHEN_ID}/reveal`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "103.10.20.3",
      },
      body: JSON.stringify({
        areaSlug: "mirpur-10",
        company_website: "https://bot.example",
      }),
    });

    const res = await revealRoute(req, buildRouteContext(SAMPLE_KITCHEN_ID));
    expect(res.status).toBe(400);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("returns 200 OK on authenticated kitchen reveal, invokes reveal_contact_and_log RPC, and sets Cache-Control: no-store", async () => {
    getSessionUserMock.mockResolvedValueOnce(mockUser);

    const leadRevealId = randomUUID();
    const rpcPayload: RevealContactRpcResult = {
      ok: true,
      lead_reveal_id: leadRevealId,
      target_name: "[SAMPLE] Fit Tiffin Mirpur",
      demo_code: "HK-MIR4A9",
      whatsapp_number: "+8801700000001",
      fb_page_url: "https://facebook.com/sample-fit-tiffin",
      instagram_url: null,
      order_instructions: "Send your Demo Code and Mirpur delivery address.",
    };
    rpcMock.mockResolvedValueOnce({ data: rpcPayload, error: null });

    const req = new Request(`http://localhost:3000/api/kitchens/${SAMPLE_KITCHEN_ID}/reveal`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "103.10.20.4",
      },
      body: JSON.stringify({
        areaSlug: "mirpur-10",
        packageInterest: "First-Time Demo Grilled Chicken Box (৳135)",
        utmSource: "fb_mirpur_coop",
      }),
    });

    const res = await revealRoute(req, buildRouteContext(SAMPLE_KITCHEN_ID));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-ratelimit-limit")).toBe("10");

    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith(
      "reveal_contact_and_log",
      expect.objectContaining({
        p_user_id: mockUser.id,
        p_target_type: "kitchen",
        p_target_id: SAMPLE_KITCHEN_ID,
        p_area_slug: "mirpur-10",
        p_package_interest: "First-Time Demo Grilled Chicken Box (৳135)",
        p_utm_source: "fb_mirpur_coop",
        p_demo_code: expect.stringMatching(/^HK-MIR[A-F0-9]{3}$/),
      })
    );

    const json = (await res.json()) as {
      ok: boolean;
      data: {
        leadRevealId: string;
        targetName: string;
        demoCode: string;
        whatsappNumber: string;
        displayPhone: string;
        waUrl: string;
        prefillMessage: string;
      };
    };

    expect(json.ok).toBe(true);
    expect(json.data.leadRevealId).toBe(leadRevealId);
    expect(json.data.targetName).toBe("[SAMPLE] Fit Tiffin Mirpur");
    expect(json.data.demoCode).toBe("HK-MIR4A9");
    expect(json.data.whatsappNumber).toBe("+8801700000001");
    expect(json.data.displayPhone).toBe("01700-000001");
    expect(json.data.waUrl).toContain("https://wa.me/8801700000001?text=");
    expect(json.data.prefillMessage).toContain("HK-MIR4A9");
    expect(json.data.prefillMessage).toContain("First-Time Demo Grilled Chicken Box");
  });

  it("supports polymorphic targetType='coach' and returns 404 when RPC reports COACH_NOT_FOUND", async () => {
    getSessionUserMock.mockResolvedValueOnce(mockUser);
    rpcMock.mockResolvedValueOnce({
      data: { ok: false, error: "COACH_NOT_FOUND" } satisfies RevealContactRpcResult,
      error: null,
    });

    const req = new Request(`http://localhost:3000/api/kitchens/${SAMPLE_COACH_ID}/reveal`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "103.10.20.5",
      },
      body: JSON.stringify({ targetType: "coach" }),
    });

    const res = await revealRoute(req, buildRouteContext(SAMPLE_COACH_ID));
    expect(res.status).toBe(404);
    expect(rpcMock).toHaveBeenCalledWith(
      "reveal_contact_and_log",
      expect.objectContaining({
        p_target_type: "coach",
        p_target_id: SAMPLE_COACH_ID,
      })
    );

    const json = (await res.json()) as { ok: boolean; error: { code: string } };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("COACH_NOT_FOUND");
  });

  it("enforces composite 10 req/hour rate limit and returns 429 RATE_LIMITED with Retry-After", async () => {
    const leadRevealId = randomUUID();
    const rpcPayload: RevealContactRpcResult = {
      ok: true,
      lead_reveal_id: leadRevealId,
      target_name: "[SAMPLE] Fit Tiffin Mirpur",
      demo_code: "HK-MIR123",
      whatsapp_number: "+8801700000001",
      fb_page_url: null,
      instagram_url: null,
      order_instructions: null,
    };

    for (let i = 0; i < 10; i++) {
      getSessionUserMock.mockResolvedValueOnce(mockUser);
      rpcMock.mockResolvedValueOnce({ data: rpcPayload, error: null });

      const req = new Request(`http://localhost:3000/api/kitchens/${SAMPLE_KITCHEN_ID}/reveal`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "103.44.88.99",
        },
        body: JSON.stringify({}),
      });

      const res = await revealRoute(req, buildRouteContext(SAMPLE_KITCHEN_ID));
      expect(res.status).toBe(200);
    }

    // 11th request within the same hour must be rejected before calling RPC.
    getSessionUserMock.mockResolvedValueOnce(mockUser);
    const blockedReq = new Request(
      `http://localhost:3000/api/kitchens/${SAMPLE_KITCHEN_ID}/reveal`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "103.44.88.99",
        },
        body: JSON.stringify({}),
      }
    );

    const blockedRes = await revealRoute(blockedReq, buildRouteContext(SAMPLE_KITCHEN_ID));
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.headers.get("retry-after")).toBeTruthy();
    expect(rpcMock).toHaveBeenCalledTimes(10);

    const json = (await blockedRes.json()) as { ok: boolean; error: { code: string } };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("RATE_LIMITED");
  });

  it("fires non-blocking n8n 36h webhook with X-HK-Webhook-Secret and never fails reveal on webhook network error", async () => {
    process.env.N8N_REVEAL_WEBHOOK_URL = "https://n8n.example.com/webhook/hk-reveal";
    process.env.WEBHOOK_SHARED_SECRET = TEST_WEBHOOK_SECRET;

    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("ECONNREFUSED n8n offline"));
    vi.stubGlobal("fetch", fetchMock);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const leadRevealId = randomUUID();
    rpcMock.mockResolvedValueOnce({
      data: {
        ok: true,
        lead_reveal_id: leadRevealId,
        target_name: "[SAMPLE] Fit Tiffin Mirpur",
        demo_code: "HK-DHA777",
        whatsapp_number: "+8801700000001",
        fb_page_url: null,
        instagram_url: null,
        order_instructions: null,
      } satisfies RevealContactRpcResult,
      error: null,
    });

    const result = await revealContactAndLog({
      user: mockUser,
      targetId: SAMPLE_KITCHEN_ID,
      targetType: "kitchen",
      areaSlug: "dhanmondi",
      packageInterest: "Demo Box",
      utmSource: "ig_reel",
    });

    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [
      string,
      RequestInit & { headers: Record<string, string> },
    ];
    expect(calledUrl).toBe("https://n8n.example.com/webhook/hk-reveal");
    expect(calledInit.method).toBe("POST");
    expect(calledInit.headers["X-HK-Webhook-Secret"]).toBe(TEST_WEBHOOK_SECRET);
    expect(calledInit.signal).toBeDefined();

    const parsedBody = JSON.parse(String(calledInit.body)) as {
      event: string;
      leadRevealId: string;
      userId: string;
      demoCode: string;
      followupDelayHours: number;
      utmSource: string;
    };
    expect(parsedBody).toMatchObject({
      event: "lead_reveal_created",
      leadRevealId,
      userId: mockUser.id,
      demoCode: "HK-DHA777",
      followupDelayHours: 36,
      utmSource: "ig_reel",
    });

    // Flush microtasks so the rejected fetch `.catch()` runs cleanly without unhandled rejection.
    await Promise.resolve();
    expect(warnSpy).toHaveBeenCalled();
  });

  it("uses clean offline sample fallback ONLY when SUPABASE_SERVICE_ROLE_KEY is unset (never bypassing auth)", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;

    // Guest must still get 401 even when Supabase env vars are unset.
    getSessionUserMock.mockResolvedValueOnce(null);
    const guestRes = await revealRoute(
      new Request(`http://localhost:3000/api/kitchens/${SAMPLE_KITCHEN_ID}/reveal`, {
        method: "POST",
        headers: { "x-forwarded-for": "103.10.20.9" },
      }),
      buildRouteContext(SAMPLE_KITCHEN_ID)
    );
    expect(guestRes.status).toBe(401);

    // Authenticated user gets sample kitchen reveal without hitting Supabase RPC.
    getSessionUserMock.mockResolvedValueOnce(mockUser);
    const authRes = await revealRoute(
      new Request(`http://localhost:3000/api/kitchens/${SAMPLE_KITCHEN_ID}/reveal`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "103.10.20.9",
        },
        body: JSON.stringify({ areaSlug: "mirpur-10" }),
      }),
      buildRouteContext(SAMPLE_KITCHEN_ID)
    );
    expect(authRes.status).toBe(200);
    expect(rpcMock).not.toHaveBeenCalled();

    const json = (await authRes.json()) as {
      ok: boolean;
      data: { targetName: string; demoCode: string; whatsappNumber: string };
    };
    expect(json.ok).toBe(true);
    expect(json.data.targetName).toBe("[SAMPLE] Fit Tiffin Mirpur");
    expect(json.data.demoCode).toMatch(/^HK-MIR[A-F0-9]{3}$/);
    expect(json.data.whatsappNumber).toBe("+8801700000001");

    // Unknown UUID still returns 404 in offline mode.
    const unknownId = randomUUID();
    getSessionUserMock.mockResolvedValueOnce(mockUser);
    const notFoundRes = await revealRoute(
      new Request(`http://localhost:3000/api/kitchens/${unknownId}/reveal`, {
        method: "POST",
        headers: { "x-forwarded-for": "103.10.20.9" },
      }),
      buildRouteContext(unknownId)
    );
    expect(notFoundRes.status).toBe(404);
  });

  it("generates readable demo codes and tailored kitchen/coach prefill messages", () => {
    expect(generateDemoCode("mirpur-10")).toMatch(/^HK-MIR[A-F0-9]{3}$/);
    expect(generateDemoCode(null)).toMatch(/^HK-[A-F0-9]{6}$/);

    const coachMsg = buildRevealPrefillMessage({
      targetType: "coach",
      targetName: "[SAMPLE] Coach Arafat",
      demoCode: "HK-123456",
    });
    expect(coachMsg).toContain("HK-123456");
    expect(coachMsg).toContain("coaching");
  });
});
