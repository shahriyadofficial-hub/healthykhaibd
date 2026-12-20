/**
 * Server-side domain service for HealthyBuddy accountability matching,
 * connections, 3-message pre-accept stranger cap, block isolation, and reports.
 * Implements docs/MVP-EVOLUTION-PLAN.md (§3.A, §3.B, §3.C, §3.D).
 */
import "server-only";
import { randomUUID } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  BuddyAvatarId,
  BuddyConnectionStatus,
  BuddyMessageType,
  OjonGoalType,
  PublicBuddyDTO,
  Tables,
} from "@/lib/supabase/types";
import {
  BUDDY_AUTO_HIDE_REPORT_THRESHOLD,
  BUDDY_MAX_ACCEPTED_CONNECTIONS,
  BUDDY_MAX_PRE_ACCEPT_MESSAGES,
  type BuddyConnectionPatchAction,
  type BuddyMessageSendInput,
  type BuddyProfileCreateInput,
  type BuddyProfilePatchInput,
  type BuddyReportCreateInput,
} from "./schemas";

export type BuddyProfileRow = Tables<"buddy_profiles">;
export type BuddyConnectionRow = Tables<"buddy_connections">;
export type BuddyMessageRow = Tables<"buddy_messages">;
export type BuddyReportRow = Tables<"buddy_reports">;

export type BuddyServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: { code: string; message: string } };

/**
 * Computes a privacy-safe streak tier so users with similar consistency rank closer.
 */
function getStreakTier(streakCount: number): number {
  if (streakCount >= 21) return 3;
  if (streakCount >= 7) return 2;
  if (streakCount >= 1) return 1;
  return 0;
}

/**
 * Computes HealthyBuddy match score and human-readable reasons between two profiles:
 * - Shared `goal_type`: `+3`
 * - Same bucketed `weight_zone`: `+2`
 * - Same Dhaka `area_slug`: `+2`
 * - Similar `streak_tier`: `+1`
 *
 * @param viewer - Current user's buddy profile.
 * @param candidate - Potential buddy profile.
 * @returns Match score (0–8) and concise reason badges.
 */
export function computeBuddyMatchScore(
  viewer: Pick<
    BuddyProfileRow,
    "goal_type" | "weight_zone" | "area_slug" | "streak_count"
  >,
  candidate: Pick<
    BuddyProfileRow,
    "goal_type" | "weight_zone" | "area_slug" | "streak_count"
  >
): { score: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];

  if (viewer.goal_type === candidate.goal_type) {
    score += 3;
    reasons.push("Same goal");
  }

  if (
    viewer.weight_zone.trim().toLowerCase() ===
    candidate.weight_zone.trim().toLowerCase()
  ) {
    score += 2;
    reasons.push("Same weight zone");
  }

  if (
    viewer.area_slug &&
    candidate.area_slug &&
    viewer.area_slug === candidate.area_slug
  ) {
    score += 2;
    reasons.push("Same area");
  }

  if (getStreakTier(viewer.streak_count) === getStreakTier(candidate.streak_count)) {
    score += 1;
    reasons.push("Similar streak");
  }

  return { score, reasons };
}

/**
 * Canonical unordered pair key matching the Postgres unique index
 * `(LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id))`.
 */
function canonicalPairKey(userA: string, userB: string): string {
  return userA < userB ? `${userA}:${userB}` : `${userB}:${userA}`;
}

/**
 * Projects a raw `buddy_profiles` row into a safe `PublicBuddyDTO` with zero PII.
 */
export function toPublicBuddyDTO(
  row: BuddyProfileRow,
  viewer: BuddyProfileRow | null,
  connection: BuddyConnectionRow | null
): PublicBuddyDTO {
  const match = viewer
    ? computeBuddyMatchScore(viewer, row)
    : { score: 0, reasons: [] as string[] };

  return {
    user_id: row.user_id,
    handle: row.handle,
    avatar_id: row.avatar_id as BuddyAvatarId,
    goal_type: row.goal_type as OjonGoalType,
    weight_zone: row.weight_zone,
    area_slug: row.area_slug,
    bio_short: row.bio_short,
    streak_count: row.streak_count,
    ojon_score: row.ojon_score,
    match_score: match.score,
    match_reasons: match.reasons,
    connection_status: (connection?.status as BuddyConnectionStatus) ?? null,
    connection_id: connection?.id ?? null,
    is_incoming_request:
      connection?.status === "pending" &&
      viewer !== null &&
      connection.addressee_id === viewer.user_id,
  };
}

// ---------------------------------------------------------------------------
// Offline dev/CI in-memory parity store (matches src/modules/auth/session.ts)
// Active ONLY when Supabase admin credentials are unset outside Vercel prod
// and outside Vitest (where Supabase clients or store helpers are tested).
// ---------------------------------------------------------------------------

interface OfflineBuddyStore {
  profiles: Map<string, BuddyProfileRow>;
  connections: Map<string, BuddyConnectionRow>;
  messages: BuddyMessageRow[];
  reports: BuddyReportRow[];
  seeded: boolean;
}

const globalForBuddy = globalThis as typeof globalThis & {
  __hkOfflineBuddyStore?: OfflineBuddyStore;
};

function hasSupabaseAdminEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

/**
 * Returns true when the process-local offline fallback store should be used.
 * Matches `isOfflineAuthFallbackEnabled()` in `src/modules/auth/session.ts`.
 */
export function isOfflineBuddyFallbackEnabled(): boolean {
  if (process.env.VERCEL === "1") {
    return false;
  }
  return !hasSupabaseAdminEnv();
}

const SEEDED_OFFLINE_PROFILES: ReadonlyArray<BuddyProfileRow> = [
  {
    user_id: "00000000-0000-4000-8000-00000000b001",
    handle: "MirpurRunner",
    avatar_id: "running_shoe",
    goal_type: "fat_loss",
    weight_zone: "70-79 kg",
    area_slug: "mirpur",
    bio_short: "Morning walks and lighter dinners before Eid.",
    streak_count: 9,
    ojon_score: 78,
    is_discoverable: true,
    updated_at: "2026-12-01T08:00:00.000Z",
  },
  {
    user_id: "00000000-0000-4000-8000-00000000b002",
    handle: "DhanmondiLifter",
    avatar_id: "dumbbell",
    goal_type: "muscle_gain",
    weight_zone: "60-69 kg",
    area_slug: "dhanmondi",
    bio_short: "Chasing 110g protein daily on a student budget.",
    streak_count: 14,
    ojon_score: 84,
    is_discoverable: true,
    updated_at: "2026-12-02T09:00:00.000Z",
  },
  {
    user_id: "00000000-0000-4000-8000-00000000b003",
    handle: "ChaLover_24",
    avatar_id: "tea_cup",
    goal_type: "budget_clean",
    weight_zone: "60-69 kg",
    area_slug: "banani",
    bio_short: "Less sugar in cha, home-cooked lunch under 180 taka.",
    streak_count: 5,
    ojon_score: 71,
    is_discoverable: true,
    updated_at: "2026-12-03T10:00:00.000Z",
  },
  {
    user_id: "00000000-0000-4000-8000-00000000b004",
    handle: "RutiFan_07",
    avatar_id: "bowl",
    goal_type: "everyday_fit",
    weight_zone: "50-59 kg",
    area_slug: "uttara",
    bio_short: "Two eggs, dal, and steady steps every evening.",
    streak_count: 11,
    ojon_score: 80,
    is_discoverable: true,
    updated_at: "2026-12-04T11:00:00.000Z",
  },
  {
    user_id: "00000000-0000-4000-8000-00000000b005",
    handle: "BiryaniSurvivor",
    avatar_id: "boiled_egg",
    goal_type: "fat_loss",
    weight_zone: "80-89 kg",
    area_slug: "mirpur",
    bio_short: "One cheat meal a week, clean khichuri the rest.",
    streak_count: 4,
    ojon_score: 66,
    is_discoverable: true,
    updated_at: "2026-12-05T12:00:00.000Z",
  },
];

function getOfflineStore(): OfflineBuddyStore {
  if (!globalForBuddy.__hkOfflineBuddyStore) {
    globalForBuddy.__hkOfflineBuddyStore = {
      profiles: new Map<string, BuddyProfileRow>(),
      connections: new Map<string, BuddyConnectionRow>(),
      messages: [],
      reports: [],
      seeded: false,
    };
  }
  const store = globalForBuddy.__hkOfflineBuddyStore;
  if (!store.seeded && !process.env.VITEST) {
    for (const profile of SEEDED_OFFLINE_PROFILES) {
      store.profiles.set(profile.user_id, { ...profile });
    }
    store.seeded = true;
  }
  return store;
}

/**
 * Resets the offline buddy store for deterministic unit tests.
 */
export function resetOfflineBuddyStore(): void {
  globalForBuddy.__hkOfflineBuddyStore = {
    profiles: new Map<string, BuddyProfileRow>(),
    connections: new Map<string, BuddyConnectionRow>(),
    messages: [],
    reports: [],
    seeded: true,
  };
}

// ---------------------------------------------------------------------------
// Profile Operations
// ---------------------------------------------------------------------------

export async function getBuddyProfile(
  userId: string
): Promise<BuddyServiceResult<BuddyProfileRow | null>> {
  if (isOfflineBuddyFallbackEnabled()) {
    const row = getOfflineStore().profiles.get(userId) ?? null;
    return { ok: true, data: row };
  }

  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("buddy_profiles")
    .select(
      "user_id, handle, avatar_id, goal_type, weight_zone, area_slug, bio_short, streak_count, ojon_score, is_discoverable, updated_at"
    )
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    return {
      ok: false,
      status: 500,
      error: { code: "DB_ERROR", message: "Could not load buddy profile." },
    };
  }

  return { ok: true, data: data ?? null };
}

export async function createOrUpsertBuddyProfile(
  userId: string,
  input: BuddyProfileCreateInput
): Promise<BuddyServiceResult<BuddyProfileRow>> {
  const now = new Date().toISOString();

  if (isOfflineBuddyFallbackEnabled()) {
    const store = getOfflineStore();
    for (const [existingUserId, existingProfile] of store.profiles.entries()) {
      if (
        existingUserId !== userId &&
        existingProfile.handle.toLowerCase() === input.handle.toLowerCase()
      ) {
        return {
          ok: false,
          status: 409,
          error: {
            code: "HANDLE_TAKEN",
            message: "That handle is already taken. Try another one.",
          },
        };
      }
    }

    const row: BuddyProfileRow = {
      user_id: userId,
      handle: input.handle,
      avatar_id: input.avatar_id,
      goal_type: input.goal_type,
      weight_zone: input.weight_zone,
      area_slug: input.area_slug ?? null,
      bio_short: input.bio_short ?? null,
      streak_count: input.streak_count ?? 0,
      ojon_score: input.ojon_score ?? null,
      is_discoverable: input.is_discoverable ?? true,
      updated_at: now,
    };
    store.profiles.set(userId, row);
    return { ok: true, data: row };
  }

  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("buddy_profiles")
    .upsert(
      {
        user_id: userId,
        handle: input.handle,
        avatar_id: input.avatar_id,
        goal_type: input.goal_type,
        weight_zone: input.weight_zone,
        area_slug: input.area_slug ?? null,
        bio_short: input.bio_short ?? null,
        streak_count: input.streak_count ?? 0,
        ojon_score: input.ojon_score ?? null,
        is_discoverable: input.is_discoverable ?? true,
        updated_at: now,
      },
      { onConflict: "user_id" }
    )
    .select(
      "user_id, handle, avatar_id, goal_type, weight_zone, area_slug, bio_short, streak_count, ojon_score, is_discoverable, updated_at"
    )
    .single();

  if (error) {
    if (error.code === "23505") {
      return {
        ok: false,
        status: 409,
        error: {
          code: "HANDLE_TAKEN",
          message: "That handle is already taken. Try another one.",
        },
      };
    }
    return {
      ok: false,
      status: 500,
      error: { code: "DB_ERROR", message: "Could not save buddy profile." },
    };
  }

  return { ok: true, data };
}

export async function updateBuddyProfile(
  userId: string,
  patch: BuddyProfilePatchInput
): Promise<BuddyServiceResult<BuddyProfileRow>> {
  const now = new Date().toISOString();

  if (isOfflineBuddyFallbackEnabled()) {
    const store = getOfflineStore();
    const existing = store.profiles.get(userId);
    if (!existing) {
      return {
        ok: false,
        status: 404,
        error: {
          code: "PROFILE_NOT_FOUND",
          message: "Set up your HealthyBuddy profile first.",
        },
      };
    }

    if (patch.handle) {
      for (const [otherId, other] of store.profiles.entries()) {
        if (
          otherId !== userId &&
          other.handle.toLowerCase() === patch.handle.toLowerCase()
        ) {
          return {
            ok: false,
            status: 409,
            error: {
              code: "HANDLE_TAKEN",
              message: "That handle is already taken. Try another one.",
            },
          };
        }
      }
    }

    const updated: BuddyProfileRow = {
      ...existing,
      ...patch,
      updated_at: now,
    };
    store.profiles.set(userId, updated);
    return { ok: true, data: updated };
  }

  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("buddy_profiles")
    .update({ ...patch, updated_at: now })
    .eq("user_id", userId)
    .select(
      "user_id, handle, avatar_id, goal_type, weight_zone, area_slug, bio_short, streak_count, ojon_score, is_discoverable, updated_at"
    )
    .maybeSingle();

  if (error) {
    if (error.code === "23505") {
      return {
        ok: false,
        status: 409,
        error: {
          code: "HANDLE_TAKEN",
          message: "That handle is already taken. Try another one.",
        },
      };
    }
    return {
      ok: false,
      status: 500,
      error: { code: "DB_ERROR", message: "Could not update buddy profile." },
    };
  }

  if (!data) {
    return {
      ok: false,
      status: 404,
      error: {
        code: "PROFILE_NOT_FOUND",
        message: "Set up your HealthyBuddy profile first.",
      },
    };
  }

  return { ok: true, data };
}

// ---------------------------------------------------------------------------
// Discovery Operations
// ---------------------------------------------------------------------------

export async function discoverBuddies(
  userId: string
): Promise<
  BuddyServiceResult<{ matches: PublicBuddyDTO[]; people: PublicBuddyDTO[] }>
> {
  if (isOfflineBuddyFallbackEnabled()) {
    const store = getOfflineStore();
    const viewer = store.profiles.get(userId) ?? null;

    const connectionsByPeer = new Map<string, BuddyConnectionRow>();
    const blockedPeers = new Set<string>();

    for (const conn of store.connections.values()) {
      if (conn.requester_id !== userId && conn.addressee_id !== userId) continue;
      const peerId =
        conn.requester_id === userId ? conn.addressee_id : conn.requester_id;
      if (conn.status === "blocked") {
        blockedPeers.add(peerId);
      } else {
        connectionsByPeer.set(peerId, conn);
      }
    }

    const candidates: PublicBuddyDTO[] = [];
    for (const profile of store.profiles.values()) {
      if (profile.user_id === userId) continue;
      if (!profile.is_discoverable) continue;
      if (blockedPeers.has(profile.user_id)) continue;

      const conn = connectionsByPeer.get(profile.user_id) ?? null;
      candidates.push(toPublicBuddyDTO(profile, viewer, conn));
    }

    const matches = [...candidates]
      .filter((c) => c.match_score > 0 || !viewer)
      .sort(
        (a, b) =>
          b.match_score - a.match_score || b.streak_count - a.streak_count
      );

    const people = [...candidates].sort(
      (a, b) => b.streak_count - a.streak_count || b.match_score - a.match_score
    );

    return { ok: true, data: { matches, people } };
  }

  const supabase = createSupabaseAdminClient();
  const [viewerRes, profilesRes, connectionsRes] = await Promise.all([
    supabase
      .from("buddy_profiles")
      .select(
        "user_id, handle, avatar_id, goal_type, weight_zone, area_slug, bio_short, streak_count, ojon_score, is_discoverable, updated_at"
      )
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("buddy_profiles")
      .select(
        "user_id, handle, avatar_id, goal_type, weight_zone, area_slug, bio_short, streak_count, ojon_score, is_discoverable, updated_at"
      )
      .eq("is_discoverable", true)
      .neq("user_id", userId)
      .limit(100),
    supabase
      .from("buddy_connections")
      .select("id, requester_id, addressee_id, status, created_at, updated_at")
      .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`),
  ]);

  if (viewerRes.error || profilesRes.error || connectionsRes.error) {
    return {
      ok: false,
      status: 500,
      error: { code: "DB_ERROR", message: "Could not load buddy matches." },
    };
  }

  const viewer = viewerRes.data ?? null;
  const connectionsByPeer = new Map<string, BuddyConnectionRow>();
  const blockedPeers = new Set<string>();

  for (const conn of connectionsRes.data ?? []) {
    const peerId =
      conn.requester_id === userId ? conn.addressee_id : conn.requester_id;
    if (conn.status === "blocked") {
      blockedPeers.add(peerId);
    } else {
      connectionsByPeer.set(peerId, conn);
    }
  }

  const candidates = (profilesRes.data ?? [])
    .filter((p) => !blockedPeers.has(p.user_id))
    .map((p) =>
      toPublicBuddyDTO(p, viewer, connectionsByPeer.get(p.user_id) ?? null)
    );

  const matches = [...candidates]
    .filter((c) => c.match_score > 0 || !viewer)
    .sort(
      (a, b) => b.match_score - a.match_score || b.streak_count - a.streak_count
    );

  const people = [...candidates].sort(
    (a, b) => b.streak_count - a.streak_count || b.match_score - a.match_score
  );

  return { ok: true, data: { matches, people } };
}

// ---------------------------------------------------------------------------
// Connection Operations (Multi-buddy cap: 10 accepted)
// ---------------------------------------------------------------------------

export async function listBuddyConnections(
  userId: string
): Promise<
  BuddyServiceResult<{
    buddies: PublicBuddyDTO[];
    incoming: PublicBuddyDTO[];
    outgoing: PublicBuddyDTO[];
  }>
> {
  if (isOfflineBuddyFallbackEnabled()) {
    const store = getOfflineStore();
    const viewer = store.profiles.get(userId) ?? null;
    const buddies: PublicBuddyDTO[] = [];
    const incoming: PublicBuddyDTO[] = [];
    const outgoing: PublicBuddyDTO[] = [];

    for (const conn of store.connections.values()) {
      if (conn.requester_id !== userId && conn.addressee_id !== userId) continue;
      if (conn.status === "blocked" || conn.status === "declined") continue;

      const peerId =
        conn.requester_id === userId ? conn.addressee_id : conn.requester_id;
      const peerProfile = store.profiles.get(peerId);
      if (!peerProfile) continue;

      const dto = toPublicBuddyDTO(peerProfile, viewer, conn);
      if (conn.status === "accepted") {
        buddies.push(dto);
      } else if (conn.status === "pending") {
        if (conn.addressee_id === userId) incoming.push(dto);
        else outgoing.push(dto);
      }
    }

    return { ok: true, data: { buddies, incoming, outgoing } };
  }

  const supabase = createSupabaseAdminClient();
  const [viewerRes, connRes] = await Promise.all([
    supabase
      .from("buddy_profiles")
      .select(
        "user_id, handle, avatar_id, goal_type, weight_zone, area_slug, bio_short, streak_count, ojon_score, is_discoverable, updated_at"
      )
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("buddy_connections")
      .select("id, requester_id, addressee_id, status, created_at, updated_at")
      .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
      .in("status", ["pending", "accepted"]),
  ]);

  if (viewerRes.error || connRes.error) {
    return {
      ok: false,
      status: 500,
      error: { code: "DB_ERROR", message: "Could not load buddy connections." },
    };
  }

  const conns = connRes.data ?? [];
  const peerIds = conns.map((c) =>
    c.requester_id === userId ? c.addressee_id : c.requester_id
  );

  if (peerIds.length === 0) {
    return { ok: true, data: { buddies: [], incoming: [], outgoing: [] } };
  }

  const peersRes = await supabase
    .from("buddy_profiles")
    .select(
      "user_id, handle, avatar_id, goal_type, weight_zone, area_slug, bio_short, streak_count, ojon_score, is_discoverable, updated_at"
    )
    .in("user_id", peerIds);

  if (peersRes.error) {
    return {
      ok: false,
      status: 500,
      error: { code: "DB_ERROR", message: "Could not load buddy profiles." },
    };
  }

  const peerMap = new Map<string, BuddyProfileRow>();
  for (const p of peersRes.data ?? []) peerMap.set(p.user_id, p);

  const viewer = viewerRes.data ?? null;
  const buddies: PublicBuddyDTO[] = [];
  const incoming: PublicBuddyDTO[] = [];
  const outgoing: PublicBuddyDTO[] = [];

  for (const conn of conns) {
    const peerId =
      conn.requester_id === userId ? conn.addressee_id : conn.requester_id;
    const peerProfile = peerMap.get(peerId);
    if (!peerProfile) continue;

    const dto = toPublicBuddyDTO(peerProfile, viewer, conn);
    if (conn.status === "accepted") {
      buddies.push(dto);
    } else if (conn.status === "pending") {
      if (conn.addressee_id === userId) incoming.push(dto);
      else outgoing.push(dto);
    }
  }

  return { ok: true, data: { buddies, incoming, outgoing } };
}

export async function sendBuddyRequest(
  requesterId: string,
  addresseeId: string
): Promise<BuddyServiceResult<BuddyConnectionRow>> {
  if (requesterId === addresseeId) {
    return {
      ok: false,
      status: 400,
      error: {
        code: "SELF_REQUEST",
        message: "You cannot add yourself as a buddy.",
      },
    };
  }

  const now = new Date().toISOString();

  if (isOfflineBuddyFallbackEnabled()) {
    const store = getOfflineStore();
    if (!store.profiles.has(requesterId)) {
      return {
        ok: false,
        status: 400,
        error: {
          code: "PROFILE_REQUIRED",
          message: "Create your HealthyBuddy profile first.",
        },
      };
    }
    if (!store.profiles.has(addresseeId)) {
      return {
        ok: false,
        status: 404,
        error: {
          code: "PEER_NOT_FOUND",
          message: "That buddy profile could not be found.",
        },
      };
    }

    const pairKey = canonicalPairKey(requesterId, addresseeId);
    const existing = store.connections.get(pairKey);
    if (existing?.status === "blocked") {
      return {
        ok: false,
        status: 403,
        error: {
          code: "BLOCKED",
          message: "You cannot connect with this user.",
        },
      };
    }
    if (existing?.status === "accepted" || existing?.status === "pending") {
      return { ok: true, data: existing };
    }

    const acceptedCount = [...store.connections.values()].filter(
      (c) =>
        c.status === "accepted" &&
        (c.requester_id === requesterId || c.addressee_id === requesterId)
    ).length;
    if (acceptedCount >= BUDDY_MAX_ACCEPTED_CONNECTIONS) {
      return {
        ok: false,
        status: 409,
        error: {
          code: "MAX_BUDDIES_REACHED",
          message: `You can have up to ${BUDDY_MAX_ACCEPTED_CONNECTIONS} active buddies.`,
        },
      };
    }

    const row: BuddyConnectionRow = {
      id: existing?.id ?? randomUUID(),
      requester_id: requesterId,
      addressee_id: addresseeId,
      status: "pending",
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };
    store.connections.set(pairKey, row);
    return { ok: true, data: row };
  }

  const supabase = createSupabaseAdminClient();
  const [requesterProfRes, addresseeProfRes, existingRes, acceptedCountRes] =
    await Promise.all([
      supabase
        .from("buddy_profiles")
        .select("user_id")
        .eq("user_id", requesterId)
        .maybeSingle(),
      supabase
        .from("buddy_profiles")
        .select("user_id")
        .eq("user_id", addresseeId)
        .maybeSingle(),
      supabase
        .from("buddy_connections")
        .select("id, requester_id, addressee_id, status, created_at, updated_at")
        .or(
          `and(requester_id.eq.${requesterId},addressee_id.eq.${addresseeId}),and(requester_id.eq.${addresseeId},addressee_id.eq.${requesterId})`
        )
        .maybeSingle(),
      supabase
        .from("buddy_connections")
        .select("id", { count: "exact", head: true })
        .eq("status", "accepted")
        .or(`requester_id.eq.${requesterId},addressee_id.eq.${requesterId}`),
    ]);

  if (!requesterProfRes.data) {
    return {
      ok: false,
      status: 400,
      error: {
        code: "PROFILE_REQUIRED",
        message: "Create your HealthyBuddy profile first.",
      },
    };
  }
  if (!addresseeProfRes.data) {
    return {
      ok: false,
      status: 404,
      error: {
        code: "PEER_NOT_FOUND",
        message: "That buddy profile could not be found.",
      },
    };
  }

  const existing = existingRes.data ?? null;
  if (existing?.status === "blocked") {
    return {
      ok: false,
      status: 403,
      error: { code: "BLOCKED", message: "You cannot connect with this user." },
    };
  }
  if (existing?.status === "accepted" || existing?.status === "pending") {
    return { ok: true, data: existing };
  }

  if ((acceptedCountRes.count ?? 0) >= BUDDY_MAX_ACCEPTED_CONNECTIONS) {
    return {
      ok: false,
      status: 409,
      error: {
        code: "MAX_BUDDIES_REACHED",
        message: `You can have up to ${BUDDY_MAX_ACCEPTED_CONNECTIONS} active buddies.`,
      },
    };
  }

  if (existing) {
    const { data, error } = await supabase
      .from("buddy_connections")
      .update({
        requester_id: requesterId,
        addressee_id: addresseeId,
        status: "pending",
        updated_at: now,
      })
      .eq("id", existing.id)
      .select("id, requester_id, addressee_id, status, created_at, updated_at")
      .single();

    if (error) {
      return {
        ok: false,
        status: 500,
        error: { code: "DB_ERROR", message: "Could not send buddy request." },
      };
    }
    return { ok: true, data };
  }

  const { data, error } = await supabase
    .from("buddy_connections")
    .insert({
      requester_id: requesterId,
      addressee_id: addresseeId,
      status: "pending",
      created_at: now,
      updated_at: now,
    })
    .select("id, requester_id, addressee_id, status, created_at, updated_at")
    .single();

  if (error) {
    return {
      ok: false,
      status: 500,
      error: { code: "DB_ERROR", message: "Could not send buddy request." },
    };
  }

  return { ok: true, data };
}

export async function updateBuddyConnection(
  actorId: string,
  peerId: string,
  action: BuddyConnectionPatchAction
): Promise<BuddyServiceResult<{ status: BuddyConnectionStatus | "removed" }>> {
  if (actorId === peerId) {
    return {
      ok: false,
      status: 400,
      error: { code: "INVALID_PEER", message: "Cannot modify self connection." },
    };
  }

  const now = new Date().toISOString();

  if (isOfflineBuddyFallbackEnabled()) {
    const store = getOfflineStore();
    const pairKey = canonicalPairKey(actorId, peerId);
    const existing = store.connections.get(pairKey);

    if (action === "block") {
      const blockedRow: BuddyConnectionRow = {
        id: existing?.id ?? randomUUID(),
        requester_id: actorId,
        addressee_id: peerId,
        status: "blocked",
        created_at: existing?.created_at ?? now,
        updated_at: now,
      };
      store.connections.set(pairKey, blockedRow);
      return { ok: true, data: { status: "blocked" } };
    }

    if (!existing) {
      return {
        ok: false,
        status: 404,
        error: { code: "CONNECTION_NOT_FOUND", message: "Connection not found." },
      };
    }

    if (existing.status === "blocked") {
      return {
        ok: false,
        status: 403,
        error: { code: "BLOCKED", message: "This connection is blocked." },
      };
    }

    if (action === "remove") {
      store.connections.delete(pairKey);
      return { ok: true, data: { status: "removed" } };
    }

    if (action === "decline") {
      const declined: BuddyConnectionRow = {
        ...existing,
        status: "declined",
        updated_at: now,
      };
      store.connections.set(pairKey, declined);
      return { ok: true, data: { status: "declined" } };
    }

    // action === "accept"
    if (existing.status === "pending" && existing.addressee_id !== actorId) {
      return {
        ok: false,
        status: 403,
        error: {
          code: "FORBIDDEN",
          message: "Only the recipient can accept a pending buddy request.",
        },
      };
    }

    const actorAccepted = [...store.connections.values()].filter(
      (c) =>
        c.status === "accepted" &&
        (c.requester_id === actorId || c.addressee_id === actorId)
    ).length;
    const peerAccepted = [...store.connections.values()].filter(
      (c) =>
        c.status === "accepted" &&
        (c.requester_id === peerId || c.addressee_id === peerId)
    ).length;

    if (
      actorAccepted >= BUDDY_MAX_ACCEPTED_CONNECTIONS ||
      peerAccepted >= BUDDY_MAX_ACCEPTED_CONNECTIONS
    ) {
      return {
        ok: false,
        status: 409,
        error: {
          code: "MAX_BUDDIES_REACHED",
          message: `Each user can have up to ${BUDDY_MAX_ACCEPTED_CONNECTIONS} active buddies.`,
        },
      };
    }

    const accepted: BuddyConnectionRow = {
      ...existing,
      status: "accepted",
      updated_at: now,
    };
    store.connections.set(pairKey, accepted);
    return { ok: true, data: { status: "accepted" } };
  }

  const supabase = createSupabaseAdminClient();
  const { data: existing, error: fetchError } = await supabase
    .from("buddy_connections")
    .select("id, requester_id, addressee_id, status, created_at, updated_at")
    .or(
      `and(requester_id.eq.${actorId},addressee_id.eq.${peerId}),and(requester_id.eq.${peerId},addressee_id.eq.${actorId})`
    )
    .maybeSingle();

  if (fetchError) {
    return {
      ok: false,
      status: 500,
      error: { code: "DB_ERROR", message: "Could not load buddy connection." },
    };
  }

  if (action === "block") {
    if (existing) {
      const { error } = await supabase
        .from("buddy_connections")
        .update({
          requester_id: actorId,
          addressee_id: peerId,
          status: "blocked",
          updated_at: now,
        })
        .eq("id", existing.id);
      if (error) {
        return {
          ok: false,
          status: 500,
          error: { code: "DB_ERROR", message: "Could not block user." },
        };
      }
    } else {
      const { error } = await supabase.from("buddy_connections").insert({
        requester_id: actorId,
        addressee_id: peerId,
        status: "blocked",
        created_at: now,
        updated_at: now,
      });
      if (error) {
        return {
          ok: false,
          status: 500,
          error: { code: "DB_ERROR", message: "Could not block user." },
        };
      }
    }
    return { ok: true, data: { status: "blocked" } };
  }

  if (!existing) {
    return {
      ok: false,
      status: 404,
      error: { code: "CONNECTION_NOT_FOUND", message: "Connection not found." },
    };
  }

  if (existing.status === "blocked") {
    return {
      ok: false,
      status: 403,
      error: { code: "BLOCKED", message: "This connection is blocked." },
    };
  }

  if (action === "remove") {
    const { error } = await supabase
      .from("buddy_connections")
      .delete()
      .eq("id", existing.id);
    if (error) {
      return {
        ok: false,
        status: 500,
        error: { code: "DB_ERROR", message: "Could not remove buddy." },
      };
    }
    return { ok: true, data: { status: "removed" } };
  }

  if (action === "decline") {
    const { error } = await supabase
      .from("buddy_connections")
      .update({ status: "declined", updated_at: now })
      .eq("id", existing.id);
    if (error) {
      return {
        ok: false,
        status: 500,
        error: { code: "DB_ERROR", message: "Could not decline request." },
      };
    }
    return { ok: true, data: { status: "declined" } };
  }

  // action === "accept"
  if (existing.status === "pending" && existing.addressee_id !== actorId) {
    return {
      ok: false,
      status: 403,
      error: {
        code: "FORBIDDEN",
        message: "Only the recipient can accept a pending buddy request.",
      },
    };
  }

  const [actorCountRes, peerCountRes] = await Promise.all([
    supabase
      .from("buddy_connections")
      .select("id", { count: "exact", head: true })
      .eq("status", "accepted")
      .or(`requester_id.eq.${actorId},addressee_id.eq.${actorId}`),
    supabase
      .from("buddy_connections")
      .select("id", { count: "exact", head: true })
      .eq("status", "accepted")
      .or(`requester_id.eq.${peerId},addressee_id.eq.${peerId}`),
  ]);

  if (
    (actorCountRes.count ?? 0) >= BUDDY_MAX_ACCEPTED_CONNECTIONS ||
    (peerCountRes.count ?? 0) >= BUDDY_MAX_ACCEPTED_CONNECTIONS
  ) {
    return {
      ok: false,
      status: 409,
      error: {
        code: "MAX_BUDDIES_REACHED",
        message: `Each user can have up to ${BUDDY_MAX_ACCEPTED_CONNECTIONS} active buddies.`,
      },
    };
  }

  const { error } = await supabase
    .from("buddy_connections")
    .update({ status: "accepted", updated_at: now })
    .eq("id", existing.id);

  if (error) {
    return {
      ok: false,
      status: 500,
      error: { code: "DB_ERROR", message: "Could not accept request." },
    };
  }

  return { ok: true, data: { status: "accepted" } };
}

// ---------------------------------------------------------------------------
// Messages (Block isolation + 3-message pre-accept stranger cap)
// ---------------------------------------------------------------------------

export async function listBuddyMessages(
  userId: string,
  peerId: string
): Promise<
  BuddyServiceResult<{
    messages: BuddyMessageRow[];
    isAccepted: boolean;
    remainingPreAcceptMessages: number | null;
  }>
> {
  if (isOfflineBuddyFallbackEnabled()) {
    const store = getOfflineStore();
    const pairKey = canonicalPairKey(userId, peerId);
    const conn = store.connections.get(pairKey);

    if (conn?.status === "blocked") {
      return {
        ok: false,
        status: 403,
        error: { code: "BLOCKED", message: "Messaging is blocked for this user." },
      };
    }

    const messages = store.messages
      .filter(
        (m) =>
          (m.sender_id === userId && m.receiver_id === peerId) ||
          (m.sender_id === peerId && m.receiver_id === userId)
      )
      .sort((a, b) => a.created_at.localeCompare(b.created_at));

    const isAccepted = conn?.status === "accepted";
    const sentByUser = messages.filter((m) => m.sender_id === userId).length;

    return {
      ok: true,
      data: {
        messages,
        isAccepted,
        remainingPreAcceptMessages: isAccepted
          ? null
          : Math.max(0, BUDDY_MAX_PRE_ACCEPT_MESSAGES - sentByUser),
      },
    };
  }

  const supabase = createSupabaseAdminClient();
  const [connRes, msgRes] = await Promise.all([
    supabase
      .from("buddy_connections")
      .select("status")
      .or(
        `and(requester_id.eq.${userId},addressee_id.eq.${peerId}),and(requester_id.eq.${peerId},addressee_id.eq.${userId})`
      )
      .maybeSingle(),
    supabase
      .from("buddy_messages")
      .select("id, sender_id, receiver_id, message_type, body, created_at")
      .or(
        `and(sender_id.eq.${userId},receiver_id.eq.${peerId}),and(sender_id.eq.${peerId},receiver_id.eq.${userId})`
      )
      .order("created_at", { ascending: true })
      .limit(100),
  ]);

  if (connRes.error || msgRes.error) {
    return {
      ok: false,
      status: 500,
      error: { code: "DB_ERROR", message: "Could not load chat messages." },
    };
  }

  if (connRes.data?.status === "blocked") {
    return {
      ok: false,
      status: 403,
      error: { code: "BLOCKED", message: "Messaging is blocked for this user." },
    };
  }

  const messages = msgRes.data ?? [];
  const isAccepted = connRes.data?.status === "accepted";
  const sentByUser = messages.filter((m) => m.sender_id === userId).length;

  return {
    ok: true,
    data: {
      messages,
      isAccepted,
      remainingPreAcceptMessages: isAccepted
        ? null
        : Math.max(0, BUDDY_MAX_PRE_ACCEPT_MESSAGES - sentByUser),
    },
  };
}

export async function sendBuddyMessage(
  senderId: string,
  input: BuddyMessageSendInput
): Promise<BuddyServiceResult<BuddyMessageRow>> {
  if (senderId === input.receiverId) {
    return {
      ok: false,
      status: 400,
      error: {
        code: "SELF_MESSAGE",
        message: "You cannot send a message to yourself.",
      },
    };
  }

  const now = new Date().toISOString();

  if (isOfflineBuddyFallbackEnabled()) {
    const store = getOfflineStore();
    if (!store.profiles.has(senderId)) {
      return {
        ok: false,
        status: 400,
        error: {
          code: "PROFILE_REQUIRED",
          message: "Create your HealthyBuddy profile before sending messages.",
        },
      };
    }

    const pairKey = canonicalPairKey(senderId, input.receiverId);
    const conn = store.connections.get(pairKey);
    if (conn?.status === "blocked") {
      return {
        ok: false,
        status: 403,
        error: { code: "BLOCKED", message: "You cannot message this user." },
      };
    }

    const isAccepted = conn?.status === "accepted";
    if (!isAccepted) {
      const priorSent = store.messages.filter(
        (m) =>
          m.sender_id === senderId && m.receiver_id === input.receiverId
      ).length;
      if (priorSent >= BUDDY_MAX_PRE_ACCEPT_MESSAGES) {
        return {
          ok: false,
          status: 429,
          error: {
            code: "PRE_ACCEPT_LIMIT",
            message:
              "You can send up to 3 intro messages until they accept your buddy request.",
          },
        };
      }
    }

    const message: BuddyMessageRow = {
      id: randomUUID(),
      sender_id: senderId,
      receiver_id: input.receiverId,
      message_type: input.message_type as BuddyMessageType,
      body: input.body,
      created_at: now,
    };
    store.messages.push(message);
    return { ok: true, data: message };
  }

  const supabase = createSupabaseAdminClient();
  const [connRes, priorCountRes] = await Promise.all([
    supabase
      .from("buddy_connections")
      .select("status")
      .or(
        `and(requester_id.eq.${senderId},addressee_id.eq.${input.receiverId}),and(requester_id.eq.${input.receiverId},addressee_id.eq.${senderId})`
      )
      .maybeSingle(),
    supabase
      .from("buddy_messages")
      .select("id", { count: "exact", head: true })
      .eq("sender_id", senderId)
      .eq("receiver_id", input.receiverId),
  ]);

  if (connRes.error || priorCountRes.error) {
    return {
      ok: false,
      status: 500,
      error: { code: "DB_ERROR", message: "Could not verify chat eligibility." },
    };
  }

  if (connRes.data?.status === "blocked") {
    return {
      ok: false,
      status: 403,
      error: { code: "BLOCKED", message: "You cannot message this user." },
    };
  }

  if (
    connRes.data?.status !== "accepted" &&
    (priorCountRes.count ?? 0) >= BUDDY_MAX_PRE_ACCEPT_MESSAGES
  ) {
    return {
      ok: false,
      status: 429,
      error: {
        code: "PRE_ACCEPT_LIMIT",
        message:
          "You can send up to 3 intro messages until they accept your buddy request.",
      },
    };
  }

  const { data, error } = await supabase
    .from("buddy_messages")
    .insert({
      sender_id: senderId,
      receiver_id: input.receiverId,
      message_type: input.message_type,
      body: input.body,
      created_at: now,
    })
    .select("id, sender_id, receiver_id, message_type, body, created_at")
    .single();

  if (error) {
    return {
      ok: false,
      status: 500,
      error: { code: "DB_ERROR", message: "Could not send message." },
    };
  }

  return { ok: true, data };
}

// ---------------------------------------------------------------------------
// Reports (Writes buddy_reports + auto-blocks reported user)
// ---------------------------------------------------------------------------

export async function reportAndBlockBuddy(
  reporterId: string,
  input: BuddyReportCreateInput
): Promise<
  BuddyServiceResult<{
    reportId: string;
    blocked: true;
    autoHidden: boolean;
  }>
> {
  if (reporterId === input.reportedUserId) {
    return {
      ok: false,
      status: 400,
      error: {
        code: "SELF_REPORT",
        message: "You cannot report yourself.",
      },
    };
  }

  const now = new Date().toISOString();

  if (isOfflineBuddyFallbackEnabled()) {
    const store = getOfflineStore();
    const reportId = randomUUID();
    store.reports.push({
      id: reportId,
      reporter_id: reporterId,
      reported_user_id: input.reportedUserId,
      reason: input.reason,
      details: input.details ?? null,
      created_at: now,
    });

    const pairKey = canonicalPairKey(reporterId, input.reportedUserId);
    const existing = store.connections.get(pairKey);
    store.connections.set(pairKey, {
      id: existing?.id ?? randomUUID(),
      requester_id: reporterId,
      addressee_id: input.reportedUserId,
      status: "blocked",
      created_at: existing?.created_at ?? now,
      updated_at: now,
    });

    // Auto-hide profile from discovery after 3 unique reporters flag the same user.
    const uniqueReporters = new Set(
      store.reports
        .filter((r) => r.reported_user_id === input.reportedUserId)
        .map((r) => r.reporter_id)
    );
    let autoHidden = false;
    if (uniqueReporters.size >= BUDDY_AUTO_HIDE_REPORT_THRESHOLD) {
      const targetProfile = store.profiles.get(input.reportedUserId);
      if (targetProfile) {
        store.profiles.set(input.reportedUserId, {
          ...targetProfile,
          is_discoverable: false,
          updated_at: now,
        });
        autoHidden = true;
      }
    }

    return { ok: true, data: { reportId, blocked: true, autoHidden } };
  }

  const supabase = createSupabaseAdminClient();
  const { data: reportRow, error: reportError } = await supabase
    .from("buddy_reports")
    .insert({
      reporter_id: reporterId,
      reported_user_id: input.reportedUserId,
      reason: input.reason,
      details: input.details ?? null,
      created_at: now,
    })
    .select("id")
    .single();

  if (reportError) {
    return {
      ok: false,
      status: 500,
      error: { code: "DB_ERROR", message: "Could not submit report." },
    };
  }

  await updateBuddyConnection(reporterId, input.reportedUserId, "block");

  // Auto-hide profile from discovery once 3 unique users report the same account.
  const { data: allReports } = await supabase
    .from("buddy_reports")
    .select("reporter_id")
    .eq("reported_user_id", input.reportedUserId);
  const uniqueReporters = new Set((allReports ?? []).map((r) => r.reporter_id));
  let autoHidden = false;
  if (uniqueReporters.size >= BUDDY_AUTO_HIDE_REPORT_THRESHOLD) {
    const { error: hideError } = await supabase
      .from("buddy_profiles")
      .update({ is_discoverable: false, updated_at: now })
      .eq("user_id", input.reportedUserId);
    if (!hideError) {
      autoHidden = true;
    }
  }

  return {
    ok: true,
    data: { reportId: reportRow.id, blocked: true, autoHidden },
  };
}
