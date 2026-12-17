import "server-only";
/**
 * Public vetted online fitness coach directory data-access service for `/diet` Option 3.
 * Enforces explicit `PUBLIC_COACH_COLUMNS` projection and `toPublicCoachDTO` sanitization
 * so locked `coach_contacts` (WhatsApp numbers, booking notes) are structurally unreachable
 * before an authenticated `reveal_contact_and_log` RPC call.
 * Implements docs/02-PRD.md (Story 5.3), docs/04-DATABASE-RLS.md (§4), and AGENTS.md (§4.1–§4.2).
 */
import { unstable_cache } from "next/cache";

import { createSupabaseAnonClient } from "@/lib/supabase/server";
import type { PublicCoachDTO } from "@/lib/supabase/types";

/**
 * Explicit column allow-list for public active coaches (`public.coaches`).
 * Never use `SELECT *` and never join `coach_contacts` (`AGENTS.md` §4.1).
 */
export const PUBLIC_COACH_COLUMNS =
  "id, name, specialty, fee_bdt, bio, avatar_url, is_active, created_at" as const;

/**
 * Stable offline/CI sample coach UUID matching `OFFLINE_SAMPLE_CONTACTS.coach` in
 * `src/modules/kitchens/reveal-service.ts` so local dev, Vitest, and Playwright E2E
 * can test the full Option 3 reveal flow without live Supabase credentials.
 */
export const SAMPLE_COACH_ID = "00000000-0000-4000-8000-000000000002" as const;

/**
 * Offline/CI sample seed fallback matching `003_seed_dhaka_areas_and_sample_data.sql`.
 * Strictly public fields only — ZERO WhatsApp numbers or private contact metadata.
 */
export const FALLBACK_SAMPLE_COACHES: readonly PublicCoachDTO[] = [
  {
    id: SAMPLE_COACH_ID,
    name: "[SAMPLE] Coach Arafat",
    specialty: "Fat Loss & Deshi Hostel Macros",
    fee_bdt: 1500,
    bio: "Sample dev coach entry for testing Option 3 Diet tab & polymorphic WhatsApp reveal.",
    avatar_url: null,
  },
] as const;

/**
 * Raw row shape accepted by `toPublicCoachDTO` (includes optional metadata columns
 * selected in `PUBLIC_COACH_COLUMNS` while strictly discarding any extra keys).
 */
export type CoachProjectionInput = PublicCoachDTO & {
  readonly is_active?: boolean;
  readonly created_at?: string;
};

function hasPublicSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  );
}

/**
 * Validates coach avatar URLs so only safe `https://` or local `/...` image paths
 * reach client markup (rejecting `javascript:`, `data:`, or whitespace-only values).
 */
function sanitizeCoachAvatarUrl(url: string | null | undefined): string | null {
  const trimmed = url?.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Explicitly projects any raw database row down to the 6 safe `PublicCoachDTO` fields.
 *
 * Why defense-in-depth sanitization: Even if a future query or mock accidentally
 * attaches `whatsapp_number`, `coach_contacts`, `booking_note`, or other private
 * properties onto a coach row, constructing a brand-new object from the allow-list
 * guarantees zero contact leakage across the Next.js RSC boundary (`AGENTS.md` §4.1).
 *
 * @param row - Raw coach row returned from `public.coaches` query.
 * @returns Strictly narrowed `PublicCoachDTO` with zero contact fields.
 */
export function toPublicCoachDTO(row: CoachProjectionInput): PublicCoachDTO {
  const numericFee = Number(row.fee_bdt);
  return {
    id: String(row.id),
    name: String(row.name).trim(),
    specialty: String(row.specialty).trim(),
    fee_bdt: Number.isFinite(numericFee) && numericFee >= 0 ? Math.round(numericFee) : 0,
    bio: String(row.bio).trim(),
    avatar_url: sanitizeCoachAvatarUrl(row.avatar_url),
  };
}

async function fetchAllActiveCoachesRaw(): Promise<PublicCoachDTO[]> {
  if (!hasPublicSupabaseEnv()) {
    return FALLBACK_SAMPLE_COACHES.map(toPublicCoachDTO);
  }

  try {
    const supabase = createSupabaseAnonClient();
    const { data, error } = await supabase
      .from("coaches")
      .select(PUBLIC_COACH_COLUMNS)
      .eq("is_active", true)
      .order("fee_bdt", { ascending: true })
      .order("created_at", { ascending: false });

    if (error || !data) {
      console.warn(
        `[diet-engine/coach-service] Falling back to sample coach due to Supabase error: ${error?.message ?? "empty response"}`
      );
      return FALLBACK_SAMPLE_COACHES.map(toPublicCoachDTO);
    }

    return (data as CoachProjectionInput[]).map(toPublicCoachDTO);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown error";
    console.warn(`[diet-engine/coach-service] Falling back to sample coach: ${reason}`);
    return FALLBACK_SAMPLE_COACHES.map(toPublicCoachDTO);
  }
}

const getCachedPublicCoaches = unstable_cache(
  fetchAllActiveCoachesRaw,
  ["hk-public-coaches-v1"],
  { revalidate: 300, tags: ["coaches"] }
);

/**
 * Fetches active vetted Bangladeshi online coaches using explicit `PUBLIC_COACH_COLUMNS`
 * (`PublicCoachDTO`), cached for 5 minutes with tag `["coaches"]` for ISR parity.
 * Gracefully falls back to `[SAMPLE] Coach Arafat` when Supabase env vars are unset
 * (never exposing any phone number or `coach_contacts` data).
 *
 * @returns Strictly public list of active coaches (zero contact or phone fields).
 */
export async function listPublicCoaches(): Promise<PublicCoachDTO[]> {
  if (process.env.VITEST) {
    return fetchAllActiveCoachesRaw();
  }

  try {
    return await getCachedPublicCoaches();
  } catch {
    // Fallback when invoked outside Next.js incremental cache context.
    return fetchAllActiveCoachesRaw();
  }
}
