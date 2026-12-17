/**
 * Unit & integration tests for HealthyKhai dual-mode WhatsApp auth & HttpOnly JWT session layer.
 * Covers JWT sign/verify, DB-backed role resolution, constant-time webhook auth, honeypot
 * silent rejection, rate limiting, `whatsapp_inbound` (init -> webhook -> status -> me), and
 * `instant_soft_verify` cookie flows (`src/modules/auth/*`, `src/app/api/auth/*`).
 */
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetInMemoryRateLimiter } from "@/lib/rate-limit";
import type { PublicUserDTO, UserRole, WhatsAppVerificationStatus } from "@/lib/supabase/types";

interface MockUserRow {
  id: string;
  whatsapp_number: string;
  display_name: string;
  area_slug: string | null;
  role: UserRole;
  whatsapp_opt_out: boolean;
  created_at: string;
  updated_at: string;
}

interface MockVerificationRow {
  id: string;
  whatsapp_number: string;
  display_name: string;
  nonce: string;
  status: WhatsAppVerificationStatus;
  expires_at: string;
  verified_at: string | null;
  created_at: string;
}

interface MockDbState {
  users: MockUserRow[];
  whatsapp_verifications: MockVerificationRow[];
}

const mockDb: MockDbState = {
  users: [],
  whatsapp_verifications: [],
};

// Mock `server-only` so Vitest (node environment without react-server condition) can import server modules.
vi.mock("server-only", () => ({}));

// Mock `createSupabaseAdminClient` with a typed in-memory query builder for `users` and `whatsapp_verifications`.
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => {
    const createTableBuilder = (table: "users" | "whatsapp_verifications") => {
      const filters: Array<{ column: string; value: unknown }> = [];
      let operation: "select" | "insert" | "update" = "select";
      let payload: Record<string, unknown> | null = null;

      const applyFilters = <T extends Record<string, unknown>>(rows: T[]): T[] =>
        rows.filter((row) =>
          filters.every((filter) => row[filter.column] === filter.value)
        );

      const projectRow = <T extends Record<string, unknown>>(
        row: T,
        columns?: string
      ): Record<string, unknown> => {
        if (!columns || columns === "*") return { ...row };
        const keys = columns.split(",").map((k) => k.trim());
        const out: Record<string, unknown> = {};
        for (const key of keys) {
          out[key] = row[key];
        }
        return out;
      };

      const execute = (singleMode: "single" | "maybeSingle", selectColumns?: string) => {
        if (table === "users") {
          if (operation === "insert" && payload) {
            const existing = mockDb.users.find(
              (u) => u.whatsapp_number === payload?.whatsapp_number
            );
            if (existing) {
              return {
                data: null,
                error: { code: "23505", message: "duplicate key value" },
              };
            }
            const now = new Date().toISOString();
            const row: MockUserRow = {
              id: randomUUID(),
              whatsapp_number: String(payload.whatsapp_number),
              display_name: String(payload.display_name),
              area_slug: (payload.area_slug as string | null | undefined) ?? null,
              role: (payload.role as UserRole | undefined) ?? "user",
              whatsapp_opt_out: false,
              created_at: now,
              updated_at: now,
            };
            mockDb.users.push(row);
            return { data: projectRow(row as unknown as Record<string, unknown>, selectColumns), error: null };
          }

          if (operation === "update" && payload) {
            const matched = applyFilters(
              mockDb.users as unknown as Array<Record<string, unknown>>
            );
            for (const row of matched) {
              Object.assign(row, payload);
            }
            const first = matched[0] ?? null;
            return {
              data: first ? projectRow(first, selectColumns) : null,
              error: null,
            };
          }

          const matched = applyFilters(
            mockDb.users as unknown as Array<Record<string, unknown>>
          );
          const first = matched[0] ?? null;
          if (!first && singleMode === "single") {
            return { data: null, error: { code: "PGRST116", message: "Not found" } };
          }
          return {
            data: first ? projectRow(first, selectColumns) : null,
            error: null,
          };
        }

        // `whatsapp_verifications`
        if (operation === "insert" && payload) {
          const now = new Date().toISOString();
          const row: MockVerificationRow = {
            id: randomUUID(),
            whatsapp_number: String(payload.whatsapp_number),
            display_name: String(payload.display_name),
            nonce: String(payload.nonce),
            status: (payload.status as WhatsAppVerificationStatus | undefined) ?? "pending",
            expires_at:
              (payload.expires_at as string | undefined) ??
              new Date(Date.now() + 5 * 60 * 1000).toISOString(),
            verified_at: (payload.verified_at as string | null | undefined) ?? null,
            created_at: now,
          };
          mockDb.whatsapp_verifications.push(row);
          return {
            data: projectRow(row as unknown as Record<string, unknown>, selectColumns),
            error: null,
          };
        }

        if (operation === "update" && payload) {
          const matched = applyFilters(
            mockDb.whatsapp_verifications as unknown as Array<Record<string, unknown>>
          );
          for (const row of matched) {
            Object.assign(row, payload);
          }
          const first = matched[0] ?? null;
          return {
            data: first ? projectRow(first, selectColumns) : null,
            error: null,
          };
        }

        const matched = applyFilters(
          mockDb.whatsapp_verifications as unknown as Array<Record<string, unknown>>
        );
        const first = matched[0] ?? null;
        if (!first && singleMode === "single") {
          return { data: null, error: { code: "PGRST116", message: "Not found" } };
        }
        return {
          data: first ? projectRow(first, selectColumns) : null,
          error: null,
        };
      };

      let selectedCols: string | undefined;

      const builder = {
        select(cols: string) {
          selectedCols = cols;
          return builder;
        },
        insert(data: Record<string, unknown>) {
          operation = "insert";
          payload = data;
          return builder;
        },
        update(data: Record<string, unknown>) {
          operation = "update";
          payload = data;
          return builder;
        },
        eq(column: string, value: unknown) {
          filters.push({ column, value });
          return builder;
        },
        async maybeSingle() {
          return execute("maybeSingle", selectedCols);
        },
        async single() {
          return execute("single", selectedCols);
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?:
            | ((value: {
                data: Record<string, unknown> | null;
                error: { code: string; message: string } | null;
              }) => TResult1 | PromiseLike<TResult1>)
            | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
        ) {
          return Promise.resolve(execute("maybeSingle", selectedCols)).then(
            onfulfilled,
            onrejected
          );
        },
      };

      return builder;
    };

    return {
      from: (table: "users" | "whatsapp_verifications") => createTableBuilder(table),
    };
  },
}));

import { DELETE as logoutMe, GET as getMe } from "@/app/api/auth/me/route";
import { POST as initAuthRoute } from "@/app/api/auth/whatsapp/init/route";
import { GET as statusAuthRoute } from "@/app/api/auth/whatsapp/status/route";
import { POST as webhookVerifyRoute } from "@/app/api/webhooks/whatsapp-verify/route";
import {
  OFFICIAL_WHATSAPP_PLACEHOLDER,
  verifyWebhookSecret,
} from "@/modules/auth/service";
import {
  SESSION_COOKIE_NAME,
  getSessionUser,
  signSessionToken,
  verifySessionToken,
} from "@/modules/auth/session";

const TEST_SESSION_SECRET = "test-session-secret-minimum-32-chars-long-987654";
const TEST_WEBHOOK_SECRET = "test-webhook-secret-shared-hmac-value";

function extractCookiePair(setCookieHeader: string | null): string {
  if (!setCookieHeader) return "";
  return setCookieHeader.split(";")[0] ?? "";
}

describe("JWT session layer (src/modules/auth/session.ts)", () => {
  beforeEach(() => {
    mockDb.users = [];
    mockDb.whatsapp_verifications = [];
    process.env.SESSION_SECRET = TEST_SESSION_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("signs and verifies an HS256 hk_session token", async () => {
    const userId = randomUUID();
    const token = await signSessionToken({ userId, role: "user" });

    const claims = await verifySessionToken(token);
    expect(claims).toEqual({ userId, role: "user" });
  });

  it("rejects tampered, malformed, or wrong-secret JWT tokens", async () => {
    const userId = randomUUID();
    const token = await signSessionToken({ userId, role: "user" });

    // Tamper with payload segment
    const parts = token.split(".");
    const tampered = `${parts[0]}.${parts[1]}x.${parts[2]}`;
    expect(await verifySessionToken(tampered)).toBeNull();
    expect(await verifySessionToken("not-a-jwt")).toBeNull();

    process.env.SESSION_SECRET = "completely-different-secret-32-characters-long";
    expect(await verifySessionToken(token)).toBeNull();
  });

  it("verifies authoritative role from DB in getSessionUser rather than trusting stale JWT claims", async () => {
    const userId = randomUUID();
    mockDb.users.push({
      id: userId,
      whatsapp_number: "+8801712345678",
      display_name: "Rafiq Hasan",
      area_slug: "mirpur-10",
      role: "user",
      whatsapp_opt_out: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    // Even if a token carried "admin", getSessionUser reads authoritative DB role ("user").
    const token = await signSessionToken({ userId, role: "admin" });
    const req = new Request("http://localhost:3000/api/auth/me", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
    });

    const user = await getSessionUser(req);
    expect(user).toEqual({
      id: userId,
      display_name: "Rafiq Hasan",
      area_slug: "mirpur-10",
      role: "user",
    });
  });
});

describe("Webhook constant-time verification & security guards", () => {
  beforeEach(() => {
    mockDb.users = [];
    mockDb.whatsapp_verifications = [];
    resetInMemoryRateLimiter();
    process.env.SESSION_SECRET = TEST_SESSION_SECRET;
    process.env.WEBHOOK_SHARED_SECRET = TEST_WEBHOOK_SECRET;
    process.env.AUTH_MODE = "whatsapp_inbound";
  });

  it("verifyWebhookSecret handles missing, wrong-length, invalid, and matching secrets without throwing", () => {
    expect(verifyWebhookSecret(null, TEST_WEBHOOK_SECRET)).toBe(false);
    expect(verifyWebhookSecret("", TEST_WEBHOOK_SECRET)).toBe(false);
    expect(verifyWebhookSecret("short", TEST_WEBHOOK_SECRET)).toBe(false);
    expect(verifyWebhookSecret("wrong-secret-same-length-1234567890", TEST_WEBHOOK_SECRET)).toBe(false);
    expect(verifyWebhookSecret(TEST_WEBHOOK_SECRET, TEST_WEBHOOK_SECRET)).toBe(true);
  });

  it("returns 401 on bad X-HK-Webhook-Secret and 200 on valid secret", async () => {
    const nonce = "HK-AB12CD";
    mockDb.whatsapp_verifications.push({
      id: randomUUID(),
      whatsapp_number: "+8801712345678",
      display_name: "Nadia",
      nonce,
      status: "pending",
      expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      verified_at: null,
      created_at: new Date().toISOString(),
    });

    const badReq = new Request("http://localhost:3000/api/webhooks/whatsapp-verify", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-hk-webhook-secret": "wrong-secret",
      },
      body: JSON.stringify({ senderPhone: "01712345678", text: `VERIFY ${nonce}` }),
    });
    const badRes = await webhookVerifyRoute(badReq);
    expect(badRes.status).toBe(401);

    const goodReq = new Request("http://localhost:3000/api/webhooks/whatsapp-verify", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-hk-webhook-secret": TEST_WEBHOOK_SECRET,
      },
      body: JSON.stringify({ senderPhone: "01712345678", text: `VERIFY ${nonce}` }),
    });
    const goodRes = await webhookVerifyRoute(goodReq);
    expect(goodRes.status).toBe(200);
    const json = (await goodRes.json()) as { ok: boolean; data: { verified: boolean } };
    expect(json.ok).toBe(true);
    expect(json.data.verified).toBe(true);
  });

  it("rejects mismatched sender phone on webhook with 403 to prevent nonce hijacking", async () => {
    const nonce = "HK-9988AA";
    mockDb.whatsapp_verifications.push({
      id: randomUUID(),
      whatsapp_number: "+8801712345678",
      display_name: "Nadia",
      nonce,
      status: "pending",
      expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      verified_at: null,
      created_at: new Date().toISOString(),
    });

    const hijackReq = new Request("http://localhost:3000/api/webhooks/whatsapp-verify", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-hk-webhook-secret": TEST_WEBHOOK_SECRET,
      },
      body: JSON.stringify({ senderPhone: "01899999999", text: `VERIFY ${nonce}` }),
    });
    const res = await webhookVerifyRoute(hijackReq);
    expect(res.status).toBe(403);
  });

  it("silently rejects honeypot submissions (website / company / company_website) without DB writes or session cookie", async () => {
    for (const field of ["website", "company", "company_website"] as const) {
      const req = new Request("http://localhost:3000/api/auth/whatsapp/init", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": `10.0.0.${field.length}`,
        },
        body: JSON.stringify({
          phone: "01712345678",
          fullName: "Bot User",
          [field]: "https://spam-bot.example",
        }),
      });

      const res = await initAuthRoute(req);
      expect(res.status).toBe(200);
      expect(res.headers.get("set-cookie")).toBeNull();
      const body = (await res.json()) as { ok: boolean; data: { ignored: boolean } };
      expect(body.ok).toBe(true);
      expect(body.data.ignored).toBe(true);
    }

    expect(mockDb.users).toHaveLength(0);
    expect(mockDb.whatsapp_verifications).toHaveLength(0);
  });

  it("enforces 5 req / 10 min IP sliding-window rate limit on /api/auth/whatsapp/init", async () => {
    process.env.AUTH_MODE = "instant_soft_verify";

    for (let i = 0; i < 5; i++) {
      const req = new Request("http://localhost:3000/api/auth/whatsapp/init", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "103.10.20.30",
        },
        body: JSON.stringify({ phone: `0171234567${i}`, fullName: "Tester" }),
      });
      const res = await initAuthRoute(req);
      expect(res.status).toBe(200);
    }

    const blockedReq = new Request("http://localhost:3000/api/auth/whatsapp/init", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "103.10.20.30",
      },
      body: JSON.stringify({ phone: "01712345679", fullName: "Tester" }),
    });
    const blockedRes = await initAuthRoute(blockedReq);
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.headers.get("retry-after")).toBeTruthy();
  });
});

describe("End-to-end dual-mode auth flows (init -> status -> me)", () => {
  beforeEach(() => {
    mockDb.users = [];
    mockDb.whatsapp_verifications = [];
    resetInMemoryRateLimiter();
    process.env.SESSION_SECRET = TEST_SESSION_SECRET;
    process.env.WEBHOOK_SHARED_SECRET = TEST_WEBHOOK_SECRET;
    delete process.env.NEXT_PUBLIC_OFFICIAL_WHATSAPP_NUMBER;
    delete process.env.NEXT_PUBLIC_OFFICIAL_WHATSAPP;
  });

  it("instant_soft_verify normalizes Bengali digits, sets HttpOnly hk_session cookie, and resolves /api/auth/me", async () => {
    process.env.AUTH_MODE = "instant_soft_verify";

    const initReq = new Request("http://localhost:3000/api/auth/whatsapp/init", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "103.44.55.66",
      },
      body: JSON.stringify({
        phone: "০১৭১২-৩৪৫৬৭৮",
        fullName: "Tanvir Ahmed",
      }),
    });

    const initRes = await initAuthRoute(initReq);
    expect(initRes.status).toBe(200);

    const setCookie = initRes.headers.get("set-cookie");
    expect(setCookie).toBeTruthy();
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie?.toLowerCase()).toContain("httponly");
    expect(setCookie?.toLowerCase()).toContain("samesite=lax");

    const initJson = (await initRes.json()) as {
      ok: boolean;
      data: {
        mode: string;
        verified: boolean;
        officialWhatsappNumber: string;
        user: PublicUserDTO;
      };
    };
    expect(initJson.ok).toBe(true);
    expect(initJson.data.mode).toBe("instant_soft_verify");
    expect(initJson.data.verified).toBe(true);
    expect(initJson.data.officialWhatsappNumber).toBe(OFFICIAL_WHATSAPP_PLACEHOLDER);
    expect(initJson.data.user.display_name).toBe("Tanvir Ahmed");
    expect(mockDb.users[0]?.whatsapp_number).toBe("+8801712345678");

    // Verify GET /api/auth/me reads the signed cookie and omits phone numbers
    const cookieHeader = extractCookiePair(setCookie);
    const meRes = await getMe(
      new Request("http://localhost:3000/api/auth/me", {
        headers: { cookie: cookieHeader },
      })
    );
    expect(meRes.status).toBe(200);
    const meJson = (await meRes.json()) as {
      ok: boolean;
      data: { user: PublicUserDTO & { whatsapp_number?: string } };
    };
    expect(meJson.data.user.id).toBe(initJson.data.user.id);
    expect(meJson.data.user.whatsapp_number).toBeUndefined();

    // Verify DELETE /api/auth/me expires cookie cleanly
    const logoutRes = await logoutMe();
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("whatsapp_inbound completes init -> pending status -> webhook verify -> verified status cookie -> me", async () => {
    process.env.AUTH_MODE = "whatsapp_inbound";
    process.env.NEXT_PUBLIC_OFFICIAL_WHATSAPP_NUMBER = "+8801711000000";

    // 1. Init creates pending nonce and wa.me prefilled deep-link
    const initRes = await initAuthRoute(
      new Request("http://localhost:3000/api/auth/whatsapp/init", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "103.88.99.11",
        },
        body: JSON.stringify({
          phone: "01812-345678",
          fullName: "Farhana Karim",
        }),
      })
    );
    expect(initRes.status).toBe(200);
    expect(initRes.headers.get("set-cookie")).toBeNull();

    const initJson = (await initRes.json()) as {
      ok: boolean;
      data: {
        mode: string;
        verified: boolean;
        verificationId: string;
        nonce: string;
        waVerifyUrl: string;
      };
    };
    expect(initJson.data.mode).toBe("whatsapp_inbound");
    expect(initJson.data.verified).toBe(false);
    expect(initJson.data.nonce).toMatch(/^HK-[A-Z0-9]{6}$/);
    expect(initJson.data.waVerifyUrl).toBe(
      `https://wa.me/8801711000000?text=${encodeURIComponent(`VERIFY ${initJson.data.nonce}`)}`
    );

    // 2. Polling status before webhook returns pending without cookie
    const pendingRes = await statusAuthRoute(
      new Request(
        `http://localhost:3000/api/auth/whatsapp/status?nonce=${initJson.data.nonce}`,
        { headers: { "x-forwarded-for": "103.88.99.11" } }
      )
    );
    expect(pendingRes.status).toBe(200);
    expect(pendingRes.headers.get("set-cookie")).toBeNull();
    const pendingJson = (await pendingRes.json()) as {
      ok: boolean;
      data: { status: string; verified: boolean };
    };
    expect(pendingJson.data.status).toBe("pending");
    expect(pendingJson.data.verified).toBe(false);

    // 3. Inbound WhatsApp webhook confirms carrier-verified sender + nonce
    const webhookRes = await webhookVerifyRoute(
      new Request("http://localhost:3000/api/webhooks/whatsapp-verify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-hk-webhook-secret": TEST_WEBHOOK_SECRET,
        },
        body: JSON.stringify({
          senderPhone: "+8801812345678",
          text: `VERIFY ${initJson.data.nonce}`,
        }),
      })
    );
    expect(webhookRes.status).toBe(200);

    // 4. Polling status after webhook issues HttpOnly hk_session cookie
    const verifiedRes = await statusAuthRoute(
      new Request(
        `http://localhost:3000/api/auth/whatsapp/status?verificationId=${initJson.data.verificationId}`,
        { headers: { "x-forwarded-for": "103.88.99.11" } }
      )
    );
    expect(verifiedRes.status).toBe(200);
    const setCookie = verifiedRes.headers.get("set-cookie");
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie?.toLowerCase()).toContain("httponly");

    const verifiedJson = (await verifiedRes.json()) as {
      ok: boolean;
      data: { status: string; verified: boolean; user: PublicUserDTO };
    };
    expect(verifiedJson.data.status).toBe("verified");
    expect(verifiedJson.data.verified).toBe(true);
    expect(verifiedJson.data.user.display_name).toBe("Farhana Karim");

    // 5. GET /api/auth/me resolves user from issued cookie
    const meRes = await getMe(
      new Request("http://localhost:3000/api/auth/me", {
        headers: { cookie: extractCookiePair(setCookie) },
      })
    );
    expect(meRes.status).toBe(200);
    const meJson = (await meRes.json()) as {
      ok: boolean;
      data: { user: PublicUserDTO };
    };
    expect(meJson.data.user).toEqual(verifiedJson.data.user);
  });
});
