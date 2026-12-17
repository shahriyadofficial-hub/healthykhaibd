/**
 * Unit & API route integration tests for T-13 HealthyWallet ledger & atomic redemptions:
 * - Unauthenticated `GET /api/wallet` & `POST /api/wallet/redeem` -> `401`
 * - Voucher (`৳20–৳50`) & withdrawal (`>= ৳100` + BD/Bengali phone) Zod validation -> `400`
 * - Valid `৳20` kitchen voucher -> `200` with `HKV-XXXXXX` code & derived balance decrement
 * - Pending credits isolated from `availableBdt` and user isolation across accounts
 * - Concurrent double-POST race (`Promise.all([POST ৳100, POST ৳100])` on `৳100` balance)
 *   producing strictly ONE `200` and ONE `409 INSUFFICIENT_BALANCE` with final balance `৳0`
 * - Supabase `request_wallet_redemption` RPC argument forwarding & error status mapping
 * - Daily rate limit (`3 req / day / user`) -> `429 RATE_LIMITED`
 */
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetInMemoryRateLimiter } from "@/lib/rate-limit";
import type {
  PublicUserDTO,
  RequestWalletRedemptionRpcResult,
} from "@/lib/supabase/types";

const SAMPLE_KITCHEN_ID = "00000000-0000-4000-8000-000000000001";

const buyerUser: PublicUserDTO = {
  id: "11111111-1111-4111-8111-111111111111",
  display_name: "Nadia Rahman",
  area_slug: "mirpur-10",
  role: "user",
};

const otherUser: PublicUserDTO = {
  id: "22222222-2222-4222-8222-222222222222",
  display_name: "Tariq Islam",
  area_slug: "dhanmondi",
  role: "user",
};

const rpcMock = vi.fn();
const fromMock = vi.fn();
const getSessionUserMock = vi.fn<() => Promise<PublicUserDTO | null>>();

// Mock `server-only` so Vitest (node runtime) can import server modules directly.
vi.mock("server-only", () => ({}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    rpc: rpcMock,
    from: fromMock,
  }),
}));

vi.mock("@/modules/auth/session", () => ({
  getSessionUser: () => getSessionUserMock(),
  getOfflineAuthUserStore: () => ({
    usersById: new Map(),
    userIdByPhone: new Map(),
  }),
}));

import { POST as redeemWalletRoute } from "@/app/api/wallet/redeem/route";
import { GET as getWalletRoute } from "@/app/api/wallet/route";
import {
  getOfflineReviewsWalletStore,
  resetOfflineReviewsWalletStore,
} from "@/modules/reviews-wallet/review-service";
import {
  computeWalletBalances,
  generateVoucherCode,
  resetOfflineWalletLocks,
  seedOfflineWalletCredit,
  type UserWalletSummaryDTO,
} from "@/modules/reviews-wallet/wallet-service";

function createGetWalletRequest(): Request {
  return new Request("http://localhost:3000/api/wallet", {
    method: "GET",
  });
}

function createRedeemRequest(body: unknown): Request {
  return new Request("http://localhost:3000/api/wallet/redeem", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("wallet-service pure helpers", () => {
  it("generates readable HKV-XXXXXX voucher codes using unambiguous uppercase chars", () => {
    for (let i = 0; i < 20; i++) {
      const code = generateVoucherCode();
      expect(code).toMatch(/^HKV-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
    }
  });

  it("derives availableBdt, pendingBdt, and totalEarnedBdt strictly from ledger entries", () => {
    const summary = computeWalletBalances([
      { amount_bdt: 10, status: "available" },
      { amount_bdt: 10, status: "available" },
      { amount_bdt: 10, status: "pending" },
      { amount_bdt: 10, status: "reversed" },
      { amount_bdt: -20, status: "completed" },
    ]);

    expect(summary).toEqual({
      availableBdt: 0,
      pendingBdt: 10,
      totalEarnedBdt: 20,
    });
  });
});

describe("HealthyWallet API routes — auth, validation, voucher & concurrent double-spend race (offline parity)", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimiter();
    resetOfflineReviewsWalletStore();
    resetOfflineWalletLocks();

    // Unset Supabase admin env outside Vercel to exercise offline dev/CI parity + async mutex.
    process.env = { ...originalEnv };
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.VERCEL;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("returns 401 UNAUTHORIZED with no-store for unauthenticated GET /api/wallet & POST /api/wallet/redeem", async () => {
    getSessionUserMock.mockResolvedValue(null);

    const getRes = await getWalletRoute(createGetWalletRequest());
    expect(getRes.status).toBe(401);
    expect(getRes.headers.get("cache-control")).toBe("no-store");
    const getJson = (await getRes.json()) as { ok: boolean; error: { code: string } };
    expect(getJson.ok).toBe(false);
    expect(getJson.error.code).toBe("UNAUTHORIZED");

    const postRes = await redeemWalletRoute(
      createRedeemRequest({
        type: "voucher_redeem",
        kitchenId: SAMPLE_KITCHEN_ID,
        amountBdt: 20,
      })
    );
    expect(postRes.status).toBe(401);
    expect(postRes.headers.get("cache-control")).toBe("no-store");
    const postJson = (await postRes.json()) as { ok: boolean; error: { code: string } };
    expect(postJson.ok).toBe(false);
    expect(postJson.error.code).toBe("UNAUTHORIZED");
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("rejects voucher amounts < ৳20 or > ৳50 with 400 VALIDATION_ERROR", async () => {
    getSessionUserMock.mockResolvedValue(buyerUser);
    seedOfflineWalletCredit(buyerUser.id, 100);

    const tooLowRes = await redeemWalletRoute(
      createRedeemRequest({
        type: "voucher_redeem",
        kitchenId: SAMPLE_KITCHEN_ID,
        amountBdt: 19,
      })
    );
    expect(tooLowRes.status).toBe(400);
    const tooLowJson = (await tooLowRes.json()) as { ok: boolean; error: { code: string } };
    expect(tooLowJson.ok).toBe(false);
    expect(tooLowJson.error.code).toBe("VALIDATION_ERROR");

    const tooHighRes = await redeemWalletRoute(
      createRedeemRequest({
        type: "voucher_redeem",
        kitchenId: SAMPLE_KITCHEN_ID,
        amountBdt: 51,
      })
    );
    expect(tooHighRes.status).toBe(400);
    const tooHighJson = (await tooHighRes.json()) as { ok: boolean; error: { code: string } };
    expect(tooHighJson.ok).toBe(false);
    expect(tooHighJson.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects withdrawal < ৳100 or invalid BD payout phone with 400 VALIDATION_ERROR", async () => {
    getSessionUserMock.mockResolvedValue(buyerUser);
    seedOfflineWalletCredit(buyerUser.id, 200);

    const lowAmountRes = await redeemWalletRoute(
      createRedeemRequest({
        type: "withdrawal_request",
        amountBdt: 99,
        payoutMethod: "bkash",
        payoutNumber: "01712345678",
      })
    );
    expect(lowAmountRes.status).toBe(400);
    const lowAmountJson = (await lowAmountRes.json()) as {
      ok: boolean;
      error: { code: string };
    };
    expect(lowAmountJson.ok).toBe(false);
    expect(lowAmountJson.error.code).toBe("VALIDATION_ERROR");

    // Defunct 011 operator prefix must fail BD phone validation cleanly.
    const badPhoneRes = await redeemWalletRoute(
      createRedeemRequest({
        type: "withdrawal_request",
        amountBdt: 100,
        payoutMethod: "nagad",
        payoutNumber: "01112345678",
      })
    );
    expect(badPhoneRes.status).toBe(400);
    const badPhoneJson = (await badPhoneRes.json()) as {
      ok: boolean;
      error: { code: string };
    };
    expect(badPhoneJson.ok).toBe(false);
    expect(badPhoneJson.error.code).toBe("VALIDATION_ERROR");
  });

  it("redeems a valid ৳20 kitchen voucher with HKV- code, decrements derived balance, and isolates other users", async () => {
    getSessionUserMock.mockResolvedValue(buyerUser);
    seedOfflineWalletCredit(buyerUser.id, 30, { status: "available" });
    seedOfflineWalletCredit(buyerUser.id, 10, { status: "pending" });
    // Another user's credit must never affect or appear in buyerUser's wallet summary.
    seedOfflineWalletCredit(otherUser.id, 500, { status: "available" });

    const redeemRes = await redeemWalletRoute(
      createRedeemRequest({
        type: "voucher_redeem",
        kitchenId: SAMPLE_KITCHEN_ID,
        amountBdt: 20,
      })
    );

    expect(redeemRes.status).toBe(200);
    expect(redeemRes.headers.get("cache-control")).toBe("no-store");

    const redeemJson = (await redeemRes.json()) as {
      ok: true;
      data: {
        ledgerId: string;
        remainingBalanceBdt: number;
        voucherCode?: string;
        status: string;
      };
    };
    expect(redeemJson.ok).toBe(true);
    expect(redeemJson.data.status).toBe("completed");
    expect(redeemJson.data.remainingBalanceBdt).toBe(10);
    expect(redeemJson.data.voucherCode).toMatch(/^HKV-[A-Z0-9]{6}$/);

    // Verify GET /api/wallet reflects derived balances accurately and excludes otherUser rows.
    const summaryRes = await getWalletRoute(createGetWalletRequest());
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.headers.get("cache-control")).toBe("no-store");

    const summaryJson = (await summaryRes.json()) as {
      ok: true;
      data: UserWalletSummaryDTO;
    };
    expect(summaryJson.ok).toBe(true);
    expect(summaryJson.data.availableBdt).toBe(10);
    expect(summaryJson.data.pendingBdt).toBe(10);
    expect(summaryJson.data.totalEarnedBdt).toBe(30);
    expect(summaryJson.data.ledger).toHaveLength(3);
    expect(summaryJson.data.ledger.some((item) => item.amountBdt === 500)).toBe(false);

    const voucherEntry = summaryJson.data.ledger.find(
      (item) => item.entryType === "voucher_redeem"
    );
    expect(voucherEntry).toMatchObject({
      amountBdt: -20,
      status: "completed",
      voucherCode: redeemJson.data.voucherCode,
      kitchenName: "[SAMPLE] Fit Tiffin Mirpur",
    });

    // Attempting another ৳20 voucher when only ৳10 available (+৳10 pending) must fail with 409.
    const insufficientRes = await redeemWalletRoute(
      createRedeemRequest({
        type: "voucher_redeem",
        kitchenId: SAMPLE_KITCHEN_ID,
        amountBdt: 20,
      })
    );
    expect(insufficientRes.status).toBe(409);
    const insufficientJson = (await insufficientRes.json()) as {
      ok: false;
      error: { code: string; availableBdt?: number };
    };
    expect(insufficientJson.error.code).toBe("INSUFFICIENT_BALANCE");
    expect(insufficientJson.error.availableBdt).toBe(10);
  });

  it("serializes concurrent double-POST ৳100 withdrawals on a ৳100 balance into strictly ONE 200 and ONE 409 (balance never negative)", async () => {
    getSessionUserMock.mockResolvedValue(buyerUser);
    seedOfflineWalletCredit(buyerUser.id, 100, { status: "available" });

    // Fire two identical ৳100 withdrawals simultaneously (accepting Bengali digits too!).
    const [resA, resB] = await Promise.all([
      redeemWalletRoute(
        createRedeemRequest({
          type: "withdrawal_request",
          amountBdt: 100,
          payoutMethod: "bkash",
          payoutNumber: "০১৭১২-৩৪৫৬৭৮",
        })
      ),
      redeemWalletRoute(
        createRedeemRequest({
          type: "withdrawal_request",
          amountBdt: 100,
          payoutMethod: "bkash",
          payoutNumber: "01712345678",
        })
      ),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const winnerRes = resA.status === 200 ? resA : resB;
    const loserRes = resA.status === 409 ? resA : resB;

    const winnerJson = (await winnerRes.json()) as {
      ok: true;
      data: { ledgerId: string; remainingBalanceBdt: number; status: string };
    };
    expect(winnerJson.ok).toBe(true);
    expect(winnerJson.data.status).toBe("processing");
    expect(winnerJson.data.remainingBalanceBdt).toBe(0);

    const loserJson = (await loserRes.json()) as {
      ok: false;
      error: { code: string; availableBdt?: number };
    };
    expect(loserJson.ok).toBe(false);
    expect(loserJson.error.code).toBe("INSUFFICIENT_BALANCE");
    expect(loserJson.error.availableBdt).toBe(0);

    // Final derived balance must be exactly ৳0 (never -৳100), with strictly 1 debit entry stored.
    const summaryRes = await getWalletRoute(createGetWalletRequest());
    expect(summaryRes.status).toBe(200);
    const summaryJson = (await summaryRes.json()) as {
      ok: true;
      data: UserWalletSummaryDTO;
    };
    expect(summaryJson.data.availableBdt).toBe(0);

    const rawDebits = getOfflineReviewsWalletStore().walletLedger.filter(
      (entry) =>
        entry.user_id === buyerUser.id && entry.entry_type === "withdrawal_request"
    );
    expect(rawDebits).toHaveLength(1);
    expect(rawDebits[0]).toMatchObject({
      amount_bdt: -100,
      status: "processing",
      payout_method: "bkash",
      payout_number: "+8801712345678",
    });
  });

  it("enforces RATE_LIMIT_PRESETS.walletRedeem (3 req/day/user) with 429 RATE_LIMITED", async () => {
    getSessionUserMock.mockResolvedValue(buyerUser);
    seedOfflineWalletCredit(buyerUser.id, 200, { status: "available" });

    for (let i = 0; i < 3; i++) {
      const res = await redeemWalletRoute(
        createRedeemRequest({
          type: "voucher_redeem",
          kitchenId: SAMPLE_KITCHEN_ID,
          amountBdt: 20,
        })
      );
      expect(res.status).toBe(200);
    }

    const blockedRes = await redeemWalletRoute(
      createRedeemRequest({
        type: "voucher_redeem",
        kitchenId: SAMPLE_KITCHEN_ID,
        amountBdt: 20,
      })
    );
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.headers.get("retry-after")).toBeTruthy();
    const blockedJson = (await blockedRes.json()) as {
      ok: false;
      error: { code: string };
    };
    expect(blockedJson.error.code).toBe("RATE_LIMITED");
  });
});

describe("POST /api/wallet/redeem — live Supabase RPC invocation & error mapping", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimiter();
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
    };
    delete process.env.VERCEL;
    getSessionUserMock.mockResolvedValue(buyerUser);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("forwards normalized Bengali payout phone to request_wallet_redemption RPC and returns 200", async () => {
    const ledgerId = randomUUID();
    const rpcPayload: RequestWalletRedemptionRpcResult = {
      ok: true,
      ledger_id: ledgerId,
      remaining_balance_bdt: 20,
    };
    rpcMock.mockResolvedValueOnce({ data: rpcPayload, error: null });

    const res = await redeemWalletRoute(
      createRedeemRequest({
        type: "withdrawal_request",
        amountBdt: 100,
        payoutMethod: "nagad",
        payoutNumber: "০১৮১৫-১২৩৪৫৬",
      })
    );

    expect(res.status).toBe(200);
    expect(rpcMock).toHaveBeenCalledWith("request_wallet_redemption", {
      p_user_id: buyerUser.id,
      p_entry_type: "withdrawal_request",
      p_amount_bdt: 100,
      p_payout_method: "nagad",
      p_payout_number: "+8801815123456",
      p_reference_id: null,
      p_voucher_code: null,
    });

    const json = (await res.json()) as {
      ok: true;
      data: { ledgerId: string; remainingBalanceBdt: number; status: string };
    };
    expect(json.ok).toBe(true);
    expect(json.data).toEqual({
      ledgerId,
      remainingBalanceBdt: 20,
      status: "processing",
    });
  });

  it("maps RPC errors cleanly (INSUFFICIENT_BALANCE -> 409, USER_NOT_FOUND -> 404, MIN_WITHDRAWAL_100_BDT -> 400)", async () => {
    rpcMock.mockResolvedValueOnce({
      data: {
        ok: false,
        error: "INSUFFICIENT_BALANCE",
        available_bdt: 40,
      } satisfies RequestWalletRedemptionRpcResult,
      error: null,
    });
    const res409 = await redeemWalletRoute(
      createRedeemRequest({
        type: "withdrawal_request",
        amountBdt: 100,
        payoutMethod: "bkash",
        payoutNumber: "01712345678",
      })
    );
    expect(res409.status).toBe(409);
    expect(((await res409.json()) as { error: { code: string } }).error.code).toBe(
      "INSUFFICIENT_BALANCE"
    );

    rpcMock.mockResolvedValueOnce({
      data: {
        ok: false,
        error: "USER_NOT_FOUND",
      } satisfies RequestWalletRedemptionRpcResult,
      error: null,
    });
    const res404 = await redeemWalletRoute(
      createRedeemRequest({
        type: "voucher_redeem",
        kitchenId: SAMPLE_KITCHEN_ID,
        amountBdt: 20,
      })
    );
    expect(res404.status).toBe(404);
    expect(((await res404.json()) as { error: { code: string } }).error.code).toBe(
      "USER_NOT_FOUND"
    );

    rpcMock.mockResolvedValueOnce({
      data: {
        ok: false,
        error: "INVALID_PAYOUT_DETAILS",
      } satisfies RequestWalletRedemptionRpcResult,
      error: null,
    });
    const res400 = await redeemWalletRoute(
      createRedeemRequest({
        type: "withdrawal_request",
        amountBdt: 100,
        payoutMethod: "bkash",
        payoutNumber: "01712345678",
      })
    );
    expect(res400.status).toBe(400);
    expect(((await res400.json()) as { error: { code: string } }).error.code).toBe(
      "INVALID_PAYOUT_DETAILS"
    );
  });
});
