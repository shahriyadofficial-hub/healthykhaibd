import "server-only";
/**
 * Server-only Admin Operations service powering `/admin` and `/api/admin/*`.
 * Enforces DB-verified `role === 'admin'` gating, 60-second signed URLs for private
 * receipts, shared `payout_number` fraud flagging, atomic review moderation via
 * `moderate_review_atomic`, CSV formula-injection neutralization, immutable audit logs,
 * and Next.js 16 on-demand cache revalidation.
 *
 * Implements docs/02-PRD.md (Story 6.2), docs/03-TRD.md (§4–§5),
 * docs/04-DATABASE-RLS.md (§4), docs/06-SECURITY-ANTIFRAUD.md (§3.2, §4.1–§4.2),
 * and AGENTS.md (§4–§5).
 */
import { randomBytes, randomUUID } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  Json,
  KitchenVerificationTier,
  ModerateReviewRpcResult,
  PayoutMethod,
  PublicUserDTO,
  Tables,
} from "@/lib/supabase/types";
import { getSessionUser } from "@/modules/auth/session";
import {
  buildKitchenDraftSlug,
  type OfflineKitchenDraftRecord,
} from "@/modules/kitchens/schemas";
import { FALLBACK_SAMPLE_KITCHENS } from "@/modules/kitchens/service";
import {
  PRIVATE_UPLOADS_BUCKET,
  getOfflineReviewsWalletStore,
} from "@/modules/reviews-wallet/review-service";
import type {
  AdminCreateKitchenInput,
  AdminUpdateKitchenInput,
  ModerateReviewInput,
  PublishAdPoolCycleInput,
} from "./schemas";

/** Strict no-store headers required on every `/api/admin/*` response (`AGENTS.md` §4). */
export const ADMIN_NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
  Vary: "Cookie",
} as const;

/** Private receipt signed URL TTL in seconds (`docs/06-SECURITY-ANTIFRAUD.md` §4.1). */
export const RECEIPT_SIGNED_URL_TTL_SECONDS = 60;

/** Complaint count threshold at which a kitchen is flagged for delisting review. */
export const KITCHEN_COMPLAINT_ALERT_THRESHOLD = 2;

const DEFAULT_HERO_IMAGE_URL = "/images/sample-meal-1.svg";
const DEFAULT_ORDER_INSTRUCTIONS =
  "Message on WhatsApp with your HealthyKhai Demo Code and delivery address.";
const DEFAULT_SAMPLE_KITCHEN_OWNER_PHONE = "+8801700000001";
const CSV_FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;

/**
 * Discriminated result returned by `requireAdminSession`.
 */
export type AdminSessionResult =
  | {
      readonly ok: true;
      readonly admin: PublicUserDTO;
    }
  | {
      readonly ok: false;
      readonly status: 401 | 403;
      readonly error: {
        readonly code: "UNAUTHORIZED" | "FORBIDDEN";
        readonly message: string;
      };
    };

/**
 * Admin-scoped kitchen view including complaint flags and locked `kitchen_contacts`.
 * Strictly server-only / `/admin`-only — NEVER expose on public routes.
 */
export interface AdminKitchenItem {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly tagline: string;
  readonly description: string;
  readonly heroImageUrl: string;
  readonly areaSlugs: readonly string[];
  readonly minMealPrice: number;
  readonly demoPrice: number | null;
  readonly demoOfferText: string | null;
  readonly dietTags: readonly string[];
  readonly deliverySlots: readonly string[];
  readonly verificationTier: KitchenVerificationTier;
  readonly avgRating: number;
  readonly reviewCount: number;
  readonly complaintCount: number;
  readonly complaintAlert: boolean;
  readonly isActive: boolean;
  readonly agreementSignedAt: string | null;
  readonly createdAt: string;
  readonly contact: {
    readonly whatsappNumber: string | null;
    readonly fbPageUrl: string | null;
    readonly instagramUrl: string | null;
    readonly orderInstructions: string | null;
  };
}

/**
 * Pending photo review item for admin moderation with a 60-second signed receipt URL.
 */
export interface AdminPendingReviewItem {
  readonly id: string;
  readonly userId: string;
  readonly reviewerName: string;
  readonly kitchenId: string;
  readonly kitchenName: string;
  readonly kitchenSlug: string | null;
  readonly demoCode: string | null;
  readonly ratingOverall: number;
  readonly ratingTaste: number | null;
  readonly ratingHygiene: number | null;
  readonly ratingPortion: number | null;
  readonly ratingDelivery: number | null;
  readonly comment: string;
  readonly mealPhotoUrl: string;
  readonly receiptSignedUrl: string | null;
  readonly hasReceipt: boolean;
  readonly hygieneFlag: boolean;
  readonly rewardEligible: boolean;
  readonly createdAt: string;
}

/**
 * Processing bKash/Nagad payout request annotated with multi-account fraud signals.
 */
export interface AdminWithdrawalItem {
  readonly id: string;
  readonly userId: string;
  readonly userName: string;
  readonly amountBdt: number;
  readonly payoutMethod: PayoutMethod | null;
  readonly payoutNumber: string | null;
  readonly sharedAccountCount: number;
  readonly isSharedPayoutFlagged: boolean;
  readonly createdAt: string;
}

/**
 * Weekly WhatsApp reveal attribution summary for a single Dhaka kitchen.
 */
export interface WeeklyKitchenLeadRow {
  readonly kitchenId: string;
  readonly kitchenName: string;
  readonly kitchenSlug: string;
  readonly totalReveals: number;
  readonly uniqueBuyers: number;
  readonly convertedOrders: number;
  readonly topAreas: readonly string[];
}

/**
 * Participating kitchen breakdown stored inside `ad_pool_cycles.participating_kitchens`.
 */
export interface AdminAdPoolParticipant {
  readonly kitchenId: string;
  readonly name: string;
  readonly contributionBdt: number;
  readonly reveals: number;
}

/**
 * Published Co-Op Meta Ad cycle summary.
 */
export interface AdminAdPoolCycleItem {
  readonly id: string;
  readonly clusterId: string;
  readonly weekStart: string;
  readonly totalSpendBdt: number;
  readonly participatingKitchens: readonly AdminAdPoolParticipant[];
  readonly leadsGenerated: number;
  readonly proofScreenshotUrl: string | null;
  readonly publishedAt: string | null;
}

/**
 * Recent admin audit log entry displayed in the operations console.
 */
export interface AdminAuditLogItem {
  readonly id: string;
  readonly adminId: string;
  readonly adminName: string;
  readonly action: string;
  readonly targetType: string;
  readonly targetId: string;
  readonly metadata: Json;
  readonly createdAt: string;
}

/**
 * Complete dashboard hydration payload loaded server-side ONLY after `requireAdminSession()`.
 */
export interface AdminDashboardData {
  readonly kitchens: readonly AdminKitchenItem[];
  readonly pendingReviews: readonly AdminPendingReviewItem[];
  readonly processingWithdrawals: readonly AdminWithdrawalItem[];
  readonly weeklyLeads: readonly WeeklyKitchenLeadRow[];
  readonly adPoolCycles: readonly AdminAdPoolCycleItem[];
  readonly recentAuditLogs: readonly AdminAuditLogItem[];
  readonly summary: {
    readonly pendingReviewsCount: number;
    readonly processingPayoutsCount: number;
    readonly flaggedPayoutsCount: number;
    readonly flaggedKitchensCount: number;
    readonly activeKitchensCount: number;
    readonly weeklyLeadsCount: number;
  };
  readonly generatedAt: string;
}

/**
 * Standardized service error structure returned by admin mutation helpers.
 */
export interface AdminServiceError {
  readonly code: string;
  readonly message: string;
}

export type AdminServiceResult<T> =
  | {
      readonly ok: true;
      readonly data: T;
    }
  | {
      readonly ok: false;
      readonly status: 400 | 401 | 403 | 404 | 409 | 500 | 503;
      readonly error: AdminServiceError;
    };

/**
 * Weekly leads export output supporting CSV (formula-neutralized), JSON, and WhatsApp summary text.
 */
export type WeeklyLeadsExportResult =
  | {
      readonly format: "csv";
      readonly filename: string;
      readonly csv: string;
      readonly windowDays: number;
      readonly generatedAt: string;
      readonly totalReveals: number;
    }
  | {
      readonly format: "json";
      readonly windowDays: number;
      readonly generatedAt: string;
      readonly totalReveals: number;
      readonly rows: readonly WeeklyKitchenLeadRow[];
    }
  | {
      readonly format: "whatsapp";
      readonly windowDays: number;
      readonly generatedAt: string;
      readonly totalReveals: number;
      readonly text: string;
      readonly rows: readonly WeeklyKitchenLeadRow[];
    };

/**
 * Offline lead reveal record stored strictly for dev/CI unit & E2E parity when
 * Supabase credentials are unset outside Vercel production.
 */
export interface OfflineAdminLeadReveal {
  readonly id: string;
  readonly user_id: string;
  readonly target_type: "kitchen" | "coach" | "product";
  readonly target_id: string;
  readonly area_slug: string | null;
  readonly demo_code: string;
  readonly revealed_at: string;
  readonly converted_to_order: boolean;
}

/**
 * Process-local offline admin store mirroring `kitchens`, `kitchen_contacts`,
 * `lead_reveals`, `ad_pool_cycles`, and `admin_audit_logs`.
 * NEVER active on Vercel production (`VERCEL === "1"`) or when Supabase env vars exist.
 */
export interface OfflineAdminStore {
  readonly kitchens: Tables<"kitchens">[];
  readonly kitchenContacts: Map<string, Tables<"kitchen_contacts">>;
  readonly leadReveals: OfflineAdminLeadReveal[];
  readonly adPoolCycles: Tables<"ad_pool_cycles">[];
  readonly auditLogs: Tables<"admin_audit_logs">[];
  readonly userNamesById: Map<string, string>;
}

const globalForOfflineAdmin = globalThis as typeof globalThis & {
  __hkOfflineAdminStore?: OfflineAdminStore;
  __hkOfflineKitchenDrafts?: OfflineKitchenDraftRecord[];
};

function createInitialOfflineAdminStore(): OfflineAdminStore {
  const sample = FALLBACK_SAMPLE_KITCHENS[0];
  const nowIso = new Date().toISOString();

  const initialKitchen: Tables<"kitchens"> = {
    id: sample.id,
    slug: sample.slug,
    name: sample.name,
    tagline: sample.tagline,
    description: sample.description,
    hero_image_url: sample.hero_image_url,
    area_slugs: [...sample.area_slugs],
    min_meal_price: sample.min_meal_price,
    demo_price: sample.demo_price,
    demo_offer_text: sample.demo_offer_text,
    diet_tags: [...sample.diet_tags],
    delivery_slots: [...sample.delivery_slots],
    verification_tier: sample.verification_tier,
    agreement_signed_at: nowIso,
    avg_rating: sample.avg_rating,
    review_count: sample.review_count,
    complaint_count: 0,
    is_active: true,
    created_at: nowIso,
    updated_at: nowIso,
  };

  const contacts = new Map<string, Tables<"kitchen_contacts">>();
  contacts.set(sample.id, {
    kitchen_id: sample.id,
    whatsapp_number: DEFAULT_SAMPLE_KITCHEN_OWNER_PHONE,
    fb_page_url: "https://facebook.com/sample-fit-tiffin",
    instagram_url: null,
    order_instructions: DEFAULT_ORDER_INSTRUCTIONS,
    updated_at: nowIso,
  });

  return {
    kitchens: [initialKitchen],
    kitchenContacts: contacts,
    leadReveals: [],
    adPoolCycles: [],
    auditLogs: [],
    userNamesById: new Map<string, string>(),
  };
}

/**
 * Returns the process-local offline admin store for dev/CI parity and Vitest.
 * Never used when Supabase admin env vars are configured or when `VERCEL === "1"`.
 *
 * @returns Shared process-local `OfflineAdminStore`.
 */
export function getOfflineAdminStore(): OfflineAdminStore {
  if (!globalForOfflineAdmin.__hkOfflineAdminStore) {
    globalForOfflineAdmin.__hkOfflineAdminStore = createInitialOfflineAdminStore();
  }
  return globalForOfflineAdmin.__hkOfflineAdminStore;
}

/**
 * Resets the offline admin store back to the clean sample seed state for deterministic tests.
 */
export function resetOfflineAdminStore(): void {
  globalForOfflineAdmin.__hkOfflineAdminStore = createInitialOfflineAdminStore();
}

function hasAdminSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

function isOfflineAdminModeAllowed(): boolean {
  return !hasAdminSupabaseEnv() && process.env.VERCEL !== "1";
}

function serviceUnavailableResult<T>(): AdminServiceResult<T> {
  return {
    ok: false,
    status: 503,
    error: {
      code: "SERVICE_UNAVAILABLE",
      message: "Admin database credentials are not configured.",
    },
  };
}

/**
 * Verifies an authenticated session AND confirms `users.role === 'admin'` via PostgreSQL
 * (through `getSessionUser`, never trusting stale client or JWT claims alone).
 *
 * Returns `401 UNAUTHORIZED` for guests and `403 FORBIDDEN` for authenticated non-admin users.
 *
 * @param request - Optional Web `Request` inside Route Handlers; omit inside Server Components.
 * @returns Authenticated `admin` user DTO or `401`/`403` error envelope.
 */
export async function requireAdminSession(
  request?: Request
): Promise<AdminSessionResult> {
  const user = await getSessionUser(request);

  if (!user) {
    return {
      ok: false,
      status: 401,
      error: {
        code: "UNAUTHORIZED",
        message: "Admin authentication is required.",
      },
    };
  }

  if (user.role !== "admin") {
    return {
      ok: false,
      status: 403,
      error: {
        code: "FORBIDDEN",
        message: "Admin privileges are required to access this resource.",
      },
    };
  }

  return { ok: true, admin: user };
}

/**
 * Formats a `401` or `403` `AdminSessionResult` into a `NextResponse` with `Cache-Control: no-store`.
 *
 * @param result - Failed `AdminSessionResult` from `requireAdminSession`.
 * @returns Standardized JSON `NextResponse` with strict anti-caching headers.
 */
export function adminAuthErrorResponse(
  result: Extract<AdminSessionResult, { ok: false }>
): NextResponse {
  return NextResponse.json(
    { ok: false, error: result.error },
    { status: result.status, headers: ADMIN_NO_STORE_HEADERS }
  );
}

/**
 * Triggers Next.js 16 on-demand cache revalidation across public marketplace surfaces
 * whenever an admin moderates a review or creates/edits/pauses a kitchen.
 *
 * Why try/catch: Next.js throws when `revalidatePath`/`revalidateTag` is invoked outside
 * an active Next.js request context (e.g., standalone Vitest unit tests); catching preserves
 * service determinism while ensuring real requests always invalidate ISR caches.
 *
 * @param kitchenSlug - Optional specific kitchen slug to revalidate in addition to global tags.
 */
export function revalidateKitchenCatalogCaches(kitchenSlug?: string | null): void {
  try {
    revalidatePath("/");
    revalidatePath("/kitchen/[slug]", "page");
    revalidatePath("/dhaka/[area]", "page");
    if (kitchenSlug) {
      revalidatePath(`/kitchen/${kitchenSlug}`);
    }
    // Next.js 16 `revalidateTag` requires a 2nd cacheLife profile argument (`"max"`).
    revalidateTag("kitchens", "max");
    if (kitchenSlug) {
      revalidateTag(`kitchen:${kitchenSlug}`, "max");
    }
  } catch {
    // Non-fatal outside Next.js App Router runtime (e.g., Vitest node environment).
  }
}

/**
 * Revalidates the public Co-Op Meta Ad transparency page (`/partners/ads`) after publish.
 */
function revalidateAdPoolCaches(): void {
  try {
    revalidatePath("/partners/ads");
    revalidateTag("ad-pool", "max");
  } catch {
    // Non-fatal outside Next.js App Router runtime.
  }
}

/**
 * Neutralizes CSV formula injection (DDE / spreadsheet execution attacks) and applies
 * RFC 4180 quoting so untrusted kitchen names or area labels can never execute formulas
 * when opened in Excel or Google Sheets.
 *
 * Any value starting with `=`, `+`, `-`, `@`, `\t`, or `\r` (including after leading
 * spaces) is prefixed with a literal single quote (`'`).
 *
 * @param value - Raw cell value to emit into CSV output.
 * @returns Formula-safe, RFC 4180 escaped CSV cell string.
 */
export function neutralizeCsvCell(
  value: string | number | null | undefined
): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const trimmedStart = raw.replace(/^ +/, "");
  const safe =
    CSV_FORMULA_PREFIX_REGEX.test(raw) || CSV_FORMULA_PREFIX_REGEX.test(trimmedStart)
      ? `'${raw}`
      : raw;

  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Merges any draft kitchens submitted via T-14 `POST /api/kitchens/apply` in offline dev/CI
 * into the offline admin store so admins can inspect and activate newly submitted drafts.
 */
function syncOfflineKitchenDrafts(store: OfflineAdminStore): void {
  const drafts = globalForOfflineAdmin.__hkOfflineKitchenDrafts;
  if (!drafts || drafts.length === 0) return;

  const existingIds = new Set(store.kitchens.map((k) => k.id));
  for (const draft of drafts) {
    if (existingIds.has(draft.kitchen.id)) continue;
    store.kitchens.push({
      id: draft.kitchen.id,
      slug: draft.kitchen.slug,
      name: draft.kitchen.name,
      tagline: draft.kitchen.tagline,
      description: draft.kitchen.description,
      hero_image_url: draft.kitchen.hero_image_url,
      area_slugs: [...draft.kitchen.area_slugs],
      min_meal_price: draft.kitchen.min_meal_price,
      demo_price: draft.kitchen.demo_price,
      demo_offer_text: draft.kitchen.demo_offer_text,
      diet_tags: [...draft.kitchen.diet_tags],
      delivery_slots: [...draft.kitchen.delivery_slots],
      verification_tier: draft.kitchen.verification_tier,
      agreement_signed_at: draft.kitchen.agreement_signed_at,
      avg_rating: 0,
      review_count: 0,
      complaint_count: 0,
      is_active: draft.kitchen.is_active,
      created_at: draft.kitchen.created_at,
      updated_at: draft.kitchen.created_at,
    });
    store.kitchenContacts.set(draft.contact.kitchen_id, {
      kitchen_id: draft.contact.kitchen_id,
      whatsapp_number: draft.contact.whatsapp_number,
      fb_page_url: draft.contact.fb_page_url,
      instagram_url: draft.contact.instagram_url,
      order_instructions: draft.contact.order_instructions,
      updated_at: draft.kitchen.created_at,
    });
    existingIds.add(draft.kitchen.id);
  }
}

/**
 * Sorts kitchens so high-complaint listings (`complaint_count >= 2`) always surface first,
 * followed by inactive drafts awaiting onboarding approval, then newest listings.
 */
function sortAdminKitchens(items: AdminKitchenItem[]): AdminKitchenItem[] {
  return [...items].sort((a, b) => {
    if (a.complaintAlert !== b.complaintAlert) {
      return a.complaintAlert ? -1 : 1;
    }
    if (a.complaintCount !== b.complaintCount) {
      return b.complaintCount - a.complaintCount;
    }
    if (a.isActive !== b.isActive) {
      return a.isActive ? 1 : -1;
    }
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });
}

function mapKitchenRowToAdminItem(
  kitchen: Tables<"kitchens">,
  contact: Tables<"kitchen_contacts"> | undefined
): AdminKitchenItem {
  const complaintCount = Number(kitchen.complaint_count ?? 0);
  return {
    id: kitchen.id,
    slug: kitchen.slug,
    name: kitchen.name,
    tagline: kitchen.tagline,
    description: kitchen.description,
    heroImageUrl: kitchen.hero_image_url,
    areaSlugs: Array.isArray(kitchen.area_slugs) ? [...kitchen.area_slugs] : [],
    minMealPrice: Number(kitchen.min_meal_price),
    demoPrice: kitchen.demo_price === null ? null : Number(kitchen.demo_price),
    demoOfferText: kitchen.demo_offer_text ?? null,
    dietTags: Array.isArray(kitchen.diet_tags) ? [...kitchen.diet_tags] : [],
    deliverySlots: Array.isArray(kitchen.delivery_slots)
      ? [...kitchen.delivery_slots]
      : [],
    verificationTier: kitchen.verification_tier,
    avgRating: Number(kitchen.avg_rating ?? 0),
    reviewCount: Number(kitchen.review_count ?? 0),
    complaintCount,
    complaintAlert: complaintCount >= KITCHEN_COMPLAINT_ALERT_THRESHOLD,
    isActive: Boolean(kitchen.is_active),
    agreementSignedAt: kitchen.agreement_signed_at ?? null,
    createdAt: kitchen.created_at,
    contact: {
      whatsappNumber: contact?.whatsapp_number ?? null,
      fbPageUrl: contact?.fb_page_url ?? null,
      instagramUrl: contact?.instagram_url ?? null,
      orderInstructions: contact?.order_instructions ?? null,
    },
  };
}

function parseParticipatingKitchensJson(raw: Json): AdminAdPoolParticipant[] {
  if (!Array.isArray(raw)) return [];
  const parsed: AdminAdPoolParticipant[] = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const kitchenId =
      typeof obj.kitchen_id === "string"
        ? obj.kitchen_id
        : typeof obj.kitchenId === "string"
          ? obj.kitchenId
          : "";
    const name = typeof obj.name === "string" ? obj.name : "Unknown Kitchen";
    const contributionBdt = Number(
      obj.contribution_bdt ?? obj.contributionBdt ?? 0
    );
    const reveals = Number(obj.reveals ?? 0);
    if (kitchenId) {
      parsed.push({
        kitchenId,
        name,
        contributionBdt: Number.isFinite(contributionBdt) ? contributionBdt : 0,
        reveals: Number.isFinite(reveals) ? reveals : 0,
      });
    }
  }

  return parsed;
}

function mapAdPoolCycleRow(row: Tables<"ad_pool_cycles">): AdminAdPoolCycleItem {
  return {
    id: row.id,
    clusterId: row.cluster_id,
    weekStart: row.week_start,
    totalSpendBdt: Number(row.total_spend_bdt ?? 0),
    participatingKitchens: parseParticipatingKitchensJson(
      row.participating_kitchens
    ),
    leadsGenerated: Number(row.leads_generated ?? 0),
    proofScreenshotUrl: row.proof_screenshot_url ?? null,
    publishedAt: row.published_at ?? null,
  };
}

/**
 * Aggregates raw `lead_reveals` rows into per-kitchen weekly attribution metrics.
 */
function aggregateWeeklyLeads(
  reveals: ReadonlyArray<{
    readonly target_id: string;
    readonly user_id: string;
    readonly area_slug: string | null;
    readonly converted_to_order: boolean;
  }>,
  kitchenById: ReadonlyMap<string, { readonly name: string; readonly slug: string }>
): WeeklyKitchenLeadRow[] {
  const buckets = new Map<
    string,
    {
      totalReveals: number;
      buyers: Set<string>;
      convertedOrders: number;
      areaCounts: Map<string, number>;
    }
  >();

  for (const row of reveals) {
    let bucket = buckets.get(row.target_id);
    if (!bucket) {
      bucket = {
        totalReveals: 0,
        buyers: new Set<string>(),
        convertedOrders: 0,
        areaCounts: new Map<string, number>(),
      };
      buckets.set(row.target_id, bucket);
    }

    bucket.totalReveals += 1;
    bucket.buyers.add(row.user_id);
    if (row.converted_to_order) {
      bucket.convertedOrders += 1;
    }
    if (row.area_slug) {
      bucket.areaCounts.set(
        row.area_slug,
        (bucket.areaCounts.get(row.area_slug) ?? 0) + 1
      );
    }
  }

  const rows: WeeklyKitchenLeadRow[] = [];
  for (const [kitchenId, bucket] of buckets.entries()) {
    const kitchenMeta = kitchenById.get(kitchenId);
    const topAreas = [...bucket.areaCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([slug]) => slug);

    rows.push({
      kitchenId,
      kitchenName: kitchenMeta?.name ?? "Unknown Kitchen",
      kitchenSlug: kitchenMeta?.slug ?? "unknown",
      totalReveals: bucket.totalReveals,
      uniqueBuyers: bucket.buyers.size,
      convertedOrders: bucket.convertedOrders,
      topAreas,
    });
  }

  return rows.sort((a, b) => b.totalReveals - a.totalReveals);
}

/**
 * Computes `COUNT(DISTINCT user_id)` per `payout_number` to detect Bangladesh multi-SIM
 * payout collusion (`docs/06-SECURITY-ANTIFRAUD.md` §3.2 #4).
 */
function buildSharedPayoutCountMap(
  rows: ReadonlyArray<{ readonly user_id: string; readonly payout_number: string | null }>
): Map<string, number> {
  const usersByPayoutNumber = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!row.payout_number) continue;
    let userSet = usersByPayoutNumber.get(row.payout_number);
    if (!userSet) {
      userSet = new Set<string>();
      usersByPayoutNumber.set(row.payout_number, userSet);
    }
    userSet.add(row.user_id);
  }

  const countMap = new Map<string, number>();
  for (const [payoutNumber, userSet] of usersByPayoutNumber.entries()) {
    countMap.set(payoutNumber, userSet.size);
  }
  return countMap;
}

/**
 * Loads the complete Admin Operations Dashboard payload strictly server-side:
 * - Kitchens sorted with `complaint_count >= 2` highlighted prominently
 * - Pending photo reviews with 60-second signed receipt URLs (`private-uploads`)
 * - Processing `৳100+` withdrawal requests with shared `payout_number` fraud counts
 * - 7-day WhatsApp lead summary per kitchen
 * - Published Co-Op Meta Ad pool cycles and recent `admin_audit_logs`
 *
 * Caller MUST verify `requireAdminSession()` BEFORE invoking this function.
 *
 * @returns Full `AdminDashboardData` payload or `503`/`500` error result.
 */
export async function getAdminDashboardData(): Promise<
  AdminServiceResult<AdminDashboardData>
> {
  const generatedAt = new Date().toISOString();
  const sevenDaysAgoIso = new Date(
    Date.now() - 7 * 24 * 60 * 60 * 1000
  ).toISOString();

  if (isOfflineAdminModeAllowed()) {
    const adminStore = getOfflineAdminStore();
    syncOfflineKitchenDrafts(adminStore);
    const rwStore = getOfflineReviewsWalletStore();

    const kitchens = sortAdminKitchens(
      adminStore.kitchens.map((k) =>
        mapKitchenRowToAdminItem(k, adminStore.kitchenContacts.get(k.id))
      )
    );

    const kitchenMetaMap = new Map(
      adminStore.kitchens.map((k) => [k.id, { name: k.name, slug: k.slug }])
    );

    const pendingReviews: AdminPendingReviewItem[] = rwStore.reviews
      .filter((r) => r.status === "pending")
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .map((r) => {
        const meta = kitchenMetaMap.get(r.kitchen_id);
        return {
          id: r.id,
          userId: r.user_id,
          reviewerName: adminStore.userNamesById.get(r.user_id) ?? "Verified Buyer",
          kitchenId: r.kitchen_id,
          kitchenName: meta?.name ?? "Unknown Kitchen",
          kitchenSlug: meta?.slug ?? null,
          demoCode: r.demo_code,
          ratingOverall: r.rating_overall,
          ratingTaste: r.rating_taste,
          ratingHygiene: r.rating_hygiene,
          ratingPortion: r.rating_portion,
          ratingDelivery: r.rating_delivery,
          comment: r.comment,
          mealPhotoUrl: r.meal_photo_url,
          // In offline mode, mirror 60s signed URL semantics without exposing raw bucket paths publicly.
          receiptSignedUrl: r.receipt_path
            ? `/api/admin/offline-receipt-preview?expiresIn=${RECEIPT_SIGNED_URL_TTL_SECONDS}`
            : null,
          hasReceipt: Boolean(r.receipt_path),
          hygieneFlag: r.hygiene_flag,
          rewardEligible: r.reward_eligible,
          createdAt: r.created_at,
        };
      });

    const sharedPayoutCounts = buildSharedPayoutCountMap(rwStore.walletLedger);
    const processingWithdrawals: AdminWithdrawalItem[] = rwStore.walletLedger
      .filter(
        (entry) =>
          entry.entry_type === "withdrawal_request" &&
          entry.status === "processing"
      )
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
      .map((entry) => {
        const sharedCount = entry.payout_number
          ? (sharedPayoutCounts.get(entry.payout_number) ?? 1)
          : 0;
        return {
          id: entry.id,
          userId: entry.user_id,
          userName: adminStore.userNamesById.get(entry.user_id) ?? "Verified Buyer",
          amountBdt: Math.abs(entry.amount_bdt),
          payoutMethod: entry.payout_method,
          payoutNumber: entry.payout_number,
          sharedAccountCount: sharedCount,
          isSharedPayoutFlagged: sharedCount > 1,
          createdAt: entry.created_at,
        };
      });

    const recentReveals = adminStore.leadReveals.filter(
      (r) => r.target_type === "kitchen" && r.revealed_at >= sevenDaysAgoIso
    );
    const weeklyLeads = aggregateWeeklyLeads(recentReveals, kitchenMetaMap);

    const adPoolCycles = [...adminStore.adPoolCycles]
      .sort((a, b) => b.week_start.localeCompare(a.week_start))
      .slice(0, 20)
      .map(mapAdPoolCycleRow);

    const recentAuditLogs: AdminAuditLogItem[] = [...adminStore.auditLogs]
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .slice(0, 25)
      .map((log) => ({
        id: log.id,
        adminId: log.admin_id,
        adminName: adminStore.userNamesById.get(log.admin_id) ?? "Admin",
        action: log.action,
        targetType: log.target_type,
        targetId: log.target_id,
        metadata: log.metadata,
        createdAt: log.created_at,
      }));

    return {
      ok: true,
      data: {
        kitchens,
        pendingReviews,
        processingWithdrawals,
        weeklyLeads,
        adPoolCycles,
        recentAuditLogs,
        summary: {
          pendingReviewsCount: pendingReviews.length,
          processingPayoutsCount: processingWithdrawals.length,
          flaggedPayoutsCount: processingWithdrawals.filter(
            (w) => w.isSharedPayoutFlagged
          ).length,
          flaggedKitchensCount: kitchens.filter((k) => k.complaintAlert).length,
          activeKitchensCount: kitchens.filter((k) => k.isActive).length,
          weeklyLeadsCount: recentReveals.length,
        },
        generatedAt,
      },
    };
  }

  if (!hasAdminSupabaseEnv()) {
    return serviceUnavailableResult();
  }

  try {
    const supabase = createSupabaseAdminClient();

    // Parallelize independent read queries to eliminate dashboard load waterfalls.
    const [
      kitchensRes,
      contactsRes,
      pendingReviewsRes,
      withdrawalsRes,
      leadsRes,
      adPoolRes,
      auditLogsRes,
    ] = await Promise.all([
      supabase
        .from("kitchens")
        .select("*")
        .order("complaint_count", { ascending: false })
        .order("created_at", { ascending: false }),
      supabase.from("kitchen_contacts").select("*"),
      supabase
        .from("reviews")
        .select("*")
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("wallet_ledger")
        .select("*")
        .eq("entry_type", "withdrawal_request")
        .eq("status", "processing")
        .order("created_at", { ascending: true })
        .limit(100),
      supabase
        .from("lead_reveals")
        .select("target_id, user_id, area_slug, converted_to_order")
        .eq("target_type", "kitchen")
        .gte("revealed_at", sevenDaysAgoIso),
      supabase
        .from("ad_pool_cycles")
        .select("*")
        .order("week_start", { ascending: false })
        .limit(20),
      supabase
        .from("admin_audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(25),
    ]);

    if (kitchensRes.error) {
      throw new Error(`Kitchens query failed: ${kitchensRes.error.message}`);
    }

    const kitchenRows = kitchensRes.data ?? [];
    const contactByKitchenId = new Map<string, Tables<"kitchen_contacts">>(
      (contactsRes.data ?? []).map((c) => [c.kitchen_id, c])
    );

    const kitchens = sortAdminKitchens(
      kitchenRows.map((k) =>
        mapKitchenRowToAdminItem(k, contactByKitchenId.get(k.id))
      )
    );

    const kitchenMetaMap = new Map(
      kitchenRows.map((k) => [k.id, { name: k.name, slug: k.slug }])
    );

    const pendingReviewRows = pendingReviewsRes.data ?? [];
    const withdrawalRows = withdrawalsRes.data ?? [];
    const auditLogRows = auditLogsRes.data ?? [];

    // Batch-fetch referenced users and shared payout numbers in parallel (zero N+1 queries).
    const referencedUserIds = Array.from(
      new Set<string>([
        ...pendingReviewRows.map((r) => r.user_id),
        ...withdrawalRows.map((w) => w.user_id),
        ...auditLogRows.map((a) => a.admin_id),
      ])
    );

    const payoutNumbers = Array.from(
      new Set<string>(
        withdrawalRows
          .map((w) => w.payout_number)
          .filter((num): num is string => Boolean(num))
      )
    );

    const [usersRes, payoutFraudRes, signedReceiptEntries] = await Promise.all([
      referencedUserIds.length > 0
        ? supabase
            .from("users")
            .select("id, display_name")
            .in("id", referencedUserIds)
        : Promise.resolve({ data: [], error: null }),
      payoutNumbers.length > 0
        ? supabase
            .from("wallet_ledger")
            .select("user_id, payout_number")
            .in("payout_number", payoutNumbers)
        : Promise.resolve({ data: [], error: null }),
      // Generate strictly 60-second signed URLs server-side for `private-uploads` receipts.
      Promise.all(
        pendingReviewRows.map(async (review): Promise<[string, string | null]> => {
          if (!review.receipt_path) {
            return [review.id, null];
          }
          const { data: signed, error: signError } = await supabase.storage
            .from(PRIVATE_UPLOADS_BUCKET)
            .createSignedUrl(review.receipt_path, RECEIPT_SIGNED_URL_TTL_SECONDS);
          if (signError || !signed?.signedUrl) {
            console.warn(
              `[admin/service] Failed to sign private receipt for review ${review.id}: ${signError?.message ?? "empty URL"}`
            );
            return [review.id, null];
          }
          return [review.id, signed.signedUrl];
        })
      ),
    ]);

    const userNameMap = new Map<string, string>(
      (usersRes.data ?? []).map((u) => [u.id, u.display_name])
    );
    const signedUrlByReviewId = new Map<string, string | null>(
      signedReceiptEntries
    );
    const sharedPayoutCounts = buildSharedPayoutCountMap(
      payoutFraudRes.data ?? []
    );

    const pendingReviews: AdminPendingReviewItem[] = pendingReviewRows.map((r) => {
      const meta = kitchenMetaMap.get(r.kitchen_id);
      return {
        id: r.id,
        userId: r.user_id,
        reviewerName: userNameMap.get(r.user_id) ?? "Verified Buyer",
        kitchenId: r.kitchen_id,
        kitchenName: meta?.name ?? "Unknown Kitchen",
        kitchenSlug: meta?.slug ?? null,
        demoCode: r.demo_code,
        ratingOverall: r.rating_overall,
        ratingTaste: r.rating_taste,
        ratingHygiene: r.rating_hygiene,
        ratingPortion: r.rating_portion,
        ratingDelivery: r.rating_delivery,
        comment: r.comment,
        mealPhotoUrl: r.meal_photo_url,
        receiptSignedUrl: signedUrlByReviewId.get(r.id) ?? null,
        hasReceipt: Boolean(r.receipt_path),
        hygieneFlag: r.hygiene_flag,
        rewardEligible: r.reward_eligible,
        createdAt: r.created_at,
      };
    });

    const processingWithdrawals: AdminWithdrawalItem[] = withdrawalRows.map(
      (entry) => {
        const sharedCount = entry.payout_number
          ? (sharedPayoutCounts.get(entry.payout_number) ?? 1)
          : 0;
        return {
          id: entry.id,
          userId: entry.user_id,
          userName: userNameMap.get(entry.user_id) ?? "Verified Buyer",
          amountBdt: Math.abs(entry.amount_bdt),
          payoutMethod: entry.payout_method,
          payoutNumber: entry.payout_number,
          sharedAccountCount: sharedCount,
          isSharedPayoutFlagged: sharedCount > 1,
          createdAt: entry.created_at,
        };
      }
    );

    const recentReveals = leadsRes.data ?? [];
    const weeklyLeads = aggregateWeeklyLeads(recentReveals, kitchenMetaMap);
    const adPoolCycles = (adPoolRes.data ?? []).map(mapAdPoolCycleRow);

    const recentAuditLogs: AdminAuditLogItem[] = auditLogRows.map((log) => ({
      id: log.id,
      adminId: log.admin_id,
      adminName: userNameMap.get(log.admin_id) ?? "Admin",
      action: log.action,
      targetType: log.target_type,
      targetId: log.target_id,
      metadata: log.metadata,
      createdAt: log.created_at,
    }));

    return {
      ok: true,
      data: {
        kitchens,
        pendingReviews,
        processingWithdrawals,
        weeklyLeads,
        adPoolCycles,
        recentAuditLogs,
        summary: {
          pendingReviewsCount: pendingReviews.length,
          processingPayoutsCount: processingWithdrawals.length,
          flaggedPayoutsCount: processingWithdrawals.filter(
            (w) => w.isSharedPayoutFlagged
          ).length,
          flaggedKitchensCount: kitchens.filter((k) => k.complaintAlert).length,
          activeKitchensCount: kitchens.filter((k) => k.isActive).length,
          weeklyLeadsCount: recentReveals.length,
        },
        generatedAt,
      },
    };
  } catch (error) {
    console.error("[admin/service] Failed to load dashboard data:", error);
    return {
      ok: false,
      status: 500,
      error: {
        code: "DATABASE_ERROR",
        message: "Could not load admin dashboard data.",
      },
    };
  }
}

/**
 * Atomically approves or rejects a pending meal review via `moderate_review_atomic` RPC
 * (promoting pending `+৳10` HealthyWallet credits to `available` or reversing them + writing
 * `admin_audit_logs`), then revalidates public kitchen ISR caches.
 *
 * @param adminId - DB-verified administrator UUID.
 * @param reviewId - Target `public.reviews.id` UUID.
 * @param input - Validated `{ decision: 'approve' | 'reject', reason? }`.
 * @returns Moderated review summary or structured HTTP error (`403`/`404`/`409`/`500`).
 */
export async function moderateReview(
  adminId: string,
  reviewId: string,
  input: ModerateReviewInput
): Promise<
  AdminServiceResult<{
    readonly reviewId: string;
    readonly status: "approved" | "rejected";
  }>
> {
  if (isOfflineAdminModeAllowed()) {
    const rwStore = getOfflineReviewsWalletStore();
    const adminStore = getOfflineAdminStore();
    const review = rwStore.reviews.find((r) => r.id === reviewId);

    if (!review) {
      return {
        ok: false,
        status: 404,
        error: { code: "REVIEW_NOT_FOUND", message: "Review not found." },
      };
    }

    if (review.status !== "pending") {
      return {
        ok: false,
        status: 409,
        error: {
          code: "ALREADY_MODERATED",
          message: "This review has already been moderated.",
        },
      };
    }

    const nowIso = new Date().toISOString();
    const newStatus = input.decision === "approve" ? "approved" : "rejected";
    const newLedgerStatus =
      input.decision === "approve" ? "available" : "reversed";

    review.status = newStatus;
    review.moderation_note = input.reason ?? null;
    review.moderated_at = nowIso;

    // Mirror `moderate_review_atomic` wallet ledger promotion/reversal.
    for (const entry of rwStore.walletLedger) {
      if (
        entry.reference_id === reviewId &&
        entry.entry_type === "review_reward" &&
        entry.status === "pending"
      ) {
        entry.status = newLedgerStatus;
        entry.updated_at = nowIso;
      }
    }

    // Mirror `trg_reviews_recalc_kitchen_stats` trigger on offline kitchen metrics.
    const kitchen = adminStore.kitchens.find((k) => k.id === review.kitchen_id);
    if (kitchen) {
      const approved = rwStore.reviews.filter(
        (r) => r.kitchen_id === kitchen.id && r.status === "approved"
      );
      kitchen.review_count = approved.length;
      kitchen.avg_rating =
        approved.length > 0
          ? Math.round(
              (approved.reduce((sum, r) => sum + r.rating_overall, 0) /
                approved.length) *
                100
            ) / 100
          : 0;
      kitchen.complaint_count = approved.filter(
        (r) => r.rating_overall <= 2 || r.hygiene_flag
      ).length;
      kitchen.updated_at = nowIso;
    }

    adminStore.auditLogs.push({
      id: randomUUID(),
      admin_id: adminId,
      action: input.decision === "approve" ? "review_approved" : "review_rejected",
      target_type: "review",
      target_id: reviewId,
      metadata: { reason: input.reason ?? null },
      created_at: nowIso,
    });

    revalidateKitchenCatalogCaches(kitchen?.slug ?? null);

    return {
      ok: true,
      data: { reviewId, status: newStatus },
    };
  }

  if (!hasAdminSupabaseEnv()) {
    return serviceUnavailableResult();
  }

  try {
    const supabase = createSupabaseAdminClient();

    const { data: rawRpcData, error: rpcError } = await supabase.rpc(
      "moderate_review_atomic",
      {
        p_admin_id: adminId,
        p_review_id: reviewId,
        p_decision: input.decision,
        p_reason: input.reason ?? null,
      }
    );

    if (rpcError || !rawRpcData) {
      console.error("[admin/service] moderate_review_atomic failed:", rpcError);
      return {
        ok: false,
        status: 500,
        error: {
          code: "DATABASE_ERROR",
          message: "Could not moderate review right now.",
        },
      };
    }

    const rpcResult = rawRpcData as ModerateReviewRpcResult;
    if (!rpcResult.ok) {
      if (rpcResult.error === "FORBIDDEN") {
        return {
          ok: false,
          status: 403,
          error: {
            code: "FORBIDDEN",
            message: "Admin privileges are required to moderate reviews.",
          },
        };
      }
      if (rpcResult.error === "REVIEW_NOT_FOUND") {
        return {
          ok: false,
          status: 404,
          error: { code: "REVIEW_NOT_FOUND", message: "Review not found." },
        };
      }
      if (rpcResult.error === "ALREADY_MODERATED") {
        return {
          ok: false,
          status: 409,
          error: {
            code: "ALREADY_MODERATED",
            message: "This review has already been moderated.",
          },
        };
      }
      return {
        ok: false,
        status: 400,
        error: {
          code: "INVALID_DECISION",
          message: "Invalid moderation decision.",
        },
      };
    }

    // Best-effort lookup of kitchen slug for targeted `/kitchen/[slug]` tag invalidation.
    let kitchenSlug: string | null = null;
    const { data: reviewMeta } = await supabase
      .from("reviews")
      .select("kitchen_id")
      .eq("id", reviewId)
      .maybeSingle();

    if (reviewMeta?.kitchen_id) {
      const { data: kitchenMeta } = await supabase
        .from("kitchens")
        .select("slug")
        .eq("id", reviewMeta.kitchen_id)
        .maybeSingle();
      kitchenSlug = kitchenMeta?.slug ?? null;
    }

    revalidateKitchenCatalogCaches(kitchenSlug);

    return {
      ok: true,
      data: {
        reviewId: rpcResult.review_id,
        status: rpcResult.status,
      },
    };
  } catch (error) {
    console.error("[admin/service] Unexpected review moderation error:", error);
    return {
      ok: false,
      status: 500,
      error: {
        code: "DATABASE_ERROR",
        message: "Could not moderate review right now.",
      },
    };
  }
}

/**
 * Marks a `processing` bKash/Nagad `withdrawal_request` ledger row as `completed`
 * with the recorded `provider_txn_id` and writes an immutable `admin_audit_logs` record.
 *
 * Why update ONLY `status` and `provider_txn_id`: `trg_wallet_ledger_immutable`
 * strictly forbids modifying any financial or identity column on `wallet_ledger` and
 * enforces valid `processing -> completed` transitions.
 *
 * @param adminId - DB-verified administrator UUID.
 * @param ledgerId - Target `public.wallet_ledger.id` UUID.
 * @param providerTxnId - Verified bKash/Nagad transaction ID (`>= 4` chars).
 * @returns Paid withdrawal confirmation or structured HTTP error (`400`/`404`/`409`/`500`).
 */
export async function markWithdrawalPaid(
  adminId: string,
  ledgerId: string,
  providerTxnId: string
): Promise<
  AdminServiceResult<{
    readonly ledgerId: string;
    readonly status: "completed";
    readonly providerTxnId: string;
  }>
> {
  const cleanTxnId = providerTxnId.trim();

  if (isOfflineAdminModeAllowed()) {
    const rwStore = getOfflineReviewsWalletStore();
    const adminStore = getOfflineAdminStore();
    const entry = rwStore.walletLedger.find((row) => row.id === ledgerId);

    if (!entry) {
      return {
        ok: false,
        status: 404,
        error: {
          code: "WITHDRAWAL_NOT_FOUND",
          message: "Withdrawal request not found.",
        },
      };
    }

    if (entry.entry_type !== "withdrawal_request") {
      return {
        ok: false,
        status: 400,
        error: {
          code: "INVALID_LEDGER_ENTRY",
          message: "Only withdrawal request ledger rows can be marked paid.",
        },
      };
    }

    if (entry.status !== "processing") {
      return {
        ok: false,
        status: 409,
        error: {
          code: "ALREADY_PROCESSED",
          message: `Withdrawal is already in '${entry.status}' state.`,
        },
      };
    }

    const nowIso = new Date().toISOString();
    entry.status = "completed";
    entry.provider_txn_id = cleanTxnId;
    entry.updated_at = nowIso;

    adminStore.auditLogs.push({
      id: randomUUID(),
      admin_id: adminId,
      action: "payout_paid",
      target_type: "wallet_ledger",
      target_id: ledgerId,
      metadata: {
        provider_txn_id: cleanTxnId,
        amount_bdt: Math.abs(entry.amount_bdt),
        payout_method: entry.payout_method,
      },
      created_at: nowIso,
    });

    return {
      ok: true,
      data: {
        ledgerId,
        status: "completed",
        providerTxnId: cleanTxnId,
      },
    };
  }

  if (!hasAdminSupabaseEnv()) {
    return serviceUnavailableResult();
  }

  try {
    const supabase = createSupabaseAdminClient();

    const { data: existing, error: lookupError } = await supabase
      .from("wallet_ledger")
      .select("id, entry_type, status, amount_bdt, payout_method")
      .eq("id", ledgerId)
      .maybeSingle();

    if (lookupError) {
      throw new Error(`Withdrawal lookup failed: ${lookupError.message}`);
    }

    if (!existing) {
      return {
        ok: false,
        status: 404,
        error: {
          code: "WITHDRAWAL_NOT_FOUND",
          message: "Withdrawal request not found.",
        },
      };
    }

    if (existing.entry_type !== "withdrawal_request") {
      return {
        ok: false,
        status: 400,
        error: {
          code: "INVALID_LEDGER_ENTRY",
          message: "Only withdrawal request ledger rows can be marked paid.",
        },
      };
    }

    if (existing.status !== "processing") {
      return {
        ok: false,
        status: 409,
        error: {
          code: "ALREADY_PROCESSED",
          message: `Withdrawal is already in '${existing.status}' state.`,
        },
      };
    }

    // Conditional `.eq("status", "processing")` guards against concurrent admin double-clicks.
    const { data: updated, error: updateError } = await supabase
      .from("wallet_ledger")
      .update({
        status: "completed",
        provider_txn_id: cleanTxnId,
      })
      .eq("id", ledgerId)
      .eq("entry_type", "withdrawal_request")
      .eq("status", "processing")
      .select("id, status, provider_txn_id")
      .maybeSingle();

    if (updateError) {
      throw new Error(`Withdrawal update failed: ${updateError.message}`);
    }

    if (!updated) {
      return {
        ok: false,
        status: 409,
        error: {
          code: "ALREADY_PROCESSED",
          message: "Withdrawal was already updated by another admin request.",
        },
      };
    }

    const { error: auditError } = await supabase
      .from("admin_audit_logs")
      .insert({
        admin_id: adminId,
        action: "payout_paid",
        target_type: "wallet_ledger",
        target_id: ledgerId,
        metadata: {
          provider_txn_id: cleanTxnId,
          amount_bdt: Math.abs(existing.amount_bdt),
          payout_method: existing.payout_method,
        },
      });

    if (auditError) {
      console.error("[admin/service] Failed to write payout_paid audit log:", auditError);
    }

    return {
      ok: true,
      data: {
        ledgerId: updated.id,
        status: "completed",
        providerTxnId: updated.provider_txn_id ?? cleanTxnId,
      },
    };
  } catch (error) {
    console.error("[admin/service] Failed to mark withdrawal paid:", error);
    return {
      ok: false,
      status: 500,
      error: {
        code: "DATABASE_ERROR",
        message: "Could not mark withdrawal as paid right now.",
      },
    };
  }
}

/**
 * Lists all kitchens (active, paused, and pending drafts) along with locked contacts
 * and complaint alerts for `/api/admin/kitchens` (`GET`).
 *
 * @returns Sorted array of `AdminKitchenItem` records.
 */
export async function listAdminKitchens(): Promise<
  AdminServiceResult<readonly AdminKitchenItem[]>
> {
  if (isOfflineAdminModeAllowed()) {
    const adminStore = getOfflineAdminStore();
    syncOfflineKitchenDrafts(adminStore);
    const items = sortAdminKitchens(
      adminStore.kitchens.map((k) =>
        mapKitchenRowToAdminItem(k, adminStore.kitchenContacts.get(k.id))
      )
    );
    return { ok: true, data: items };
  }

  if (!hasAdminSupabaseEnv()) {
    return serviceUnavailableResult();
  }

  try {
    const supabase = createSupabaseAdminClient();
    const [kitchensRes, contactsRes] = await Promise.all([
      supabase
        .from("kitchens")
        .select("*")
        .order("complaint_count", { ascending: false })
        .order("created_at", { ascending: false }),
      supabase.from("kitchen_contacts").select("*"),
    ]);

    if (kitchensRes.error) {
      throw new Error(`Kitchen list failed: ${kitchensRes.error.message}`);
    }

    const contactMap = new Map<string, Tables<"kitchen_contacts">>(
      (contactsRes.data ?? []).map((c) => [c.kitchen_id, c])
    );

    const items = sortAdminKitchens(
      (kitchensRes.data ?? []).map((k) =>
        mapKitchenRowToAdminItem(k, contactMap.get(k.id))
      )
    );

    return { ok: true, data: items };
  } catch (error) {
    console.error("[admin/service] Failed to list admin kitchens:", error);
    return {
      ok: false,
      status: 500,
      error: {
        code: "DATABASE_ERROR",
        message: "Could not load kitchens list.",
      },
    };
  }
}

/**
 * Creates a new kitchen catalog entry (and optional locked `kitchen_contacts` row),
 * writes `admin_audit_logs` (`kitchen_created`), and revalidates public ISR caches.
 *
 * @param adminId - DB-verified administrator UUID.
 * @param input - Zod-validated kitchen creation payload.
 * @returns Newly created `AdminKitchenItem` or structured HTTP error.
 */
export async function createAdminKitchen(
  adminId: string,
  input: AdminCreateKitchenInput
): Promise<AdminServiceResult<AdminKitchenItem>> {
  const nowIso = new Date().toISOString();
  const slug =
    input.slug ??
    buildKitchenDraftSlug(input.name, randomBytes(3).toString("hex"));
  const heroImageUrl = input.heroImageUrl ?? DEFAULT_HERO_IMAGE_URL;
  const demoPrice = input.demoPrice ?? null;
  const demoOfferText =
    input.demoOfferText !== undefined
      ? input.demoOfferText
      : demoPrice !== null
        ? `First Demo: ৳${demoPrice}`
        : null;

  if (isOfflineAdminModeAllowed()) {
    const adminStore = getOfflineAdminStore();
    syncOfflineKitchenDrafts(adminStore);

    if (adminStore.kitchens.some((k) => k.slug === slug)) {
      return {
        ok: false,
        status: 409,
        error: {
          code: "SLUG_CONFLICT",
          message: "A kitchen with this slug already exists.",
        },
      };
    }

    const kitchenId = randomUUID();
    const row: Tables<"kitchens"> = {
      id: kitchenId,
      slug,
      name: input.name,
      tagline: input.tagline,
      description: input.description,
      hero_image_url: heroImageUrl,
      area_slugs: [...input.areaSlugs],
      min_meal_price: input.minMealPrice,
      demo_price: demoPrice,
      demo_offer_text: demoOfferText,
      diet_tags: [...input.dietTags],
      delivery_slots: [...input.deliverySlots],
      verification_tier: input.verificationTier,
      agreement_signed_at: nowIso,
      avg_rating: 0,
      review_count: 0,
      complaint_count: 0,
      is_active: input.isActive,
      created_at: nowIso,
      updated_at: nowIso,
    };

    adminStore.kitchens.push(row);

    let contactRow: Tables<"kitchen_contacts"> | undefined;
    if (input.whatsappNumber) {
      contactRow = {
        kitchen_id: kitchenId,
        whatsapp_number: input.whatsappNumber,
        fb_page_url: input.fbPageUrl ?? null,
        instagram_url: input.instagramUrl ?? null,
        order_instructions:
          input.orderInstructions ?? DEFAULT_ORDER_INSTRUCTIONS,
        updated_at: nowIso,
      };
      adminStore.kitchenContacts.set(kitchenId, contactRow);
    }

    adminStore.auditLogs.push({
      id: randomUUID(),
      admin_id: adminId,
      action: "kitchen_created",
      target_type: "kitchen",
      target_id: kitchenId,
      metadata: {
        slug,
        name: input.name,
        is_active: input.isActive,
        verification_tier: input.verificationTier,
      },
      created_at: nowIso,
    });

    revalidateKitchenCatalogCaches(slug);

    return {
      ok: true,
      data: mapKitchenRowToAdminItem(row, contactRow),
    };
  }

  if (!hasAdminSupabaseEnv()) {
    return serviceUnavailableResult();
  }

  try {
    const supabase = createSupabaseAdminClient();

    const { data: insertedKitchen, error: insertError } = await supabase
      .from("kitchens")
      .insert({
        slug,
        name: input.name,
        tagline: input.tagline,
        description: input.description,
        hero_image_url: heroImageUrl,
        area_slugs: [...input.areaSlugs],
        min_meal_price: input.minMealPrice,
        demo_price: demoPrice,
        demo_offer_text: demoOfferText,
        diet_tags: [...input.dietTags],
        delivery_slots: [...input.deliverySlots],
        verification_tier: input.verificationTier,
        agreement_signed_at: nowIso,
        is_active: input.isActive,
      })
      .select("*")
      .single();

    if (insertError || !insertedKitchen) {
      if (insertError?.code === "23505") {
        return {
          ok: false,
          status: 409,
          error: {
            code: "SLUG_CONFLICT",
            message: "A kitchen with this slug already exists.",
          },
        };
      }
      throw new Error(
        `Kitchen insert failed: ${insertError?.message ?? "unknown error"}`
      );
    }

    let insertedContact: Tables<"kitchen_contacts"> | undefined;
    if (input.whatsappNumber) {
      const { data: contactData, error: contactError } = await supabase
        .from("kitchen_contacts")
        .insert({
          kitchen_id: insertedKitchen.id,
          whatsapp_number: input.whatsappNumber,
          fb_page_url: input.fbPageUrl ?? null,
          instagram_url: input.instagramUrl ?? null,
          order_instructions:
            input.orderInstructions ?? DEFAULT_ORDER_INSTRUCTIONS,
        })
        .select("*")
        .single();

      if (contactError) {
        // Roll back kitchen row so we never leave an orphaned record with failed contact save.
        await supabase.from("kitchens").delete().eq("id", insertedKitchen.id);
        throw new Error(`Kitchen contact insert failed: ${contactError.message}`);
      }
      insertedContact = contactData ?? undefined;
    }

    const { error: auditError } = await supabase
      .from("admin_audit_logs")
      .insert({
        admin_id: adminId,
        action: "kitchen_created",
        target_type: "kitchen",
        target_id: insertedKitchen.id,
        metadata: {
          slug: insertedKitchen.slug,
          name: insertedKitchen.name,
          is_active: insertedKitchen.is_active,
          verification_tier: insertedKitchen.verification_tier,
        },
      });

    if (auditError) {
      console.error("[admin/service] Failed to write kitchen_created audit log:", auditError);
    }

    revalidateKitchenCatalogCaches(insertedKitchen.slug);

    return {
      ok: true,
      data: mapKitchenRowToAdminItem(insertedKitchen, insertedContact),
    };
  } catch (error) {
    console.error("[admin/service] Failed to create admin kitchen:", error);
    return {
      ok: false,
      status: 500,
      error: {
        code: "DATABASE_ERROR",
        message: "Could not create kitchen right now.",
      },
    };
  }
}

/**
 * Updates kitchen fields, toggles `is_active` (pause/delist/publish), updates locked
 * `kitchen_contacts` when provided, records `admin_audit_logs` (`kitchen_toggled`),
 * and revalidates public ISR caches (`revalidateTag("kitchens", "max")`).
 *
 * @param adminId - DB-verified administrator UUID.
 * @param kitchenId - Target `public.kitchens.id` UUID.
 * @param input - Partial Zod-validated update payload.
 * @returns Updated `AdminKitchenItem` or structured HTTP error (`404`/`400`/`500`).
 */
export async function updateAdminKitchen(
  adminId: string,
  kitchenId: string,
  input: AdminUpdateKitchenInput
): Promise<AdminServiceResult<AdminKitchenItem>> {
  const nowIso = new Date().toISOString();

  if (isOfflineAdminModeAllowed()) {
    const adminStore = getOfflineAdminStore();
    syncOfflineKitchenDrafts(adminStore);
    const kitchen = adminStore.kitchens.find((k) => k.id === kitchenId);

    if (!kitchen) {
      return {
        ok: false,
        status: 404,
        error: { code: "KITCHEN_NOT_FOUND", message: "Kitchen not found." },
      };
    }

    const previousIsActive = kitchen.is_active;

    if (input.name !== undefined) kitchen.name = input.name;
    if (input.tagline !== undefined) kitchen.tagline = input.tagline;
    if (input.description !== undefined) kitchen.description = input.description;
    if (input.heroImageUrl !== undefined) kitchen.hero_image_url = input.heroImageUrl;
    if (input.areaSlugs !== undefined) kitchen.area_slugs = [...input.areaSlugs];
    if (input.minMealPrice !== undefined) kitchen.min_meal_price = input.minMealPrice;
    if (input.demoPrice !== undefined) kitchen.demo_price = input.demoPrice;
    if (input.demoOfferText !== undefined) kitchen.demo_offer_text = input.demoOfferText;
    if (input.dietTags !== undefined) kitchen.diet_tags = [...input.dietTags];
    if (input.deliverySlots !== undefined) kitchen.delivery_slots = [...input.deliverySlots];
    if (input.verificationTier !== undefined) kitchen.verification_tier = input.verificationTier;
    if (input.isActive !== undefined) kitchen.is_active = input.isActive;
    kitchen.updated_at = nowIso;

    let contact = adminStore.kitchenContacts.get(kitchenId);
    const hasContactChange =
      input.whatsappNumber !== undefined ||
      input.fbPageUrl !== undefined ||
      input.instagramUrl !== undefined ||
      input.orderInstructions !== undefined;

    if (hasContactChange) {
      const nextWhatsapp = input.whatsappNumber ?? contact?.whatsapp_number;
      if (!nextWhatsapp) {
        return {
          ok: false,
          status: 400,
          error: {
            code: "CONTACT_WHATSAPP_REQUIRED",
            message: "Provide a valid WhatsApp number when creating kitchen contact details.",
          },
        };
      }
      contact = {
        kitchen_id: kitchenId,
        whatsapp_number: nextWhatsapp,
        fb_page_url:
          input.fbPageUrl !== undefined
            ? input.fbPageUrl
            : (contact?.fb_page_url ?? null),
        instagram_url:
          input.instagramUrl !== undefined
            ? input.instagramUrl
            : (contact?.instagram_url ?? null),
        order_instructions:
          input.orderInstructions !== undefined
            ? input.orderInstructions
            : (contact?.order_instructions ?? DEFAULT_ORDER_INSTRUCTIONS),
        updated_at: nowIso,
      };
      adminStore.kitchenContacts.set(kitchenId, contact);
    }

    adminStore.auditLogs.push({
      id: randomUUID(),
      admin_id: adminId,
      action: "kitchen_toggled",
      target_type: "kitchen",
      target_id: kitchenId,
      metadata: {
        previous_is_active: previousIsActive,
        is_active: kitchen.is_active,
        verification_tier: kitchen.verification_tier,
        updated_fields: Object.keys(input),
      },
      created_at: nowIso,
    });

    revalidateKitchenCatalogCaches(kitchen.slug);

    return {
      ok: true,
      data: mapKitchenRowToAdminItem(kitchen, contact),
    };
  }

  if (!hasAdminSupabaseEnv()) {
    return serviceUnavailableResult();
  }

  try {
    const supabase = createSupabaseAdminClient();

    const { data: existing, error: lookupError } = await supabase
      .from("kitchens")
      .select("*")
      .eq("id", kitchenId)
      .maybeSingle();

    if (lookupError) {
      throw new Error(`Kitchen lookup failed: ${lookupError.message}`);
    }

    if (!existing) {
      return {
        ok: false,
        status: 404,
        error: { code: "KITCHEN_NOT_FOUND", message: "Kitchen not found." },
      };
    }

    const kitchenPatch: Partial<Tables<"kitchens">> = {
      updated_at: nowIso,
    };

    if (input.name !== undefined) kitchenPatch.name = input.name;
    if (input.tagline !== undefined) kitchenPatch.tagline = input.tagline;
    if (input.description !== undefined) kitchenPatch.description = input.description;
    if (input.heroImageUrl !== undefined) kitchenPatch.hero_image_url = input.heroImageUrl;
    if (input.areaSlugs !== undefined) kitchenPatch.area_slugs = [...input.areaSlugs];
    if (input.minMealPrice !== undefined) kitchenPatch.min_meal_price = input.minMealPrice;
    if (input.demoPrice !== undefined) kitchenPatch.demo_price = input.demoPrice;
    if (input.demoOfferText !== undefined) kitchenPatch.demo_offer_text = input.demoOfferText;
    if (input.dietTags !== undefined) kitchenPatch.diet_tags = [...input.dietTags];
    if (input.deliverySlots !== undefined) kitchenPatch.delivery_slots = [...input.deliverySlots];
    if (input.verificationTier !== undefined) kitchenPatch.verification_tier = input.verificationTier;
    if (input.isActive !== undefined) kitchenPatch.is_active = input.isActive;

    const { data: updatedKitchen, error: updateError } = await supabase
      .from("kitchens")
      .update(kitchenPatch)
      .eq("id", kitchenId)
      .select("*")
      .single();

    if (updateError || !updatedKitchen) {
      throw new Error(
        `Kitchen update failed: ${updateError?.message ?? "unknown error"}`
      );
    }

    const { data: existingContact } = await supabase
      .from("kitchen_contacts")
      .select("*")
      .eq("kitchen_id", kitchenId)
      .maybeSingle();

    let finalContact: Tables<"kitchen_contacts"> | undefined =
      existingContact ?? undefined;

    const hasContactChange =
      input.whatsappNumber !== undefined ||
      input.fbPageUrl !== undefined ||
      input.instagramUrl !== undefined ||
      input.orderInstructions !== undefined;

    if (hasContactChange) {
      const nextWhatsapp = input.whatsappNumber ?? existingContact?.whatsapp_number;
      if (!nextWhatsapp) {
        return {
          ok: false,
          status: 400,
          error: {
            code: "CONTACT_WHATSAPP_REQUIRED",
            message: "Provide a valid WhatsApp number when creating kitchen contact details.",
          },
        };
      }

      const { data: upsertedContact, error: contactError } = await supabase
        .from("kitchen_contacts")
        .upsert(
          {
            kitchen_id: kitchenId,
            whatsapp_number: nextWhatsapp,
            fb_page_url:
              input.fbPageUrl !== undefined
                ? input.fbPageUrl
                : (existingContact?.fb_page_url ?? null),
            instagram_url:
              input.instagramUrl !== undefined
                ? input.instagramUrl
                : (existingContact?.instagram_url ?? null),
            order_instructions:
              input.orderInstructions !== undefined
                ? input.orderInstructions
                : (existingContact?.order_instructions ??
                  DEFAULT_ORDER_INSTRUCTIONS),
            updated_at: nowIso,
          },
          { onConflict: "kitchen_id" }
        )
        .select("*")
        .single();

      if (contactError) {
        throw new Error(`Kitchen contact update failed: ${contactError.message}`);
      }
      finalContact = upsertedContact ?? undefined;
    }

    const { error: auditError } = await supabase
      .from("admin_audit_logs")
      .insert({
        admin_id: adminId,
        action: "kitchen_toggled",
        target_type: "kitchen",
        target_id: kitchenId,
        metadata: {
          previous_is_active: existing.is_active,
          is_active: updatedKitchen.is_active,
          verification_tier: updatedKitchen.verification_tier,
          updated_fields: Object.keys(input),
        },
      });

    if (auditError) {
      console.error("[admin/service] Failed to write kitchen_toggled audit log:", auditError);
    }

    revalidateKitchenCatalogCaches(updatedKitchen.slug);

    return {
      ok: true,
      data: mapKitchenRowToAdminItem(updatedKitchen, finalContact),
    };
  } catch (error) {
    console.error("[admin/service] Failed to update admin kitchen:", error);
    return {
      ok: false,
      status: 500,
      error: {
        code: "DATABASE_ERROR",
        message: "Could not update kitchen right now.",
      },
    };
  }
}

/**
 * Aggregates WhatsApp contact reveals (`lead_reveals`) per kitchen over the requested
 * lookback window (default 7 days) and emits either formula-safe CSV, JSON, or a
 * WhatsApp-ready partner summary report.
 *
 * @param format - Export format (`"csv"` | `"json"` | `"whatsapp"`).
 * @param days - Rolling lookback window in days (`1`–`90`, default `7`).
 * @returns Export payload ready for `GET /api/admin/leads/export`.
 */
export async function exportWeeklyLeadsReport(
  format: "csv" | "json" | "whatsapp" = "csv",
  days = 7
): Promise<AdminServiceResult<WeeklyLeadsExportResult>> {
  const safeDays = Math.max(1, Math.min(90, Math.floor(days)));
  const generatedAt = new Date().toISOString();
  const sinceIso = new Date(
    Date.now() - safeDays * 24 * 60 * 60 * 1000
  ).toISOString();

  let rows: WeeklyKitchenLeadRow[];
  let totalReveals: number;

  if (isOfflineAdminModeAllowed()) {
    const adminStore = getOfflineAdminStore();
    syncOfflineKitchenDrafts(adminStore);
    const kitchenMetaMap = new Map(
      adminStore.kitchens.map((k) => [k.id, { name: k.name, slug: k.slug }])
    );
    const filtered = adminStore.leadReveals.filter(
      (r) => r.target_type === "kitchen" && r.revealed_at >= sinceIso
    );
    totalReveals = filtered.length;
    rows = aggregateWeeklyLeads(filtered, kitchenMetaMap);
  } else {
    if (!hasAdminSupabaseEnv()) {
      return serviceUnavailableResult();
    }

    try {
      const supabase = createSupabaseAdminClient();
      const [leadsRes, kitchensRes] = await Promise.all([
        supabase
          .from("lead_reveals")
          .select("target_id, user_id, area_slug, converted_to_order")
          .eq("target_type", "kitchen")
          .gte("revealed_at", sinceIso),
        supabase.from("kitchens").select("id, name, slug"),
      ]);

      if (leadsRes.error) {
        throw new Error(`Lead reveals query failed: ${leadsRes.error.message}`);
      }

      const kitchenMetaMap = new Map(
        (kitchensRes.data ?? []).map((k) => [k.id, { name: k.name, slug: k.slug }])
      );
      const leadRows = leadsRes.data ?? [];
      totalReveals = leadRows.length;
      rows = aggregateWeeklyLeads(leadRows, kitchenMetaMap);
    } catch (error) {
      console.error("[admin/service] Weekly leads export failed:", error);
      return {
        ok: false,
        status: 500,
        error: {
          code: "DATABASE_ERROR",
          message: "Could not export weekly lead reveals right now.",
        },
      };
    }
  }

  if (format === "json") {
    return {
      ok: true,
      data: {
        format: "json",
        windowDays: safeDays,
        generatedAt,
        totalReveals,
        rows,
      },
    };
  }

  if (format === "whatsapp") {
    const lines = [
      `HealthyKhai Weekly WhatsApp Leads (Last ${safeDays} ${safeDays === 1 ? "day" : "days"})`,
      `Total Reveals: ${totalReveals}`,
      "",
      ...rows.map(
        (row, idx) =>
          `${idx + 1}. ${row.kitchenName}, ${row.totalReveals} reveals (${row.uniqueBuyers} unique buyers${row.topAreas.length > 0 ? `, top areas: ${row.topAreas.join(", ")}` : ""})`
      ),
    ];
    return {
      ok: true,
      data: {
        format: "whatsapp",
        windowDays: safeDays,
        generatedAt,
        totalReveals,
        text: lines.join("\n"),
        rows,
      },
    };
  }

  // Neutralize every emitted cell against CSV formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`).
  const header = [
    "kitchen_id",
    "kitchen_name",
    "kitchen_slug",
    "total_reveals",
    "unique_buyers",
    "converted_orders",
    "top_areas",
  ].join(",");

  const bodyLines = rows.map((row) =>
    [
      neutralizeCsvCell(row.kitchenId),
      neutralizeCsvCell(row.kitchenName),
      neutralizeCsvCell(row.kitchenSlug),
      neutralizeCsvCell(row.totalReveals),
      neutralizeCsvCell(row.uniqueBuyers),
      neutralizeCsvCell(row.convertedOrders),
      neutralizeCsvCell(row.topAreas.join("; ")),
    ].join(",")
  );

  const dateTag = generatedAt.slice(0, 10);
  return {
    ok: true,
    data: {
      format: "csv",
      filename: `healthykhaibd-weekly-leads-${dateTag}.csv`,
      csv: [header, ...bodyLines].join("\r\n"),
      windowDays: safeDays,
      generatedAt,
      totalReveals,
    },
  };
}

/**
 * Lists recent published Co-Op Meta Ad pool cycles for `GET /api/admin/ad-pool`.
 *
 * @returns Reverse-chronological list of `AdminAdPoolCycleItem`.
 */
export async function listAdPoolCycles(): Promise<
  AdminServiceResult<readonly AdminAdPoolCycleItem[]>
> {
  if (isOfflineAdminModeAllowed()) {
    const adminStore = getOfflineAdminStore();
    const cycles = [...adminStore.adPoolCycles]
      .sort((a, b) => b.week_start.localeCompare(a.week_start))
      .slice(0, 30)
      .map(mapAdPoolCycleRow);
    return { ok: true, data: cycles };
  }

  if (!hasAdminSupabaseEnv()) {
    return serviceUnavailableResult();
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("ad_pool_cycles")
      .select("*")
      .order("week_start", { ascending: false })
      .limit(30);

    if (error) {
      throw new Error(`Ad pool query failed: ${error.message}`);
    }

    return {
      ok: true,
      data: (data ?? []).map(mapAdPoolCycleRow),
    };
  } catch (error) {
    console.error("[admin/service] Failed to list ad pool cycles:", error);
    return {
      ok: false,
      status: 500,
      error: {
        code: "DATABASE_ERROR",
        message: "Could not load Co-Op ad pool cycles.",
      },
    };
  }
}

/**
 * Publishes or updates a weekly Co-Op Meta Ad pool cycle (`ad_pool_cycles`) keyed by
 * `(cluster_id, week_start)` and writes `admin_audit_logs` (`ad_pool_published`).
 *
 * @param adminId - DB-verified administrator UUID.
 * @param input - Validated Co-Op Ad pool cycle payload.
 * @returns Published `AdminAdPoolCycleItem` or structured HTTP error.
 */
export async function publishAdPoolCycle(
  adminId: string,
  input: PublishAdPoolCycleInput
): Promise<AdminServiceResult<AdminAdPoolCycleItem>> {
  const nowIso = new Date().toISOString();
  const participatingJson: Json = input.participatingKitchens.map((k) => ({
    kitchen_id: k.kitchenId,
    name: k.name,
    contribution_bdt: k.contributionBdt,
    reveals: k.reveals,
  }));

  if (isOfflineAdminModeAllowed()) {
    const adminStore = getOfflineAdminStore();
    const existingIdx = adminStore.adPoolCycles.findIndex(
      (c) =>
        c.cluster_id === input.clusterId && c.week_start === input.weekStart
    );

    const record: Tables<"ad_pool_cycles"> = {
      id:
        existingIdx >= 0
          ? adminStore.adPoolCycles[existingIdx].id
          : randomUUID(),
      cluster_id: input.clusterId,
      week_start: input.weekStart,
      total_spend_bdt: input.totalSpendBdt,
      participating_kitchens: participatingJson,
      leads_generated: input.leadsGenerated,
      proof_screenshot_url: input.proofScreenshotUrl ?? null,
      published_at: nowIso,
    };

    if (existingIdx >= 0) {
      adminStore.adPoolCycles[existingIdx] = record;
    } else {
      adminStore.adPoolCycles.push(record);
    }

    adminStore.auditLogs.push({
      id: randomUUID(),
      admin_id: adminId,
      action: "ad_pool_published",
      target_type: "ad_pool_cycle",
      target_id: record.id,
      metadata: {
        cluster_id: input.clusterId,
        week_start: input.weekStart,
        total_spend_bdt: input.totalSpendBdt,
        leads_generated: input.leadsGenerated,
        kitchen_count: input.participatingKitchens.length,
      },
      created_at: nowIso,
    });

    revalidateAdPoolCaches();

    return { ok: true, data: mapAdPoolCycleRow(record) };
  }

  if (!hasAdminSupabaseEnv()) {
    return serviceUnavailableResult();
  }

  try {
    const supabase = createSupabaseAdminClient();

    const { data: upserted, error: upsertError } = await supabase
      .from("ad_pool_cycles")
      .upsert(
        {
          cluster_id: input.clusterId,
          week_start: input.weekStart,
          total_spend_bdt: input.totalSpendBdt,
          participating_kitchens: participatingJson,
          leads_generated: input.leadsGenerated,
          proof_screenshot_url: input.proofScreenshotUrl ?? null,
          published_at: nowIso,
        },
        { onConflict: "cluster_id,week_start" }
      )
      .select("*")
      .single();

    if (upsertError || !upserted) {
      throw new Error(
        `Ad pool upsert failed: ${upsertError?.message ?? "unknown error"}`
      );
    }

    const { error: auditError } = await supabase
      .from("admin_audit_logs")
      .insert({
        admin_id: adminId,
        action: "ad_pool_published",
        target_type: "ad_pool_cycle",
        target_id: upserted.id,
        metadata: {
          cluster_id: upserted.cluster_id,
          week_start: upserted.week_start,
          total_spend_bdt: upserted.total_spend_bdt,
          leads_generated: upserted.leads_generated,
          kitchen_count: input.participatingKitchens.length,
        },
      });

    if (auditError) {
      console.error("[admin/service] Failed to write ad_pool_published audit log:", auditError);
    }

    revalidateAdPoolCaches();

    return { ok: true, data: mapAdPoolCycleRow(upserted) };
  } catch (error) {
    console.error("[admin/service] Failed to publish ad pool cycle:", error);
    return {
      ok: false,
      status: 500,
      error: {
        code: "DATABASE_ERROR",
        message: "Could not publish Co-Op ad pool cycle right now.",
      },
    };
  }
}
