import "server-only";
/**
 * Server-only HealthyWallet service computing balances strictly from the immutable
 * `wallet_ledger` table and executing double-spend-proof voucher & bKash/Nagad
 * redemptions via the advisory-locked `request_wallet_redemption` Postgres RPC.
 *
 * Implements docs/02-PRD.md (Story 4.3), docs/04-DATABASE-RLS.md (§1.3, §4),
 * docs/06-SECURITY-ANTIFRAUD.md (§3.2), and AGENTS.md (§4.4).
 */
import { randomBytes, randomUUID } from "node:crypto";
import { maskBdPhone, normalizeBdPhone } from "@/lib/bd-phone";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  PayoutMethod,
  RequestWalletRedemptionRpcResult,
  Tables,
  WalletEntryStatus,
  WalletEntryType,
} from "@/lib/supabase/types";
import { FALLBACK_SAMPLE_KITCHENS } from "@/modules/kitchens/service";
import { getOfflineReviewsWalletStore } from "./review-service";
import type { WalletRedeemInput } from "./schemas";

/** Minimum partner kitchen discount voucher amount in BDT. */
export const MIN_VOUCHER_BDT = 20;

/** Maximum partner kitchen discount voucher amount in BDT. */
export const MAX_VOUCHER_BDT = 50;

/** Minimum bKash / Nagad cashout threshold in BDT. */
export const MIN_WITHDRAWAL_BDT = 100;

/**
 * Unambiguous 32-character alphabet (no 0/O/1/I) so `HKV-XXXXXX` voucher codes
 * stay easy to read and type inside WhatsApp orders, with zero modulo bias.
 */
const VOUCHER_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Explicit column allow-list for user-scoped `wallet_ledger` reads.
 * Never returns internal metadata or rows belonging to other users.
 */
const WALLET_LEDGER_COLUMNS =
  "id, amount_bdt, entry_type, reference_id, status, voucher_code, payout_method, payout_number, provider_txn_id, created_at, updated_at" as const;

type WalletLedgerProjectionRow = Pick<
  Tables<"wallet_ledger">,
  | "id"
  | "amount_bdt"
  | "entry_type"
  | "reference_id"
  | "status"
  | "voucher_code"
  | "payout_method"
  | "payout_number"
  | "provider_txn_id"
  | "created_at"
  | "updated_at"
>;

/**
 * Safe client-facing DTO for a single HealthyWallet ledger entry.
 * Masks `payout_number` (`017••-•••678`) so full payout digits are never re-serialized unnecessarily.
 */
export interface WalletLedgerItemDTO {
  readonly id: string;
  readonly amountBdt: number;
  readonly entryType: WalletEntryType;
  readonly referenceId: string | null;
  readonly kitchenName: string | null;
  readonly status: WalletEntryStatus;
  readonly voucherCode: string | null;
  readonly payoutMethod: PayoutMethod | null;
  readonly payoutNumberMasked: string | null;
  readonly providerTxnId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/**
 * Derived HealthyWallet summary computed exclusively from `wallet_ledger` rows
 * (never from a mutable `users.balance` column — AGENTS.md §4.4).
 */
export interface UserWalletSummaryDTO {
  readonly availableBdt: number;
  readonly pendingBdt: number;
  readonly totalEarnedBdt: number;
  readonly ledger: WalletLedgerItemDTO[];
}

/**
 * Successful redemption payload returned by `POST /api/wallet/redeem` (`HTTP 200`).
 */
export interface RedeemWalletSuccessData {
  readonly ledgerId: string;
  readonly remainingBalanceBdt: number;
  readonly voucherCode?: string;
  readonly status: "completed" | "processing";
}

/**
 * Structured wallet service error codes mapped cleanly to HTTP status codes.
 */
export type WalletServiceErrorCode =
  | "UNAUTHORIZED"
  | "INSUFFICIENT_BALANCE"
  | "MIN_VOUCHER_20_BDT"
  | "MIN_WITHDRAWAL_100_BDT"
  | "KITCHEN_REQUIRED"
  | "INVALID_PAYOUT_DETAILS"
  | "INVALID_REDEMPTION_TYPE"
  | "USER_NOT_FOUND"
  | "DATABASE_ERROR";

/**
 * Structured error returned when wallet redemption cannot be completed.
 */
export interface WalletServiceError {
  readonly code: WalletServiceErrorCode;
  readonly message: string;
  readonly availableBdt?: number;
}

export type RedeemWalletResult =
  | {
      readonly ok: true;
      readonly data: RedeemWalletSuccessData;
    }
  | {
      readonly ok: false;
      readonly status: 400 | 401 | 404 | 409 | 500;
      readonly error: WalletServiceError;
    };

export type GetWalletSummaryResult =
  | {
      readonly ok: true;
      readonly data: UserWalletSummaryDTO;
    }
  | {
      readonly ok: false;
      readonly status: 401 | 500;
      readonly error: WalletServiceError;
    };

const globalForWalletLocks = globalThis as typeof globalThis & {
  __hkOfflineWalletLocks?: Map<string, Promise<void>>;
};

function getOfflineWalletLockMap(): Map<string, Promise<void>> {
  if (!globalForWalletLocks.__hkOfflineWalletLocks) {
    globalForWalletLocks.__hkOfflineWalletLocks = new Map<string, Promise<void>>();
  }
  return globalForWalletLocks.__hkOfflineWalletLocks;
}

/**
 * Clears in-flight per-user offline mutex chains. Intended strictly for deterministic tests.
 */
export function resetOfflineWalletLocks(): void {
  getOfflineWalletLockMap().clear();
}

function hasAdminSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

/**
 * Offline dev/CI parity guard: active ONLY when Supabase admin credentials are unset
 * outside Vercel production (`VERCEL !== "1"`).
 */
function isOfflineWalletMode(): boolean {
  return !hasAdminSupabaseEnv() && process.env.VERCEL !== "1";
}

/**
 * Generates a cryptographically random, human-readable partner kitchen discount voucher
 * code in canonical `HKV-XXXXXX` format using a 32-character unambiguous alphabet.
 *
 * @returns Readable voucher code such as `HKV-7M4K9P`.
 */
export function generateVoucherCode(): string {
  const bytes = randomBytes(6);
  let suffix = "";
  for (let i = 0; i < 6; i++) {
    // Bitmask with 0x1f maps uniformly across the 32-character alphabet (zero modulo bias).
    suffix += VOUCHER_CODE_ALPHABET[bytes[i]! & 0x1f]!;
  }
  return `HKV-${suffix}`;
}

/**
 * Computes derived wallet balances directly from immutable `wallet_ledger` entries.
 *
 * Why these exact status filters:
 * - `availableBdt`: `SUM(amount_bdt)` where `status IN ('available', 'processing', 'completed')`.
 *   Matches `public.request_wallet_redemption` verbatim so pending rewards (`status = 'pending'`)
 *   cannot be spent before admin approval, while negative `processing` withdrawals and `completed`
 *   vouchers immediately reduce available balance.
 * - `pendingBdt`: `SUM(amount_bdt)` where `status = 'pending'` (unmoderated `+৳10` review rewards).
 * - `totalEarnedBdt`: `SUM(amount_bdt)` for approved positive credits (`amount_bdt > 0` and
 *   `status IN ('available', 'completed')`), excluding rejected/reversed or pending credits.
 *
 * @param entries - User-scoped `wallet_ledger` rows.
 * @returns Derived `{ availableBdt, pendingBdt, totalEarnedBdt }` totals in whole BDT.
 */
export function computeWalletBalances(
  entries: ReadonlyArray<Pick<WalletLedgerProjectionRow, "amount_bdt" | "status">>
): {
  readonly availableBdt: number;
  readonly pendingBdt: number;
  readonly totalEarnedBdt: number;
} {
  let availableBdt = 0;
  let pendingBdt = 0;
  let totalEarnedBdt = 0;

  for (const entry of entries) {
    const amount = Number(entry.amount_bdt);
    if (
      entry.status === "available" ||
      entry.status === "processing" ||
      entry.status === "completed"
    ) {
      availableBdt += amount;
    }
    if (entry.status === "pending") {
      pendingBdt += amount;
    }
    if (amount > 0 && (entry.status === "available" || entry.status === "completed")) {
      totalEarnedBdt += amount;
    }
  }

  return {
    availableBdt,
    pendingBdt,
    totalEarnedBdt,
  };
}

/**
 * Projects a raw user-scoped `wallet_ledger` row into a safe `WalletLedgerItemDTO`.
 */
function toWalletLedgerItemDTO(
  row: WalletLedgerProjectionRow,
  kitchenNameById: ReadonlyMap<string, string>
): WalletLedgerItemDTO {
  const kitchenName =
    row.reference_id && row.entry_type === "voucher_redeem"
      ? (kitchenNameById.get(row.reference_id) ?? null)
      : null;

  return {
    id: row.id,
    amountBdt: Number(row.amount_bdt),
    entryType: row.entry_type,
    referenceId: row.reference_id ?? null,
    kitchenName,
    status: row.status,
    voucherCode: row.voucher_code ?? null,
    payoutMethod: row.payout_method ?? null,
    payoutNumberMasked: row.payout_number ? maskBdPhone(row.payout_number) : null,
    providerTxnId: row.provider_txn_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Serializes concurrent offline wallet redemptions per user via a true async FIFO
 * promise chain, mirroring `pg_advisory_xact_lock('wallet:' || p_user_id)` +
 * `SELECT ... FOR UPDATE` in `supabase/migrations/002_rls_and_atomic_rpcs.sql`.
 *
 * Why this exists: ensures concurrent `Promise.all([POST ৳100, POST ৳100])` tests
 * in offline dev/CI mode exercise genuine asynchronous mutual exclusion rather than
 * relying on synchronous JS execution.
 */
async function withOfflineUserWalletLock<T>(
  userId: string,
  task: () => Promise<T>
): Promise<T> {
  const locks = getOfflineWalletLockMap();
  const previous = locks.get(userId) ?? Promise.resolve();

  let releaseLock: () => void = () => undefined;
  const current = new Promise<void>((resolve) => {
    releaseLock = resolve;
  });

  const chained = previous.then(() => current);
  locks.set(userId, chained);

  await previous;
  try {
    return await task();
  } finally {
    releaseLock();
    if (locks.get(userId) === chained) {
      locks.delete(userId);
    }
  }
}

/**
 * Seeds a `wallet_ledger` credit row directly into the offline dev/CI store for tests
 * and local Playwright walkthroughs. Never operates against live Supabase or Vercel prod.
 *
 * @param userId - Target user UUID.
 * @param amountBdt - Positive BDT amount to append (e.g. `100` for withdrawal tests).
 * @param options - Optional status (`'available'` by default), entryType, referenceId, timestamp.
 * @returns The appended offline `wallet_ledger` row.
 */
export function seedOfflineWalletCredit(
  userId: string,
  amountBdt: number,
  options?: {
    status?: WalletEntryStatus;
    entryType?: WalletEntryType;
    referenceId?: string | null;
    createdAt?: string;
  }
): Tables<"wallet_ledger"> {
  const store = getOfflineReviewsWalletStore();
  const timestamp = options?.createdAt ?? new Date().toISOString();
  const row: Tables<"wallet_ledger"> = {
    id: randomUUID(),
    user_id: userId,
    amount_bdt: Math.trunc(amountBdt),
    entry_type: options?.entryType ?? "review_reward",
    reference_id: options?.referenceId ?? null,
    status: options?.status ?? "available",
    voucher_code: null,
    payout_method: null,
    payout_number: null,
    provider_txn_id: null,
    created_at: timestamp,
    updated_at: timestamp,
  };
  store.walletLedger.push(row);
  return row;
}

/**
 * Maps PostgreSQL `request_wallet_redemption` RPC error tokens to exact HTTP statuses
 * and clear, helpful user-facing error payloads.
 */
function mapRedemptionRpcError(
  rpcResult: Extract<RequestWalletRedemptionRpcResult, { ok: false }>
): Extract<RedeemWalletResult, { ok: false }> {
  switch (rpcResult.error) {
    case "INSUFFICIENT_BALANCE":
      return {
        ok: false,
        status: 409,
        error: {
          code: "INSUFFICIENT_BALANCE",
          message:
            typeof rpcResult.available_bdt === "number"
              ? `Insufficient available balance (৳${rpcResult.available_bdt} available). Pending review rewards unlock after admin approval.`
              : "Insufficient available HealthyWallet balance for this redemption.",
          availableBdt: rpcResult.available_bdt,
        },
      };
    case "MIN_VOUCHER_20_BDT":
      return {
        ok: false,
        status: 400,
        error: {
          code: "MIN_VOUCHER_20_BDT",
          message: `Partner kitchen vouchers must be between ৳${MIN_VOUCHER_BDT} and ৳${MAX_VOUCHER_BDT}.`,
        },
      };
    case "MIN_WITHDRAWAL_100_BDT":
      return {
        ok: false,
        status: 400,
        error: {
          code: "MIN_WITHDRAWAL_100_BDT",
          message: `Minimum bKash / Nagad withdrawal amount is ৳${MIN_WITHDRAWAL_BDT}.`,
        },
      };
    case "KITCHEN_REQUIRED":
      return {
        ok: false,
        status: 400,
        error: {
          code: "KITCHEN_REQUIRED",
          message: "Please select a partner kitchen for your discount voucher.",
        },
      };
    case "INVALID_PAYOUT_DETAILS":
      return {
        ok: false,
        status: 400,
        error: {
          code: "INVALID_PAYOUT_DETAILS",
          message:
            "Please enter a valid Bangladeshi bKash or Nagad mobile number (+8801XXXXXXXXX).",
        },
      };
    case "USER_NOT_FOUND":
      return {
        ok: false,
        status: 404,
        error: {
          code: "USER_NOT_FOUND",
          message: "Account not found. Please sign in with WhatsApp again.",
        },
      };
    case "INVALID_REDEMPTION_TYPE":
    default:
      return {
        ok: false,
        status: 400,
        error: {
          code: "INVALID_REDEMPTION_TYPE",
          message: "Unsupported redemption type.",
        },
      };
  }
}

/**
 * Fetches an authenticated user's HealthyWallet balances (strictly derived from
 * `wallet_ledger`) and reverse-chronological itemized ledger history.
 * Never reads or exposes rows belonging to any other user.
 *
 * @param userId - Verified `users.id` UUID from `getSessionUser()`.
 * @returns Derived `{ availableBdt, pendingBdt, totalEarnedBdt, ledger }` summary or typed error.
 */
export async function getUserWalletSummary(
  userId: string
): Promise<GetWalletSummaryResult> {
  if (!userId || !userId.trim()) {
    return {
      ok: false,
      status: 401,
      error: {
        code: "UNAUTHORIZED",
        message: "Please verify your WhatsApp number to view your HealthyWallet.",
      },
    };
  }

  if (isOfflineWalletMode()) {
    const store = getOfflineReviewsWalletStore();
    const userEntries = store.walletLedger
      .filter((entry) => entry.user_id === userId)
      .slice()
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

    const kitchenNameById = new Map<string, string>(
      FALLBACK_SAMPLE_KITCHENS.map((kitchen) => [kitchen.id, kitchen.name])
    );

    const balances = computeWalletBalances(userEntries);
    return {
      ok: true,
      data: {
        ...balances,
        ledger: userEntries.map((entry) =>
          toWalletLedgerItemDTO(entry, kitchenNameById)
        ),
      },
    };
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data: rows, error } = await supabase
      .from("wallet_ledger")
      .select(WALLET_LEDGER_COLUMNS)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(200);

    if (error || !rows) {
      console.error("[wallet/service] Failed to query wallet_ledger:", error);
      return {
        ok: false,
        status: 500,
        error: {
          code: "DATABASE_ERROR",
          message: "Could not load your HealthyWallet ledger right now. Please try again.",
        },
      };
    }

    const ledgerRows = rows as WalletLedgerProjectionRow[];

    // Resolve public kitchen names for voucher entries using explicit `id, name` columns only
    // (never touching `kitchen_contacts` or `SELECT *`).
    const voucherKitchenIds = Array.from(
      new Set(
        ledgerRows
          .filter(
            (row) => row.entry_type === "voucher_redeem" && Boolean(row.reference_id)
          )
          .map((row) => row.reference_id as string)
      )
    );

    const kitchenNameById = new Map<string, string>();
    if (voucherKitchenIds.length > 0) {
      const { data: kitchenRows } = await supabase
        .from("kitchens")
        .select("id, name")
        .in("id", voucherKitchenIds);

      if (Array.isArray(kitchenRows)) {
        for (const kitchen of kitchenRows) {
          kitchenNameById.set(kitchen.id, kitchen.name);
        }
      }
    }

    const balances = computeWalletBalances(ledgerRows);
    return {
      ok: true,
      data: {
        ...balances,
        ledger: ledgerRows.map((entry) =>
          toWalletLedgerItemDTO(entry, kitchenNameById)
        ),
      },
    };
  } catch (error) {
    console.error("[wallet/service] Unexpected getUserWalletSummary failure:", error);
    return {
      ok: false,
      status: 500,
      error: {
        code: "DATABASE_ERROR",
        message: "Could not load your HealthyWallet ledger right now. Please try again.",
      },
    };
  }
}

/**
 * Offline dev/CI parity redemption wrapped in a per-user async FIFO mutex mirroring
 * `public.request_wallet_redemption` (`pg_advisory_xact_lock` + `FOR UPDATE`).
 */
async function redeemWalletOffline(
  userId: string,
  input: WalletRedeemInput,
  voucherCode: string | null,
  canonicalPayoutNumber: string | null
): Promise<RedeemWalletResult> {
  return withOfflineUserWalletLock(userId, async () => {
    // Yield across a macrotask tick inside the lock so concurrent `Promise.all` requests
    // genuinely contend on the per-user mutex instead of passing only via sync interleaving.
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });

    const store = getOfflineReviewsWalletStore();
    const userEntries = store.walletLedger.filter((entry) => entry.user_id === userId);
    const { availableBdt } = computeWalletBalances(userEntries);

    if (availableBdt < input.amountBdt) {
      return mapRedemptionRpcError({
        ok: false,
        error: "INSUFFICIENT_BALANCE",
        available_bdt: availableBdt,
      });
    }

    const nowIso = new Date().toISOString();
    const ledgerId = randomUUID();
    const status: "completed" | "processing" =
      input.type === "voucher_redeem" ? "completed" : "processing";

    store.walletLedger.push({
      id: ledgerId,
      user_id: userId,
      amount_bdt: -Math.abs(input.amountBdt),
      entry_type: input.type,
      reference_id: input.type === "voucher_redeem" ? input.kitchenId : null,
      status,
      voucher_code: voucherCode,
      payout_method: input.type === "withdrawal_request" ? input.payoutMethod : null,
      payout_number: canonicalPayoutNumber,
      provider_txn_id: null,
      created_at: nowIso,
      updated_at: nowIso,
    });

    const remainingBalanceBdt = availableBdt - input.amountBdt;

    return {
      ok: true,
      data: {
        ledgerId,
        remainingBalanceBdt,
        ...(voucherCode ? { voucherCode } : {}),
        status,
      },
    };
  });
}

/**
 * Executes an atomic HealthyWallet redemption (`voucher_redeem` for `৳20–৳50` or
 * `withdrawal_request` for `>= ৳100` via bKash/Nagad) by invoking the advisory-locked
 * `public.request_wallet_redemption` Postgres RPC.
 *
 * Why RPC + `pg_advisory_xact_lock` + `FOR UPDATE`:
 * Guarantees two concurrent redemption requests from rapid double-taps or parallel
 * HTTP calls serialize cleanly inside PostgreSQL—so a `৳100` balance can never be
 * overdrawn into a negative ledger balance (`docs/06-SECURITY-ANTIFRAUD.md` §3.2).
 *
 * @param userId - Verified `users.id` UUID from `getSessionUser()`.
 * @param input - Zod-validated voucher or withdrawal redemption request.
 * @returns `200`-ready `{ ledgerId, remainingBalanceBdt, voucherCode?, status }` or typed HTTP error.
 */
export async function redeemWalletCredit(
  userId: string,
  input: WalletRedeemInput
): Promise<RedeemWalletResult> {
  if (!userId || !userId.trim()) {
    return {
      ok: false,
      status: 401,
      error: {
        code: "UNAUTHORIZED",
        message: "Please verify your WhatsApp number before redeeming HealthyWallet credit.",
      },
    };
  }

  // Belt-and-suspenders service validation even when called directly outside the HTTP route.
  let voucherCode: string | null = null;
  let payoutMethod: PayoutMethod | null = null;
  let canonicalPayoutNumber: string | null = null;
  let referenceId: string | null = null;

  if (input.type === "voucher_redeem") {
    if (
      !Number.isInteger(input.amountBdt) ||
      input.amountBdt < MIN_VOUCHER_BDT ||
      input.amountBdt > MAX_VOUCHER_BDT
    ) {
      return mapRedemptionRpcError({ ok: false, error: "MIN_VOUCHER_20_BDT" });
    }
    if (!input.kitchenId?.trim()) {
      return mapRedemptionRpcError({ ok: false, error: "KITCHEN_REQUIRED" });
    }
    voucherCode = generateVoucherCode();
    referenceId = input.kitchenId.trim();
  } else if (input.type === "withdrawal_request") {
    if (!Number.isInteger(input.amountBdt) || input.amountBdt < MIN_WITHDRAWAL_BDT) {
      return mapRedemptionRpcError({ ok: false, error: "MIN_WITHDRAWAL_100_BDT" });
    }
    const normalizedPhone = normalizeBdPhone(input.payoutNumber);
    if (
      (input.payoutMethod !== "bkash" && input.payoutMethod !== "nagad") ||
      !normalizedPhone
    ) {
      return mapRedemptionRpcError({ ok: false, error: "INVALID_PAYOUT_DETAILS" });
    }
    payoutMethod = input.payoutMethod;
    canonicalPayoutNumber = normalizedPhone;
  } else {
    return mapRedemptionRpcError({ ok: false, error: "INVALID_REDEMPTION_TYPE" });
  }

  if (isOfflineWalletMode()) {
    return redeemWalletOffline(userId, input, voucherCode, canonicalPayoutNumber);
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data: rawRpcData, error: rpcError } = await supabase.rpc(
      "request_wallet_redemption",
      {
        p_user_id: userId,
        p_entry_type: input.type,
        p_amount_bdt: input.amountBdt,
        p_payout_method: payoutMethod,
        p_payout_number: canonicalPayoutNumber,
        p_reference_id: referenceId,
        p_voucher_code: voucherCode,
      }
    );

    if (rpcError || !rawRpcData) {
      console.error("[wallet/service] request_wallet_redemption RPC failed:", rpcError);
      return {
        ok: false,
        status: 500,
        error: {
          code: "DATABASE_ERROR",
          message: "Could not complete your redemption right now. Please try again.",
        },
      };
    }

    const rpcResult = rawRpcData as RequestWalletRedemptionRpcResult;
    if (!rpcResult.ok) {
      return mapRedemptionRpcError(rpcResult);
    }

    const status: "completed" | "processing" =
      input.type === "voucher_redeem" ? "completed" : "processing";

    return {
      ok: true,
      data: {
        ledgerId: rpcResult.ledger_id,
        remainingBalanceBdt: Number(rpcResult.remaining_balance_bdt),
        ...(voucherCode ? { voucherCode } : {}),
        status,
      },
    };
  } catch (error) {
    console.error("[wallet/service] Unexpected redeemWalletCredit failure:", error);
    return {
      ok: false,
      status: 500,
      error: {
        code: "DATABASE_ERROR",
        message: "Could not complete your redemption right now. Please try again.",
      },
    };
  }
}
