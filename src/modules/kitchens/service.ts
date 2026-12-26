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
import type {
  Json,
  PublicKitchenDTO,
  PublicMenuItemDTO,
  PublicReviewDTO,
  Tables,
} from "@/lib/supabase/types";
import { DHAKA_AREAS } from "@/modules/ojon-profile/calculations";

/**
 * Explicit column allow-list for public kitchen listings.
 * Never use `SELECT *` or join `kitchen_contacts` so owner WhatsApp numbers remain
 * structurally unreachable before the authenticated reveal RPC (`AGENTS.md` §4.1).
 */
export const PUBLIC_KITCHEN_COLUMNS =
  "id, slug, name, tagline, description, hero_image_url, area_slugs, min_meal_price, demo_price, demo_offer_text, diet_tags, delivery_slots, verification_tier, avg_rating, review_count" as const;

/**
 * Explicit column allow-list for public kitchen menu items (`public.menu_items`).
 * Keeps SSR/ISR payloads strictly limited to menu display & macro estimates.
 */
export const PUBLIC_MENU_ITEM_COLUMNS =
  "id, kitchen_id, name, description, category, price_bdt, calories_est, protein_g_est, image_url, is_available" as const;

/**
 * Explicit column allow-list for approved public meal reviews (`public.reviews`).
 * Strictly excludes `user_id`, `lead_reveal_id`, `demo_code`, `receipt_path`,
 * `photo_sha256`, and moderation metadata (`AGENTS.md` §4.1, §4.4–§4.5).
 */
export const PUBLIC_REVIEW_COLUMNS =
  "id, kitchen_id, rating_overall, rating_taste, rating_hygiene, rating_portion, rating_delivery, comment, meal_photo_url, created_at" as const;

/**
 * Combined public kitchen detail payload safe for SSR/ISR serialization on `/kitchen/[slug]`.
 */
export interface PublicKitchenDetailDTO {
  readonly kitchen: PublicKitchenDTO;
  readonly menuItems: readonly PublicMenuItemDTO[];
  readonly reviews: readonly PublicReviewDTO[];
}

/**
 * Strictly public dish feed card payload combining `PublicMenuItemDTO` with public
 * parent kitchen display metadata. Zero contact or phone columns ever included.
 */
export interface PublicDishDTO extends PublicMenuItemDTO {
  readonly kitchen_slug: string;
  readonly kitchen_name: string;
  readonly area_slugs: readonly string[];
  readonly diet_tags: readonly string[];
  readonly resolved_image_url: string;
}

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
 * Offline/CI sample seed menu items matching `003_seed_dhaka_areas_and_sample_data.sql`
 * for `sample-fit-tiffin-mirpur`. Zero private contact fields.
 */
export const FALLBACK_SAMPLE_MENU_ITEMS: readonly PublicMenuItemDTO[] = [
  {
    id: "00000000-0000-4000-8000-000000000101",
    kitchen_id: "00000000-0000-4000-8000-000000000001",
    name: "First-Time Demo Grilled Chicken Box",
    description:
      "150g grilled chicken breast, 1 cup brown/miniket rice, sauteed seasonal veg (1 tsp olive/soy oil)",
    category: "demo",
    price_bdt: 135,
    calories_est: 510,
    protein_g_est: 39,
    image_url: null,
    is_available: true,
  },
  {
    id: "00000000-0000-4000-8000-000000000102",
    kitchen_id: "00000000-0000-4000-8000-000000000001",
    name: "5-Day Student Gym Lunch Plan",
    description:
      "Mon–Fri high-protein deshi lunch box delivered to Mirpur 10 / Kazipara",
    category: "weekly",
    price_bdt: 750,
    calories_est: 520,
    protein_g_est: 38,
    image_url: null,
    is_available: true,
  },
] as const;

/**
 * Offline/CI fallback for approved public reviews (empty by default so sample seed
 * renders the honest first-reviewer invitation state with zero fabricated reviews).
 */
export const FALLBACK_SAMPLE_REVIEWS: readonly PublicReviewDTO[] = [] as const;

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

/**
 * Explicitly projects any raw database row down to `PublicMenuItemDTO` fields only.
 * Ensures no private or unprojected database columns cross the RSC boundary.
 *
 * @param row - Raw row returned from Supabase `menu_items` query.
 * @returns Strictly narrowed `PublicMenuItemDTO`.
 */
export function toPublicMenuItemDTO(row: PublicMenuItemDTO): PublicMenuItemDTO {
  return {
    id: row.id,
    kitchen_id: row.kitchen_id,
    name: row.name,
    description: row.description ?? null,
    category: row.category,
    price_bdt: Number(row.price_bdt),
    calories_est: row.calories_est === null ? null : Number(row.calories_est),
    protein_g_est: row.protein_g_est === null ? null : Number(row.protein_g_est),
    image_url: row.image_url?.trim() || null,
    is_available: Boolean(row.is_available),
  };
}

/**
 * Explicitly projects any raw database row down to `PublicReviewDTO` fields only.
 * Defense-in-depth guarantee: strips private `receipt_path`, `photo_sha256`, `user_id`,
 * `demo_code`, and reviewer phone/contact fields before leaving the server data layer.
 *
 * @param row - Raw row returned from Supabase `reviews` query.
 * @returns Strictly narrowed `PublicReviewDTO`.
 */
export function toPublicReviewDTO(row: PublicReviewDTO): PublicReviewDTO {
  return {
    id: row.id,
    kitchen_id: row.kitchen_id,
    rating_overall: Number(row.rating_overall),
    rating_taste: row.rating_taste === null ? null : Number(row.rating_taste),
    rating_hygiene: row.rating_hygiene === null ? null : Number(row.rating_hygiene),
    rating_portion: row.rating_portion === null ? null : Number(row.rating_portion),
    rating_delivery: row.rating_delivery === null ? null : Number(row.rating_delivery),
    comment: row.comment,
    meal_photo_url: row.meal_photo_url?.trim() ?? "",
    created_at: row.created_at,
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

function getFallbackKitchenDetailBySlug(
  normalizedSlug: string
): PublicKitchenDetailDTO | null {
  const sampleKitchen = FALLBACK_SAMPLE_KITCHENS.find(
    (kitchen) => kitchen.slug === normalizedSlug
  );
  if (!sampleKitchen) {
    return null;
  }

  const menuItems = FALLBACK_SAMPLE_MENU_ITEMS.filter(
    (item) => item.kitchen_id === sampleKitchen.id && item.is_available
  ).map(toPublicMenuItemDTO);

  const reviews = FALLBACK_SAMPLE_REVIEWS.filter(
    (review) => review.kitchen_id === sampleKitchen.id
  ).map(toPublicReviewDTO);

  return {
    kitchen: toPublicKitchenDTO(sampleKitchen),
    menuItems,
    reviews,
  };
}

async function fetchPublicKitchenSlugsRaw(): Promise<string[]> {
  if (!hasPublicSupabaseEnv()) {
    return FALLBACK_SAMPLE_KITCHENS.map((kitchen) => kitchen.slug);
  }

  try {
    const supabase = createSupabaseAnonClient();
    const { data, error } = await supabase
      .from("kitchens")
      .select("slug")
      .eq("is_active", true)
      .order("slug", { ascending: true });

    if (error || !data || data.length === 0) {
      return FALLBACK_SAMPLE_KITCHENS.map((kitchen) => kitchen.slug);
    }

    return data.map((row) => row.slug);
  } catch {
    return FALLBACK_SAMPLE_KITCHENS.map((kitchen) => kitchen.slug);
  }
}

const getCachedPublicKitchenSlugs = unstable_cache(
  fetchPublicKitchenSlugsRaw,
  ["hk-public-kitchen-slugs-v1"],
  { revalidate: 300, tags: ["kitchens"] }
);

/**
 * Lists all active public kitchen slugs for Next.js `generateStaticParams()` on `/kitchen/[slug]`.
 * Falls back to `["sample-fit-tiffin-mirpur"]` when Supabase env vars are unconfigured.
 *
 * @returns Array of active kitchen URL slugs.
 */
export async function listPublicKitchenSlugs(): Promise<string[]> {
  if (process.env.VITEST) {
    return fetchPublicKitchenSlugsRaw();
  }

  try {
    return await getCachedPublicKitchenSlugs();
  } catch {
    return fetchPublicKitchenSlugsRaw();
  }
}

async function fetchPublicKitchenDetailRaw(
  normalizedSlug: string
): Promise<PublicKitchenDetailDTO | null> {
  if (!hasPublicSupabaseEnv()) {
    return getFallbackKitchenDetailBySlug(normalizedSlug);
  }

  try {
    const supabase = createSupabaseAnonClient();

    // Fetch kitchen profile using explicit public allow-list (never SELECT * or kitchen_contacts).
    const { data: kitchenRow, error: kitchenError } = await supabase
      .from("kitchens")
      .select(PUBLIC_KITCHEN_COLUMNS)
      .eq("slug", normalizedSlug)
      .eq("is_active", true)
      .maybeSingle();

    if (kitchenError) {
      console.warn(
        `[kitchens/service] Detail query failed for "${normalizedSlug}", checking offline fallback: ${kitchenError.message}`
      );
      return getFallbackKitchenDetailBySlug(normalizedSlug);
    }

    if (!kitchenRow) {
      return null;
    }

    const kitchen = toPublicKitchenDTO(kitchenRow as PublicKitchenDTO);

    // Parallelize independent menu & approved review queries to avoid request waterfalls (TRD §5).
    const [menuResult, reviewResult] = await Promise.all([
      supabase
        .from("menu_items")
        .select(PUBLIC_MENU_ITEM_COLUMNS)
        .eq("kitchen_id", kitchen.id)
        .eq("is_available", true)
        .order("price_bdt", { ascending: true }),
      supabase
        .from("reviews")
        .select(PUBLIC_REVIEW_COLUMNS)
        .eq("kitchen_id", kitchen.id)
        .eq("status", "approved")
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    const menuItems =
      !menuResult.error && Array.isArray(menuResult.data)
        ? (menuResult.data as PublicMenuItemDTO[]).map(toPublicMenuItemDTO)
        : [];

    const reviews =
      !reviewResult.error && Array.isArray(reviewResult.data)
        ? (reviewResult.data as PublicReviewDTO[]).map(toPublicReviewDTO)
        : [];

    return {
      kitchen,
      menuItems,
      reviews,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown error";
    console.warn(
      `[kitchens/service] Detail lookup threw for "${normalizedSlug}", checking offline fallback: ${reason}`
    );
    return getFallbackKitchenDetailBySlug(normalizedSlug);
  }
}

/**
 * Fetches an active kitchen's full public detail payload (`kitchen`, available `menuItems`,
 * and approved `reviews`) by URL slug using explicit zero-PII column projections.
 * Tagged with `["kitchens", "kitchen:<slug>"]` for 5-minute ISR + on-demand admin invalidation.
 * Returns `null` for unknown or inactive slugs so callers can trigger `notFound()`.
 *
 * @param slug - URL slug from `/kitchen/[slug]`.
 * @returns Strictly public detail payload (zero contact/phone/receipt/hash fields), or `null`.
 */
export async function getPublicKitchenDetailBySlug(
  slug: string
): Promise<PublicKitchenDetailDTO | null> {
  const normalizedSlug = slug.trim().toLowerCase();
  if (!normalizedSlug || normalizedSlug.length > 120) {
    return null;
  }

  if (process.env.VITEST) {
    return fetchPublicKitchenDetailRaw(normalizedSlug);
  }

  try {
    const getCachedDetail = unstable_cache(
      () => fetchPublicKitchenDetailRaw(normalizedSlug),
      ["hk-public-kitchen-detail-v1", normalizedSlug],
      { revalidate: 300, tags: ["kitchens", `kitchen:${normalizedSlug}`] }
    );
    return await getCachedDetail();
  } catch {
    return fetchPublicKitchenDetailRaw(normalizedSlug);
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
      (entry) =>
        entry.area_key === areaKey &&
        (entry.ip_hash === input.ipHash ||
          (Boolean(input.whatsappOptional) &&
            entry.whatsapp_optional === input.whatsappOptional))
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

  // Dedupe repeat votes from the same phone number OR IP hash for the same neighborhood
  // so 1 person cannot inflate demand counts toward the 10-vote expansion threshold.
  // Separate exact `.eq(...)` queries avoid PostgREST `.or()` parsing quirks with `+880` phones.
  let existing: { id: string; area_name: string } | undefined;

  if (input.whatsappOptional) {
    const { data: phoneRows, error: phoneLookupError } = await supabaseAdmin
      .from("area_requests")
      .select("id, area_name")
      .ilike("area_name", escapedAreaPattern)
      .eq("whatsapp_optional", input.whatsappOptional)
      .limit(1);

    if (phoneLookupError) {
      throw new Error(`Area vote phone lookup failed: ${phoneLookupError.message}`);
    }
    existing = phoneRows?.[0];
  }

  if (!existing) {
    const { data: ipRows, error: lookupError } = await supabaseAdmin
      .from("area_requests")
      .select("id, area_name")
      .ilike("area_name", escapedAreaPattern)
      .eq("ip_hash", input.ipHash)
      .limit(1);

    if (lookupError) {
      throw new Error(`Area vote lookup failed: ${lookupError.message}`);
    }
    existing = ipRows?.[0];
  }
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

// ----------------------------------------------------------------------------
// PUBLIC CO-OP META AD POOL TRANSPARENCY LEDGER (`T-21` / `/partners/ads`)
// ----------------------------------------------------------------------------

/**
 * Explicit column allow-list for published Co-Op Meta Ad cycles (`public.ad_pool_cycles`).
 * Excludes all contact tables and enforces public-only transparency fields
 * (`docs/04-DATABASE-RLS.md` §3, `docs/01-MARKET-RESEARCH-AND-GROWTH-STRATEGY.md` §3.3).
 */
export const PUBLIC_AD_POOL_CYCLE_COLUMNS =
  "id, cluster_id, week_start, total_spend_bdt, participating_kitchens, leads_generated, proof_screenshot_url, published_at" as const;

/**
 * Single kitchen's public contribution and WhatsApp reveal attribution within a Co-Op cycle.
 * Strictly zero phone numbers, emails, or owner PII.
 */
export interface PublicAdPoolParticipantDTO {
  readonly kitchen_id: string;
  readonly name: string;
  readonly contribution_bdt: number;
  readonly reveals: number;
}

/**
 * Strictly public Co-Op Meta Ad cycle projection safe for ISR & RSC serialization on `/partners/ads`.
 */
export interface PublicAdPoolCycleDTO {
  readonly id: string;
  readonly cluster_id: string;
  readonly week_start: string;
  readonly total_spend_bdt: number;
  readonly participating_kitchens: readonly PublicAdPoolParticipantDTO[];
  readonly leads_generated: number;
  readonly proof_screenshot_url: string | null;
  readonly published_at: string;
}

/**
 * Validates that a Co-Op Meta Ads Manager proof link uses strict `https://` with a public
 * hostname and zero embedded credentials, preventing `javascript:`, `data:`, or `http:` XSS/mixed links.
 *
 * @param rawUrl - Raw proof URL string from `ad_pool_cycles.proof_screenshot_url`.
 * @returns Normalized `https://` URL string, or `null` when missing or unsafe.
 */
export function sanitizePublicAdPoolProofUrl(
  rawUrl: string | null | undefined
): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password || !parsed.hostname.includes(".")) {
    return null;
  }

  return parsed.toString();
}

function parsePublicAdPoolParticipants(raw: Json): PublicAdPoolParticipantDTO[] {
  if (!Array.isArray(raw)) return [];
  const participants: PublicAdPoolParticipantDTO[] = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;

    const kitchenId =
      typeof obj.kitchen_id === "string"
        ? obj.kitchen_id.trim()
        : typeof obj.kitchenId === "string"
          ? obj.kitchenId.trim()
          : "";
    const name =
      typeof obj.name === "string" && obj.name.trim()
        ? obj.name.trim()
        : "Partner Kitchen";
    const rawContribution = Number(
      obj.contribution_bdt ?? obj.contributionBdt ?? 0
    );
    const rawReveals = Number(obj.reveals ?? 0);

    if (!kitchenId) continue;

    // Project strictly to the 4 public fields so any extra keys (e.g. phone/PII) are stripped.
    participants.push({
      kitchen_id: kitchenId,
      name,
      contribution_bdt: Number.isFinite(rawContribution)
        ? Math.max(0, Math.round(rawContribution))
        : 0,
      reveals: Number.isFinite(rawReveals)
        ? Math.max(0, Math.round(rawReveals))
        : 0,
    });
  }

  return participants;
}

/**
 * Explicitly projects a raw `ad_pool_cycles` row down to `PublicAdPoolCycleDTO` fields only.
 * Defense-in-depth guarantee: strips any unexpected columns/PII and sanitizes `proof_screenshot_url`
 * to strict `https://` URLs before leaving the server data layer.
 *
 * @param row - Raw row returned from Supabase `ad_pool_cycles` query.
 * @returns Strictly narrowed `PublicAdPoolCycleDTO`.
 */
export function toPublicAdPoolCycleDTO(
  row: Tables<"ad_pool_cycles">
): PublicAdPoolCycleDTO {
  const totalSpend = Number(row.total_spend_bdt ?? 0);
  const leadsGenerated = Number(row.leads_generated ?? 0);

  return {
    id: row.id,
    cluster_id: String(row.cluster_id ?? "").trim(),
    week_start: String(row.week_start ?? "").trim(),
    total_spend_bdt: Number.isFinite(totalSpend)
      ? Math.max(0, Math.round(totalSpend))
      : 0,
    participating_kitchens: parsePublicAdPoolParticipants(
      row.participating_kitchens
    ),
    leads_generated: Number.isFinite(leadsGenerated)
      ? Math.max(0, Math.round(leadsGenerated))
      : 0,
    proof_screenshot_url: sanitizePublicAdPoolProofUrl(
      row.proof_screenshot_url
    ),
    published_at: String(row.published_at ?? "").trim(),
  };
}

async function fetchPublishedAdPoolCyclesRaw(): Promise<PublicAdPoolCycleDTO[]> {
  if (!hasPublicSupabaseEnv()) {
    return [];
  }

  try {
    const supabase = createSupabaseAnonClient();
    const { data, error } = await supabase
      .from("ad_pool_cycles")
      .select(PUBLIC_AD_POOL_CYCLE_COLUMNS)
      .not("published_at", "is", null)
      .order("week_start", { ascending: false })
      .limit(50);

    if (error || !Array.isArray(data)) {
      if (error) {
        console.warn(
          `[kitchens/service] Falling back to empty Co-Op ad ledger due to Supabase error: ${error.message}`
        );
      }
      return [];
    }

    return (data as Tables<"ad_pool_cycles">[])
      .filter((row) => Boolean(row.published_at))
      .map(toPublicAdPoolCycleDTO);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown error";
    console.warn(
      `[kitchens/service] Falling back to empty Co-Op ad ledger: ${reason}`
    );
    return [];
  }
}

const getCachedPublishedAdPoolCycles = unstable_cache(
  fetchPublishedAdPoolCyclesRaw,
  ["hk-public-ad-pool-cycles-v1"],
  { revalidate: 300, tags: ["ad-pool"] }
);

/**
 * Lists published weekly Co-Op Meta Ad pool cycles (`published_at IS NOT NULL`,
 * newest `week_start` first) via the stateless `anon` Supabase client.
 * Tagged with `["ad-pool"]` for 5-minute ISR + immediate `/admin` invalidation.
 * Returns an honest empty array (`[]`) when offline or before the first cluster cycle launches.
 *
 * @returns Strictly public list of published Co-Op ad pool cycles (zero PII/contacts).
 */
export async function listPublishedAdPoolCycles(): Promise<
  PublicAdPoolCycleDTO[]
> {
  if (process.env.VITEST) {
    return fetchPublishedAdPoolCyclesRaw();
  }

  try {
    return await getCachedPublishedAdPoolCycles();
  } catch {
    return fetchPublishedAdPoolCyclesRaw();
  }
}

const LOCAL_FOOD_FALLBACKS_BY_CATEGORY: Record<
  PublicMenuItemDTO["category"],
  string
> = {
  demo: "/images/food/grilled-chicken-red-rice.webp",
  daily: "/images/food/rui-fish-curry.webp",
  weekly: "/images/food/dal-sabzi-thali.webp",
  monthly: "/images/food/bhuna-khichuri-egg.webp",
};

/**
 * Resolves a guaranteed-valid visual meal photograph for a public dish card:
 * `item.image_url` -> non-placeholder `kitchen.hero_image_url` -> category-mapped local `.webp`.
 */
export function resolveDishImageUrl(
  item: Pick<PublicMenuItemDTO, "image_url" | "category">,
  kitchenHeroUrl: string | null | undefined
): string {
  const itemImg = item.image_url?.trim();
  if (itemImg) {
    return itemImg;
  }
  const hero = kitchenHeroUrl?.trim();
  if (
    hero &&
    hero !== "/images/sample-meal-1.svg" &&
    hero !== "/images/sample-meal-1.webp"
  ) {
    return hero;
  }
  return (
    LOCAL_FOOD_FALLBACKS_BY_CATEGORY[item.category] ??
    "/images/food/grilled-chicken-red-rice.webp"
  );
}

function buildFallbackDishFeed(
  kitchens: readonly PublicKitchenDTO[]
): PublicDishDTO[] {
  const kitchenById = new Map(kitchens.map((k) => [k.id, k]));
  const result: PublicDishDTO[] = [];
  for (const rawItem of FALLBACK_SAMPLE_MENU_ITEMS) {
    if (!rawItem.is_available) continue;
    const kitchen = kitchenById.get(rawItem.kitchen_id);
    if (!kitchen) continue;
    const item = toPublicMenuItemDTO(rawItem);
    result.push({
      ...item,
      kitchen_slug: kitchen.slug,
      kitchen_name: kitchen.name,
      area_slugs: [...kitchen.area_slugs],
      diet_tags: [...kitchen.diet_tags],
      resolved_image_url: resolveDishImageUrl(item, kitchen.hero_image_url),
    });
  }
  return result;
}

async function fetchPublicDishFeedRaw(): Promise<PublicDishDTO[]> {
  const activeKitchens = await fetchAllActiveKitchensRaw();
  if (activeKitchens.length === 0) {
    return [];
  }

  if (!hasPublicSupabaseEnv()) {
    return buildFallbackDishFeed(activeKitchens);
  }

  try {
    const supabase = createSupabaseAnonClient();
    const kitchenById = new Map(activeKitchens.map((k) => [k.id, k]));
    const kitchenIds = activeKitchens.map((k) => k.id);

    const { data, error } = await supabase
      .from("menu_items")
      .select(PUBLIC_MENU_ITEM_COLUMNS)
      .in("kitchen_id", kitchenIds)
      .eq("is_available", true)
      .order("price_bdt", { ascending: true })
      .limit(80);

    if (error || !Array.isArray(data) || data.length === 0) {
      return buildFallbackDishFeed(activeKitchens);
    }

    const dishes: PublicDishDTO[] = [];
    for (const rawRow of data as PublicMenuItemDTO[]) {
      const kitchen = kitchenById.get(rawRow.kitchen_id);
      if (!kitchen) continue;
      const item = toPublicMenuItemDTO(rawRow);
      dishes.push({
        ...item,
        kitchen_slug: kitchen.slug,
        kitchen_name: kitchen.name,
        area_slugs: [...kitchen.area_slugs],
        diet_tags: [...kitchen.diet_tags],
        resolved_image_url: resolveDishImageUrl(item, kitchen.hero_image_url),
      });
    }
    return dishes.length > 0 ? dishes : buildFallbackDishFeed(activeKitchens);
  } catch {
    return buildFallbackDishFeed(activeKitchens);
  }
}

const getCachedPublicDishFeed = unstable_cache(
  fetchPublicDishFeedRaw,
  ["hk-public-dish-feed-v1"],
  { revalidate: 300, tags: ["kitchens"] }
);

/**
 * Lists available public dishes across all active Dhaka kitchens using explicit
 * `PUBLIC_MENU_ITEM_COLUMNS` + `PUBLIC_KITCHEN_COLUMNS` projections (zero contact leakage).
 */
export async function listPublicDishFeed(): Promise<PublicDishDTO[]> {
  if (process.env.VITEST) {
    return fetchPublicDishFeedRaw();
  }
  try {
    return await getCachedPublicDishFeed();
  } catch {
    return fetchPublicDishFeedRaw();
  }
}

/**
 * Returns the aggregate number of WhatsApp unlocks for a given kitchen (zero PII).
 * Safe to render publicly as a social-proof trust signal (U11).
 */
export async function getKitchenUnlockCount(kitchenId: string): Promise<number> {
  try {
    const admin = createSupabaseAdminClient();
    const { count, error } = await admin
      .from("lead_reveals")
      .select("id", { count: "exact", head: true })
      .eq("target_type", "kitchen")
      .eq("target_id", kitchenId);

    if (error || typeof count !== "number") return 0;
    return count;
  } catch {
    return 0;
  }
}

/**
 * Formats a concise dated verification badge label for checked/verified kitchens (U11).
 */
export function formatCheckedBadge(
  tier: PublicKitchenDTO["verification_tier"],
  checkedMonth = "Dec 2026"
): string | null {
  if (tier === "verified_partner") return `Verified · ${checkedMonth}`;
  if (tier === "tasted") return `Taste Checked · ${checkedMonth}`;
  return null;
}
