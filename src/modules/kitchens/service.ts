import "server-only";
/**
 * Public kitchen directory data-access service and empty-area demand voting store.
 * Enforces explicit `PUBLIC_KITCHEN_COLUMNS` projection (zero contact leakage) from
 * docs/03-TRD.md (§2, §5), docs/02-PRD.md (Story 2.1), and AGENTS.md (§4.1).
 */
import { randomUUID } from "node:crypto";
import { unstable_cache } from "next/cache";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseAnonClient } from "@/lib/supabase/server";
import type { PublicKitchenDTO, Tables } from "@/lib/supabase/types";
import { DHAKA_AREAS } from "@/modules/ojon-profile/calculations";

/**
 * Explicit column allow-list for public kitchen listings.
 * Never use `SELECT *` or join `kitchen_contacts` so owner WhatsApp numbers remain
 * structurally unreachable before the authenticated reveal RPC (`AGENTS.md` §4.1).
 */
export const PUBLIC_KITCHEN_COLUMNS =
  "id, slug, name, tagline, description, hero_image_url, area_slugs, min_meal_price, demo_price, demo_offer_text, diet_tags, delivery_slots, verification_tier, avg_rating, review_count" as const;

/**
 * Explicit public column projection for Dhaka neighborhoods (`public.areas`).
 */
export const PUBLIC_AREA_COLUMNS =
  "slug, name_en, name_bn, cluster_id" as const;

/** Public neighborhood record safe for SSR/ISR serialization. */
export type PublicAreaDTO = Pick<
  Tables<"areas">,
  "slug" | "name_en" | "name_bn" | "cluster_id"
>;

export type PriceTierFilter = "all" | "under_150" | "150_220" | "220_plus";
export type DeliverySlotFilter = "all" | "lunch" | "dinner";
export type KitchenSortOption = "recommended" | "lowest_price" | "top_rated";

/**
 * Query filters accepted by `listPublicKitchens` and pure directory sorting helpers.
 */
export interface PublicKitchenFilters {
  areaSlug?: string;
  priceTier?: PriceTierFilter;
  maxBudgetBdt?: number;
  dietTag?: string;
  deliverySlot?: DeliverySlotFilter;
  sort?: KitchenSortOption;
  preferredDietTag?: string;
}

/**
 * Input accepted by `submitAreaVote` after route-level Zod, honeypot, and rate-limit checks.
 */
export interface SubmitAreaVoteInput {
  areaName: string;
  whatsappOptional: string | null;
  ipHash: string;
}

/**
 * Outcome returned by `submitAreaVote`.
 */
export interface SubmitAreaVoteResult {
  readonly voteId: string;
  readonly areaName: string;
  readonly alreadyVoted: boolean;
  readonly totalVotes: number;
  readonly storage: "supabase" | "memory";
}

interface InMemoryAreaVoteRow {
  id: string;
  area_name: string;
  area_key: string;
  whatsapp_optional: string | null;
  ip_hash: string;
  created_at: string;
}

/**
 * Offline/CI sample seed fallback matching `003_seed_dhaka_areas_and_sample_data.sql`
 * so `next build`, local dev without `.env.local`, and unit tests work with zero 404s.
 * Contains strictly public fields — never any WhatsApp number or contact info.
 */
export const FALLBACK_SAMPLE_KITCHENS: readonly PublicKitchenDTO[] = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    slug: "sample-fit-tiffin-mirpur",
    name: "[SAMPLE] Fit Tiffin Mirpur",
    tagline: "Low-oil high-protein homemade boxes for students & gym bros",
    description:
      "Sample seed kitchen for local development & Playwright testing. Replace with real tasted partner before launch.",
    hero_image_url: "/images/sample-meal-1.svg",
    area_slugs: ["mirpur-10", "mirpur-1", "kazipara", "shewrapara"],
    min_meal_price: 155,
    demo_price: 135,
    demo_offer_text: "First Demo: ৳135 · Save ৳20",
    diet_tags: ["high_protein", "budget_student", "low_oil"],
    delivery_slots: ["lunch", "dinner"],
    verification_tier: "tasted",
    avg_rating: 4.8,
    review_count: 12,
  },
] as const;

/**
 * Offline/CI fallback for all 19 Dhaka neighborhoods matching migration 003.
 */
export const FALLBACK_DHAKA_AREAS: readonly PublicAreaDTO[] = DHAKA_AREAS.map(
  (area) => ({
    slug: area.slug,
    name_en: area.nameEn,
    name_bn: area.nameBn,
    cluster_id: area.clusterId,
  })
);

const VERIFICATION_WEIGHT: Record<PublicKitchenDTO["verification_tier"], number> = {
  verified_partner: 3,
  tasted: 2,
  listed: 1,
};

const globalForAreaVotes = globalThis as typeof globalThis & {
  __hkAreaVoteStore?: InMemoryAreaVoteRow[];
};

function getMemoryAreaVoteStore(): InMemoryAreaVoteRow[] {
  if (!globalForAreaVotes.__hkAreaVoteStore) {
    globalForAreaVotes.__hkAreaVoteStore = [];
  }
  return globalForAreaVotes.__hkAreaVoteStore;
}

/**
 * Resets the process-local area vote store. Intended strictly for deterministic Vitest runs.
 */
export function resetInMemoryAreaVotes(): void {
  getMemoryAreaVoteStore().length = 0;
}

function hasPublicSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  );
}

function hasAdminSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

/**
 * Normalizes known placeholder hero paths (such as migration 003's `.webp` placeholder)
 * to our local editorial SVG so seeded dev databases never produce 404 console errors.
 */
function normalizeHeroImageUrl(url: string | null | undefined): string {
  const trimmed = url?.trim() ?? "";
  if (!trimmed || trimmed === "/images/sample-meal-1.webp") {
    return "/images/sample-meal-1.svg";
  }
  return trimmed;
}

/**
 * Explicitly projects any raw database row down to `PublicKitchenDTO` fields only.
 * Defense-in-depth guarantee: even if a query accidentally included extra columns,
 * private contact fields are stripped before leaving the data layer.
 *
 * @param row - Raw row returned from Supabase `kitchens` query.
 * @returns Strictly narrowed `PublicKitchenDTO`.
 */
export function toPublicKitchenDTO(row: PublicKitchenDTO): PublicKitchenDTO {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    tagline: row.tagline,
    description: row.description,
    hero_image_url: normalizeHeroImageUrl(row.hero_image_url),
    area_slugs: Array.isArray(row.area_slugs) ? [...row.area_slugs] : [],
    min_meal_price: Number(row.min_meal_price),
    demo_price: row.demo_price === null ? null : Number(row.demo_price),
    demo_offer_text: row.demo_offer_text ?? null,
    diet_tags: Array.isArray(row.diet_tags) ? [...row.diet_tags] : [],
    delivery_slots: Array.isArray(row.delivery_slots) ? [...row.delivery_slots] : [],
    verification_tier: row.verification_tier,
    avg_rating: Number(row.avg_rating ?? 0),
    review_count: Number(row.review_count ?? 0),
  };
}

function matchesPriceTier(minMealPrice: number, tier: PriceTierFilter): boolean {
  if (tier === "under_150") return minMealPrice < 150;
  if (tier === "150_220") return minMealPrice >= 150 && minMealPrice <= 220;
  if (tier === "220_plus") return minMealPrice > 220;
  return true;
}

/**
 * Pure filter and sort function shared across server fallback queries and unit tests.
 * Keeps online Supabase results and offline fallback results 100% consistent.
 *
 * @param kitchens - List of public kitchen DTOs.
 * @param filters - Optional area, budget, diet, slot, and sort parameters.
 * @returns Filtered and sorted array of `PublicKitchenDTO`.
 */
export function filterAndSortPublicKitchens(
  kitchens: readonly PublicKitchenDTO[],
  filters?: PublicKitchenFilters
): PublicKitchenDTO[] {
  const areaSlug = filters?.areaSlug?.trim();
  const priceTier = filters?.priceTier ?? "all";
  const maxBudgetBdt = filters?.maxBudgetBdt;
  const dietTag = filters?.dietTag?.trim();
  const deliverySlot = filters?.deliverySlot ?? "all";
  const sort = filters?.sort ?? "recommended";
  const preferredDietTag = filters?.preferredDietTag?.trim();

  const filtered = kitchens.filter((kitchen) => {
    if (areaSlug && areaSlug !== "all" && !kitchen.area_slugs.includes(areaSlug)) {
      return false;
    }
    if (priceTier !== "all" && !matchesPriceTier(kitchen.min_meal_price, priceTier)) {
      return false;
    }
    if (
      typeof maxBudgetBdt === "number" &&
      Number.isFinite(maxBudgetBdt) &&
      maxBudgetBdt > 0 &&
      kitchen.min_meal_price > maxBudgetBdt
    ) {
      return false;
    }
    if (dietTag && dietTag !== "all" && !kitchen.diet_tags.includes(dietTag)) {
      return false;
    }
    if (
      deliverySlot !== "all" &&
      !kitchen.delivery_slots.includes(deliverySlot)
    ) {
      return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (sort === "lowest_price") {
      const priceDiff = a.min_meal_price - b.min_meal_price;
      if (priceDiff !== 0) return priceDiff;
      return (a.demo_price ?? a.min_meal_price) - (b.demo_price ?? b.min_meal_price);
    }

    if (sort === "top_rated") {
      const ratingDiff = b.avg_rating - a.avg_rating;
      if (ratingDiff !== 0) return ratingDiff;
      return b.review_count - a.review_count;
    }

    // "recommended": prioritize user's Ojon goal diet match, then verification tier, then rating.
    if (preferredDietTag) {
      const aMatch = a.diet_tags.includes(preferredDietTag) ? 1 : 0;
      const bMatch = b.diet_tags.includes(preferredDietTag) ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
    }

    const tierDiff =
      VERIFICATION_WEIGHT[b.verification_tier] -
      VERIFICATION_WEIGHT[a.verification_tier];
    if (tierDiff !== 0) return tierDiff;

    const ratingDiff = b.avg_rating - a.avg_rating;
    if (ratingDiff !== 0) return ratingDiff;

    return a.min_meal_price - b.min_meal_price;
  });
}

async function fetchAllActiveKitchensRaw(): Promise<PublicKitchenDTO[]> {
  if (!hasPublicSupabaseEnv()) {
    return FALLBACK_SAMPLE_KITCHENS.map(toPublicKitchenDTO);
  }

  try {
    const supabase = createSupabaseAnonClient();
    const { data, error } = await supabase
      .from("kitchens")
      .select(PUBLIC_KITCHEN_COLUMNS)
      .eq("is_active", true)
      .order("avg_rating", { ascending: false })
      .order("min_meal_price", { ascending: true });

    if (error || !data) {
      console.warn(
        `[kitchens/service] Falling back to sample seed due to Supabase error: ${error?.message ?? "empty response"}`
      );
      return FALLBACK_SAMPLE_KITCHENS.map(toPublicKitchenDTO);
    }

    return (data as PublicKitchenDTO[]).map(toPublicKitchenDTO);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown error";
    console.warn(`[kitchens/service] Falling back to sample seed: ${reason}`);
    return FALLBACK_SAMPLE_KITCHENS.map(toPublicKitchenDTO);
  }
}

async function fetchAllActiveAreasRaw(): Promise<PublicAreaDTO[]> {
  if (!hasPublicSupabaseEnv()) {
    return [...FALLBACK_DHAKA_AREAS];
  }

  try {
    const supabase = createSupabaseAnonClient();
    const { data, error } = await supabase
      .from("areas")
      .select(PUBLIC_AREA_COLUMNS)
      .eq("is_active", true)
      .order("name_en", { ascending: true });

    if (error || !data || data.length === 0) {
      return [...FALLBACK_DHAKA_AREAS];
    }

    return data.map((row) => ({
      slug: row.slug,
      name_en: row.name_en,
      name_bn: row.name_bn,
      cluster_id: row.cluster_id,
    }));
  } catch {
    return [...FALLBACK_DHAKA_AREAS];
  }
}

const getCachedPublicKitchens = unstable_cache(
  fetchAllActiveKitchensRaw,
  ["hk-public-kitchens-v1"],
  { revalidate: 300, tags: ["kitchens"] }
);

const getCachedActiveAreas = unstable_cache(
  fetchAllActiveAreasRaw,
  ["hk-active-areas-v1"],
  { revalidate: 300, tags: ["kitchens", "areas"] }
);

/**
 * Fetches active public kitchens using explicit `PUBLIC_KITCHEN_COLUMNS` projection
 * (`PublicKitchenDTO`), tagged with `["kitchens"]` for 5-minute ISR + on-demand
 * `revalidateTag("kitchens")` invalidation.
 * Gracefully falls back to `[SAMPLE] Fit Tiffin Mirpur` when Supabase env vars are unset.
 *
 * @param filters - Optional area, budget tier, diet tag, delivery slot, and sort criteria.
 * @returns Strictly public list of active kitchens (zero contact or phone fields).
 */
export async function listPublicKitchens(
  filters?: PublicKitchenFilters
): Promise<PublicKitchenDTO[]> {
  let rows: PublicKitchenDTO[];

  if (process.env.VITEST) {
    rows = await fetchAllActiveKitchensRaw();
  } else {
    try {
      rows = await getCachedPublicKitchens();
    } catch {
      // Fallback when executed outside Next.js incremental cache context.
      rows = await fetchAllActiveKitchensRaw();
    }
  }

  return filterAndSortPublicKitchens(rows, filters);
}

/**
 * Fetches active Dhaka neighborhoods from `public.areas` using explicit columns.
 * Gracefully falls back to the 19 canonical Dhaka neighborhoods when Supabase is unset.
 *
 * @returns Active Dhaka neighborhoods with English/Bangla labels and Co-Op cluster IDs.
 */
export async function listActiveAreas(): Promise<PublicAreaDTO[]> {
  if (process.env.VITEST) {
    return fetchAllActiveAreasRaw();
  }

  try {
    return await getCachedActiveAreas();
  } catch {
    return fetchAllActiveAreasRaw();
  }
}

/**
 * Escapes PostgreSQL `ILIKE` wildcard metacharacters (`\`, `%`, `_`) so untrusted
 * neighborhood names from public requests match literally rather than acting as wildcards.
 *
 * @param value - Trimmed user-supplied area name.
 * @returns Pattern string safe to pass to PostgREST `.ilike(...)`.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

/**
 * Records a hyper-local neighborhood demand vote into `public.area_requests` via
 * server-only `createSupabaseAdminClient()`, deduplicating repeat votes from the same
 * salted SHA-256 `ip_hash` for the same area.
 * Falls back cleanly to an in-memory store when Supabase env vars are unconfigured in dev/CI.
 *
 * @param input - Sanitized area name, optional canonical BD WhatsApp number, and SHA-256 IP hash.
 * @returns Vote confirmation metadata including deduplication status and area vote count.
 * @throws {Error} When Supabase is configured but fails with an unexpected database error.
 */
export async function submitAreaVote(
  input: SubmitAreaVoteInput
): Promise<SubmitAreaVoteResult> {
  const cleanAreaName = input.areaName.trim();
  const areaKey = cleanAreaName.toLowerCase();
  const escapedAreaPattern = escapeLikePattern(cleanAreaName);

  if (!hasAdminSupabaseEnv()) {
    const store = getMemoryAreaVoteStore();
    const existing = store.find(
      (entry) => entry.area_key === areaKey && entry.ip_hash === input.ipHash
    );

    if (existing) {
      const totalVotes = store.filter((entry) => entry.area_key === areaKey).length;
      return {
        voteId: existing.id,
        areaName: existing.area_name,
        alreadyVoted: true,
        totalVotes,
        storage: "memory",
      };
    }

    const row: InMemoryAreaVoteRow = {
      id: randomUUID(),
      area_name: cleanAreaName,
      area_key: areaKey,
      whatsapp_optional: input.whatsappOptional,
      ip_hash: input.ipHash,
      created_at: new Date().toISOString(),
    };
    store.push(row);

    const totalVotes = store.filter((entry) => entry.area_key === areaKey).length;
    return {
      voteId: row.id,
      areaName: row.area_name,
      alreadyVoted: false,
      totalVotes,
      storage: "memory",
    };
  }

  const supabaseAdmin = createSupabaseAdminClient();

  // Dedupe repeat clicks from the same IP hash for the same neighborhood so 1 visitor
  // cannot inflate demand counts toward the 10-vote expansion threshold.
  // Escape ILIKE wildcards (`%`, `_`, `\`) so untrusted area names cannot match arbitrary rows.
  const { data: existingRows, error: lookupError } = await supabaseAdmin
    .from("area_requests")
    .select("id, area_name")
    .ilike("area_name", escapedAreaPattern)
    .eq("ip_hash", input.ipHash)
    .limit(1);

  if (lookupError) {
    throw new Error(`Area vote lookup failed: ${lookupError.message}`);
  }

  const existing = existingRows?.[0];
  if (existing) {
    const { count } = await supabaseAdmin
      .from("area_requests")
      .select("id", { count: "exact", head: true })
      .ilike("area_name", escapedAreaPattern);

    return {
      voteId: existing.id,
      areaName: existing.area_name,
      alreadyVoted: true,
      totalVotes: count ?? 1,
      storage: "supabase",
    };
  }

  const { data: inserted, error: insertError } = await supabaseAdmin
    .from("area_requests")
    .insert({
      area_name: cleanAreaName,
      whatsapp_optional: input.whatsappOptional,
      ip_hash: input.ipHash,
    })
    .select("id, area_name")
    .single();

  if (insertError || !inserted) {
    throw new Error(`Area vote insert failed: ${insertError?.message ?? "unknown error"}`);
  }

  const { count } = await supabaseAdmin
    .from("area_requests")
    .select("id", { count: "exact", head: true })
    .ilike("area_name", escapedAreaPattern);

  return {
    voteId: inserted.id,
    areaName: inserted.area_name,
    alreadyVoted: false,
    totalVotes: count ?? 1,
    storage: "supabase",
  };
}
