/**
 * Integration & structural tests for `POST /api/webhooks/n8n/followup` and all three
 * import-ready n8n automation workflows under `automation/n8n-*.json`.
 * Covers T-24 requirements: constant-time secret auth (`401`/`503`), Zod validation (`400`),
 * `lead_reveals.followup_sent_at` update & idempotency (`200`/`404`), opt-out handling,
 * offline dev fallback, and JSON integrity + zero-hardcoded-secret checks.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface MockLeadRevealRow {
  id: string;
  user_id: string;
  followup_sent_at: string | null;
}

interface MockUserRow {
  id: string;
  whatsapp_opt_out: boolean;
  updated_at: string;
}

interface MockDbState {
  lead_reveals: MockLeadRevealRow[];
  users: MockUserRow[];
}

const mockDb: MockDbState = {
  lead_reveals: [],
  users: [],
};

// Mock `server-only` so Vitest (node environment) can import server modules cleanly.
vi.mock("server-only", () => ({}));

// Mock `createSupabaseAdminClient` with a minimal typed in-memory query builder for `lead_reveals` & `users`.
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => {
    const createTableBuilder = (table: "lead_reveals" | "users") => {
      const eqFilters: Array<{ column: string; value: unknown }> = [];
      const isNullColumns: string[] = [];
      let operation: "select" | "update" = "select";
      let updatePayload: Record<string, unknown> | null = null;

      const matchesFilters = (row: Record<string, unknown>): boolean =>
        eqFilters.every((f) => row[f.column] === f.value) &&
        isNullColumns.every((col) => row[col] === null);

      const execute = (): {
        data: Record<string, unknown> | null;
        error: null;
      } => {
        const rows =
          table === "lead_reveals"
            ? (mockDb.lead_reveals as unknown as Array<Record<string, unknown>>)
            : (mockDb.users as unknown as Array<Record<string, unknown>>);

        const matched = rows.filter(matchesFilters);

        if (operation === "update" && updatePayload) {
          for (const row of matched) {
            Object.assign(row, updatePayload);
          }
        }

        const first = matched[0] ?? null;
        return { data: first ? { ...first } : null, error: null };
      };

      const builder = {
        select: () => builder,
        update: (payload: Record<string, unknown>) => {
          operation = "update";
          updatePayload = payload;
          return builder;
        },
        eq: (column: string, value: unknown) => {
          eqFilters.push({ column, value });
          return builder;
        },
        is: (column: string, value: null) => {
          if (value === null) {
            isNullColumns.push(column);
          }
          return builder;
        },
        maybeSingle: async () => execute(),
        then: <TResult1 = { data: null; error: null }>(
          onfulfilled?: (value: { data: Record<string, unknown> | null; error: null }) => TResult1
        ) => Promise.resolve(execute()).then(onfulfilled),
      };

      return builder;
    };

    return {
      from: (table: "lead_reveals" | "users") => createTableBuilder(table),
    };
  },
}));

import { POST } from "../route";

const TEST_WEBHOOK_SECRET = "hk-test-n8n-shared-secret-32chars-min";
const envSnapshot = { ...process.env };

function buildRequest(
  body: unknown,
  secret?: string | null,
  rawStringBody?: string
): Request {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (typeof secret === "string") {
    headers["X-HK-Webhook-Secret"] = secret;
  }

  return new Request("https://healthykhaibd.com/api/webhooks/n8n/followup", {
    method: "POST",
    headers,
    body: rawStringBody ?? JSON.stringify(body),
  });
}

describe("POST /api/webhooks/n8n/followup", () => {
  beforeEach(() => {
    mockDb.lead_reveals = [];
    mockDb.users = [];
    process.env.WEBHOOK_SHARED_SECRET = TEST_WEBHOOK_SECRET;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "mock-service-role-key";
    delete process.env.VERCEL;
    const g = globalThis as typeof globalThis & {
      __hkOfflineFollowups?: Map<string, string>;
    };
    g.__hkOfflineFollowups?.clear();
  });

  afterEach(() => {
    process.env = { ...envSnapshot };
  });

  it("returns 401 when X-HK-Webhook-Secret header is missing", async () => {
    const res = await POST(buildRequest({ leadRevealId: randomUUID() }, null));
    const json = (await res.json()) as {
      ok: boolean;
      error?: { code: string };
    };

    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(json.ok).toBe(false);
    expect(json.error?.code).toBe("UNAUTHORIZED");
  });

  it("returns 401 when X-HK-Webhook-Secret is wrong or has a mismatched byte length", async () => {
    const shortRes = await POST(
      buildRequest({ leadRevealId: randomUUID() }, "short")
    );
    expect(shortRes.status).toBe(401);

    const sameLenWrongSecret = "X".repeat(TEST_WEBHOOK_SECRET.length);
    const sameLenRes = await POST(
      buildRequest({ leadRevealId: randomUUID() }, sameLenWrongSecret)
    );
    expect(sameLenRes.status).toBe(401);
  });

  it("fails closed with 503 on Vercel production when WEBHOOK_SHARED_SECRET is unset", async () => {
    process.env.VERCEL = "1";
    delete process.env.WEBHOOK_SHARED_SECRET;

    const res = await POST(
      buildRequest({ leadRevealId: randomUUID() }, TEST_WEBHOOK_SECRET)
    );
    const json = (await res.json()) as {
      ok: boolean;
      error?: { code: string };
    };

    expect(res.status).toBe(503);
    expect(json.ok).toBe(false);
    expect(json.error?.code).toBe("WEBHOOK_UNCONFIGURED");
  });

  it("returns 400 on malformed JSON or invalid UUID body", async () => {
    const badJsonRes = await POST(
      buildRequest(null, TEST_WEBHOOK_SECRET, "{not-valid-json")
    );
    expect(badJsonRes.status).toBe(400);

    const badUuidRes = await POST(
      buildRequest({ leadRevealId: "not-a-uuid" }, TEST_WEBHOOK_SECRET)
    );
    const badUuidJson = (await badUuidRes.json()) as {
      ok: boolean;
      error?: { code: string; message: string };
    };

    expect(badUuidRes.status).toBe(400);
    expect(badUuidJson.ok).toBe(false);
    expect(badUuidJson.error?.code).toBe("VALIDATION_ERROR");
  });

  it("returns 404 when leadRevealId does not exist", async () => {
    const res = await POST(
      buildRequest({ leadRevealId: randomUUID() }, TEST_WEBHOOK_SECRET)
    );
    const json = (await res.json()) as {
      ok: boolean;
      error?: { code: string };
    };

    expect(res.status).toBe(404);
    expect(json.ok).toBe(false);
    expect(json.error?.code).toBe("LEAD_REVEAL_NOT_FOUND");
  });

  it("returns 200 and updates lead_reveals.followup_sent_at idempotently", async () => {
    const revealId = randomUUID();
    const userId = randomUUID();
    mockDb.users.push({
      id: userId,
      whatsapp_opt_out: false,
      updated_at: "2026-12-16T00:00:00.000Z",
    });
    mockDb.lead_reveals.push({
      id: revealId,
      user_id: userId,
      followup_sent_at: null,
    });

    const sentAt = "2026-12-18T05:45:00.000Z";
    const firstRes = await POST(
      buildRequest(
        { leadRevealId: revealId, sentAt, status: "sent" },
        TEST_WEBHOOK_SECRET
      )
    );
    const firstJson = (await firstRes.json()) as {
      ok: boolean;
      data: { leadRevealId: string; followupSentAt: string; status: string };
    };

    expect(firstRes.status).toBe(200);
    expect(firstRes.headers.get("cache-control")).toBe("no-store");
    expect(firstJson.ok).toBe(true);
    expect(firstJson.data).toEqual({
      leadRevealId: revealId,
      followupSentAt: sentAt,
      status: "sent",
    });
    expect(mockDb.lead_reveals[0]?.followup_sent_at).toBe(sentAt);

    // Second callback with a different timestamp must remain idempotent.
    const secondRes = await POST(
      buildRequest(
        {
          leadRevealId: revealId,
          sentAt: "2026-12-18T09:00:00.000Z",
          status: "sent",
        },
        TEST_WEBHOOK_SECRET
      )
    );
    const secondJson = (await secondRes.json()) as {
      ok: boolean;
      data: { leadRevealId: string; followupSentAt: string };
    };

    expect(secondRes.status).toBe(200);
    expect(secondJson.data.followupSentAt).toBe(sentAt);
  });

  it("marks users.whatsapp_opt_out = true when status is opted_out", async () => {
    const revealId = randomUUID();
    const userId = randomUUID();
    mockDb.users.push({
      id: userId,
      whatsapp_opt_out: false,
      updated_at: "2026-12-16T00:00:00.000Z",
    });
    mockDb.lead_reveals.push({
      id: revealId,
      user_id: userId,
      followup_sent_at: null,
    });

    const res = await POST(
      buildRequest(
        { leadRevealId: revealId, status: "opted_out" },
        TEST_WEBHOOK_SECRET
      )
    );
    const json = (await res.json()) as {
      ok: boolean;
      data: { leadRevealId: string; followupSentAt: string; status: string };
    };

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.data.status).toBe("opted_out");
    expect(json.data.followupSentAt).toBeTruthy();
    expect(mockDb.users[0]?.whatsapp_opt_out).toBe(true);
  });

  it("supports clean offline dev fallback outside Vercel and fails closed on Vercel", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    const revealId = randomUUID();
    const offlineRes = await POST(
      buildRequest({ leadRevealId: revealId }, TEST_WEBHOOK_SECRET)
    );
    const offlineJson = (await offlineRes.json()) as {
      ok: boolean;
      data: { leadRevealId: string; followupSentAt: string };
    };
    expect(offlineRes.status).toBe(200);
    expect(offlineJson.data.leadRevealId).toBe(revealId);
    expect(offlineJson.data.followupSentAt).toBeTruthy();

    process.env.VERCEL = "1";
    const prodRes = await POST(
      buildRequest({ leadRevealId: revealId }, TEST_WEBHOOK_SECRET)
    );
    expect(prodRes.status).toBe(503);
  });
});

interface N8nNode {
  id: string;
  name: string;
  type: string;
  typeVersion: number;
  position: [number, number];
  parameters: Record<string, unknown>;
}

interface N8nConnectionTarget {
  node: string;
  type: string;
  index: number;
}

interface N8nWorkflow {
  name: string;
  active: boolean;
  settings: {
    executionOrder?: string;
    timezone?: string;
  };
  nodes: N8nNode[];
  connections: Record<string, { main?: N8nConnectionTarget[][] }>;
}

const WORKFLOW_FILES = [
  "n8n-36h-review-knock.json",
  "n8n-weekly-kitchen-report.json",
  "n8n-daily-reels-assistant.json",
] as const;

describe("n8n automation workflows under automation/", () => {
  const repoRoot = process.cwd();

  it.each(WORKFLOW_FILES)(
    "%s parses as valid import-ready n8n JSON with Asia/Dhaka timezone and zero secrets",
    (filename) => {
      const fullPath = path.join(repoRoot, "automation", filename);
      const raw = readFileSync(fullPath, "utf8");
      const workflow = JSON.parse(raw) as N8nWorkflow;

      expect(typeof workflow.name).toBe("string");
      expect(workflow.name.length).toBeGreaterThan(5);
      expect(workflow.active).toBe(false);
      expect(workflow.settings?.timezone).toBe("Asia/Dhaka");
      expect(Array.isArray(workflow.nodes)).toBe(true);
      expect(workflow.nodes.length).toBeGreaterThanOrEqual(4);

      const nodeNames = new Set<string>();
      for (const node of workflow.nodes) {
        expect(typeof node.id).toBe("string");
        expect(typeof node.name).toBe("string");
        expect(nodeNames.has(node.name)).toBe(false);
        nodeNames.add(node.name);
        expect(node.type.startsWith("n8n-nodes-base.")).toBe(true);
        expect(typeof node.typeVersion).toBe("number");
        expect(Array.isArray(node.position)).toBe(true);
        expect(node.position).toHaveLength(2);
        expect(typeof node.parameters).toBe("object");
      }

      for (const [sourceName, outputs] of Object.entries(workflow.connections)) {
        expect(nodeNames.has(sourceName)).toBe(true);
        for (const branch of outputs.main ?? []) {
          for (const target of branch) {
            expect(nodeNames.has(target.node)).toBe(true);
          }
        }
      }

      // Ensure zero hardcoded JWTs, Google API keys, or real BD phone numbers exist.
      expect(raw).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}\./);
      expect(raw).not.toMatch(/AIza[0-9A-Za-z_-]{20,}/);
      expect(raw).not.toMatch(/\+8801[3-9]\d{8}/);
    }
  );

  it("enforces workflow-specific contracts and preserves [TBD] placeholders", () => {
    const knockRaw = readFileSync(
      path.join(repoRoot, "automation", "n8n-36h-review-knock.json"),
      "utf8"
    );
    expect(knockRaw).toContain("whatsapp_opt_out");
    expect(knockRaw).toContain("Reply STOP");
    expect(knockRaw).toContain("https://healthykhaibd.com/review/");
    expect(knockRaw).toContain(
      "https://healthykhaibd.com/api/webhooks/n8n/followup"
    );
    expect(knockRaw).toContain("$env.HK_WEBHOOK_SECRET");
    expect(knockRaw).toContain("[OFFICIAL_WHATSAPP_NUMBER_TBD]");

    const weeklyRaw = readFileSync(
      path.join(repoRoot, "automation", "n8n-weekly-kitchen-report.json"),
      "utf8"
    );
    expect(weeklyRaw).toContain("0 11 * * 0");
    expect(weeklyRaw).toContain("/api/admin/leads/export");
    expect(weeklyRaw).toContain("[OFFICIAL_WHATSAPP_NUMBER_TBD]");
    expect(weeklyRaw).toContain("[DEMO_DISCOUNT_STANDARD_TBD]");

    const reelsRaw = readFileSync(
      path.join(repoRoot, "automation", "n8n-daily-reels-assistant.json"),
      "utf8"
    );
    expect(reelsRaw).toContain("0 10 * * *");
    expect(reelsRaw).toContain("HK_FOUNDER_WHATSAPP");
    expect(reelsRaw).toContain("[OFFICIAL_WHATSAPP_NUMBER_TBD]");
    expect(reelsRaw).toContain("[OFFICIAL_FB_PAGE_URL_TBD]");
    expect(reelsRaw).toContain("Zero body-shaming");
  });
});
